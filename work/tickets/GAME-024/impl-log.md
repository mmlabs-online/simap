## Attempt 1 — 2026-12-06

### Differences from the plan's Assumptions (verified before building)
- 023.1 and 023.2 names exist as planned: `uploadedItemKey`/`parseUploadedItemKey`, `sheetFrames`, `Atlas.sources`, `frameSource`, `withSheets`, `sheetLayer`, `createWardrobeSheetApi`.
- 023.2 has no `createWardrobeSheets`-binding named differently, but the shapes differ in two places: `useWardrobeSheets()` returns `{ store, version }` (store is null until mounted; `version` is the change counter), and `get(id, version)` returns `ReadySheet | "loading" | "failed" | null` where `ReadySheet = { image, present }` (type exported from `wardrobe-sheets.ts`). `useWornSheets` and `wornLayers` use these. `want(entries)` drops other versions of the same id, as planned.
- `character.ts` cannot import `parseUploadedItemKey`: plain Node (contact-sheet.mjs) cannot resolve the extensionless `./wardrobe` import. `withLoadedItems` inlines the uploaded-key regex (same approach `wardrobe.ts` took for the UUID check); a test checks it agrees with `parseUploadedItemKey`. `character.ts` keeps type-only imports. `sprites:contact` runs.
- `withLoadedItems` probes `avatar.top.<k>.stand.{s,e,n,w}` for top and pants, and `avatar.face|headwear.<k>.{s,e,n,w}` (any one is enough), as planned.
- Extra file: `src/ui/characters/wardrobe-upload.ts` `draftPreview` builds a `WardrobeItemDto`; it gets `imageVersion: null` (typecheck). Its draft key still comes from `previewItemKey(item, version)`.

### Files touched
| File | Required because |
|---|---|
| `src/server/character-options/look-options.ts` | G-A: select `image_version`, map `imageVersion` (null for builtin). Still `orgQuery` with `org_id = $1`. |
| `src/server/wardrobe/wardrobe.ts` | G-A: `ItemRow.image_version`, `ITEM_COLS`, `itemToDto`. |
| `src/server/wardrobe/sheet.ts` | `returning ${ITEM_COLS}` (no duplicate column), row type `ItemRow`. |
| `src/lib/wardrobe/types.ts`, `src/lib/character-look/types.ts` | `imageVersion: number \| null`. |
| `src/lib/character-look/resolve.ts` | `keyOf` in `fromRefs` for top, outfit, face, headwear. |
| `src/lib/sprites/character.ts` | `withLoadedItems`, called first in `resolveCharacter` (G-D). |
| `src/lib/sprites/worn-sheets.ts` (new) | `WornRef`, `uploadedRefsOf`, `refsKey`. |
| `src/ui/roomlayout/worn-sheets.ts` (new) | `wornLayers`. |
| `src/ui/roomlayout/useWornSheets.ts` (new) | Hook: wants refs, merges ready sheets. |
| `src/ui/roomlayout/RoomMap.tsx` | All maps use the merged atlas. |
| `src/ui/checkin/CheckinPage.tsx` | Chat, Who's here, welcome card and composer use the merged atlas. |
| `src/ui/portal/pixel-look-state.ts`, `usePixelLook.ts` | `offered()` accepts uploaded rows; `pickerSheetRefs`; picker atlas merged. |
| `src/lib/character-look/test-options.ts`, `src/ui/portal/test-look.ts`, `src/ui/characters/test-wardrobe.ts` | Fixtures: `imageVersion`. |
| `src/ui/characters/wardrobe-upload.ts` | `imageVersion: null` on the draft DTO (typecheck). |

### Tests added / changed
- `src/lib/character-look/resolve.test.ts › uploaded items (GAME-024)` (top tint, outfit top+pants, face+headwear and wire parse, imageVersion null).
- `src/lib/sprites/character.test.ts › withLoadedItems (GAME-024)` (unloaded dropped, loaded resolves with w from e flipped, builtin untouched and still missing, key agreement).
- `src/lib/sprites/worn-sheets.test.ts`, `src/ui/roomlayout/worn-sheets.test.ts` (new).
- `src/ui/portal/pixel-look-preview.test.ts › uploaded head items` (unloaded gives base head; loaded headwear key drawn).
- `src/ui/portal/pixel-look-state.test.ts` (replaced the "without builtinKey" case; `pickerSheetRefs`; `pickerLookWith` with an uploaded id).
- `src/server/character-options/look-options.db.test.ts` (new), `src/server/wardrobe/wardrobe.db.test.ts › listWardrobeItems imageVersion`.
- Fixture fixes only: `refs.test.ts`, `characters-state.test.ts`, `wardrobe-edit.db.test.ts` (`imageVersion: null`), `sheet.test.ts` (mock row `image_version: 1`), `PixelLookPicker.test.tsx` ("without art" row gets `imageVersion: null`).
- `RoomMap.test.tsx` and `RoomMapSection.test.tsx` mock `./useWornSheets` (it needs the `ApiFetchProvider`, which these render tests do not mount).

### Checks (actual output summary)
- typecheck: exit 0.
- check:layers: "1544 files, no violations".
- test: "Test Files 607 passed | 1 skipped (608); Tests 6093 passed | 7 skipped (6100)".
- format:check: "All matched files use the correct format."
- sprites:contact: ran, "1218x23824 -> .cache/sprites/contact.png".
- test:db (host Postgres 16 via `pg_ctlcluster 16 main start`, throwaway role and database, dropped afterwards): "Test Files 44 passed (44); Tests 678 passed (678)", including the two new DB tests.
- build: not run (not requested in the task; typecheck is green).

### Out-of-plan files
- `src/ui/characters/wardrobe-upload.ts` (typecheck), `src/ui/portal/PixelLookPicker.test.tsx`, `src/ui/characters/characters-state.test.ts`, `src/ui/roomlayout/RoomMap.test.tsx`, `src/ui/roomlayout/RoomMapSection.test.tsx`, `src/server/wardrobe/sheet.test.ts`: fixture or mock fixes forced by the type change and the new hook.

### Follow-ups (noticed, not done)
- The @-mention list draws uploaded sheets only if the same sheet is already loaded on the page (G-B).
- `RoomMap` and `CheckinPage` each own a store, so a sheet can be requested twice on the check-in page (second is a 304).
- GAME-023.2's admin client could use the server `imageVersion` now.

### Scope self-check
- Could the diff be smaller? No; each file is in the plan or forced by typecheck.
- Diff size: see `git diff --shortstat` of the commit.
