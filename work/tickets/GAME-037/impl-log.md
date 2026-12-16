## Attempt 1 — 2026-12-16

Precondition (AC 1): M-G7 confirmed by Ming, release v0.4.8 (image tag 0.4.8, workflow green 2026-12-16T15:44Z) with GAME-036.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261216120000_wardrobe_pets.sql` (new) | Widened slot and key checks, `pets_seeded_at`, `wardrobe_pets_seed`, `wardrobe_items_seed` + pets, backfill (DM-1, DM-2, DM-5) |
| `db/migrations/README.md` | Migration entry (R2) |
| `scripts/schema-check.mjs` | Stage 7, section 46, section 26 counts clothing only |
| `src/lib/sprites/wardrobe.ts`, `src/lib/wardrobe/types.ts`, `src/lib/wardrobe/seed.ts` | `pet` slot, `UploadSlot`, `UPLOAD_SLOTS`, `isUploadSlot`, `SEED_PET_ITEMS`; `ItemSlot` removed |
| `src/lib/validate/wardrobe-upload.ts`, `src/lib/sprites/wardrobe-template.ts`, `wardrobe-sheet-frames.ts`, `src/lib/validate/wardrobe-sheet.ts`, `src/lib/sprites/worn-sheets.ts` | Upload paths take `UploadSlot`; pet refused 422 |
| `src/server/wardrobe/sheet.ts` | `UploadSlot` and `isUploadSlot` narrowing in replace |
| `src/server/character-options/character-options.ts` | `seedIfMissing` also checks `pets_seeded_at` |
| `src/ui/characters/ItemList.tsx`, `characters-state.ts`, `item-sheet-state.ts`, `useItemUpload.ts`, `wardrobe-upload.ts`, `src/ui/copy/characters.ts`, `test-wardrobe.ts` | Pet group, no Upload button, no preview (DM-3), types |
| `src/ui/roomlayout/wardrobe-sheets.ts`, `frame-source.ts`, `src/ui/portal/pixel-look-api.ts`, `pixel-look-state.ts`, `test-look.ts` | Type split; `loadItems` requires `UPLOAD_SLOTS` only (rollout safety) |
| tests (see below) | R5 |

### Tests added / changed
- `seed.test.ts` › SEED_PET_ITEMS parity and DB checks; key regex widened
- `wardrobe-upload.test.ts` (validate) › refuses slot pet 422 invalid_option
- `wardrobe-sheet-routes.test.ts` › `slot=pet` row
- `wardrobe.test.ts` › unknown slot is now `hat`; a pet row lands in `items.pet`
- `characters-state.test.ts` › canPreviewItem false for pet, lookWithItem(pet) = base
- `CharactersView.test.tsx` › Pet group test; h3 and empty-note counts updated
- `pixel-look-api.test.ts` › loadItems accepts a body without pet
- `pets.db.test.ts` (new) › 12 tests: seed, previous-image insert, backfill, idempotence, marker reset, function order, race, seedIfMissing, Admin edits, R6, unlock, replace 422
- `wardrobe.db.test.ts`, `character-options-edit.db.test.ts` › counts split clothing/pets; constraints add pet, `cat_orange`, `_x`, `a__b`, `a_`, `a.b`
- `refs.test.ts`, `sheet.db.test.ts`, `wardrobe-sheet.test.ts`, `wardrobe-sheet-fixtures.ts`, `wardrobe-upload.test.ts` (ui) › type fixes only

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0. check:layers: 2464 files, no violations.
- test: exit 0 (970+ files, 0 failed). build: exit 0.
- migrate (local DB): applied 20261216120000_wardrobe_pets. migrate:smoke: migrate smoke ok. schema:check: schema check ok (sections 26 and 46 pass).
- test:db: exit 0 (all files).

### Out-of-plan files
- `src/ui/portal/pixel-look-state.ts`: `pickerSheetRefs` rows now include `pet` in type; added `isUploadSlot` guard (typecheck).
- `src/ui/portal/test-look.ts`, `src/lib/character-look/refs.test.ts`, `src/ui/characters/wardrobe-upload.ts` (`UploadItem` type, `replaceForm` cast with comment): typecheck fallout, retyped as the plan allows.

### Follow-ups (noticed, not done)
- Release note: pets exist but cannot be equipped until GAME-039 (DM-4).

### Scope self-check
- Could the diff be smaller? No.
