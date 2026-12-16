## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261216110000_lottery_schema.sql | New forward-only migration: settings, draws, tickets, guard, kind, seed + backfill, kiosk index, ledger (no newer timestamp on main) |
| db/migrations/README.md | SIM-214 bullet (AC 11) |
| scripts/schema-check.mjs | Stage 6, "1 later run applies lottery_schema", section 11 counts 84->85 / 83->84 and `newKeys`, section 45; the §33 truncate now also names `lottery_tickets` (it references the ledger, Postgres otherwise raises 0A000 before the guard) |
| src/lib/points/sources.ts, sources.test.ts | Two lottery sources, spend / not-earned split, tests |
| src/ui/copy/points.ts | Labels forced by `satisfies Record<PointsSource, string>` |
| src/server/map-items/sql-sync.test.ts | Exempt kiosk.lottery (seeded ahead of the registry), backfill test |
| src/server/map-items/map-items.db.test.ts, layout/layout.db.test.ts, layout/custom-items.db.test.ts | Raw map_items counts +1 for the seeded kiosk row |
| src/lib/notifications/notifications.test.ts | DB kinds = TS kinds + lottery_result |
| src/server/lottery/schema.db.test.ts | New DB tests (33) |
| src/server/points/points.db.test.ts, ranking.db.test.ts, reversals.db.test.ts | Lottery sources / ranking / reversal tests |

### Tests added / changed
- schema.db.test.ts: lottery_settings, lottery_draws, lottery_tickets, R6 org isolation, kiosk (incl. concurrent race), notifications kind.
- points.db.test.ts › lottery sources (db) (4); ranking.db.test.ts › lottery rows in the ranking (db); reversals.db.test.ts › reversePoints lottery rows (db).
- sources.test.ts, sql-sync.test.ts (2 changed/added), notifications.test.ts amended.

### Checks (actual output summary)
- format:check: exit 0
- typecheck: exit 0; check:layers: exit 0
- test: Test Files 935 passed | 1 skipped (936); Tests 9741 passed | 7 skipped (9748)
- test:db: Test Files 83 passed (83); Tests 1309 passed (1309)
- migrate:smoke: "migrate smoke ok"
- schema:check: 649 pass lines (61 for section 45), 0 FAIL, "schema check ok"

### Out-of-plan files
None. (The `scripts/schema-check.mjs` §33 truncate edit is inside a listed file.)

### Follow-ups (noticed, not done)
- SIM-218 removes the SEEDED_AHEAD / +1 / total-1 exemptions listed in plan A6.

### Scope self-check
- Could the diff be smaller? No.
- Deviation: the "lottery rows in the ranking (db)" describe is a new top-level describe placed before the music one (the plan's "after line 259" falls inside the music describe). The `status 'cancelled'` DB test asserts only 23514 (both the status and result checks refuse it; Postgres reports the result check).
