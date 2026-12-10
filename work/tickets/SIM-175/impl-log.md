## Attempt 1 — 2026-12-10

Ming's answers applied: Q16 (a) keep Admin tier (403 from the wrapper, no route change); Q17 yes (AC2 amended, decision D178).
Migration is `20261211100000_wardrobe_shop.sql` (after SIM-171's `20261211090000_kudos.sql`); schema-check section is 39.

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261211100000_wardrobe_shop.sql | AC1: price column + CHECK, wardrobe_unlocks, index |
| scripts/schema-check.mjs | AC4: "later run applies wardrobe_shop", section 39; section 33 truncate now names wardrobe_unlocks too |
| src/lib/wardrobe/types.ts | DTO price, limits, WardrobeItemPatchValue |
| src/lib/validate/wardrobe.ts | AC2 price validation (shared option patch untouched) |
| src/server/wardrobe/wardrobe.ts, edit.ts | AC2, AC6: read price, update and audit it |
| tests (validate x2, routes, wardrobe-edit.db) | AC2, AC3, AC5, AC6 |
| src/ui/characters/test-wardrobe.ts, wardrobe-upload.ts, characters-state.test.ts, src/ui/portal/test-look.ts, src/lib/character-look/refs.test.ts | `price: null` on DTO literals (type ripple) |
| work/decisions.md, work/tickets/SIM-175/ticket.md, plan.md | Q17: D178 row, AC2 amended, plan Status READY |

### Tests added / changed
- wardrobe.test.ts: price bounds, 422, 400, combined, absent-not-null; character-options.test.ts: colour/hair-style price -> 400
- wardrobe-items-routes.test.ts: admin price set/clear, Manager/User 403, 422/400
- wardrobe-edit.db.test.ts: set, change/clear, same price no-op, name+price, hidden/rename, other org 404, unlock untouched
- schema-check section 39 (13 checks)

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: clean. check:layers: no violations.
- test: 779 files passed, 7972 tests passed (7 skipped).
- test:db: 64 files, 1010 tests passed.
- migrate: local DB has SIM-171's migration applied (unknown locally), so run on a throwaway DB: applied 20261211100000_wardrobe_shop. migrate:smoke ok.
- schema:check: "schema check ok" (all 39 checks pass).

### Out-of-plan files
- scripts/schema-check.mjs section 33: `truncate points_ledger` now fails with 0A000 because wardrobe_unlocks references it; changed to `truncate points_ledger, wardrobe_unlocks` (still hits the append-only trigger). Same file as planned.

### Follow-ups (noticed, not done)
- Any future test or tool truncating points_ledger must also name wardrobe_unlocks.
- D178 may collide with another batch ticket's decision number; renumber on merge.

### Scope self-check
- Could the diff be smaller? No.

## Rebase onto main (after SIM-171)
- Rebased onto origin/main; one conflict in `scripts/schema-check.mjs`: kept SIM-171's section 38 (kudos) and this ticket's section 39 (wardrobe shop), and the section-33 change `truncate points_ledger, wardrobe_unlocks`. SIM-171 added no "later run applies" line, so only this ticket's `wardrobe_shop` line remains. `db/migrations/README.md` merged cleanly (kudos entry first). Re-ran oxfmt on `schema-check.mjs`.
- Local Postgres was down; started with `pg_ctlcluster 16 main start`.
- Results (DATABASE_URL local): `pnpm migrate` applied 20261211100000_wardrobe_shop; `schema:check` ok; `test:db` pass; `format:check`, `typecheck`, `check:layers`, `test` pass.
