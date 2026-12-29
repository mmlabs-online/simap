Status: READY

# Plan — BUG-050: Tug-of-war fuzz test runs past its 5 s limit and turns CI red

## Scope summary
Ticket, Scope: "Bound how many presses the test's player makes between two steps, in the test helper only."
Out of scope: "A longer timeout, fewer seeds, a skipped test, or any change to `runner.ts`, `match.ts` or the game rules" and `src/server/identity/verify.test.ts`.

Root cause, checked against the code (timings are the ticket's, not re-run by the planner):
- `src/lib/tug/runner.test.ts:47` `const eager = rnd()`; `:52-56` `while (rnd() < eager)` has no bound. The number of presses per step is geometric, mean `eager / (1 - eager)`, about 5000 at 0.9998.
- Each press flips `down`, so `change` (`src/lib/tug/runner.ts:33-38`) queues every one of them. `advance` (`:65-71`) takes them out one by one with `queue.shift()` and drops those past `TUG_MAX_EVENTS` (`:68`). The time goes on presses that are never recorded.

Coverage of `TUG_MAX_EVENTS` today:
| Where | What it covers |
|---|---|
| `runner.test.ts:237-252` "records at most 1000 entries and plays no more than it records" | The runner records exactly `TUG_MAX_EVENTS` from 1201 changes, and the server replay gives the same `endTick` and `pos`. Hold mode only, all entries at tick 0. |
| `match.test.ts:148` and `:169-173` | `tugReplay` refuses 1001 entries and accepts 1000 (literals). |
| `src/server/map-items/sql-sync.test.ts:265` | The SIM-290 migration limit equals the constant. |
| `runner.test.ts:90-105` fuzz | Reaches the limit only by chance. Nothing asserts it. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression check, clock-free, fails before the fix | The `MAX_PRESSES` assertion in the fuzz. impl-log shows it failing with the counter added and the loop still unbounded (assertion message with the seed and count, not only a timeout), then passing. |
| 2 | Every "50 seeds" case under 0.5 s alone; same seeds, opponents, modes | `pnpm vitest run src/lib/tug/runner.test.ts --reporter=verbose`; diff shows the seed loop, `cases` and `setup` unchanged. |
| 3 | As strong as before | New coverage test, the existing test at `:237`, and the before/after table and mutation runs in impl-log (Approach, step 4). |
| 4 | No raised timeout, no skip | Diff has no `timeout`, `.skip`, `.only` or `.todo`. |
| 5 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/runner.test.ts` | Bound the loop at `:52-56`, count presses per step, add the assertion and the coverage test | The fix and its checks | No |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `runner.test.ts` › "live match equals tugReplay: …, 50 seeds" (added assertion) | Regression: the most presses between two steps is `<= MAX_PRESSES` for every seed |
| `runner.test.ts` › "those matches cover presses before Go, shared ticks, stalls and a full list" | Criterion 3, kept permanently |

## Approach
1. Regression check first, loop still unbounded.
   - Add `const MAX_PRESSES = 50;` above `live`.
   - In `live`, count the presses of each step in the loop body, keep the largest as `most`, and return it.
   - In the fuzz loop, right after `live(s, seed)`: `expect(most, `seed ${seed}`).toBeLessThanOrEqual(MAX_PRESSES)`. It is a count, so no clock is involved.
   - Run it and record the failure (expected at seed 43). The run is slow before the fix; if a case times out before reporting the assertion, run it with `--testTimeout=60000` on the command line only.
2. Before any fix, also collect the baseline for step 4.
3. Fix: `for (let n = 0; n < MAX_PRESSES && rnd() < eager; n++)`.
   - Keep `n < MAX_PRESSES` first, so no random number is drawn when the cap stops the loop. A match that never reaches the cap is then identical to before; a match that does gets a different random stream from that point.
   - Do not change `eager`, the gaps, the stall chance, the seeds or the assertions.
4. Show the fuzz is as strong as before.
   - Coverage test: in the `describe`, next to `winners`, collect from the fuzz: a press with `at < GO`; a recorded input with two equal neighbouring ticks; a step of 200 ms or more; an input of length `TUG_MAX_EVENTS`. `live` returns the flags it alone can see (before Go, stall). Assert all four. Like the winners test, it relies on the fuzz having run first in the same file.
   - One-off table in impl-log, before and after, over the 500 fuzz matches (temporary logging, then removed): member wins, machine wins, matches with a full list, matches with a shared tick, matches with a press before Go, total stalls, plus `differed` from the "the comparison can fail" test (`:111-124`, which also uses `live`). Every category stays above zero and `differed` stays `> 10` with the threshold unchanged. Counts need not be equal.
   - Mutation runs, on the old helper and the new one, each a temporary edit of `runner.ts` that is reverted:
     - M1: delete the limit at `runner.ts:68`.
     - M2: play what is not recorded (`events.push(next.down)` before the limit check).
     - Record the failing test names for each. Every fuzz case that failed before should still fail, or impl-log explains the difference and names the other test that catches it. `git diff` on `runner.ts` must be empty at the end.
   - If a category drops to zero or a mutation is no longer caught, change `MAX_PRESSES` (try 100) and repeat; do not loosen an assertion.
5. Time the file alone, record the per-case times, then run all checks. R4 and R5 apply: one test file only, green checks before review.

## Specialist input used
None.

## Assumptions
- 50 is an estimate, not measured by the planner. A match has roughly 300 steps after Go (15 s at about 50 ms per step), so eager players can still pass 1000 entries, while one match makes at most about 20 000 presses.
- The new coverage test goes slightly beyond the regression check; it is there so criterion 3 stays true after later edits.
- No hotspot: the only other open ticket, SIM-304, is a xì dách UI ticket.
- The ticket says `Gate: none` with `Priority: P1`, and `loop.config.md` has the gate policy `high-paths+P1`. Ming's note says to record and fix it now in one PR; the orchestrator decides whether that covers the gate.

## Blocking questions
None.

## Split proposal
None.
