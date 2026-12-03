# Security review — SIM-112

## Attempt 1

Agent: security-ai-generated-code-auditor.

## Security review — SIM-112, attempt 1 (read-only)

**Verdict: PASS.** I found no blockers and nothing that needs fixing. I had no Bash in this session, so I did not run the checks (`pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm check:layers`, `pnpm format:check`). The orchestrator must confirm they are green before marking the ticket PASS (R5).

Files reviewed:
- /home/user/simap/src/server/layout/save.ts
- /home/user/simap/src/lib/validate/layout.ts (lines 310-390)
- /home/user/simap/src/lib/validate/uuid.ts
- /home/user/simap/src/app/api/rooms/[id]/layout/route.ts
- /home/user/simap/src/lib/layout-editor/save-plan.ts (lines 78-115)
- /home/user/simap/src/server/seat-sets/edit.ts (lines 140-207)
- the lock statements across `src/server/**`
- /home/user/simap/db/migrations/20261203120000_seat_sets.sql (FK)
- the test lists in save.test.ts, and the SIM-112 block of layout.db.test.ts (lines 1213-1343)

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Notes (all checked and confirmed OK)

1. **R6 org scoping of the target-set read.** save.ts:99-108 filters with `where ss.org_id = $1`. The join is on `s.org_id = ss.org_id and s.room_id = $2`, and the default-set subquery is limited to `d.org_id = $1`.
   - A target that does not exist, belongs to another org, is hidden, or has no valid shape all end at the same line, save.ts:130 (`if (!target || target.hidden || !shape) throw refuse(422, "layout_item_hidden")`).
   - That refusal comes before the rules check, so another org's set can never reach `layout_overlap` or `layout_unknown_sprite`. Nothing reveals whether the set exists.
   - The DB test at layout.db.test.ts:1276-1292 covers a hidden set, a set from another org and a random uuid, and checks the snapshot is unchanged.

2. **R6 scoping of the seat_set_id update.** save.ts:209-212 limits the update to `s.org_id = $1 and s.room_id = $2`, and the target ids come only from rows that passed the org-scoped read. The database adds a second guard: the composite FK `(org_id, seat_set_id) → seat_sets (org_id, id)` (migration 20261203120000_seat_sets.sql:35) makes a cross-org reference impossible at the row level.

3. **R7.** Every new refusal is an `Abort` 422 thrown inside `withTx`:
   - save.ts:130 refuses a bad target.
   - save.ts:176 refuses an unplaced seat of a hidden set, now skipping switched seats.
   
   Both happen before the seat update (save.ts:187), the seat_set_id update (:205), the fixture writes and the audit rows (:251-273). The one statement that runs earlier and could write, `map_items_seed`, is inside the same transaction and is rolled back. Auth codes still come only from `withAuth` (`tier: "admin"`, route.ts:41). The route itself is unchanged.

4. **Input validation.** layout.ts:353-357 accepts exactly the 5 keys, or the 5 keys plus `seatSetId`.
   - `seatSetId` must pass `isCanonicalUuid`, which only accepts lowercase canonical uuids (uuid.ts:1). So `null`, a number or another non-string, an uppercase or non-canonical uuid, or any 7th key gives 400 `seats`.
   - Because only lowercase is accepted, the string comparison with Postgres's lowercase uuid text at save.ts:127-128 is exact.
   - The output carries `seatSetId` only when the client sent it (:369). Duplicate seat ids are still refused (:358).

5. **Lock order.** The order is room `for update` (:63), then seats `for update` in id order (:72-73), then seat_sets `for share of ss` in one statement (:99-108), then map_items `for key share` in key order (:163-164).
   - In Postgres the row locking happens after the sort, so `order by ss.id, s.id` locks the sets in id order.
   - `ss` is on the preserved side of the left join, so `for share of ss` is allowed.
   - When the seat_set_id update (:209) runs its FK check, it needs a KEY SHARE on the target set row. We already hold SHARE on it, so the update adds no new lock wait.

6. **No deadlocks with the other writers:**
   - **`updateSeatSet`** (edit.ts:157) locks only the set `for update`, then reaches map_items through `checkOrgItems`, then reads seats without locks. That order (set, then items) matches ours, and it never takes a room or seat lock, so the two cannot wait on each other in a cycle.
   - **Seats POST** locks the room first, then the set `for key share` (seats.ts:379). It queues behind our room lock.
   - **The SIM-111 art writer** (art.ts:96/160) takes the set `for share`, then seat_set_art. SHARE does not conflict with SHARE, and the layout save never locks seat_set_art.

7. **Race with a concurrent hide or mode change:**
   - **If `updateSeatSet` locks the set first:** our `for share` waits. Under READ COMMITTED, Postgres then re-reads the newest version of the row, so a hide that just committed gives 422 `layout_item_hidden`, and a mode change gives the new shape for the fit check.
   - **If the layout save locks first:** `updateSeatSet` waits. Its in-use count (edit.ts:175-181) runs as a new statement after our commit, so it sees the switched seat and returns 409 `item_in_use`. The DB test at :1328-1342 covers this ordering, but only one after the other, not truly concurrently (see Follow-ups).

8. **Audit.** One `seat.set_change` row per switched seat (save.ts:265-273):
   - entity `seat`, entityId = the seat id, meta `{code, room, from, to}`.
   - The meta holds only ids and codes, with no secrets and no personal data.
   - `room.layout_save` gains `setSwitched` only when n > 0 (:262).
   - All rows are written in the same transaction as the writes. The number of rows is capped by `LAYOUT_LIMITS.seats`.
   - DB test :1294-1313 checks the exact meta, and that a no-op switch writes no row.

9. **Backward compatibility.**
   - **Old client → new server:** works, because the field is optional and no migration is needed (`seats.seat_set_id` already exists and the previous image reads it).
   - **New client → old server:** the old server's strict parser answers 400 only for a save that actually switches a set. `buildSavePayload` (save-plan.ts:98-105) sends `seatSetId` only for baseline seats whose set changed to a non-null id, so every other PUT body is byte-identical to today's. This is acceptable for the deploy window, as the plan states.

10. **Edge cases checked:**
    - A seat whose `seat_set_id` is NULL resolves to the org's default through `coalesce`, so `seatSetId = default` changes nothing and the column stays NULL (DB test :1315-1326).
    - If the org has no default at all, the seat has no row, the switch is allowed, and the audit records `from: null`. This is harmless.
    - Sending the current set again for a seat that sits in a hidden set is a silent no-op and is not refused (plan A5).

### Follow-ups (out of scope)
- **Concurrent DB test.** Add one that runs two transactions at the same time (`pg` clients with an explicit `begin`): one hides the target set while the other runs the layout save. It should show the save waits and then returns 422. Today the race is covered only by reasoning and a test that runs one after the other.
- **Stale README line.** /home/user/simap/src/server/README.md:11, the layout-save lock line, still leaves out seat_sets (stale since SIM-105; plan A7 hands this to SIM-111). Whichever lands last should add "seat_sets `for share` in id order".
- **Unlocked default subquery.** The default-set subquery at save.ts:105 takes no lock. This is fine while no API can change `is_default`. If such an API is ever added, it must lock the default rows in the same set → items order.
