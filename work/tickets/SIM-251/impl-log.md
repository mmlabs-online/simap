## Attempt 1 — 2026-12-18

### Files touched
| File | Required because |
|---|---|
| src/lib/points/week.ts (+test) | Plan said "new", but the file already existed (D209: `weekWindowUtc7`, `weekEarnMonthsUtc7`). Reused both; added only `addDaysIso` (week label). The window's `from`/`to` are the existing UTC `Z` instants (same moments as the plan's +07:00 strings). |
| src/lib/points/ranking.ts (+test) | boards, DTO, `earned` renamed `points`, month helpers removed |
| src/lib/validate/points.ts (+test) | `validateRankingQuery` takes one `board` |
| src/server/points/balance.ts | `SPEND_SQL`, exported `clampInt` |
| src/server/points/ranking.ts | three SQLs, `readRanking(board)` |
| src/server/points/ranking.db.test.ts | rewritten for three boards and EXPLAIN |
| src/app/api/points/ranking/route.ts (+test) | pass board, comment |
| src/ui/points/points-member-api.ts (+test) | `ranking(board)`, strict reader |
| src/ui/points/RankingPage.tsx, RankingView.tsx (+test) | three boards |
| src/ui/copy/ranking.ts, shortcuts.ts, no-literals.test.ts | copy, D226 titles exemption |
| src/ui/points/ShortcutCards.tsx (+test), PointsTabView.test.tsx | new hint |
| src/app/dev/ranking/{page,page.test,RankingDemo}.tsx | screenshots |
| docs/spec-v1.md, work/decisions.md | D226, PTS-08 and consistency edits |
| work/tickets/SIM-251/screenshots/*.png | UI PR rule (ready-outside-1280, ready-top-390, ready-outside-390, empty-1280, error-1280) |

### Tests added / changed
- week.test.ts, ranking.test.ts, validate/points.test.ts, route.test.ts, points-member-api.test.ts, RankingView.test.tsx, no-literals.test.ts, dev ranking page.test.tsx, ShortcutCards/PointsTabView tests, ranking.db.test.ts (all plan cases; EXPLAIN earners uses the month index without a migration).

### Checks (actual output summary)
- typecheck: green; check:layers: 2575 files, no violations
- format:check: all matched files use the correct format
- test: 1015 files passed, 10861 tests passed (one earlier run had a flaky identity verify test that passed on rerun)
- build: exit 0
- test:db: local Postgres 16 (throwaway cluster); `pnpm test:db src/server/points/ranking.db.test.ts`: 40 passed

### Out-of-plan files
None (apart from week.ts correction above).

### Follow-ups (noticed, not done)
- PTS-05 cookie card in code may still show "own rank this month"; spec line dropped, code not checked.

### Scope self-check
- Could the diff be smaller? No.
