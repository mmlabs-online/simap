Status: READY

# Plan — GAME-023.2: Wardrobe upload: preview uploaded items in the Items list

## Scope summary
Ticket Goal: "Uploaded items preview from the Admin Items list, with their own sheet."

Ticket scope (quoted):
- `wardrobe-sheet-api.ts`: shared (not admin-scoped) `getSheet(id)` → Blob.
- `wardrobe-sheets.ts`: React-free store on the `catalog-images.ts` pattern, keyed by `{id, version}`, one request per key, ≤ 4 in flight, atomic publish of `{image, present}`, size mismatch = failure, failed stays failed until dropped / new version.
- `useItemSheet`: fetch only the selected uploaded item; client generation bumped on replace (no server change).
- `canPreviewItem` accepts uploaded rows; `CharacterPreview` shows loading / failed states, never the base look; draw with `withSheets(atlas, [sheetLayer(…)])`.
- Out of scope: maps, heads, member picker (GAME-024); server changes.

Design source: GAME-023.1 plan (`git show ticket/GAME-023.1:work/tickets/GAME-023.1/plan.md`) → *Split proposal*, slice 2 (AC 2, U-G), and its *Specialist input used* ("Deferred to slice 2"). Consult: GAME-023.1 consult-frontend-developer findings 2, 8, 9; GAME-024 consult R-2, R-4, R-6. Spec VIS-07 (docs/spec-v1.md:1476-1493).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Uploaded items preview from the Items list. | `characters-state.test.ts › canPreviewItem accepts uploaded rows`, `› sampleLook with an uploaded row and a generation puts the uploaded key on the right layer`; `CharacterPreview.test.tsx › sheet null draws as before with a merged atlas`; `useItemSheet.test.ts › requests only the selected uploaded item`. Locally (`pnpm dev`): select an uploaded row, the preview shows the item. |
| 2 | Loading and failed sheets show a busy / failed state, never the base look. | `CharacterPreview.test.tsx › sheet "loading" shows aria-busy and no canvas`, `› sheet "failed" shows the failed caption and no canvas`; `item-sheet-state.test.ts › status by store state`. |
| 3 | Builtin preview behaviour is unchanged. | Existing `characters-state.test.ts` builtin cases, parity test and `CharacterPreview.test.tsx` stay green (the only edit is the line 354 uploaded case); new `useItemSheet.test.ts › a builtin item requests nothing`. |
| 4 | Store rules from the ticket test plan. | `wardrobe-sheets.test.ts` cases below. |

## Ming verification after merge
- On the deployed app: upload a real sheet, select it in the Items list and see the preview; replace the sheet and see the preview change without a page reload.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/wardrobe-sheet-api.ts` (new) | `createWardrobeSheetApi(fetcher).getSheet(id)`: GET `/api/wardrobe-items/<encodeURIComponent(id)>/sheet`, via `apiCall` (`src/ui/mapItems/map-items-api.ts:38`), returns `{ok:true,value:Blob}` or `{ok:false,code}`, never throws; only `image/png` blobs are accepted (as `device-types-api.getImage`). Shared, not admin-scoped. | Scope bullet 1; GAME-024 R-2. GET route exists (`src/app/api/wardrobe-items/[id]/sheet/route.ts:23`), so no server change. | no |
| `src/ui/roomlayout/wardrobe-sheet-api.test.ts` (new) | API cases. | R5. | no |
| `src/ui/roomlayout/wardrobe-sheets.ts` (new) | React-free store `createWardrobeSheets({ load, create, revoke, loadImage, decodePixels, onChange })` on the `catalog-images.ts` pattern. `want(entries: {id, version, slot}[])`, `get(id, version)` → `{image, present} \| "loading" \| "failed" \| null`, `drop(id)`, `dispose()`. | Scope bullet 2. | no |
| `src/ui/roomlayout/wardrobe-sheets.test.ts` (new) | Store cases (injected fakes, node env). | R5. | no |
| `src/ui/roomlayout/useWardrobeSheets.ts` (new) | Thin React binding like `useCatalogImages.ts`: `useApiFetch`, `createWardrobeSheetApi`, real `create/revoke` (`URL.*`), `loadImage` (the 023.1 export of `loadAtlas.ts` with `{ createImage: () => new Image(), signal }`), `decodePixels` (`decodeSheet` from `src/ui/characters/sheet-decode.ts:7` on the blob bytes), `onChange` counter, dispose on unmount. | Keeps DOM out of the store; GAME-024 reuses it. | no |
| `src/ui/characters/item-sheet-state.ts` (new) | Pure: `sheetTarget(item, generations)` → `{id, version, slot} \| null` (null for builtin or a headwear row without hairMode), `bumpGeneration(map, id)`, `sheetStatus(entry)` → `"loading" \| "failed" \| "ready" \| null`. | Pure logic first. | no |
| `src/ui/characters/item-sheet-state.test.ts` (new) | Cases. | R5. | no |
| `src/ui/characters/useItemSheet.ts` (new) | `useItemSheet(item, generations)`: calls `want` only for the selected uploaded item; returns `{ status, layer }` where `layer = sheetLayer(atlas.manifest, {slot, key: uploadedItemKey(id, version)}, present, image)` once ready. | Scope bullet 3 (fetch on selection, consult finding 8). | no |
| `src/ui/characters/useItemSheet.test.ts` (new) | Cases on a fake store. | R5. | no |
| `src/ui/characters/characters-state.ts` | `canPreviewItem` (line 244): drop the `builtinKey !== null` condition; headwear still needs `hairMode`. `sampleLook` (line 175): new optional last parameter `version = 0` passed to `lookWithItem(look, item, version)` (023.1 already gives `lookWithItem` the `version` parameter and `previewItemKey`). | Scope bullet 4. | no |
| `src/ui/characters/characters-state.test.ts` | Change the case at line 354 (null `builtinKey` now true); add uploaded `sampleLook` cases. Builtin cases and the parity test unchanged. | R5, AC 3. | no |
| `src/ui/characters/CharacterPreview.tsx` | New optional prop `sheet?: "loading" \| "failed" \| null`. `loading`: stage keeps its size with `aria-busy` and the loading caption, no canvas. `failed`: failed caption, no canvas. `null`/absent: today's render. `atlas` is the merged atlas passed by the page. | Scope bullet 4; AC 2. | no |
| `src/ui/characters/CharacterPreview.test.tsx` | Add state cases. | R5. | no |
| `src/ui/characters/CharactersPage.tsx` | Hold `generations` (`Map<id, number>`, default 0). `useItemSheet(pickedItem, generations)`; `merged = layer ? withSheets(atlas, [layer]) : atlas`; `drawn` (lines 149-152) from `merged` only when the sheet is `ready` or the item is builtin / none; pass `sheet={status}` and `atlas={merged}` to `CharacterPreview` (line 444). `sampleLook(..., pickedItem, generation)` (line 147). Pass `onReplaced` to `useItemUpload`. | Wiring. | no |
| `src/ui/characters/useItemUpload.ts` | New optional `onReplaced(id)` callback, called at line 103 when `form.mode === "replace"` and the outcome is `saved`, before `reloadItems`. | Scope bullet 3: generation bumped on replace. | no |
| `src/ui/copy/characters.ts` | `preview.sheetLoading` ("Loading the item sheet…"), `preview.sheetFailed` ("The sheet could not be loaded, so the item cannot be previewed. Reload the page to try again."). | D36. | no |
| `src/ui/characters/ItemList.tsx` | No expected edit: the "No preview for this item yet." caption follows `canPreviewItem` (line 57), so it disappears for uploaded rows. Record if touched. | R4. | no |

No file matches a High path.

## Data model / migration
None.

## API contract
None. Uses the existing `GET /api/wardrobe-items/:id/sheet` unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wardrobe-sheets.test.ts › one request per {id, version}: repeated and concurrent want share one load` | dedupe |
| `› at most 4 loads in flight; the queue drains as they settle` | concurrency |
| `› get(id, otherVersion) is null until that version is ready` | version gate |
| `› a new version loads again and the old object URL is revoked` | replace |
| `› load, loadImage or decodePixels failure gives "failed"; a blob that is not a decodable PNG gives "failed"` | failure |
| `› a failed key stays failed on later want calls; drop(id) or a new version clears it` | failed stays failed |
| `› decoded size different from wardrobeTemplate(slot) is a failure` | size mismatch |
| `› image and present publish together: get is "loading" until both are set; one onChange per key` | atomic publish |
| `› present equals presentCells(slot, pixels)` | present cells |
| `› dispose revokes URLs and ignores late results` | cleanup |
| `wardrobe-sheet-api.test.ts › getSheet GETs the encoded id and returns the Blob`, `› non-PNG body → internal`, `› 404 keeps its code`, `› never throws` | API |
| `item-sheet-state.test.ts › sheetTarget: builtin, headwear without hairMode and null → null; uploaded → {id, version: generation, slot}`, `› bumpGeneration does not mutate`, `› sheetStatus` | pure state |
| `characters-state.test.ts › canPreviewItem accepts uploaded rows; uploaded headwear without hairMode is false; builtin results unchanged` | AC 1, 3 |
| `characters-state.test.ts › sampleLook with an uploaded item and version 3 carries u-<id>-3 on top, outfit (top and pants), face, headwear` | AC 1 |
| `useItemSheet.test.ts › requests only the selected uploaded item`, `› builtin or none requests nothing`, `› a bumped generation requests the new version`, `› layer only when ready` | AC 1, 3 |
| `CharacterPreview.test.tsx › loading`, `› failed`, `› null sheet is unchanged` | AC 2, 3 |

## Approach
1. Precondition: GAME-023.1 is merged. Confirm these exist in `main` (names as in its plan): `uploadedItemKey`, `parseUploadedItemKey`, `DRAFT_SHEET_ID` (`src/lib/sprites/wardrobe.ts`); `presentCells`, `sheetFrames` (`src/lib/sprites/wardrobe-sheet-frames.ts`); `Atlas.sources` and the exported `loadImage` (`loadAtlas.ts`); `frameSource`, `withSheets`, `sheetLayer` (`src/ui/roomlayout/frame-source.ts`); `previewItemKey` and `lookWithItem(base, item, version = 0)` (`characters-state.ts`). If one is missing, stop and report.
2. Add `item-sheet-state.ts` and tests (pure).
3. Add `wardrobe-sheet-api.ts` with tests.
4. Add the store on the `catalog-images.ts` pattern with injected `load`, `create`, `revoke`, `loadImage`, `decodePixels`. Per key: load blob → decode pixels → check width and height against `wardrobeTemplate(slot)` → create URL and `loadImage` → publish `{image, present: presentCells(slot, pixels)}` in one write and one `onChange` (never frames without image, consult finding 3). Any step failing gives `failed`, kept until `drop(id)` or a new version. Revoke URLs on drop and dispose. Keys are `${id}@${version}`.
5. Add `useWardrobeSheets` (binding) and `useItemSheet` (only the selected uploaded item).
6. Extend `canPreviewItem` and `sampleLook`; add the `sheet` prop to `CharacterPreview`. When the status is `loading` or `failed` the page never builds a base-look `drawn`, so the base look cannot show (consult finding 2).
7. Wire `CharactersPage` and `useItemUpload.onReplaced`. The generation bump drops the old entry and requests the new version, which also guards a replace race (older fetch finishing last is ignored by the version gate).
8. Rules: R1 (all new files under `src/ui/**`, ui → ui and lib via `@/`; `pnpm check:layers`), R3, R4, R5, no hex, copy only in `src/ui/copy/characters.ts`. Checks: `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`.

## Specialist input used
- GAME-023.1 consult-frontend-developer: finding 2 (no base look while loading or failed): adopted. Finding 8 (fetch only the selected row; no fetch-dependent `canPreviewItem`): adopted; `canPreviewItem` stays a pure sync function and sheet state is tracked in the page. Finding 9 (bearer `apiFetch` and Blob, revoke on drop and unmount, error state for fetch failure and 404, guard against replace races by id and generation): adopted. Open question 4 (list error caption): default is an inline caption in the preview panel (`preview.sheetFailed`), as proposed in the 023.1 plan.
- GAME-024 consult: R-2 (store location, `{id, version}`, ≤ 4 concurrent, shared `getSheet`): adopted. R-3 (`frameSource`): used via 023.1. R-4 failed-stays-failed: adopted; `withLoadedItems` base-look fallback: not used (this ticket must not show the base look). R-6: one request per selected item. R-1 (server version in the key): not here (no server change); the store takes any numeric version, so GAME-024 can pass the server `imageVersion`.

## Assumptions
- GAME-023.1 is merged first (batch 2026-12-06-1, `--auto-merge`) and provides the helpers listed in Approach step 1 with the signatures in its plan (`sheetFrames(slot, keyPrefix, base, present)`, `presentCells(slot, pixels)`, `frameSource(atlas, key)`, `withSheets(base, layers)`, `sheetLayer(base, {slot, key}, present, image)`).
- `PreviewCanvas` keeps its code and receives the merged atlas (023.1 W-E): no overlay prop.
- The version is a client generation (`WardrobeItemDto` has no `imageVersion`; GAME-024 adds it). A replace by another admin is seen after a page reload. Replaced-by-this-tab bumps the generation.
- The store takes `slot` per entry (needed for size check and `presentCells`) but is otherwise generic and not admin-scoped; GAME-024 imports `wardrobe-sheets.ts`, `useWardrobeSheets.ts` and `wardrobe-sheet-api.ts` unchanged.
- Hotspots: `characters-state.ts`, `characters-state.test.ts`, `CharacterPreview.tsx`, `CharactersPage.tsx` and `src/ui/copy/characters.ts` are edited by GAME-023.1 (merged first, so this builds on it, no rebase conflict expected). GAME-024 (PLANNING) edits `src/ui/roomlayout/*` and lib files, and depends on this ticket per the 023.1 proposal.
- Tests run in the Vitest node environment: fakes for the store; views via `renderToStaticMarkup`; hooks tested through the pure state module and a fake store, as elsewhere in this repo.
- Open question defaults: (a) no retry button on failure; reload the page to retry (matches "failed stays failed until dropped / new version"); (b) while loading, the stage keeps its size (`aria-busy`) to avoid layout shift; (c) outfit pants take no pants colour (023.1 W-F; GAME-024 open question 3).

## Blocking questions
None.

## Split proposal
None. Rough size: about 260 source lines and 200 test lines, matching the 023.1 estimate for slice 2.
