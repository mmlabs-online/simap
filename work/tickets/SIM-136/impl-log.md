## Attempt 1 — 2026-12-06

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261206150000_org_settings.sql` | New table `org_settings` (R2, expand-only, one `create table`) |
| `db/migrations/README.md` | Schema doc bullet with rollback note |
| `scripts/schema-check.mjs` | Stage-1 assertion and section 28 |
| `src/lib/season.ts`, `src/lib/season.test.ts` | Season registry, `parseSeason`, drift guard against the migration |
| `src/lib/validate/season.ts`, `.test.ts` | PUT body validator |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `invalid_season` code and its copy |
| `src/server/org-settings/org-settings.ts`, `.db.test.ts` | `getOrgSeason` / `setOrgSeason` (tx, audit), DB tests |
| `src/app/api/org/settings/route.ts`, `.test.ts` | GET (user) and PUT (admin) |
| `src/app/api/me/route.ts`, `.test.ts` | `season` in the body, best-effort read |
| `src/lib/identity/flow.ts`, `.test.ts` | `me.season` parsed with `parseSeason` |

### Tests added / changed
- All tests listed in plan.md "Tests to write" (season, validate/season, org/settings route, me season field, flow readMeResult season, org-settings.db). Existing `me` and `flow` full-body `toEqual`s gained `season: null`.

### Checks (actual output summary)
- typecheck: exit 0 (`pnpm typecheck`); check:layers: no violations (1554 files)
- format:check: all matched files use the correct format
- test: 6301 passed, 2 failed, 7 skipped. The 2 failures are `scripts/ci-workflows.test.ts` (runs-on expression in release.yml); no workflow file touched by this ticket, so unrelated.
- build: exit 0
- Local Postgres 16 (no docker; started from /usr/lib/postgresql/16): `pnpm migrate:smoke` ok; `pnpm schema:check` ok (section 28 passes); `pnpm test:db` 687 passed on the second run. The first run had 1 failure in `src/server/members/manage.db.test.ts` (device visibility, not this ticket); a rerun was fully green (flaky).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `scripts/ci-workflows.test.ts` fails on release.yml runs-on (pre-existing, unrelated).
- `manage.db.test.ts` device visibility test looks flaky.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +330 product/doc lines and +600 test lines.
