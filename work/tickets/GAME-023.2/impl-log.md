## Attempt 1 — 2026-12-06

Precondition checked: `uploadedItemKey`, `parseUploadedItemKey`, `DRAFT_SHEET_ID`, `presentCells`, `sheetFrames`, `Atlas.sources`, exported `loadImage`, `frameSource`, `withSheets`, `sheetLayer`, `previewItemKey`, `lookWithItem(base, item, version)` all exist on the branch.

### Files touched
| File | Required because |
|---|---|
| src/ui/roomlayout/wardrobe-sheet-api.ts (+test) | shared `getSheet(id)` Blob call |
| src/ui/roomlayout/wardrobe-sheets.ts (+test) | React-free store: keyed {id, version}, ≤ 4 in flight, atomic publish, failed stays failed |
| src/ui/roomlayout/useWardrobeSheets.ts | React binding (real URL, loadImage, decodeSheet, dispose on unmount) |
| src/ui/characters/item-sheet-state.ts (+test) | pure `sheetTarget`, `bumpGeneration`, `sheetStatus` |
| src/ui/characters/useItemSheet.ts (+test) | fetch only the selected uploaded item; pure `requestItemSheet` / `readItemSheet` carry the logic so they are testable in the node env |
| src/ui/characters/characters-state.ts (+test) | `canPreviewItem` accepts uploaded rows; `sampleLook` `version` param |
| src/ui/characters/CharacterPreview.tsx (+test) | `sheet` prop: loading / failed, no canvas; `unavailable` no longer wins while a sheet state is shown |
| src/ui/characters/CharactersPage.tsx | generations, `useItemSheet`, merged atlas, no base-look draw while loading / failed |
| src/ui/characters/useItemUpload.ts | `onReplaced(id)` after a saved replace |
| src/ui/copy/characters.ts | `preview.sheetLoading`, `preview.sheetFailed` |

### Tests added / changed
- wardrobe-sheets.test.ts: all 10 plan cases, plus a late result of a replaced version is ignored and revoked.
- wardrobe-sheet-api.test.ts: 4 plan cases. item-sheet-state.test.ts: 3. useItemSheet.test.ts: 4.
- characters-state.test.ts: canPreviewItem case changed; the "uploaded ignored" assertion in the `sampleLook with an item` case removed; new uploaded `sampleLook` case with version 3.
- CharacterPreview.test.tsx: loading, failed, null sheet.
- CharactersView.test.tsx: the "disabled with a note when not previewable" case used an uploaded face row, now previewable; it uses an uploaded headwear row without hairMode (consequence of the plan's canPreviewItem change).

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 1531 files, no violations
- format:check: All matched files use the correct format
- test: Test Files 602 passed | 1 skipped; Tests 6047 passed | 7 skipped
- sprites:contact: exit 0 (1218x23824)
- build: not run

### Out-of-plan files
- src/ui/characters/CharactersView.test.tsx: existing case depended on uploaded rows being not previewable (see above).

### Follow-ups (noticed, not done)
- The store keeps sheets of previously selected items until unmount; GAME-024 can call `drop(id)`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see commit.
