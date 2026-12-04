## Attempt 1 — 2026-12-04

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261204200000_wardrobe_items.sql` | Model + seed (High path). Timestamp checked: newest on `origin/feature/change-game-ui` is `20261204180000_character_options`, newest on `origin/main` is `20261204120000_notification_chat_mention`; new one is later than both |
| `src/lib/wardrobe/types.ts`, `src/lib/wardrobe/seed.ts` | Shared DTO, limits, lib mirror of the SQL seed |
| `src/lib/validate/character-options.ts` | Export `validateOptionPatch`, `validateOrderIds` (aliases only) |
| `src/lib/validate/wardrobe.ts` | Boundary validation |
| `src/server/character-options/edit.ts` | Export `inTx`, `Abort`, `refuse`, `sameSet`; safety net calls `wardrobe_items_seed` |
| `src/server/character-options/character-options.ts` | `seedIfMissing`; `listCharacterOptions` calls it (GAME-014 follow-up) |
| `src/server/character-options/pg-error.ts` | `wardrobe_items_name_check` -> 422 |
| `src/server/wardrobe/wardrobe.ts`, `src/server/wardrobe/edit.ts` | Read path, Admin writes + audit |
| `src/app/api/wardrobe-items/route.ts`, `[id]/route.ts`, `order/route.ts` | GET (user), PATCH, PUT (admin) |
| `scripts/schema-check.mjs` | Stage 22 |
| `work/tickets/GAME-018/ticket.md`, `work/tickets/GAME-022/ticket.md` | Handoff notes (A8, A9) |

### Tests added / changed
- `src/lib/wardrobe/seed.test.ts` (2), `src/lib/validate/wardrobe.test.ts` (patch, order)
- `src/server/character-options/pg-error.test.ts` (wardrobe constraint case)
- `src/server/wardrobe/wardrobe.db.test.ts` (seed, old-column insert, pre-migration org, no marker, re-seed, race, scope, constraints)
- `src/server/wardrobe/wardrobe-edit.db.test.ts` (list, rename, hide/show, reorder, isolation, 404 cases)
- `src/server/character-options/character-options-edit.db.test.ts` (GET safety net)
- `src/app/api/wardrobe-items/wardrobe-items-routes.test.ts`

### Checks (actual output summary)
Local throwaway superuser role/database `g17` (dropped afterwards).
- format:check: All matched files use the correct format.
- typecheck: ok. check:layers: 1398 files, no violations.
- test: 5479 passed, 1 failed (`scripts/sprites/contact-sheet.test.ts` CLI test, 5000 ms timeout in this sandbox; untouched by this ticket; passes with `--testTimeout=60000`: 8 passed).
- build: ok; `/api/wardrobe-items`, `/[id]`, `/order` listed.
- migrate: applied `20261204200000_wardrobe_items`. migrate:smoke: ok.
- test:db: 36 files, 549 passed.
- schema:check: schema check ok (stage 22 all pass).
- Manual API as Admin/User with a dev token: not run (no dev token in this environment); AC 2/3 rest on route and DB tests (GAME-014 fallback).

### Out-of-plan files
None.

### Deviations
- `seedIfMissing` and the `inTx` safety net are as planned. `validateWardrobeItemPatch` is a thin wrapper (not an alias) so the wardrobe API has its own name. No new error codes.

### Follow-ups (noticed, not done)
- `scripts/sprites/contact-sheet.test.ts` CLI test is near its 5 s timeout on slow machines.
- Re-check the migration timestamp order at the track merge into `main`.

### Scope self-check
- Could the diff be smaller? No; product code is a near copy of the GAME-014 patterns.
