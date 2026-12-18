## Attempt 1 — 2026-12-18

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261218120000_wardrobe_pets_snake_white.sql` (new, High) | Plan: seed function body + per-key backfill + union. Newest existing was `20261218090000`. |
| `db/migrations/README.md` | Plan: entry after GAME-048 (cites D230). |
| `src/lib/sprites/wardrobe.ts`, `wardrobe.test.ts` | `PET_IDS` gains `snake_white`. |
| `src/lib/wardrobe/seed.ts`, `seed.test.ts` | `PET_NAMES` + parity test (10 names, sort 0..9). |
| `scripts/sprites/pets.test.ts`, `pets.mjs` | Restore script-vs-lib equality; comment. |
| `scripts/schema-check.mjs` | Stage 15, section 46 to 10 pets, 46b/46c filters, new 46d. |
| `src/server/wardrobe/pets.db.test.ts` | Harness entry, order tie-breaker, count fixes, 5 GAME-051 cases. |
| `src/server/character-options/character-options-edit.db.test.ts`, `src/server/wardrobe/wardrobe.db.test.ts` | Hard-coded 9 pets / 16 items → 10 / 17. |
| `docs/spec-v1.md` | VIS-08 Starter set and OQ-256. |
| `work/decisions.md`, `work/ming-todo.md` | Orchestrator-requested: D230, M-G51. |

### Deviation
D229 was already taken (Tết, SIM-254), so the White snake decision is **D230**; every citation (migration, README, spec, comments, tests) uses D230.

### Tests added / changed
- `pets.db.test.ts › GAME-051 backfill`, `re-running`, `Admin-edited snake_white`, `unmarked org`, `R6 backfill`; GAME-045/048 pre-state lengths now `N - keys.length`.
- schema-check stage 15 and 46d (5 checks) plus "1 later run applies wardrobe_pets_snake_white".

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok. check:layers: 2579 files, no violations.
- migrate:smoke: migrate smoke ok. schema:check: schema check ok (46d all pass).
- test:db: 95 files passed, 1631 tests passed (local Postgres only).
- build: ok.
- test (full): see final report.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Generic per-key pet backfill helper (third copy of the pattern, DM-8).

### Scope self-check
- Could the diff be smaller? No; tests and schema-check stages follow the plan.
