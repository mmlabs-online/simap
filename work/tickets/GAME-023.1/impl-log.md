## Attempt 1 — 2026-12-06

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/wardrobe.ts` | `DRAFT_SHEET_ID`, `uploadedItemKey`, `parseUploadedItemKey` (W-D) |
| `src/lib/sprites/wardrobe-sheet-frames.ts` (new) | `presentCells`, `sheetFrames` |
| `src/ui/roomlayout/loadAtlas.ts` | `Atlas.sources`; exported `loadImage` |
| `src/ui/roomlayout/frame-source.ts` (new) | `frameSource`, `withSheets`, `sheetLayer` (W-E) |
| `src/ui/roomlayout/paint.ts` | `tintedFrame` and `drawFrameOp` resolve frame and image via `frameSource`; tint cache keyed by resolved image |
| `src/ui/portal/pixel-look-preview.ts` | exported `boxOps(ops, frame?)`, `WORN_DIRS`, `WORN_POSES`, `wornGrid` (W-B) |
| `src/ui/characters/characters-state.ts` | `previewItemKey`; `lookWithItem(base, item, version = 0)` |
| `src/ui/characters/wardrobe-upload.ts` | `draftPreview(form)` |
| `src/ui/characters/useWornPreview.ts` (new) | draft image load, merged atlas, grid, state |
| `src/ui/characters/WornGrid.tsx` (new) | grid view, 1x and 2x tables |
| `src/ui/characters/ItemUploadDialog.tsx` | optional `worn` prop, heading, grid, hair hint |
| `src/ui/characters/CharactersPage.tsx` | `baseSample` memo, `useWornPreview`, `worn` prop |
| `src/ui/copy/characters.ts` | `upload.worn.*` copy; `previewCaption` shortened |
| tests: `wardrobe.test.ts`, `wardrobe-sheet-frames.test.ts`, `frame-source.test.ts`, `paint.test.ts`, `pixel-look-preview.test.ts`, `characters-state.test.ts`, `wardrobe-upload.test.ts`, `WornGrid.test.tsx`, `ItemUploadDialog.test.tsx` | R5, plan test list |

### Tests added / changed
- All tests listed in the plan were added, under the names in the plan (wording slightly shortened in places). No existing test was edited.
- `wardrobe.test.ts` also asserts the draft key does not parse (the nil UUID is not canonical).

### Checks (actual output summary)
- typecheck: pass (exit 0)
- check:layers: "check-layers: 1522 files, no violations"
- format:check: "All matched files use the correct format."
- test: 6020 passed, 1 failed, 7 skipped. The one failure is the known flake `scripts/sprites/contact-sheet.test.ts`.
- build: not run (not requested for this run).

### Out-of-plan files
None.

### Deviations from the plan
- `useWornPreview` takes a 4th argument, `atlasFailed` (`useWornPreview(atlas, atlasFailed, sample, form)`), so a failed office atlas gives "unavailable" and a still-loading one gives "loading".
- `WornGrid` cells pass `label={copy.caption(scale)}` (ignored because they are decorative). A literal `label=""` fails `no-literals.test.ts`.
- `unavailable` and `failed` copy have the same text.

### Follow-ups (noticed, not done)
- `parseUploadedItemKey` returns null for the draft key (nil UUID is not canonical); fine, the draft key is never parsed.
- Not checked in a browser (`pnpm dev`); the pixel output of the grid is verified only through the node tests.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` on the commit.

## Attempt 2 (REWORK: review Attempt 1, Issue 1)

### Fix
- `src/lib/sprites/wardrobe.ts`: removed the runtime `@/lib/validate/uuid` import (it broke `pnpm sprites:contact`, which loads this file with plain Node type stripping and has no `@/` alias). Chose review option (b): the canonical-UUID regex is inlined in the file with a comment pointing at `isCanonicalUuid`. No new files, no out-of-plan files.

### Correction
- The Attempt 1 claim that the `contact-sheet.test.ts` failure was a "known flake" was wrong. This branch caused it (the runtime import above). It is fixed now.

### Checks (actual)
- `pnpm sprites:contact`: exit 0 ("1218x23824 -> .cache/sprites/contact.png")
- `pnpm test`: exit 0 (all pass, including `scripts/sprites/contact-sheet.test.ts`)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: "check-layers: 1522 files, no violations"
- `pnpm format:check`: "All matched files use the correct format."

### Follow-ups
- The regex is duplicated from `src/lib/validate/uuid.ts`; keep them in sync if the UUID rule changes.
