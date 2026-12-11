# Implementation log — SIM-145

## Attempt 1

### Files touched
- `db/migrations/20261209120000_points_ledger.sql` (new): the plan DDL. Required because AC1, AC2, AC4. One deviation: the BEFORE INSERT trigger takes the reversal branch only when `new.reverses is not null`. Without it, a reversal with no `reverses` raised 23503 from the trigger instead of 23514 `points_ledger_reversal_check` (AC2).
- `src/lib/points/sources.ts`, `settings.ts`, `month.ts` (new): shared vocabulary, defaults and bounds, UTC+7 month. Required because AC2-AC4.
- `src/lib/points/sources.test.ts`, `settings.test.ts`, `month.test.ts` (new): unit tests. Required because AC5, R5.
- `src/server/points/settings.ts`, `balance.ts` (new): `readPointsSettings`, `readMemberBalance`, both through `orgQuery`. Required because AC3, AC4.
- `src/server/points/points.db.test.ts` (new): DB tests. Required because AC2-AC5.
- `scripts/schema-check.mjs`: step-1 "later run applies points_ledger" and section 33. Required because AC1, AC2.
- `db/migrations/README.md`: Schema bullet with rollback note. Required because R2 house rule.
- `docs/spec-v1.md`: §4 PointsLedger row only (D168 key, ref, earn month). Required because spec drift.

### Tests added
As listed in the plan (lib unit tests, `points.db.test.ts`, schema-check section 33).
Plan deviation in the tests: a reversal of a purchase, or of a reversal, is refused by the trigger with `points_ledger_reversal_rule` (the trigger runs before the CHECKs), not by the sign check. Tests assert `points_ledger_reversal_rule` for both.

### Check results (DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap)
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: check-layers: 1848 files, no violations.
- `pnpm test`: Test Files 734 passed | 1 skipped (735); Tests 7532 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm migrate`: applied 20261209120000_points_ledger.
- `pnpm schema:check`: schema check ok.
- `pnpm test:db`: Test Files 53 passed (53); Tests 819 passed (819).

### Out-of-plan files
- `db/migrator.test.ts`: the "no forbidden statements" check matched `\bgrant\b` on the quoted ledger source `'grant'`. Changed the regex to `\bgrant\s` (the SQL statement) with a comment. Without it `pnpm test` fails.

### Follow-ups
- SIM-146 should add the partial index `(org_id, actor, earn_month) where source in ('grant','mission')` with its query.
- `seed:dev` writes no ledger rows; any future seed must use `on conflict do nothing`.

### Scope self-check
Only plan files plus `db/migrator.test.ts` (above). No commit made.
