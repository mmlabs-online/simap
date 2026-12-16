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

## Rework 1 (security audit, two items)

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261216110000_lottery_schema.sql | Edited in place (unmerged, not applied): `lottery_draws_guard()` + row and truncate triggers (55000 `lottery_draws_append_only`); `lottery_tickets_before_insert()` ties a ticket to its debit (23514 `lottery_tickets_ledger_match`); header updated |
| db/migrations/README.md | Bullet for the two guards |
| src/server/lottery/schema.db.test.ts | New draws guard and debit-tie tests; fixed tests the new triggers change; explicit assertion for "other sprite keys" |
| scripts/schema-check.mjs | §45: trigger-name check, draws guard checks, debit-tie check; adjusted expectations |

### Guard rules
- Open -> open: only `carry_in`, `seed_added` (SIM-215 plan step 5 updates exactly `carry_in, seed_added` on the open draw).
- Open -> settled: only status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at, plus carry_in and seed_added in the same statement (rework 2); number, salt, commitment stay fixed.
- Everything else (settled changes, settled -> open, delete, truncate) refused 55000.

### Behaviour changes in existing tests (consequences, not scope growth)
- BEFORE triggers run before CHECKs and FK triggers: tests that gave a ticket a mismatched ledger row now get `lottery_tickets_ledger_match` (member / other-org ledger / two tickets on one ledger row). `lottery_tickets_member_fkey`, `_ledger_fkey` and `_org_ledger_key` are now unreachable by insert (kept as defense).
- `price_paid` 0 is unreachable (its debit amount 0 fails the ledger first); the 1001 case is kept.
- "open draw with jackpot / settled_at set alone" is now refused by the guard (55000) instead of `lottery_draws_result_check`; settled-without-settled_at / null jackpot still hit the check.
- `truncate lottery_draws` alone gives 0A000 (FK from tickets); tests truncate `lottery_draws, lottery_tickets`.

### Checks
- format:check, typecheck, check:layers, migrate:smoke: exit 0 / "migrate smoke ok"
- test: Test Files 935 passed | 1 skipped; Tests 9741 passed | 7 skipped
- test:db: Test Files 83 passed (83); Tests 1316 passed (1316)
- schema:check: 654 pass lines, 0 FAIL

### Out-of-plan files
None (migration edited in place on request of the orchestrator).

### Scope self-check
- Only the two audited items and the review nit.

## Rework 2
Fix: review round 2 blocker. The open -> settled clause of `lottery_draws_guard()` refused SIM-215's settle UPDATE, which also sets `carry_in` and `seed_added`.
- db/migrations/20261216110000_lottery_schema.sql: open -> settled clause excludes `carry_in`, `seed_added` from both sides; comment updated (edited in place, unmerged).
- db/migrations/README.md: bullet updated.
- src/server/lottery/schema.db.test.ts, scripts/schema-check.mjs: settle with carry change accepted; settle with number, salt or commitment changed refused (55000).
- Guard rules above updated.
