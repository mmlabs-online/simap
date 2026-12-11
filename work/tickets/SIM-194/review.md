## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2082 files, no violations"
- `pnpm test` — exit 0, "Test Files 815 passed | 1 skipped (816); Tests 8332 passed | 7 skipped (8339)"
- `pnpm build` — exit 0
- `pnpm migrate` (local DB) — exit 0, "up to date"
- `pnpm schema:check` — exit 0, "schema check ok"; includes "pass: 1 later run applies points_music_costs", the 12
  section-33 music sign/reversal cases, the six price range refusals and the 0/1000 accepts
- `pnpm test:db` — exit 0, "Test Files 66 passed (66); Tests 1065 passed (1065)"
- All results match impl-log.md.

### Acceptance criteria
- [x] DB accepts the four music sources with the right sign, refuses the wrong sign; existing sources still work —
  evidence: `points.db.test.ts › music sources: right sign inserts, wrong sign -> points_ledger_sign_check`,
  `idempotency key (db) › each source …` (all 13 sources via `NEGATIVE_SOURCES`), schema:check "33 music source …
  right sign accepted / wrong sign refused"; migration lines 12-20 keep `checkin` and all old sources.
- [x] A `reversal` pointing at a music row is refused by the DB — evidence: `points.db.test.ts › reversal of each
  music row -> points_ledger_reversal_rule`, schema:check "33 reversal of a music_* row refused (reversal_rule)",
  app level `reversals.db.test.ts › music rows -> 422 not_reversible, nothing written`. Trigger body diffed against
  `20261209120000_points_ledger.sql:52-69`: only the refused list and message differ.
- [x] Three price columns, defaults 1/1/2, refuse outside 0–1000 — evidence: `points.db.test.ts › music price
  columns …`, schema:check defaults block and range cases, `points_settings_music_prices_check` in `wantConstraints`.
- [x] Music spend/refund rows change the spend balance only — evidence: `points.db.test.ts › music spend and refund
  rows change the spend balance only` (`{ spend: 4, earnedAllTime: 10, earnedThisMonth: 10 }`),
  `ranking.db.test.ts › music rows never change the rank; …`; unit partition tests in `sources.test.ts`.
- [x] schema:check knows the new sources and columns; previous image keeps working — evidence: schema:check green
  with new cases. Migration is additive (superset source check, sign check identical for old sources, trigger refuses
  only music rows, constant-default columns). Every non-test `points_settings` statement names its columns
  (`src/server/points/settings.ts:14`, `settings-write.ts:35,62,67,80`); no `select *` or positional insert.
- [x] (AC6) Ranking query still uses `points_ledger_org_month_member_idx` — evidence: `ranking.db.test.ts › EXPLAIN:
  earned-in-month query uses points_ledger_org_month_member_idx` runs the exported `RANKING_SQL`; index unchanged.

Ming verification after merge (not verified here, carry to the PR):
- On the release with this migration, `schema_migrations` lists `20261211120000_points_music_costs` on the hosted DB
  and Points (balance, history, ranking) still loads for an org with points on.
- Do not release SIM-195 (first writer of music rows) until this migration and image are live and stable.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `sources.ts` pure lib, `copy/points.ts` imports a type from lib, check:layers clean.
R2: one new forward-only expand migration, no applied migration edited, latest by name on top of origin/main.
R6: queries still go through `orgQuery`, no cross-org sums. R7: `not_reversible` 422 comes before any write.
Scope (R4): every changed file is in the plan's file list; no out-of-plan files. R5: new logic has unit and DB tests.
Remaining `'purchase'` hits in `src/`/`scripts/` are the source itself (`unlock.ts`), the lists and schema-check
literals, as the plan predicted.

### Blockers from review agents
None.

### Nits (do not block)
- `NOT_EARNED_SQL` lives in `src/server/points/balance.ts` and `ranking.ts` imports it from there; a small shared
  server module (or `history.ts` next to its similar literal list) would read more naturally.
- The EXPLAIN test sets `enable_seqscan = off`, so it proves the index is usable with the new predicate, not that the
  planner prefers it at real sizes. Acceptable per the plan.

### Follow-ups (out of scope)
- SIM-197: map the three price columns in `src/lib/points/settings.ts` and remove the "mapped by SIM-197" exclusion
  in `points.db.test.ts` column-map test.
