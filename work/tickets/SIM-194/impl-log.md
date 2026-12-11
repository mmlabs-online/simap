## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261211120000_points_music_costs.sql` | New expand migration: four sources, sign check, trigger, three price columns (AC1-AC3, R2) |
| `db/migrations/README.md` | Migration log entry |
| `src/lib/points/sources.ts` | Four sources; SPEND/NOT_EARNED/NEGATIVE/NOT_REVERSIBLE lists, `isNotReversible`, derived EARNING_SOURCES |
| `src/server/points/balance.ts` | `NOT_EARNED_SQL`; earned filters use it (AC4) |
| `src/server/points/ranking.ts` | Exported `RANKING_SQL` using `NOT_EARNED_SQL` (AC4, AC6) |
| `src/server/points/reversals.ts` | `isNotReversible` app check before the trigger backstop |
| `src/ui/points/history-format.ts` | `canReverse` uses `isNotReversible` |
| `src/ui/copy/points.ts` | Four labels, `satisfies Record<PointsSource, string>` |
| `scripts/schema-check.mjs` | New sources, constraint name, defaults, range, reversal and "later run" cases |
| `src/lib/points/sources.test.ts`, `src/ui/points/history-format.test.ts` | Unit tests (parity, partition, labels, canReverse) |
| `src/server/points/{points,ranking,reversals,history}.db.test.ts` | DB tests and helper sign lists (see plan) |

### Tests added / changed
- sources.test.ts: latest-migration parity (source list, negative list, trigger list), partition, SPEND semantics, isNotReversible, safe literals
- history-format.test.ts: every known source labelled; canReverse false for music; granterText null list
- points.db.test.ts: music sources sign; reversal of each music row; price columns; spend-only balance; renamed "each source"; column-map exclusion of the three price columns (mapped by SIM-197)
- ranking.db.test.ts: music rows never change the rank; EXPLAIN uses points_ledger_org_month_member_idx (plain `not in` list worked; no fallback needed, index unchanged)
- reversals.db.test.ts: music rows -> 422 not_reversible, nothing written

### Checks (actual output summary)
- format:check: clean
- typecheck + check:layers: ok; "check-layers: 2082 files, no violations"
- test: Test Files 815 passed | 1 skipped; Tests 8332 passed | 7 skipped
- build: ok
- migrate + schema:check: "schema check ok" (includes "1 later run applies points_music_costs")
- test:db: Test Files 66 passed; Tests 1065 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-197: map the three price columns in `settings.ts` and remove the exclusion in the points.db.test.ts column-map test.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.
