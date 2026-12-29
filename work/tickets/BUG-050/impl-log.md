## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/runner.test.ts` | Bounds the presses per step (`MAX_PRESSES = 50`), adds the clock-free regression assertion and the coverage test. |

### Regression check before the fix
Counter and assertion added, loop still unbounded (`pnpm vitest run src/lib/tug/runner.test.ts -t "50 seeds" --testTimeout=60000`, timeout on the command line only): all 10 fuzz cases failed on the count, `10 failed | 22 skipped (32)`.
- `AssertionError: seed 4: expected 63 to be less than or equal to 50` (7 cases)
- `AssertionError: seed 36: expected 92 to be less than or equal to 50` (3 cases)

The first seed over the bound is reported, so it is seed 4 or 36 rather than the slow seed 43. After the fix all pass.

### Choosing the limit
Temporary measurement file (removed) over the same 500 fuzz matches and the 20 matches of "the comparison can fail":

| Over 500 matches | unbounded | 50 (chosen) | 100 |
|---|---|---|---|
| member wins / machine wins | 125 / 375 | 124 / 376 | 125 / 375 |
| matches with a full list | 41 | 41 | 41 |
| matches with a shared tick | 447 | 447 | 447 |
| matches with a press before Go | 480 | 480 | 480 |
| stalls in total | 2082 | 2051 | 2035 |
| `differed` (of 20, needs > 10) | 19 | 19 | 19 |
| ms per case in that run | 163 to 5520 | 8 to 81 | 15 to 86 |

200, 300, 500, 1000 and 2000 gave the same coverage and were not faster. 50 is kept: same coverage, and the smallest and cheapest tried.

### Mutation runs (temporary edits of `runner.ts`, reverted)
| Mutation | Old helper | New helper, 50 | New helper, 100 |
|---|---|---|---|
| M1: limit at `runner.ts:68` deleted | 10 fuzz cases + "records at most 1000 entries…" | the same 11 + coverage test | the same 11 + coverage test |
| M2: unrecorded entries are played | 10 fuzz cases + "records at most 1000 entries…" | the same 11 + coverage test | the same 11 |

The coverage test can fail together with the fuzz cases because a failing case stops before it adds its flags. `git diff` on `src/lib/tug/runner.ts` is empty.

### Times after the fix (file alone, two runs)
Every "50 seeds" case took 7 to 61 ms. File: 33 passed, about 0.52 s.

### Tests added / changed
- `runner.test.ts` › "live match equals tugReplay: …, 50 seeds": asserts at most `MAX_PRESSES` presses between two steps.
- `runner.test.ts` › "those matches cover presses before Go, shared ticks, stalls and a full list": new.

Seeds, opponents, modes, `eager`, gaps, stall chance and the existing assertions are unchanged. No timeout raised, no test skipped.

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0, `check-layers: 3037 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 1195 passed | 1 skipped (1196)`, `Tests 13248 passed | 7 skipped (13255)` (the skips are not from this change)
- build: exit 0
- DB checks: not run (no DB or server change)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `src/server/identity/verify.test.ts` can fail at random (already out of scope in the ticket).

### Scope self-check
- Could the diff be smaller? Only by dropping the coverage test, which the plan asks for.
- Diff size: +26 / -5 lines (test file)
