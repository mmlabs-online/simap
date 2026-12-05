## Attempt 1 — 2026-12-05

Step 0: GAME-022.1 is merged. `PUT /api/wardrobe-items/[id]/sheet` takes only `licence=confirmed`, a raw PNG body, and returns 200 `WardrobeItemDto` or a 4xx with `cells`. This matches the plan's contract; no difference.
Slice 1 only; AC 2 (worn preview) is GAME-023.1.

### Files touched
| File | Required because |
|---|---|
| src/ui/characters/wardrobe-upload.ts (new) | Pure read/verdict/gate/query/error/outcome logic (R5) |
| src/ui/characters/wardrobe-upload.test.ts (new) | Tests for the above |
| src/ui/characters/sheet-decode.ts (new) | Browser decoder for the pixel check |
| src/ui/characters/useItemUpload.ts (new) | Dialog state, object URLs, submit through the page lock |
| src/ui/characters/ItemUploadDialog.tsx (new) | The dialog view (AC 1, 3, 4) |
| src/ui/characters/ItemUploadDialog.test.tsx (new) | View tests |
| src/ui/characters/wardrobe-api.ts, wardrobe-api.test.ts | `createItem`, `replaceSheet` |
| src/ui/mapItems/map-items-api.ts, map-items-api.test.ts | `cells` on failures (GAME-022 D-G) |
| src/ui/characters/ItemList.tsx | Upload item and Replace sheet buttons, cap note, two handlers |
| src/ui/characters/CharactersPage.tsx | Hook wiring, dialog render, noops in `NO_ITEMS` |
| src/ui/characters/CharactersView.test.tsx | Handler noops; button tests |
| src/ui/copy/characters.ts | `upload` block, `row.replace*`, `status.replaced`, intro text |

`CharactersView.tsx` needed no change (type passes through).

### Tests added / changed
- wardrobe-upload.test.ts: readSheetFile (too large, read failed, not PNG, APNG, bad size, decoder reject/null, valid), sheetVerdict (unchecked, missing_frame, background, no_index_colours, bad size), uploadGate (create, replace), createQuery (incl. server validator), uploadErrorMessage, cellList cap, uploadOutcome.
- ItemUploadDialog.test.tsx: create mode, file input, licence gate and hint, role=alert wiring, checking, 1x/2x preview, per-slot fields, replace mode, submitting.
- wardrobe-api.test.ts: createItem, replaceSheet, 422 cells.
- map-items-api.test.ts: cells kept/dropped.
- CharactersView.test.tsx: Upload item (cap, busy), Replace sheet (uploaded rows only, busy).

### Checks (actual output summary)
- format:check: "All matched files use the correct format." (exit 0)
- typecheck: exit 0
- check:layers: "1511 files, no violations"
- test: Test Files 594 passed | 1 skipped; Tests 5982 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Uploaded items are not drawn on maps or in the member picker (GAME-018 plan:351); proposed ticket "Draw uploaded wardrobe items on maps and in the picker".
- `REPLACE_QUERY` from the plan was not added: the API call hardcodes `licence=confirmed`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +900 lines including tests (new files and 8 modified files).

## Attempt 2 (REWORK) — 2026-12-05

### Files touched
- src/ui/characters/ItemUploadDialog.tsx: template link now `text-text-primary` + `font-semibold` + underline (kit link style; Issue 1); `submitDescribedBy={gate.open || submitting ? undefined : hintId}` (Issue 2).
- src/ui/characters/ItemUploadDialog.test.tsx: link class assertion in create mode; new test that the submit button has no `aria-describedby` while submitting.

### Check results
- format:check, typecheck, check:layers ("1511 files, no violations"), test, build: all exit 0.

### Out-of-plan files
None.

### Follow-ups
Nits not done (optional, not trivial or not requested).

### Scope self-check
Two one-line source changes plus tests.
Status: READY
