## Attempt 1 — 2026-12-04

### Files touched
| File | Required because |
|---|---|
| `src/lib/character-options/types.ts` | Shared DTOs and limits (plan) |
| `src/lib/character-options/tones.ts`, `tones.test.ts` | Tone derivation from `rampFor` (A5) |
| `src/lib/validate/character-options.ts`, `.test.ts` | Boundary validation, 400/422 codes (A2) |
| `src/server/character-options/character-options.ts` | GET read module and DTO mapping |
| `src/server/character-options/edit.ts` | Admin writes, org lock, `last_option`, audit |
| `src/server/character-options/pg-error.ts`, `pg-error.test.ts` | DB backstop to domain codes |
| `src/server/character-options/character-options-edit.db.test.ts` | DB tests: org scope, concurrency, audit |
| `src/app/api/character-options/route.ts` | GET (tier user) |
| `src/app/api/character-options/colours/route.ts` | POST (admin) |
| `src/app/api/character-options/colours/[id]/route.ts` | PATCH (admin) |
| `src/app/api/character-options/colours/order/route.ts` | PUT (admin) |
| `src/app/api/character-options/hair-styles/[id]/route.ts` | PATCH (admin) |
| `src/app/api/character-options/hair-styles/order/route.ts` | PUT (admin) |
| `src/app/api/character-options/character-options-routes.test.ts` | Route tests (AC 1-2) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | 5 new error codes and copy |
| `work/tickets/GAME-018/ticket.md` | Carry GAME-013 security follow-up 1 (A8) |

### Tests added / changed
- tones.test.ts (3), validate/character-options.test.ts (5), pg-error.test.ts (1), character-options-routes.test.ts (9),
  character-options-edit.db.test.ts (13, incl. two-connection `last_option` race proved by `pg_stat_activity` lock waits).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: next typegen + tsc, exit 0.
- check:layers: 1366 files, no violations.
- test: Test Files 540 passed | 1 skipped (541); Tests 5377 passed | 7 skipped.
- build: exit 0.
- test:db: local Postgres 16 (`pg_ctlcluster 16 main start`), superuser role `simap_ci` created with a random password passed only
  in DATABASE_URL; `pnpm migrate` applied all migrations; Test Files 34 passed (34); Tests 534 passed (534). Cluster stopped after.
- Manual API run (AC 7): not done; no Admin dev token and no running dev server here. AC 1/2 rest on the route tests and DB tests.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The local role `simap_ci` remains in the host Postgres cluster (cluster stopped).

### Scope self-check
- Could the diff be smaller? No; all files are in the plan.
- Diff size: about +1500 lines including tests (non-test code roughly 560).
