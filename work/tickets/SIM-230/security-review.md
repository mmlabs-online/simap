# Security review — SIM-230 (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers and nothing that must be fixed from a security view.** Org isolation still holds, the one safeguard dropped is now fully covered by the stronger constraints, no function or SECURITY DEFINER code is added, and there are no secrets. I read only the files; I did not run any checks (`pnpm test:db`, `pnpm schema:check`), so whether they pass is for the main review to confirm.

### Findings

**🟢 Org isolation holds**
- In `db/migrations/20261217190100_lobby_contract.sql:19-24`, nothing touches `presence_room_fkey (org_id, room_id)` or `presence_seat_room_fkey (org_id, seat_id, room_id)`. Both were created in `db/migrations/20261217120000_lobby_expand.sql:49-53` and stay as they were.
- Once `room_id` is NOT NULL, the MATCH SIMPLE gap described at `lobby_expand.sql:5-6` only applies when `seat_id` is null:
  - **Seatless row:** `presence_room_fkey` checks the room against the row's own `org_id`.
  - **Seated row:** the composite FK checks the seat and the room together within the org.
- So any cross-org seat or room, or a seat paired with the wrong room, is still refused. The tests show this:
  - `src/server/presence/presence-schema.db.test.ts:117-126`: another org's seat with an own room gives 23503 `presence_seat_room_fkey`; another org's room with no seat gives 23503 `presence_room_fkey`.
  - Mismatch cases at lines 98-114.
  - `scripts/schema-check.mjs:1924,1928`.

**🟢 The dropped safeguard is covered**
- `presence_seat_room_check (seat_id is null or room_id is not null)` (`lobby_contract.sql:22`) is now implied by `room_id` being NOT NULL (line 20), which is a stronger rule. Nothing is lost.
- The trigger that filled `room_id` and its function `presence_fill_room()` (`lobby_contract.sql:23-24`) did not enforce anything. They only filled in `room_id`, so dropping them removes no protection. Their job is replaced by:
  - The NOT NULL rule: a missing `room_id` gives 23502.
  - The composite FK: a seat-only update to a seat in another room gives 23503 (test at `presence-schema.db.test.ts:66-74`).
- The function is dropped without CASCADE, so if anything still depended on it, the migration would stop with an error rather than silently remove it.

**🟢 No SECURITY DEFINER or search_path risk**
- No function is created. The only function that existed, `presence_fill_room()`, is removed.
- Table names are unqualified, which matches the other migrations and introduces nothing new.

**🟢 No secrets**
- There are no credentials or connection strings in the two migrations, the README entry or the schema-check changes.

**🟢 The pre-check fails safe**
- `lobby_contract.sql:13-17` raises 55000 inside the migration transaction, so everything rolls back.
- Rows with a null `room_id` cannot appear between the pre-check and the validate step:
  - After file 1 commits, its NOT VALID check (`20261217190000_lobby_contract_check.sql:6`) already blocks new null inserts.
  - While file 1 is applied but file 2 is not, the fill trigger is still in place, so an image older than 0.5.4 still works.
- If a row did slip through anyway, `VALIDATE` (line 19) would fail with 23514 and roll back.
- `lock_timeout = '5s'` (line 11) means lock contention fails the deploy and rolls back instead of blocking the table.

**🟡 The deploy depends on manual steps outside the code**
- An image older than 0.5.4 would fail every check-in with 23502 (HTTP 500), which is an availability risk rather than a data leak.
- What guards against this:
  - The header note at `lobby_contract.sql:8-10`.
  - Steps 1-3 in *Ming verification* in `work/tickets/SIM-230/plan.md`.
- Nothing in code stops an older image from being deployed. This is acceptable as a documented manual step; just make sure the steps reach `work/ming-todo.md` and the PR body.

**💭 Minor note on the pre-check**
- The pre-check (lines 13-17) scans the table once more before `VALIDATE`. It only holds a read lock, so the cost is small. It is worth keeping for the clearer error message.

**🟢 Test fixtures stay within one org**
- Every new `room_id` subquery filters by `org_id = $1`:
  - `scripts/schema-check.mjs:1857,1933`
  - `src/server/chat/chat.db.test.ts:46`
  - `src/server/lottery/buy.db.test.ts:95`
  - `src/server/music/lounge-drop.db.test.ts:82`, `lounge-skip.db.test.ts:77`, `lounge-upload.db.test.ts:49`, `lounge.db.test.ts:57`
  - `src/server/positions/positions.db.test.ts:38`
  - `src/server/presence/lobby-read.db.test.ts:95`
  - `src/server/rooms/disable.db.test.ts:68`
- So no fixture can borrow another org's room and accidentally pass the FK check.

### Follow-ups (out of scope)
None.
