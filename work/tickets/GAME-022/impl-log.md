## Attempt 1 — 2026-12-05

Slice 1 only (create + serve). Replace (`PUT [id]/sheet`, AC 4) is GAME-022.1 and is not implemented. D-A default: licence is an audit row, no migration.

### Files touched
| File | Required because |
|---|---|
| src/server/sprites/decode.ts (new) | Hardened server PNG decoder on node:zlib (plan step 2) |
| src/server/sprites/decode.test.ts (new) | R5, decoder hardening tests |
| src/lib/validate/wardrobe-upload.ts (new) | Strict create-query validator, `isWardrobeTemplateSize` |
| src/lib/validate/wardrobe-upload.test.ts (new) | R5 |
| src/server/wardrobe/sheet.ts (new) | `checkSheetBytes`, `createWardrobeItem`, `getWardrobeSheet`, `discardSheetFile` |
| src/server/wardrobe/sheet.test.ts (new) | R5, call-order unit tests with fake pool and Drive |
| src/server/wardrobe/sheet.db.test.ts (new) | R5, R6 on real Postgres |
| src/app/api/wardrobe-items/route.ts | Added `POST` (admin) |
| src/app/api/wardrobe-items/[id]/sheet/route.ts (new) | `GET` (user) |
| src/app/api/wardrobe-items/wardrobe-sheet-routes.test.ts (new) | R5, R7 route tests |
| src/test/wardrobe-sheet-fixtures.ts (new) | Shared PNG/sheet fixtures |
| src/lib/wardrobe/types.ts | `WARDROBE_LIMITS.sheetBytes = 65536`, perSlot comment |
| src/lib/api/error.ts | 4 new codes, `cells?` on `ApiErrorBody` |
| src/ui/copy/api.ts | Copy for the 4 new codes (D36) |

### Tests added / changed
- decode.test.ts: filters 0-4 round-trip, palette 1/2/4/8 bit + tRNS, types 0/2/4 and tRNS refusal, interlace/16-bit/methods/colour type, bomb, truncated/bad filter/index range/missing PLTE, IHDR size mismatch, garbage input
- wardrobe-upload.test.ts: happy paths, NFC Vietnamese name, constraint mirrors, strict parsing, licence, template size
- sheet.test.ts: `checkSheetBytes` codes and cells; create order, cap pre-check, in-tx cap, audit/commit failure keeps file, insert failure deletes file, Drive failures; get 404/304/502
- sheet.db.test.ts: version 1/sort/org, audit row with licence, cap with hidden filler and concurrent creates, headwear + org isolation, get cross-org/builtin/hidden
- wardrobe-sheet-routes.test.ts: tiers, refusal table with getPool/service never called, licence refusal does not read body, `cells` body, 201, GET headers/304/404/401

### Checks (actual output summary)
- typecheck: exit 0 (`pnpm typecheck`); check:layers: "1505 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Tests 5930 passed | 7 skipped (5937)" (contact-sheet CLI flake did not occur this run)
- test:db (throwaway superuser + DB, dropped afterwards): "Test Files 43 passed (43), Tests 661 passed (661)", run twice
- build: exit 0
- schema:check / migrate:smoke: not run (no migration)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- GAME-022.1: replace `PUT [id]/sheet` (AC 4).
- `image_too_large` and `option_limit` global copy mention 100 KB / colours; GAME-023 overrides for sheets (plan assumption).
- `SheetRefusal.code` is the full `ApiErrorCode`; `inTx` can in theory return `option_name_taken` (colour-only) which cannot occur for items.

### Scope self-check
- Could the diff be smaller? No; everything is listed in the plan.
- Diff size: see `git show --stat` of the GAME-022 commit.
