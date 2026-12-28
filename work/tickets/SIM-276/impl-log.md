# Implementation log — SIM-276

## Files
- `src/server/points/ranking.ts`: `eventRichest` runs `RICHEST_SQL`; the event query is left for Top Hoa Hậu only.
- `src/lib/points/ranking.ts`: `EVENT_BOARD_SOURCES` becomes `EVENT_EARNERS_SOURCES`.
- `src/ui/copy/ranking.ts`, `src/ui/copy/points.ts`: board subtitle, list label, empty text and the Admin switch's hint.
- Tests: `ranking.test.ts`, `ranking.db.test.ts`, `RankingView.test.tsx`, `PointsSettingsView.test.tsx`.
- `docs/spec-v1.md` (PTS-08), `work/decisions.md` (D252).

## Checks (throwaway Postgres 16)
- `format:check`, `typecheck`, `check:layers`, `build`: pass. `pnpm test:db`: 1829 passed.
- `pnpm test`: 11780 passed, 7 skipped, 1 failed: `contact-sheet.test.ts` "CLI renders the committed atlas" while the DB
  tests and the build ran at the same time. Run alone, the file passes (8 of 8). This ticket does not touch it.

Screenshot: `screenshots/event-ranking.png` (`/dev/ranking?view=event`, demo data).
