# Implementation log — GAME-045

## Attempt 1

### Files touched
- `db/migrations/20261217140000_wardrobe_pets_more.sql` (new): sorts after `20261217120000_lobby_expand.sql` (checked). Required because: scope, AC 2, 3, 5.
- `db/migrations/README.md`: entry before Lobby expand. Required because: R2.
- `src/lib/sprites/wardrobe.ts`, `src/lib/wardrobe/seed.ts`: `PET_IDS` and `PET_NAMES` gain the 3 pets. Required because: seed parity.
- `src/lib/sprites/wardrobe.test.ts`, `src/lib/wardrobe/seed.test.ts`, `scripts/sprites/pets.test.ts` (equality restored), `scripts/sprites/pets.mjs` (comment).
- `scripts/schema-check.mjs`: stage 10, section 46 to 7 pets, new 46b.
- `src/server/wardrobe/pets.db.test.ts`: 4 to 7, backfill, re-run, Admin-edit and R6 cases.
- `docs/spec-v1.md`: VIS-08 Starter set and OQ-256.

### Tests added
pets.db.test.ts: backfill, re-running the migration file, Admin-edited snake, R6 backfill. schema-check stage 10 and 46b (5 checks).

### Check results
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` (2496 files, no violations): green.
- `pnpm test`: 987 files passed, 10387 tests passed, 7 skipped.
- `pnpm build`: exit 0. `pnpm migrate:smoke`: migrate smoke ok.
- `pnpm schema:check` (throwaway DB from empty): schema check ok; 46b all pass.
- `pnpm test:db` (full): 89 files, 1450 tests passed.

### Out-of-plan files
- `src/server/wardrobe/wardrobe.db.test.ts` and `src/server/character-options/character-options-edit.db.test.ts`: hard-coded counts (11 items, 4 pets) failed in test:db; updated to 14 and 7. Test-only.

### Follow-ups
- Local Postgres was down at start; I started cluster 16/main with `pg_ctlcluster`.

### Scope self-check
Only plan files plus the two test-only count fixes above. `wardrobe_items_seed`, `seedIfMissing`, routes and UI untouched.
