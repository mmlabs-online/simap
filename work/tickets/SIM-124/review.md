Verdict: PASS

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1350 files, no violations"
- `pnpm test`: exit 0, "Test Files 526 passed | 1 skipped (527)", "Tests 5259 passed | 7 skipped (5266)"
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0, "Test Files 33 passed (33)", "Tests 547 passed (547)". Run against a throwaway Postgres 16
  cluster (`initdb -E UTF8 --locale=C.UTF-8`, `mktemp -d /var/tmp/sim124-XXXX` owned by postgres, port 55471). The
  cluster was stopped and deleted afterwards. `/var/tmp/simap-pg` was not touched.
- Without the lock: I exported HEAD to a scratch copy (`git archive`, so the checkout was not touched), removed only
  `for update of q`, and ran the DB suite against the same cluster. Exit 1, "Tests 2 failed | 545 passed (547)". The
  2 failures are exactly `delete vs request race: a request cancelled …` and `… rejected …`, both
  `AssertionError: expected 1 to be +0` (member A got the `room_deleted` rejection). `waited === true` held in both
  runs (without the lock the delete still blocks, but only later, at the cascading `delete from seats`).
- The results match impl-log attempt 1 (547 passed with the lock, 2 failed | 545 passed without it).

### Acceptance criteria
- [x] A reject or cancel that commits while `deleteRoom` waits gets no `room_deleted` notification. The other pending
  requests in the room are still rejected and notified. Evidence: `src/server/rooms/rooms.db.test.ts:304-344`, both
  cases pass. The test asserts 0 `seat_request_rejected` rows for member A and exactly 1 for member B, whose request R2
  is on seat 2 of the same room. It also asserts that the room is gone and that `r.ok` is true. In code,
  `rooms.ts:268-276` still returns every row that is still `pending` after the re-check, and `rooms.ts:304-312` still
  notifies each one through `requestDecided(..., "room_deleted")`.
- [x] The race test fails without the lock and passes with it, for both `cancelled` and `rejected`. Evidence: the two
  runs above.
- [x] No lock cycle: the order stays room → seats → requests, and nothing else changed. Evidence:
  - Order in `deleteRoom`: `lockRoom` (`rooms.ts:250`, room `for update`), then the room's seats `for update order by id`
    (`:251-256`), then the new request lock (`:271-274`). This is the documented order (`rooms.ts:226-238`, step 3).
  - Before this change, `deleteRoom` already locked these same request rows, through the cascade at `delete from seats`
    (`:285`). The only new thing is that the request locks are now held during the devices update (`:277-283`) and
    `endPresenceForRoom` (`:284`). So I checked every path that locks a `seat_requests` row and whether it can hold a
    lock that `deleteRoom` needs:
    - `rejectRequest` and `cancelRequest` (`requests.ts:275-357`) lock their own member row (`for share`) and one
      request row. After that they only do unlocked reads of seats and rooms, the audit insert and the notification
      insert (no FK). The status update does not change the `seat_id` key, so it takes no FK lock on seats. Neither
      takes a lock that `deleteRoom` waits for.
    - `approveRequest` (`requests.ts:181-273`) locks room (`for share`) → seat → request through `lockSeatIn`. The
      delete's room `for update` serialises it before any request lock.
    - `deleteSeat` (`seats.ts:431-443`) locks room → seat → requests, and the room lock serialises it.
    - `disableRoom` (`disable.ts:69`, `:145`) takes the room `for update` first, and the room lock serialises it.
    - `deactivateMember` (`manage.ts:390-485`) locks the member, then rooms `for share`, then seats, devices and
      presence, and only then the member's requests (`:481`). It could form a cycle only if it held devices or presence
      rows in the deleted room. That cannot happen without the room lock: its devices in that room are in
      `SEAT_SET` (`manage.ts:361-362`), so it takes the room `for share` first. An open presence row needs the member
      to occupy a seat in the room (`presence.ts:113-121`), which is also in `SEAT_SET`. So it waits at the room lock,
      or the delete waits for it. Neither order forms a cycle.
  - Nothing else changed. `git diff origin/main...HEAD --stat` shows only `src/server/rooms/rooms.ts` (+2/-1, the
    single query edit), `src/server/rooms/rooms.db.test.ts` (+42/-0, additions only, so existing tests are unchanged),
    and ticket bookkeeping (`ticket.md`, `plan.md`, `impl-log.md`). The existing forced-delete test and the full suites
    are green.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: no new imports. R6: the query is still org-scoped (`q.org_id = $1` via `orgQuery`). R7: no
auth codes are involved. R2: no schema change. R4: within the plan. R5: the checks are green and the new logic has a
test that is proven to fail without the fix.

### Blockers from review agents
None. The orchestrator should add any findings from `security-review.md` here, since the `src/server/` trigger applies.

### Nits (do not block)
- `rooms.db.test.ts:336-341`: for member A, the test counts only `kind = 'seat_request_rejected'`, but the plan said
  "0 `notifications` rows with `member_id = A`". The two are equivalent here, because the raw-SQL holder writes no
  notifications. Counting all of A's rows would be a little stricter.
- The new `for update of q` takes the request rows without `order by`. This is harmless: every other path that locks
  more than one request in a room holds the room or seat lock first (the same note as in SIM-123).

### Follow-ups (out of scope)
- None new. The SIM-123 follow-ups already cover the audit `pending` count, the lock-order comment wording and the
  reverse-order tests (ticket "Out of scope").
