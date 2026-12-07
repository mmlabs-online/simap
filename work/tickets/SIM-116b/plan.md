Status: READY

# Plan — SIM-116b: Export a room's layout as a PNG from the check-in map

## Scope summary
- `docs/spec-v1.md` DSH-02: "If feasible in v1, any user exports a room's layout as an image (PNG) from the room map".
- D108 (4): the read-only map lives on the check-in view.
- Ticket Scope: "An 'Export PNG' action on the check-in room map that downloads the current room's rendered layout as a PNG." Out of scope: layout editor, PDF/other formats, several rooms.

Actual host (checked in code): the check-in map is `RoomMapSection` (`src/ui/roomlayout/RoomMapSection.tsx`, used once by `src/ui/checkin/CheckinPage.tsx:396`) wrapping `RoomMap` (`src/ui/roomlayout/RoomMap.tsx`). `RoomMap` paints the static art on a `<canvas>` with `paintRoom(canvas, atlas, list, zoom, createCanvas, images)` (`src/ui/roomlayout/paint.ts:89`) from a `DrawList` (`list.bounds`, `list.ops`, `list.seats`). Seat codes and name tags are HTML (`SeatOverlay.tsx`), walkers/idle/ambient are `WalkLayer`, so none of those are in the canvas. The editor and the room page use the same components, so the action is opt-in by a prop that only CheckinPage passes.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Check-in room map offers "Export PNG" for every tier; downloads a PNG of the shown room named after the room code | `RoomMap.test.tsx › export button shown when exportName set` (no tier gating in code: grep shows no role check); `export.test.ts › exportFileName`; local run: click the button on `/checkin?room=<code>`, file `<code>.png` downloads |
| 2 | Image shows layout as drawn (items, seats, labels), no UI chrome | `export.test.ts › seatLabels` (pure label placement); `paint.test.ts › paintExport draws labels after ops`; local run: open PNG, no zoom stepper, tags, buttons or tint |
| 3 | Keyboard reachable, labelled, works at 390 px | `RoomMap.test.tsx › export button is a labelled button` (`getByRole("button", {name: "Export PNG"})`); local run in devtools at 390 px: Tab reaches it, Enter downloads, no horizontal overflow |
| 4 | A room whose map has not loaded does not offer the action | `RoomMapSection.test.tsx › no export while loading/error/empty/too large` (button absent for `view === null`, `error`, `empty`, `failed`, `effective === null`) |

## Ming verification after merge
- Chrome, Firefox, Safari desktop and Android Chrome: the download works and the PNG opens (ticket test plan, manual).
- A very large room (canvas near the 8192 px limit) on iOS Safari.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/export.ts` | New pure module: `exportFileName(roomCode)` (strip chars unsafe in file names, keep Vietnamese diacritics, fallback `room`, append `.png`); `exportZoom(bounds)` (largest allowed zoom <= 2 via `allowedZooms(bounds, 1)`, else null); `seatLabels(seats, views, bounds, zoom)` (text + x/y per seat: code, plus name when present, centred under the seat box, clamped to canvas) | Pure logic first (rule 6), testable without a DOM | No |
| `src/lib/sprites/export.test.ts` | New unit tests | Rule R5 | No |
| `src/ui/roomlayout/paint.ts` | Add `paintExport(canvas, atlas, list, zoom, views, images)`: calls `paintRoom` then draws `seatLabels` with `fillText` on the same canvas (plate + text, fixed px font); returns false when `paintRoom` does | Labels are HTML today so they are not in the canvas | No |
| `src/ui/roomlayout/paint.test.ts` | Add test for `paintExport` with a stub context | R5 | No |
| `src/ui/roomlayout/exportPng.ts` | New: `downloadRoomPng(...)`: offscreen `document.createElement("canvas")`, `paintExport`, `canvas.toBlob("image/png")`, object URL + `<a download>` click, revoke URL; returns `"ok" \| "failed"` (catches taint `SecurityError`, null blob, over-budget) | Keeps DOM download code out of `RoomMap.tsx` | No |
| `src/ui/roomlayout/RoomMap.tsx` | New optional prop `exportName?: string`; when set and the map is shown (after the `failed`/`!atlas`/`!list`/`effective === null` early returns at lines 339-342) render a `Button` "Export PNG" below the scroll region; on failure show `role="alert"` text; uses the existing `atlas`, `list`, `seatViews`, `catalogImages?.source` | Host of the canvas and draw list | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | Pass optional `exportName` through to `RoomMap` (not rendered for loading/error/empty because `RoomMap` is only mounted for a loaded non-empty view, lines 94-116) | Prop plumbing | No |
| `src/ui/checkin/CheckinPage.tsx` | Pass `exportName={shownCode ?? undefined}` at line ~396 (`shownCode` is defined at line 117) | Only the check-in map opts in | No |
| `src/ui/copy/roomlayout.ts` | Add `exportPng: "Export PNG"`, `exportFailed: "The image could not be saved. Try again."` (D36: copy in `src/ui/copy`) | UI copy rule | No |
| `src/ui/roomlayout/RoomMap.test.tsx`, `src/ui/roomlayout/RoomMapSection.test.tsx` | Add tests below | R5 | No |
| `src/ui/screen-tokens.test.ts` | Touch only if its file list (line ~111) fails for new/changed UI files; record why | Existing guard | No |

No High-path files.

## Data model / migration
None.

## API contract
None. Pure client-side export; no network call.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/export.test.ts › exportFileName` | `A-101` -> `A-101.png`; diacritics kept (`Phòng Họp` -> `Phòng Họp.png`); `/ \ : * ? " < > \|` and control chars replaced; empty/whitespace -> `room.png`; very long code truncated |
| `src/lib/sprites/export.test.ts › exportZoom` | small room -> 2; room where only 1.x fits -> largest allowed; room too large for any zoom -> null |
| `src/lib/sprites/export.test.ts › seatLabels` | code only for an empty seat; code + name when occupied; null/empty name; label clamped inside canvas at the left/right/bottom edge; Vietnamese name kept verbatim |
| `src/ui/roomlayout/paint.test.ts › paintExport` | paints ops then labels (call order); returns false when over the canvas budget |
| `src/ui/roomlayout/RoomMap.test.tsx › export button` | present with `exportName`, absent without it (room page/editor unchanged), labelled button; click calls the download helper with `<code>`; failure shows the alert |
| `src/ui/roomlayout/RoomMapSection.test.tsx › export gating` | absent while loading, on error, for an empty layout, and when the atlas failed or the map is too large |

## Approach
1. Write `src/lib/sprites/export.ts` + tests (R1: lib stays pure, no DOM, imports only lib).
2. Add `paintExport` in `paint.ts` reusing `paintRoom`, so items/seats/characters match the on-screen static layer (tint overlay, walkers, buttons and zoom stepper are HTML and stay out, satisfying "no UI chrome"). Export at `exportZoom(list.bounds)` rather than the current zoom so a fit-to-screen zoom below 1.0 on a phone does not give a tiny image.
3. Add `exportPng.ts` (client only, `"use client"` not needed as it is a plain module imported by a client component) and wire the button in `RoomMap.tsx`; the button is a real `<button>` (keyboard reachable), `min` control height from the existing `Button` size, full width on narrow screens so it works at 390 px.
4. Thread `exportName` through `RoomMapSection`, pass it from `CheckinPage`; add copy.
5. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Risks handled: cross-origin catalog images taint the canvas, so `toBlob` is wrapped in try/catch and surfaces `exportFailed` instead of throwing (R7 does not apply, no endpoint). Very large rooms: `exportZoom` returns null when nothing fits and the button is then disabled/hidden, as `effective === null` already shows the too-large status.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- "Labels" in AC2 means seat codes (and the occupant name when present), drawn onto the PNG by the new `paintExport`; room name or title text is not added. Presence name tags, speech bubbles, away rings and the time-of-day tint are treated as UI overlays and are excluded.
- Characters that the static layer draws (`drawn` presence) are included; walking, idle and ambient layers (`WalkLayer`) are not.
- Every tier sees the button: no role check is added.
- The check-in map is the game-style canvas host (`RoomMap` canvas + overlay); no `src/ui/rooms/RoomMap*.tsx` exists, so the ticket's file hint is corrected to `src/ui/roomlayout/`.
- Hotspots: `RoomMap.tsx`, `RoomMapSection.tsx`, `paint.ts`, `CheckinPage.tsx` and `copy/roomlayout.ts` are busy files; if another open ticket edits them, expect a rebase (none checked against the board beyond this plan).
- Object URL download via `<a download>` is assumed to work in Safari 14+; failure is reported, not silent.

## Blocking questions
None.

## Split proposal
None. Estimated change is well under 400 lines.
