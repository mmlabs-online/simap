## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261217180000_wardrobe_pets_boys.sql | New migration: seed function with 9 pets, per-key backfill, unmarked-org union (newest on main was 20261217170000) |
| db/migrations/README.md | GAME-048 entry |
| src/lib/sprites/wardrobe.ts | PET_IDS gains chibi_boy, coat_boy |
| src/lib/wardrobe/seed.ts | PET_NAMES gains both (Record type), comments |
| src/lib/sprites/wardrobe.test.ts, src/lib/wardrobe/seed.test.ts | Parity expectations for 9 pets |
| scripts/sprites/pets.test.ts, scripts/sprites/pets.mjs | Restored lib-vs-script PET_IDS equality; stale comment |
| scripts/schema-check.mjs | Stage 13, section 46 to 9 pets, 46b filters, new 46c |
| src/server/wardrobe/pets.db.test.ts | Chain-replay harness, GAME-045 tests for 9 rows, 5 GAME-048 tests |
| docs/spec-v1.md | VIS-08 Starter set and OQ-256 |

### Tests added / changed
- pets.db.test.ts: GAME-048 backfill, re-running, Admin-edited coat_boy, unmarked org, R6 backfill; harness replays both pet migrations in order.
- seed.test.ts, wardrobe.test.ts, pets.test.ts updated; schema-check 46/46b/46c/stage 13.

### Checks (actual output summary)
Local throwaway Postgres 16 on 127.0.0.1:54329 (started outside the repo, no shared DB).
- format:check: all files formatted
- typecheck: ok; check:layers: no violations
- test: 10702 passed | 7 skipped
- build: exit 0
- migrate:smoke: migrate smoke ok
- schema:check: schema check ok
- test:db: 95 files, 1588 passed (pets.db.test.ts alone: 21 passed)

### Out-of-plan files
- src/server/character-options/character-options-edit.db.test.ts (:301, :312) and src/server/wardrobe/wardrobe.db.test.ts (:145-166): hard-coded "7 pets" / 14 rows expectations failed with 9 pets; changed to 9 pets / 16 rows.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +250 / -66 lines tracked, plus the new migration.
