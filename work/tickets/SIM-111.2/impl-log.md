# Implementation log — SIM-111.2

## Attempt 1
Main moved since the plan (GAME-034, GAME-035, SIM-089 merged); none touched `src/ui/mapItems/**`, `item-art.ts` or the copy file, so the plan's line references only shifted slightly and were located by symbol.

### Files touched
- `src/lib/sprites/item-art.ts` + test: `setImageId` / `parseSetImageId` (inline role check, `import type` only).
- `src/ui/mapItems/seat-sets-api.ts` + test: `getArtImage`, `putImage`, `deleteImage`.
- `src/ui/mapItems/map-item-image.ts`: `checkArtPng` extracted; `checkMapItemImage` delegates.
- `src/ui/mapItems/seat-set-art.ts` + test (new): pure helpers (plus `SetArtAct` / `SetArtReload` types, kept here because the no-literals scan treats `>...<` in generics inside a .tsx as text).
- `src/ui/mapItems/useSeatSetImages.ts` (new), `Radios.tsx` (new, verbatim move), `MapItemEditorAppearance.tsx` (uses `Radios`).
- `src/ui/mapItems/SeatSetArtDialog.tsx` + test (new), `SeatSetsSection.tsx` + test (Art button with the `palette` icon, dialog wiring).
- `src/ui/copy/mapItems.ts`: `seatSets.art` block. `src/ui/deviceTypes/image-url-cache.ts`: doc comment.

### Tests added
As listed in plan.md (item-art ids, api, seat-set-art, dialog view, section Art button). The PNG builder is copied into `seat-set-art.test.ts` (the one in `map-item-image.test.ts` is not exported).

### Check results
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0, "no violations".
- test: Test Files 668 passed | 1 skipped; Tests 6909 passed | 7 skipped.
- build: exit 0.

### Out-of-plan files
- `src/ui/screen-tokens.test.ts`: it asserted `aria-checked:border-pixel-primary` inside `MapItemEditorAppearance.tsx`; that class now lives in `Radios.tsx`, so the assertion reads `Radios.tsx`.

### Follow-ups
- None.

### Scope self-check
Only plan files plus the one test above. No drawing code, server or API changes.
