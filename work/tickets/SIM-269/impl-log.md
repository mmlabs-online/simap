# Implementation log: SIM-269

## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261223150000_points_event_hold.sql` (new) | Wider ledger source and sign checks, trigger refuses reversing both sources (AC 1-4) |
| `db/migrations/README.md` | Migration entry (repo convention) |
| `scripts/schema-check.mjs` | Pins the constraints for the two sources |
| `src/lib/points/sources.ts` | Both sources not earned and not reversible; `event_hold` negative (AC 4) |
| `src/lib/points/event-hold.ts` (new) | Shared `EventHold` types |
| `src/lib/validate/points.ts` | Exact-key, canonical-uuid bodies for hold and return (AC 3) |
| `src/server/points/event-hold.ts` (new) | Read, hold, return, locking, audit (AC 1-3, 6) |
| `src/app/api/admin/points/event-hold/route.ts`, `.../return/route.ts` (new) | Admin API (AC 1, 2, 6) |
| `src/ui/points/event-hold-api.ts`, `EventHoldCard.tsx` (new) | Admin card and confirmation (AC 1, 2) |
| `src/ui/points/PointsSettingsView.tsx`, `PointsSettingsPage.tsx` | `footer` slot so the card sits outside the settings form |
| `src/ui/copy/points.ts` | History labels and card copy (AC 1, 5) |
| `src/app/dev/ranking/RankingDemo.tsx`, `page.tsx` | Views `hold`, `hold-dialog`, `return-dialog` for screenshots |
| `docs/spec-v1.md`, `work/decisions.md` | Spec text and D242 |
| `work/tickets/SIM-269/screenshots/*.png` | UI PR rule: card, both history rows, both dialogs, desktop and 390 px |

### Tests added / changed
- `src/lib/points/sources.test.ts` › SIM-269 event hold sources (the three migration-sync tests are unedited)
- `src/lib/validate/points.test.ts` › event hold bodies (D242)
- `src/lib/points/celebration.test.ts` › event_return is never celebrated
- `src/server/points/event-hold.db.test.ts` (new, 13 tests) › the plan's T4 list
- `src/server/points/points.db.test.ts` › event hold sources (db)
- `src/server/points/ranking.db.test.ts` › event hold rows on the boards
- `src/app/api/admin/points/admin-points-routes.test.ts` › event hold status mapping; three exports added to the auth cases
- `src/ui/points/EventHoldCard.test.tsx` (new) › card states, dialog texts, API client
- `src/ui/points/PointsSettingsView.test.tsx` › footer outside the form, absent when forbidden
- `src/ui/points/history-format.test.ts` › both labels, neither row reversible

### Checks (actual output summary)
- typecheck: exit 0; check:layers exit 0
- format:check: exit 0
- test: 1040 files passed, 1 skipped; 11289 tests passed, 7 skipped
- build: exit 0
- test:db: 99 files passed; 1736 tests passed
- migrate: applied `20261223150000_points_event_hold`; migrate:smoke ok; schema:check ok
- Lock mutation checks (temporary, restored): without `for no key update` the spend-race and gift-race tests fail; without
  the advisory lock the two-parallel-holds test fails.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-264 (battle stakes) must lock both members `for no key update` in id order, or it can race or deadlock with a hold.
- A hold that finds no cookies writes nothing, so a re-send of that same request id runs again instead of replaying.
- The card's container (one request id per opened dialog, reload after success) has no unit test: the repo tests render
  static markup only.
- The header cookie balance refreshes on the next navigation (planned).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +1380 / -10 lines (before this log; includes tests and docs)
