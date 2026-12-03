# Security review — SIM-105

## Attempt 1

Agent: security-ai-generated-code-auditor.

**Verdict: PASS (security). No blockers, no should-fix findings.**

**Method.** This session had no Bash, so I could not run `git diff origin/main...HEAD`. I read the files on the branch working tree against `plan.md`:
- `/home/user/simap/src/server/layout/save.ts`
- `/home/user/simap/src/server/layout/layout.ts`
- `/home/user/simap/src/lib/seat-sets/shape.ts`
- `/home/user/simap/src/lib/sprites/map-view.ts`
- `/home/user/simap/src/app/api/rooms/[id]/layout/route.ts`
- `/home/user/simap/db/migrations/20261203120000_seat_sets.sql`
- the related tests in `save.test.ts` and `layout.db.test.ts`

The orchestrator should confirm with `git diff --stat` that no other server file changed.

### Findings

#### 🔴 Blockers
None.

#### 🟡 Should-fix
None.

#### 🟢 Notes (verified OK, or cosmetic)

1. **R6 org scoping holds. Verified OK.**
   - **GET read** (`src/server/layout/layout.ts:86-96`): runs through `orgQuery`. The join is `ss.org_id = s.org_id`, the default-set subquery is `d.org_id = $1`, and the outer filter is `s.org_id = $1 and s.room_id = $2`.
   - **Save read** (`src/server/layout/save.ts:92-101`) is scoped the same way.
   - The schema blocks cross-org links as well:
     - `seats_seat_set_fkey` is a composite foreign key `(org_id, seat_set_id) → seat_sets (org_id, id)` (migration l.34-35).
     - `seat_sets_desk_fkey` / `seat_sets_chair_fkey` are composite with `map_items` (l.24-27).
   - So a seat cannot point at another org's set, and a set cannot point at another org's catalog row.
   - `seat_sets_org_default_key` (l.31) allows at most one default per org, so the scalar subquery cannot fail with "more than one row".

2. **Lock order and race safety. Verified OK.**
   - **Order** is room `for update` (save.ts:62) → seats `for update` in id order (save.ts:71-72) → seat_sets `for share of ss`, `order by ss.id, s.id` (save.ts:100-101) → `map_items` `for key share` (save.ts:131).
   - **Lock acquisition:** Postgres locks rows after the sort, so set locks are taken in `ss.id` order. Locking the same set twice in one transaction is harmless.
   - **Hide/unhide race:** `for share` conflicts with the `for no key update` that any later hide or unhide `UPDATE` takes. A concurrent hide either waits for the save or the save sees the committed `hidden`. The save cannot act on a stale `hidden` flag.
   - **`unplaced` flag** (save.ts:93): read from seat rows this transaction already holds `for update`, so it is stable.
   - **Default-set subquery:** the `d` row is not locked. This is harmless:
     - The seats are locked, so `seat_set_id` cannot change underneath.
     - The insert trigger (migration l.60-68) and the backfill (l.76-78) leave practically no null `seat_set_id`.
     - `seat_sets_default_not_hidden_check` (l.23) means the default set is never hidden.
   - The only other `seat_sets` code today is the read-only `listSeatSets` (`src/server/seat-sets/seat-sets.ts:25`), so nothing can deadlock yet. See Follow-ups for SIM-106 and SIM-108.

3. **R7: no 401/403 after a write. Verified OK.**
   - The new refusal at save.ts:143 is `refuse(422, "layout_item_hidden")`, thrown inside the transaction before the first data write (`update seats`, save.ts:152).
   - `layout_unknown_sprite` from the per-shape rules (save.ts:135-141) is also a 422 before any write.
   - The route (`route.ts:37-38`) passes the service result through unchanged. Its only 401/403 come from `withAuth`, before any side effect.
   - Pre-existing, not new: the `map_items_seed` safety-net call (save.ts:109-113) can insert catalog rows before a 422. The `Abort` rolls it back, so nothing is committed, and the status is 422, not 401/403. No action needed.

4. **`seatShapes` exposure. Verified OK.**
   - **Fields:** the server builds each entry only from `toSeatShape(...)` (`shape.ts:24-39`), which returns `{mode, deskKey, chairKey}`, plus `setId` (layout.ts:109-115). The set's `hidden`, `is_default` and `name` are never selected into the response.
   - **Response rows:** `hidden` stays stripped from `items` (layout.ts:227). `items` stays filtered by `used`, which now adds only `chairKey` for placed `desk_chair` seats (layout.ts:215-223). The catalog query reads the set keys but only drawn keys reach the response, so no unused or hidden catalog row leaks to a User-tier caller.
   - **Scope:** entries exist only for the room's own seats, capped at `LAYOUT_LIMITS.seats` (layout.ts:110), and that seat list is the org-scoped query above. Nothing crosses orgs.
   - `setId` is an org-internal UUID shown to any member. This matches the plan's API contract (plan l.68).
   - **Client side:** `toMapView` (`map-view.ts:142-149`) re-checks each entry and keeps only ids from `layout.seats` and `unplaced`. It cannot accept extra fields.

5. **Precedence (cosmetic).** The hidden-set check (save.ts:143) runs after `checkLayoutRules`. A body that breaks both rules gets the rule code, not `layout_item_hidden`. Both are 422 and nothing is written either way, so this is not a security issue.

6. **Stale doc comment (cosmetic, can be fixed in this PR).** save.ts:48 still says "room, then seats ascending, then the catalog rows". It should name the new step: room → seats → seat_sets (`for share`) → map_items (`for key share`). The inline comment at save.ts:81 is already correct.

### Follow-ups (out of scope, for SIM-106 / SIM-108)

- **SIM-106 (set edit, hide, delete, default switch).**
  - **Lock order:** keep the same global order. Lock the room or seats before `seat_sets`, or lock only `seat_sets` and read seats without row locks. Locking a set `for update` and then seats `for update` would deadlock against this save, which holds seats and waits on the set.
  - **Default switch:** lock both the old and new default rows `for update`, in id order.
- **SIM-108 (seats POST with a set).**
  - **Hidden check:** read the set `for share` (or stronger) before refusing a hidden set. Otherwise a concurrent hide can slip between the check and the insert. The foreign key's own `for key share` does not conflict with a hide `UPDATE`.
  - **Room lock:** if the insert also locks the room, take the room first to match this save.
- **DB test for the race (optional).** Add a `pnpm test:db` case: transaction A is a layout save holding `for share` on a set, transaction B hides the set and must block until A ends. It would prove the race behaviour in CI. The current unit test only asserts the SQL text (`save.test.ts:390-398`).
