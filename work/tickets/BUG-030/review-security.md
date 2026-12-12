# BUG-030 security review

BUG-030 review. I had no Bash or git access, so I could not run `git diff`. I judged the change from the impl-log and by reading the test, and I did not read .env*.

🔴 None.

🟡 Scope not confirmed by git. The impl-log says only the test file and impl-log.md changed, and "Out-of-plan files: None". I could not check "no product code changed" against a diff. Please confirm `git diff --stat main...ticket/BUG-030` lists only those two files plus any work/ ticket files.

🟢 /home/user/wt-BUG-030/src/server/seat-sets/seat-set-art.db.test.ts:262-310 (rewritten lock-wait test):
- **Locking assertion kept and stronger:**
  - `expect(await waitForLockWait(pool, 5000)).toBe(true)` (line 301) is still there. `updateSeatSet` has to block on the art tx's `for share` lock.
  - The 100 ms sleep was replaced by a deterministic `reached` promise (lines 267-268, 277), with a 5 s bounded wait that is cleared in `finally` (lines 289-297).
  - After `hold()`, both `art.ok` and `upd.ok` must be `true` (lines 303-304), so the success assertions were not weakened.
- **try/finally (lines 305-309):** it calls `hold()` again and settles `art` and `upd` with `Promise.allSettled`. It only adds cleanup and does not mask a failure, because the assertions run inside the `try`.
- **Org scoping (R6) unchanged:**
  - The test still uses `o.scope` for `put` and `updateSeatSet` (lines 285, 298).
  - Nothing about org scoping or authorization is asserted or removed in this range.
  - I did not review the rest of the file.
- **Secrets and personal data:**
  - None added in the range I read.
  - The only literals are the test names, the 5000 ms limits and the regex `/insert into seat_set_art/`.
  - `randomUUID` is used for the set name, as in the neighbouring tests.
- **Test double:** the `as any` cast on `c.query` (line 275) only gates the insert and passes through to the real query. It touches no auth path.

Follow-up from the impl-log, not a security issue: the unrelated test "art is kept when the mode changes..." timed out twice in 80 fixed-file loop runs under load. The impl-log recorded it as a follow-up and did not fix it.

## Orchestrator check (2026-12-12)
`git diff --stat origin/main...HEAD`: only `src/server/seat-sets/seat-set-art.db.test.ts` and `work/tickets/BUG-030/*` changed. No product code. The 🟡 is closed.
