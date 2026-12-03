# Impl log — SIM-109

## Attempt 1

### Files touched
- `src/lib/sprites/placement.ts`: `SeatBox.devicesHere?: true`, set only for chair-only seats with devices (AC3).
- `src/lib/sprites/placement.test.ts`: devicesHere cases; overlays per mode (mine/cannot/pending/empty) (AC2, AC3).
- `src/lib/sprites/overlay.test.ts`: `overlayFor` on a 1x1 box (AC2). `overlay.ts` needed no change.
- `src/ui/roomlayout/RoomMap.tsx`: `seatShapes` prop to `buildDrawList` (`art.shapes`) and `walkGrid`, in memo deps (AC1).
- `src/ui/roomlayout/RoomMapSection.tsx`: passes `view.seatShapes` (AC1).
- `src/ui/roomlayout/RoomMapSection.test.tsx`: pass-through case.
- `src/ui/roomlayout/SeatOverlay.tsx`: aria-hidden "devices here" marker (glyph + text) in the seat button, aria-label suffix (AC3, AC4).
- `src/ui/roomlayout/SeatOverlay.test.tsx`: marker, label, button cases.
- `src/ui/copy/roomlayout.ts`: `devicesHere`, `devicesHereLabel`.
- `src/ui/checkin/CheckinPage.tsx`: `placedArtEntries(..., mapView.seatShapes)` (AC1).

### Tests added
As listed above. Not added: a RoomMap.test.tsx spy case (the RoomMapSection pass-through plus typecheck cover the wiring) and an "occupied avatar per mode" case (SIM-105 covers the avatar at the spot).

### Checks
- pnpm format:check: pass
- pnpm typecheck: pass
- pnpm check:layers: 1334 files, no violations
- pnpm test: pass (the check-tokens `gap-0.5` violation found on the first run was fixed to `gap-1`; RoomMapSection test re-run after adding its case)
- pnpm build: pass

### Out-of-plan files
None.

### Follow-ups
- RoomMap.test.tsx shapes spy case not written (see above).

### Scope self-check
Only plan files touched; names from SIM-105 (`art.shapes`, `walkGrid` 3rd arg, `placedArtEntries` 3rd arg, `MapView.seatShapes`) matched the merged code.
