## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261210090000_missions.sql | Schema: `missions`, `mission_claims`, 19 named constraints, 4 indexes (expand-only) |
| db/migrations/README.md | Repo convention: one bullet per migration |
| scripts/schema-check.mjs | "1 later run applies missions" and section 35 |
| src/server/points/missions-sql.ts | Org-scoped read helpers and shared SQL fragments for SIM-169 |
| src/server/points/missions.db.test.ts | Constraint, unique key, cross-org FK and helper tests |

### Tests added / changed
- missions.db.test.ts › missions constraints (db) (7), mission_claims constraints (db) (4), cross-org references (db) (1), mission read helpers (db) (6)

### Checks (actual output summary)
- migrate: applied 20261210090000_missions
- schema:check: "schema check ok"; section 35 and "1 later run applies missions" pass
- test:db: Test Files 60 passed (60), Tests 901 passed (901)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 1921 files, no violations
- test: Test Files 757 passed | 1 skipped; Tests 7715 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-169: max-claimants race needs `select ... for update` on the mission row; cancel a removed member's pending claims.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: 5 files, about +900 lines (mostly tests, formatted).

## Rework 1
- missions-sql.ts: listOpenMissions cursor lookup no longer requires `c.status = 'open'` (still org-scoped); `todayParam` narrowed to `$${number}`.
- missions.db.test.ts: added approved-claim takenCount assertion (pending + approved = 2) and a test that paging survives the cursor mission closing.
- schema-check.mjs section 35: two refusal cases now pass commit=false.
- Checks: schema:check ok; test:db 902 passed; format, format:check, typecheck, check:layers, test (7715 passed), build all exit 0.
