## Attempt 1 — 2026-12-12

### Files touched
| File | Required because |
|---|---|
| `src/server/seat-sets/seat-set-art.db.test.ts` | The lock-wait test relied on a 100 ms sleep and released the gate only on the happy path. Now it waits on a `reached` promise fired by the gated insert (5 s bound, clear message), and `finally` releases the gate and settles `art`/`upd`. |
| `work/tickets/BUG-030/impl-log.md` | Evidence (this file). |

### Tests added / changed
- `seat-set-art.db.test.ts › updateSeatSet waits for an art write holding the set for share, then succeeds` (rewritten, same name). `setTimeout(r, 100)` is gone; the only remaining timer is the 5 s bounded wait, which is cleared.

### Forced-failure check (one-off, reverted)
Temporary flip of the `waitForLockWait(...)` assertion from `toBe(true)` to `toBe(false)`, run with `pnpm test:db <file> -t "waits for an art write"`:
- Unfixed file: assertion fails, then `Error: Hook timed out in 60000ms` in `afterAll` (`pool.end()`); run took 62.4 s (about 64 s wall). Confirms the check detects the bug.
- Fixed file: assertion fails and the file finishes, no hook timeout; Duration 696 ms (about 1.5 s wall).
- Both flips were reverted; `git diff` holds only the intended change.

### Loop under load (`pnpm test:db <file>` x N, while `pnpm build` ran repeatedly in the background; a SIM-211 worktree also ran vitest at times)
- Run A (fixed): 16/20 passed, then stopped at iteration 17 on a timeout of a different test (below).
- Run B (fixed): 19/20 passed; iteration 19 hit the same other test.
- Run C (original file, same load): 20/20 passed.
- Run D (fixed, heavier load, 6 sequential builds): 40/40 passed.
- The two failures were the test `art is kept when the mode changes ...` (not edited here) timing out at the 15 s testTimeout, then `afterAll` hook timeout. It follows the rewritten test in the file. In both failures the rewritten lock-wait test itself passed. Cause not found; it coincided with another worktree's vitest run on the shared Postgres. It did not reproduce in the 40 run D loop (and not in the 20 baseline). Noted as a follow-up; not fixed (out of plan).

### Checks (actual output summary)
- test:db (full): Test Files 76 passed (76); Tests 1186 passed (1186)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2268 files, no violations
- test: Test Files 893 passed | 1 skipped (894); Tests 9255 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `art is kept when the mode changes ...` timed out twice in 80 fixed-file loop runs under load (once more than baseline's 0 in 20). Worth a separate look (possible stall in `put`/`updateSeatSet` under CPU contention) if it recurs.

### Scope self-check
- Could the diff be smaller? No; the try/finally and the bounded wait are the plan's required parts.
- Diff size: +30 / -9 lines (test file)
