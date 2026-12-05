# Security review — SIM-108

## Attempt 1

Agent: security-ai-generated-code-auditor.

**Verdict: PASS (security).** I found no blockers and nothing that must be fixed. I did not run the checks because I had no Bash in this session, so the R5 "green checks" gate is still for the orchestrator to confirm.

Scope reviewed:
- src/server/seats/seats.ts:364-420
- src/lib/validate/seat.ts:18-29
- src/app/api/rooms/[id]/seats/route.ts:26-41
- src/server/seats/seats.test.ts:255-301
- src/server/seats/seats.db.test.ts:82-141
- src/app/api/seats/seats-routes.test.ts:190-196
- For locks, compared against src/server/seat-sets/edit.ts:139-205, src/server/layout/save.ts:46-131 and db/migrations/20261203120000_seat_sets.sql:33-68

### The hide race (the SIM-105/SIM-106 follow-up)

**Postgres lock rules that matter here:**
- `FOR KEY SHARE` conflicts only with `FOR UPDATE`.
- A bare `UPDATE` that changes no key column takes `FOR NO KEY UPDATE`, which does **not** conflict with `FOR KEY SHARE`.

So the reviewers' worry holds in theory: `for key share` by itself does not block a plain hide UPDATE.

**Why it is closed in this codebase:** the only code that writes `seat_sets.hidden` is `updateSeatSet`. It first takes an explicit `select ... for update` on the set row (edit.ts:155), and only then runs the UPDATE (edit.ts:186). `FOR UPDATE` does conflict with `FOR KEY SHARE`, so the two orders both work out:
- **addSeats reads first:** the hide's `for update` waits until addSeats commits. The seats are created before the hide, which the spec allows ("placed seats of a hidden set keep … working").
- **The hide locks first:** addSeats' locking read waits. Under READ COMMITTED, Postgres then re-checks against the committed row version and returns that version, so it sees `hidden = true` and refuses with 422.

edit.test.ts:47-51 pins the `for update` read in SIM-106, and seats.test.ts:283 makes sure addSeats never takes `for update` on the set.

**Would it matter if it were open?** The race only opens if someone later adds a hide path without the `for update` read (another service function, a bulk hide, manual SQL). Even then the effect is one seat of a set that was hidden a moment earlier: the same outcome as the add committing a few milliseconds sooner. It stays inside one org and needs an Admin; nothing is bypassed and no data crosses orgs. **Rating: 🟢 Note, not a blocker or should-fix.**

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Notes

1. **seats.ts:375-379, the lock strength.**
   - **What:** the read is safe only because every hide path takes `for update` first. The comment "a hide waits for this share" is true only for that reason; a bare `UPDATE ... set hidden = true` would not wait.
   - **Fix (optional):** use `for share` instead of `for key share`, so the check works against any writer. It costs nothing:
     - `for share` does not conflict with the layout save's `for share` (save.ts:101).
     - It is held in the same transaction as the FK's own `for key share` on that row, so the two cannot block each other.
     - It still conflicts with `updateSeatSet`'s `for update`.
     - It adds no deadlock path, because the set is still locked after the room lock.
   - **Fix (minimum):** reword the comment to say the serialization depends on SIM-106 taking `for update` before it writes. If `for share` is adopted, update the expected SQL string at seats.test.ts:278.

2. **R6 (org scoping): OK.**
   - The set read is `where org_id = $1 and id = $2` through `orgQuery`, and the test checks the values are `[scope.orgId, X]` (seats.test.ts:280).
   - The insert takes `org_id` from `$1` (seats.ts:396-400).
   - The composite FK `(org_id, seat_set_id) → seat_sets(org_id, id)` (migration :34-35) is a database backstop: another org's set id cannot be stored even if the app check were skipped.

3. **R7 (error order): OK.**
   - The 422 `layout_item_hidden` is thrown inside the transaction (seats.ts:383), after the room `for update` lock and before `allocateSeatSeq`, the insert or the audit.
   - The unit test checks there is no counter update or insert (seats.test.ts:290-301). The DB test checks there are no seat rows and `seat_counter` is still 0 (seats.db.test.ts:135-140).
   - 401/403 come only from `withAuth` (route.ts:26-41), and the Admin tier is unchanged.

4. **No cross-org existence leak: OK.** Hidden, unknown and other-org sets all get the same `{422, layout_item_hidden}`, and the DB test covers all three ids (seats.db.test.ts:128-134). Room checks run first and answer 404 for an unknown or other-org room, which is the existing behaviour and says nothing about sets.

5. **Input validation: OK.**
   - Body keys are strict (`count`, `seatSetId`).
   - An absent or null `seatSetId` becomes null. Any other value must pass `isCanonicalUuid` (`typeof === "string"` plus the canonical regex), otherwise it is a 400 `invalid_request` before the service runs (seat.ts:20-27, route.ts:34-35, seats-routes.test.ts:196).
   - The value is bound as `$5::uuid`, never concatenated into SQL.

6. **Backward compatibility: OK.**
   - The parameter defaults to `null`. Without a set there is no `seat_sets` query (seats.test.ts:264), and `$5` is null, so the before-insert trigger fills in the org default (migration :60-68; seats.db.test.ts:103).
   - The previous image's `{count}` body is still valid.
   - The only other caller is the route, and the client omits the key when it is null (seats-api.test.ts:169-174).

7. **Lock order: no new deadlock.**
   - addSeats locks: room `for update`, then the set `for key share`, then the room counter UPDATE (same row), then new seat rows (the FK takes `for key share` on the set, already held).
   - The layout save locks: room `for update`, then seats, then the set `for share`, then `map_items` `for key share`.
   - In the same room, both serialize on the room lock. In different rooms, share and key-share locks on a set are compatible.
   - `updateSeatSet` locks only the set (`for update`) and reads seats without locks, so it cannot wait on anything addSeats holds after taking the set.
   - Mode-change safety (`mayBreakSeats`) also holds. If the add locks first, the edit waits and then its count (a fresh snapshot) sees the new seats and answers 409. If the edit locks first, the add waits and the new seat is created under the new mode.

8. **Secrets / R3:** nothing new. The audit meta adds only `seatSetId`, an org-internal id.

### Follow-ups (out of scope)
- If more code paths will hide sets (e.g. a bulk hide), route them through `updateSeatSet`'s `for update` read, or move addSeats to `for share` (Note 1), so the hide/add serialization does not silently depend on one function.
- Existing behaviour, not changed here: `addSeats` takes the room's `disabled` flag from `lockRoom` but does not refuse a disabled room in app code. It relies on the DB backstop mapped by `roomDisabled(err)` (seats.ts:63). Worth a check in a later ticket if it was not intended.
