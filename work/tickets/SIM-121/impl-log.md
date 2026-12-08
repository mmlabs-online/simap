## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261208130000_seat_sets_harden.sql` | New: lock_timeout, pre-check, guard function + trigger, `create or replace seat_sets_seed` (AC1-AC4). Renamed from the plan's `20261208120000_seat_sets_harden.sql`: that timestamp is taken by `20261208120000_presence_status.sql` (SIM-089), so it uses `20261208130000`, after every existing migration. |
| `db/migrations/README.md` | New "Seat sets hardening (SIM-121)" bullet with rollback note; names the renamed file. |
| `scripts/schema-check.mjs` | New section 30 before `// extras`. |
| `src/server/seat-sets/seat-sets.db.test.ts` | New `describe("seat sets hardening (db)")`, 6 tests. |

### Tests added / changed
- `seat-sets.db.test.ts` › seat sets hardening (db): delete refused; un-default refused; org move refused; non-default delete/rename and default rename/edit still work; member insert after rename adds no Standard; non-default Standard with no default raises 23505 `seat_sets_org_name_key` (seed and member insert); seed still creates Standard with only non-clashing sets.
- `schema-check.mjs` section 30: trigger exists; delete/un-default/org-move refused; previous-image edit and non-default delete succeed; renamed-default member insert adds no set; name-clash seed raises 23505; previous-image member insert succeeds.

### Checks (actual output summary)
- format:check: exit 0, all matched files use the correct format
- typecheck: exit 0 (next typegen + tsc)
- check:layers: exit 0, 1687 files, no violations
- test: exit 0
- build: exit 0
- NOT RUN (no Postgres/Docker in this sandbox): `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke`, and the one-off pre-check scripted check from the plan. The new SQL, DB tests and schema-check section are therefore unexecuted; CI runs `test:db`. Run `pnpm schema:check` and `pnpm migrate:smoke` locally before merge.

### Out-of-plan files
None (only the migration file name differs from the plan).

### Follow-ups (noticed, not done)
- Ming: before release confirm the pre-check query (plan Q3) returns no rows in the shared DB.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+330 / -0 lines
