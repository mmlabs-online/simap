## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/rules.ts` | Fee, rewards, opponents, tuning numbers, rules version |
| `src/lib/tug/schedule.ts` | Seeded random, opponent events and warnings (`tugSchedule`, `tugCue`) |
| `src/lib/tug/match.ts` | The match function (`createTugMatch`, `tugStep`, `tugReplay`) |
| `src/lib/tug/ladder.ts` | Weekly ladder rule |
| `src/lib/tug/bots.ts` | Simulated players for the repeatable balance simulation |

### Tests added / changed
- `src/lib/tug/match.test.ts`: golden matches (5 opponents and hold mode), replay equals stepping, tap/hold/brace, braced yank, tap limit, both lines, time-up on each side and at exactly 0, input validation, hold to play
- `src/lib/tug/schedule.test.ts`: warnings and ranges over 1000 seeds, each opponent's events, force unchanged during a warning, determinism, `tugCue`
- `src/lib/tug/ladder.test.ts`: only the cat open, each win opens the next, UTC+7 week boundaries
- `src/lib/tug/balance.test.ts`: balance claims and table, bot input replay

### Balance simulation (wins out of 1000, seeds 0..999, rules version 1)
`pnpm exec vitest run src/lib/tug/balance.test.ts --disableConsoleIntercept`

| wins of 1000 | cat | buffalo | monkey | elephant | dragon |
|---|---|---|---|---|---|
| react 6/s | 1000 | 1000 | 1000 | 1000 | 1000 |
| hold | 1000 | 1000 | 1000 | 1000 | 1000 |
| tap 4/s | 1000 | 0 | 0 | 0 | 0 |
| tap 6/s | 1000 | 0 | 0 | 1000 | 0 |
| tap 10/s | 1000 | 0 | 163 | 1000 | 0 |
| tap 20/s | 1000 | 0 | 197 | 1000 | 0 |
| idle | 0 | 0 | 0 | 0 | 0 |
| brace always | 0 | 0 | 0 | 0 | 0 |

No tuning was needed: all numbers are the plan's §3 first values.

Observations (no claim depends on them): the elephant is beaten by steady tapping of 6/s or more without any brace,
and fast tapping without a brace beats the monkey in 16-20% of matches. 20/s and 10/s differ against the monkey
because 20/s uses its 10 pulls in the first half of each window (timing, not extra pulls).

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format." (2915 files)
- typecheck: exit 0, "Types generated successfully", `tsc --noEmit` clean
- check:layers: exit 0, "2767 files, no violations"
- test: exit 0, "Tests 11839 passed | 7 skipped (11846)"; `src/lib/tug`: 4 files, 55 tests passed
- build: exit 0

`test:db` and `schema:check` not run: no database or migration change.

### Notes
- Braced is `tick - pressTick >= 4` (plan §2): the press tick and the next three are not braced.
- `tugStep` after a winner returns the same object.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-290: the TugPlay row needs `rules_version` (small integer) and the seed as `bigint` (uint32).
- SIM-293: the result request needs `hold: boolean` so the server replays in the right mode.

### Scope self-check
- Could the diff be smaller? No: only the plan's new files under `src/lib/tug/`.
- Diff size: +932 / -0 lines of code and tests (435 of them in test files; plus this log).
