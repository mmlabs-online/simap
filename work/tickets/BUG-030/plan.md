Status: READY

# Plan — BUG-030: seat-set-art DB test can time out and hang the pool under load

## Scope summary
Ticket Scope (ticket.md):
- "Make the test independent of the 100 ms sleep. For example, wait until the art write has really reached the gated insert, or until its lock is visible."
- "Release the gate in a `finally`, so a failed assertion never leaves a client checked out."

Out of scope (ticket.md): "Product code (`src/server/seat-sets/**` non-test files)." and "Raising the global timeouts."
No scope-source (spec / decisions) rule applies beyond this; CLAUDE.md R4 (stay in plan) and R5 (new logic has tests; checks green) apply.

## Root cause (confirmed, with one refinement)
Test: `src/server/seat-sets/seat-set-art.db.test.ts:262-289` ("updateSeatSet waits for an art write holding the set for share, then succeeds").

Mechanism in the product code (read-only):
- `setSeatSetImage` (`src/server/seat-sets/art.ts:63-127`) first runs a select and the Drive upload (fake drive), then `withTx` (`src/server/db/tx.ts:10-27`): `pool.connect()`, `begin`, then `select ... from seat_sets ... for share` (`art.ts:96`), then `insert into seat_set_art` (`art.ts:103`).
- `updateSeatSet` takes the set row `for update` (`src/server/seat-sets/edit.ts:157`), so it blocks only while the art tx holds `for share`.
- The test wraps the client so the query matching `/insert into seat_set_art/` does `await held` first (`test.ts:273-275`). So the art tx sits between "set locked for share" and the insert until `hold()` is called.

Failure chain under load:
1. The test only assumes the art tx has reached `for share` after `await new Promise(r => setTimeout(r, 100))` (`test.ts:281`). The art path before the lock is: select, fake upload, `pool.connect()`, `begin`, `for share`. On a loaded machine that can exceed 100 ms.
2. If it does, `updateSeatSet` takes `for update` first and finishes without waiting. Nothing ever waits on a lock, so `waitForLockWait(pool, 5000)` polls the full 5 s and returns false (`src/test/db/fixtures.ts:134-145`); with load the 15 s `testTimeout` can also be hit first. Either way an `expect`/timeout throws at `test.ts:285`, before `hold()` at `test.ts:286`.
3. The art client is still parked on `await held` inside the checked-out pool client, inside `withTx` (never reaches `client.release()`, `tx.ts:25`). `afterAll` calls `pool.end()` (`test.ts:136-138`), which waits for every checked-out client to be returned, so it hangs until the 60 s `hookTimeout` (`vitest.db.config.ts:22`).

Confirmed: the suspected cause is right (fixed 100 ms sleep is a race; the gate is released only on the happy path). Refinement: the hang is not caused by `waitForLockWait` itself being slow; it is caused by the missing release on any failure path (including the 15 s test timeout), and the sleep is what makes the failure possible. Both must be fixed. Not a product bug; no product change.

Secondary observation (no change planned): `waitForLockWait` counts any `Lock` wait in the whole database, not only the one from this test. Files run serially (`fileParallelism: false`), so this is acceptable; it is shared fixture code and out of scope here.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The lock-wait test no longer relies on a fixed sleep. | `git diff`: the `setTimeout(r, 100)` line at `test.ts:281` is gone; the test waits on a promise that resolves when the gated insert is hit (`reached`), with a bounded wait (5 s) that fails with a clear message. `grep -n "setTimeout" src/server/seat-sets/seat-set-art.db.test.ts` shows no fixed sleep in that test. |
| 2 | A failing assertion in that test releases the gate; `afterAll` does not hang. | Forced-failure check (steps below) run on the fixed file: the test fails fast with the assertion, the file finishes, and the run ends in seconds with no `afterAll` / hook timeout. Same forced failure on the unfixed file (stash the fix) shows the 60 s `afterAll` timeout, proving the check detects the bug. Both outputs recorded in impl-log. |
| 3 | The file passes in a repeated loop while the machine is under load (impl-log). | `for i in $(seq 1 20); do pnpm test:db src/server/seat-sets/seat-set-art.db.test.ts || break; done` while a second heavy job runs (e.g. `pnpm build` or a parallel `pnpm test:db` in another shell). All iterations pass; record count and load source in impl-log. |
| 4 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and `pnpm test:db` (full, needs local Postgres via `docker compose -f compose.dev.yml up -d` and `DATABASE_URL`). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/seat-sets/seat-set-art.db.test.ts` | Modify only the test at lines 262-289 (test-only) | Contains the race and the missing release | No |
| `work/tickets/BUG-030/impl-log.md` | Create (implementer) with forced-failure and loop evidence | Ticket requires loop evidence in impl-log | No |

No product code, no `fixtures.ts`, no vitest config, no `package.json` change.

## Data model / migration
None.

## API contract
None.

## Tests to write
This ticket fixes an existing test; the "regression" is the test itself plus the forced-failure proof (a one-off scripted check recorded in impl-log, as `loop.config.md` allows when Vitest cannot see the bug: a flaky timing race cannot be reproduced deterministically as a unit test).

| Test (file › name) | Covers |
|---|---|
| `seat-set-art.db.test.ts › updateSeatSet waits for an art write holding the set for share, then succeeds` (rewritten, same name) | Deterministic ordering: the update starts only after the art tx is parked at the gated insert (so it already holds `for share`); the update must then show a lock wait; after release both succeed; the gate is always released. |
| Forced-failure check (one-off, not committed) | A failed assertion does not hang `afterAll`. |
| Repeated-run loop under load (one-off, not committed) | No flakiness under load. |

## Approach
1. In the test (lines 262-289), add a `reached` promise plus its resolver next to `held`. In the wrapped `c.query`, when `/insert into seat_set_art/` matches, call `reached()` first, then `await held`. Because the `for share` select runs before the insert in the same tx (`art.ts:96` then `art.ts:103`), "reached" proves the set is locked `for share` and is not time-based.
2. Replace the 100 ms sleep: `await Promise.race([reached, timeout(5000, "art write never reached the gated insert")])`. The timeout helper must reject (clear message) and its timer must be cleared/unref'd so it does not keep the process alive. Keep it local to the test (no new shared helper).
3. Wrap the body after the art write starts in `try { ... } finally { hold(); await Promise.allSettled([art, upd]) }`. `hold()` is idempotent (resolving a promise twice is harmless). `upd` is created inside the `try`; in `finally`, only settle what was started (declare `let upd: Promise<...> | undefined`). Settling `art` and `upd` in `finally` ensures `withTx` reaches `client.release()` before `afterAll` runs, and avoids unhandled rejections.
4. Keep the assertions: `expect(await waitForLockWait(pool, 5000)).toBe(true)`, then `hold()`, `expect((await art).ok).toBe(true)`, `expect((await upd).ok).toBe(true)`. Keep the 5 s lock-wait bound; do not change global timeouts.
5. Forced-failure proof (local, not committed): temporarily change `.toBe(true)` on the `waitForLockWait` line to `.toBe(false)` (a cheap guaranteed failure that happens before `hold()`).
   - Fixed file: `pnpm test:db src/server/seat-sets/seat-set-art.db.test.ts -t "waits for an art write"` fails on that assertion within seconds, and the run ends with no hook timeout.
   - Baseline: `git stash` the fix (or check out the original test) and apply the same temporary edit; expect the `afterAll` hook timeout after ~60 s. Record both outcomes in impl-log; revert the temporary edit and confirm `git diff` contains only the intended change.
6. Run the repeated loop from criterion 3 under load, then the full check set from criterion 4.

Rules: R4 (only the test file), R5 (checks green; the test is the logic under change). R1, R2, R3, R6, R7 not touched. Comments and code in English.

## Specialist input used
None (fast lane: Size S, Gate none; no consult).

## Assumptions
- Hotspots: `seat-set-art.db.test.ts` is not listed in any other open ticket's plan that I am aware of; the ticket says SIM-209 does not touch it. No rebase expected beyond normal.
- "Reached the gated insert" is a sufficient lock-ready signal because `for share` precedes the insert in the same transaction (`art.ts:93-103`). If the product query order changes later, this test would need updating; that is acceptable test coupling (the gate already depends on the insert statement text).
- The `reached` signal fires on the first insert-matching query only; the test performs one art write, so this is exact.
- `waitForLockWait` staying DB-wide is acceptable because `fileParallelism: false`.
- SIM-210 (file paths for `pnpm test:db`) is merged, as stated in the ticket; the implementer confirms `scripts/test-db.mjs` passes file paths through (it does: "Extra CLI arguments (test file paths, `-t <name>`) pass through to Vitest").

## Blocking questions
None.

## Split proposal
None.
