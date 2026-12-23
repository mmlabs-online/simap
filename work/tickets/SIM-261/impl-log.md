## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/rules.ts` | Move table, round damage, missed rounds, end rules in order |
| `src/lib/pet-battle/match.ts` | Deadlines, overdue resolution, pick and give up (consumed by SIM-264) |
| `src/lib/pet-battle/rules.test.ts` | AC 1-3 |
| `src/lib/pet-battle/match.test.ts` | AC 4-5 |

### Tests added / changed
- `rules.test.ts`: all nine move pairs; BEATS table and move guard; 2 damage on 1 HP; missed round; end rules and their order; round 10
- `match.test.ts`: first round timing; deadline boundary; early resolve; overdue rounds; forfeit round; read-time independence; pick refusals and re-send; give up; 105 s limit (two variants)

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: 2608 files, no violations
- format:check: exit 0, "All matched files use the correct format."
- test: 1030 files passed, 1 skipped; 11144 tests passed, 7 skipped
- build: `pnpm build` exit 0 (run before a later edit to `match.test.ts` only)
- db integration: not run (needs Postgres; no DB code in this ticket)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-264 must follow the caller contract in the `match.ts` header: after `giveUp` sets a result, the match status has to leave `running`, because the open round stays unresolved and `advance` alone would not know the fighter gave up.

### Scope self-check
- Could the diff be smaller? No: two source files and their tests, as planned.
- Diff size: +555 / -0 lines (247 source, 308 tests)
