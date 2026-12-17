# Implementation log — SIM-247.1

## Attempt 1
### Files touched
- `db/migrations/20261217200000_lottery_interval_contract.sql` (new): the plan's SQL, as written. Required: scope bullet 1.
- `db/migrations/README.md`: entry appended. Required: scope bullet 3.
- `src/lib/lottery/settings.ts`, `src/lib/lottery/settings.test.ts`: select `draw_interval_minutes as interval_minutes`, no coalesce.
- `src/server/lottery/settle.ts`, `src/server/lottery/state.ts`: same, direct read.
- `scripts/schema-check.mjs`: stage 14, check-1 line, sections 45 and 48.
- `src/server/lottery/schema.db.test.ts`: tests rewritten/deleted/added per plan. Constraint-less refusal form: `expectRefused(p, "23502")` (constraint arg optional).
- `src/server/lottery/admin-settings.db.test.ts`: two hours tests deleted, one retitled.
- `src/server/lottery/state.db.test.ts`: retitled.
- `docs/spec-v1.md`: GAM-02 Migration sentence updated.

### Tests added
- schema.db.test.ts: "SIM-247.1 contract: ... gone", "SIM-247.1 contract backfill statement ...".
- settings.test.ts rewritten; schema-check stage 14 + checks 1/45/48.

### Checks
- format:check ok; typecheck ok; check:layers "2567 files, no violations"
- pnpm test: Test Files 1011 passed | 1 skipped; Tests 10812 passed | 7 skipped
- migrate:smoke: "migrate smoke ok"; schema:check: "schema check ok" (incl. "1 later run applies lottery_interval_contract", "1 second run is up to date", all 48 checks)
- pnpm test:db src/server/lottery src/lib/lottery src/server/points: 18 files, 408 tests passed
- Scratch DB: first `pnpm migrate` applied `20261217200000_lottery_interval_contract (2 ms)`; second printed `up to date`. Column is `integer not null default 240`, only `lottery_settings_interval_minutes_check` remains.
- AC3 `rg -n 'draw_interval_hours' src scripts`: settings.test.ts:9,12; schema-check.mjs:577 (stage 12 seed), 628 (stage 14 seed b), 6347 (45 defaults), 7472/7477 (48 gone); schema.db.test.ts:1444,1448 (gone test). Only expected matches.
- `pnpm build` not run locally (CI).

### Out-of-plan files
None.

### Follow-ups
- Missing README entry for SIM-243's expand migration.

### Scope self-check
Only plan files changed; no behaviour change.
