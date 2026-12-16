## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| src/lib/points/celebration.ts | `lottery_prize` celebrated, new `lottery` line kind (PTS-14) |
| src/lib/points/history.ts | optional `lottery` on item, row columns, mapper (PTS-05) |
| src/server/points/history.ts | lottery joins used only by the caller's own history (GAM-03) |
| src/ui/copy/points.ts, cookie-celebration.ts, cookie-rules.ts | copy (D36) |
| src/ui/points/history-format.ts, celebration-lines.ts | labels and line text |
| src/ui/points/points-member-api.ts, CookieRulesPage.tsx, cookie-rules-rows.ts | PTS-13 SiLoteri row |
| tests (see below) | R5 |

### Tests added / changed
- celebration.test.ts › SiLoteri prize celebration (3 tests); celebration-lines.test.ts › lottery line text
- cookie-celebration.test.ts (never says point list extended); lib/points/history.test.ts › toHistoryItem lottery (2)
- history-format.test.ts › entryLabel lottery; cookie-rules-rows.test.ts › lottery row; points-member-api.test.ts › lotteryRules (2)
- server/points/history.db.test.ts › own history returns draw no and ticket number; admin history null

### Checks (actual output summary)
- typecheck: next typegen + tsc exit 0; check:layers: 2430 files, no violations
- format:check: all matched files use the correct format
- test: 9883 passed, 7 skipped
- test:db history.db.test.ts: 6 passed
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `PointsHistoryItem.lottery` is optional (not required) to avoid touching every fixture; make required later if wanted.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --stat
