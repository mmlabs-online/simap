## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261207090000_org_settings_effects.sql | OQ-127 storage (new column + format check) |
| db/migrations/README.md | migration convention |
| scripts/schema-check.mjs | §28 count 4 -> 5, effects checks, §1 line |
| src/lib/season.ts | EFFECT_KEYS, SEASONS effects, parse/effective helpers |
| src/lib/validate/season.ts | PUT allow-list `{season, effects?}` |
| src/lib/api/error.ts, src/ui/copy/api.ts | `invalid_effect` code and copy |
| src/server/org-settings/org-settings.ts | getOrgSettings, setOrgSettings (replaces setOrgSeason) |
| src/app/api/org/settings/route.ts | GET/PUT `{season, effects}` |
| src/app/api/me/route.ts | `effects` next to `season` |
| tests: season.test.ts, validate/season.test.ts, org/settings/route.test.ts, me/route.test.ts, org-settings.db.test.ts | R5, plan test list |

### Tests added / changed
- All cases in the plan's test table (lib, validator, both routes, DB, schema-check §28).

### Checks (actual output summary)
- format:check: all matched files use the correct format.
- typecheck + check:layers: ok; "1583 files, no violations".
- test: 622 files passed, 1 skipped; 6399 passed, 7 skipped.
- build: exit 0.
- test:db: 45 files, 694 passed.
- migrate:smoke: "migrate smoke ok". schema:check: "schema check ok".
- `pnpm migrate` on the local DB failed: "migration 20261203180000 is older than the newest applied one" (local DB state out of order, unrelated to this ticket; schema:check and test:db run on throwaway DBs and apply the new migration).

### Out-of-plan files
None.

### Deviation from plan
- Migration check drops `array_position(effects, null) is null`: on a 2-D array it raises 0A000 instead of a check violation, and the text regex already refuses NULL elements (printed as unquoted `NULL`, which fails `[a-z]`). Header comment adjusted. All plan §28 refusals (incl. `{NULL}`, `{{snowfall}}`) pass with 23514.

### Follow-ups (noticed, not done)
- SIM-142: client parsing of `effects` (flow.ts, session.ts).

### Scope self-check
- Could the diff be smaller? No.
