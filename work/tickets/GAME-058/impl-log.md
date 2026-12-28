# Implementation log — GAME-058

## Files
- `db/migrations/20261228100000_wardrobe_tet_clothing.sql` (new): the SQL of the plan, unchanged. `db/migrations/README.md`: entry and rollback note.
- `src/lib/sprites/wardrobe.ts`: five `BUNDLED_ITEMS`, optional `price`. `src/lib/wardrobe/seed.ts`: `price` on the seed rows.
- `scripts/sprites/wardrobe.test.ts`: the GAME-057 exception (`TET_ITEMS`) is gone; the items come from `BUNDLED_ITEMS`.
- `scripts/schema-check.mjs`: stage 18 (orgs seeded before the migration), section 26b, clothing counts 7 to 12.
- DB tests: `wardrobe.db.test.ts` (backfill, edited item, unmarked org, R6), and counts in `pets`, `wardrobe-edit` and `character-options-edit`.

## Deviations
None.

## Checks (throwaway Postgres 16)
- `format:check`, `typecheck`, `check:layers`, `build`: pass.
- `pnpm test`: 11781 passed, 7 skipped. `pnpm test:db`: 1830 passed.
- `migrate:smoke`, `schema:check`: pass.
