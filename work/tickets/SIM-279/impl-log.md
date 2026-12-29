## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/rules.ts` | GAM-14 rules shared by server and sheets (library contract in plan.md) |
| `src/lib/xidach/rules.test.ts` | AC 1 to 5, R5 |
| `scripts/xidach-sim.mjs` | AC 6: seeded simulation and report |
| `scripts/xidach-sim.test.ts` | R5: smoke test of the simulation |
| `package.json` | `xidach:sim` script (AC 6) |

### Tests added / changed
- `src/lib/xidach/rules.test.ts`: deck; deal and draw; ace by hand size; kinds; ranking matrix; under 16 at a banker natural; allowedActions; playTimeout
- `scripts/xidach-sim.test.ts`: repeatable; counting player

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format." (2910 files)
- typecheck: exit 0
- check:layers: exit 0, "2760 files, no violations"
- test: exit 0, "Test Files 1084 passed | 1 skipped (1085); Tests 11864 passed | 7 skipped"
- build: exit 0
- test:db: not run (no database change)

### Simulation (`pnpm xidach:sim`)
Default run: 1,000,000 rounds, seed 1, about 16 to 18 s on 4 cores (single thread). Three runs printed identical tables.

Banker's average result per bet, % (positive = banker ahead), with the 95% interval.

| Player \ Banker | stand at 16 | stand at 17 | stand at 18 | stand at 19 | reads card count |
|---|---|---|---|---|---|
| stand at 16 | -0.10 ± 0.22 | +2.67 ± 0.22 | +1.15 ± 0.22 | -4.92 ± 0.22 | +2.90 ± 0.22 |
| stand at 17 | -2.78 ± 0.22 | -0.04 ± 0.22 | +0.38 ± 0.22 | -3.81 ± 0.22 | +1.68 ± 0.22 |
| stand at 18 | -1.25 ± 0.22 | -0.46 ± 0.22 | -0.02 ± 0.22 | -2.14 ± 0.22 | +2.81 ± 0.22 |
| stand at 19 | +4.86 ± 0.22 | +3.76 ± 0.22 | +2.11 ± 0.22 | -0.03 ± 0.21 | +8.02 ± 0.22 |
| counting | -4.33 ± 0.22 | -2.08 ± 0.22 | -2.21 ± 0.22 | -7.67 ± 0.22 | -0.16 ± 0.22 |

Rounds 1000000, seed 1.
Limits: one player per round; the count-reading column is picked on the same data, so it slightly favours the banker.

**Reading (for the PR body, corrected after review):** Being the banker is not an advantage in itself: when both sides stand at the same number the result is zero within the interval, and against a player who counts the cards and knows the banker's number, a banker with a fixed number loses 2.1% to 7.7% per bet. A banker who also adapts to how many cards the player holds is ahead by 1.7% to 8.0% against fixed-number players, of which 0.2 to 3.2 points come from seeing the counts, and is about even with the counting player (-0.16% ± 0.22%). That player is not tuned against a count-reading banker; the reviewer's exact calculation for one that is gives the banker -0.56%.

### Out-of-plan files
None.

### Notes on the implementation
- Speed: no parallelism was needed. The simulation caches hand facts and transitions by rank-class multiset, keeps only the 6 cards after the deal that can still be drawn, and keeps one counting player per rules module (this also keeps the smoke test fast).
- Counting player: the next card is weighted by its chance given that the banker has no natural (the plan's "average over the possible next cards", conditioned like the stand value).
- `createCountingPlayer` is exported besides `simulate` and `formatReport`, for the counting-player test.

### Follow-ups (noticed, not done)
- List `pnpm xidach:sim` in `CLAUDE.md` → Commands (named as a follow-up in the plan).

### Scope self-check
- Could the diff be smaller? No: only the five planned files; most lines are the simulation and the tests the plan lists.
- Diff size: about +700 / -0 lines (plan estimate 450 to 550; the counting player and the test tables account for the difference)
