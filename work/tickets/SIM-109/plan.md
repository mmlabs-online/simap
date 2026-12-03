Status: READY

# Plan — SIM-109: Draw desk-only and chair-only seats on the room map

> Batch 2026-12-03-2, fast lane (no consults). Builds on two READY plans: `work/tickets/SIM-105/plan.md` (shapes, parts-driven draw list, `seatShapes` in the GET and `MapView`) and `work/tickets/SIM-108/plan.md` (editor side; shares `src/ui/copy/roomlayout.ts`). No High path (Low/Medium, UI only). SIM-109 merges after SIM-105 (declared dependency).

## Scope summary
- `docs/spec-v1.md` LAY-06 (l.595-597): "(D107) Each seat draws the desk and chair of its seat set; a desk-only seat draws no chair and a chair-only seat draws no desk. A chair-only seat draws no device sprites and shows one small "devices here" marker when it has devices (not colour alone)."
- LAY-07 phase 2 *Chair-only seat* (l.656-658): "the seat box is the chair tile. Devices can still be placed at it (DEV data, seat panel, CSV unchanged); the map draws no device sprites there and shows one "devices here" marker (OQ-83, OQ-85)."
- *Desk-only seat* (l.654-655): "The seat box is the desk; devices draw on the desk as today (OQ-84)."
- LAY-06 (l.577): "Each seat shows its state with a sprite overlay, not colour alone: empty, occupied ..., mine (highlight), cannot-seat (blocked sign), pending request (marker)."
- `work/decisions.md` D107 (5). Ticket scope: "Draw list per mode; seat state overlays anchored to the seat box." and "'Devices here' marker for chair-only seats with devices." Out of scope: presence visuals (SIM-110).
- **Ownership (SIM-105 A2).** SIM-105 already implements the parts-driven draw (desk/chair per mode, no chair for desk-only, no desk and no device sprites for chair-only, 1x1 seat box for chair-only), `LayoutResponse.seatShapes`, and `MapView.seatShapes`. SIM-109 owns: wiring `view.seatShapes` into `RoomMap.tsx` and `CheckinPage.tsx`, the "devices here" marker, and the overlay anchoring checks. So ticket AC1 below is "verified on the map", not re-implemented; `placement.ts` is edited only for the marker flag.
- **Files list extended beyond the ticket (R4).** The ticket lists `src/lib/sprites/{placement,overlay}.ts` and `src/ui/roomlayout/**`. This plan adds `src/ui/checkin/CheckinPage.tsx` (the check-in map computes `placedArtEntries` there; without shapes a chair-only seat's chair art entry would be missing) and `src/ui/copy/roomlayout.ts` (marker copy, D36). `src/lib/sprites/overlay.ts` is listed but expected to need no change (tests only). `src/ui/roomlayout/**` covers `RoomMap.tsx`, `RoomMapSection.tsx`, `SeatOverlay.tsx` and their tests.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Desk-only seats draw only the desk; chair-only seats draw only the chair; Standard seats are unchanged | Unit logic is SIM-105's (`placement.test.ts` desk-only, chair-only, Standard identity). SIM-109 verifies it on the map path: `RoomMap.test.tsx › shapes prop reaches buildDrawList: a chair-only seat paints one chair frame and no desk (draw list captured through a spied buildDrawList)`; `RoomMapSection.test.tsx › passes view.seatShapes to RoomMap`; `CheckinPage` art: the one-line wiring is covered by SIM-105's `item-art.test.ts` per-mode cases plus `pnpm typecheck` (the third argument is typed), and the reviewer greps `rg -n placedArtEntries src/ui/checkin` to see `mapView.seatShapes` passed. `pnpm test` stays green with no existing expectation changed |
| 2 | Seat state overlays (empty, occupied, mine, cannot seat) show on every mode | `placement.test.ts › overlays per mode: for desk_chair, desk and chair seats with state mine, cannot and pending, the overlay frames are emitted at the seat's anchor tile (mine: one tint per tile of the seat box, so 1 for chair-only, 2 for desks), cannot at the box's centre tile, pending at the spot (chair tile)`; `placement.test.ts › occupied seat draws the avatar at the spot in every mode (chair-only: on its own tile)`; `overlay.test.ts › overlayFor with footprint [1,1] gives one tint and a centred cannot sign` (documents that `overlay.ts` needs no change). Empty draws no overlay, as today |
| 3 | A chair-only seat with devices draws no device sprites and one marker that is not colour alone; without devices, no marker | `placement.test.ts › chair-only seat with devices: no device ops, seats[i].devicesHere is true; without devices or with an empty list: field absent; desk-only and Standard seats with devices: field absent`. `SeatOverlay.test.tsx › marker: one aria-hidden marker span with a glyph and the text "Devices here" inside the button of a devicesHere seat, positioned inside the seat box at every zoom; button aria-label ends with ", devices here"; a seat without the flag has no marker and an unchanged aria-label` |
| 4 | Click and keyboard focus open the seat detail on all modes | `SeatOverlay.test.tsx › every mode: one real button per seat (also a 1x1 chair-only box); click calls onSelect(code); the button is focusable and keeps the name tag on group-focus-visible` |
| — | Ticket test plan, manual: a Standard room is unchanged | Reviewer, locally: `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`, `pnpm dev`, open a seeded room map and the check-in map: desks, chairs, devices, avatars, overlays and seat buttons look as on `main` and no marker shows. Then (local DB only) create a desk-only and a chair-only set (SIM-106 `POST /api/seat-sets` with the dev token, or SQL), point two seats at them with `update seats set seat_set_id = ... where code = ...`, add a device to the chair-only seat, reload: desk only / chair only draw as in LAY-06, the chair-only seat shows the marker, and click and Tab-then-Enter open the seat detail |

## Ming verification after merge
- None. (Optional after deploy: when a first non-Standard set exists, open its room map and the check-in map once and check the marker and the seat detail.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.ts` | `SeatBox` gets optional `devicesHere?: true`. In the seat loop, set it only when `shape.mode === "chair"` and `seatDevices[seat.id]` is non-empty, spread into the pushed box (field absent otherwise, so Standard `toEqual` stays identical). No other change (SIM-105 owns the parts-driven draw) | AC3; SIM-105 A2 ("SIM-109 edits `placement.ts` only for the marker") | no |
| `src/lib/sprites/placement.test.ts` | Add overlay-per-mode and `devicesHere` cases | R5, AC2, AC3 | no |
| `src/lib/sprites/overlay.ts` | **No change expected.** `overlayFor(state, footprint)` already works for a 1x1 box and `target: "chair"` uses the spot. Edit only if the AC2 tests show a mis-anchored overlay; record it in the impl log | AC2 (anchoring check) | no |
| `src/lib/sprites/overlay.test.ts` | Add `overlayFor` footprint `[1,1]` cases | R5, AC2 | no |
| `src/ui/roomlayout/RoomMap.tsx` | New optional prop `seatShapes?: Readonly<Record<string, SeatShapeRef>>`. Pass it as `art.shapes` to `buildDrawList` (l.153) and as the third argument of `walkGrid` (l.126); add it to both memo dependency lists | AC1 (SIM-105 A2) | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | Add the shapes pass-through case | R5, AC1 | no |
| `src/ui/roomlayout/RoomMapSection.tsx` | Pass `seatShapes={view.seatShapes}` to `RoomMap` (l.100-113). This is the one caller path for the room page and the check-in page | AC1 | no |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | Add the pass-through case | R5, AC1 | no |
| `src/ui/roomlayout/SeatOverlay.tsx` | For a seat with `devicesHere`, render one `aria-hidden` marker span inside the seat button (pointer-events-none, fixed screen size, top-right corner of the seat box, with a glyph and the short text) and append the copy `devicesHereLabel` to the button's `aria-label` (both the normal and the presence label). Nothing else changes (buttons, tags, bubbles, `onSelect`) | AC3, AC4 | no |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Add marker and per-mode button cases | R5, AC3, AC4 | no |
| `src/ui/copy/roomlayout.ts` | Add `devicesHere: "Devices here"` (marker text) and `devicesHereLabel: "devices here"` (appended to the seat's aria-label). English only (D36) | AC3. Hotspot: SIM-108 also edits this file; both append only | no |
| `src/ui/checkin/CheckinPage.tsx` | l.123-126: `placedArtEntries(mapView.layout, mapView.items, mapView.seatShapes)`; the `useMemo` deps stay `[mapView]`. **Not in the ticket's Files; added per the batch instruction (R4).** The room page needs no edit: it reaches the map only through `RoomMapSection` | AC1 (without shapes the chair art of a chair-only seat is not loaded by `useCatalogImages`) | no |

No High path: no `.sql`, migration, auth, `src/server/http/**` or config file. `src/lib/sprites/walk-path.ts`, `item-art.ts`, `map-view.ts`, `layout.ts`, `src/server/**` are SIM-105's and are not touched.

## Data model / migration
None.

## API contract
None. SIM-109 only consumes the additive `seatShapes` of `GET /api/rooms/{id}/layout` (SIM-105).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `placement.test.ts › chair-only seat with devices: no device ops and seats[i].devicesHere is true` | AC3 |
| `placement.test.ts › no devicesHere field for: chair-only without devices, chair-only with an empty list, desk-only with devices, Standard with devices` | AC3, Standard unchanged |
| `placement.test.ts › overlays per mode (mine, cannot, pending) anchor at the seat box: chair-only tint on the 1 chair tile, desk modes on both desk tiles; pending at the spot` | AC2 |
| `placement.test.ts › occupied seat draws the avatar at the spot in every mode` | AC2 |
| `overlay.test.ts › overlayFor [1,1]: mine gives one tint at [0,0], cannot gives tile [0,0] offset [0,-8], pending targets the chair` | AC2 |
| `SeatOverlay.test.tsx › marker: present once for a devicesHere seat, aria-hidden, has a glyph and the text, inside the seat box at zoom 0.5 and 2; absent otherwise` | AC3 |
| `SeatOverlay.test.tsx › aria-label of a devicesHere seat ends with ", devices here" (normal and presence label); other seats unchanged` | AC3 |
| `SeatOverlay.test.tsx › a 1x1 chair-only box is a real button: click calls onSelect with the code; it is focusable` | AC4 |
| `RoomMap.test.tsx › seatShapes reaches buildDrawList and walkGrid` | AC1 |
| `RoomMapSection.test.tsx › passes view.seatShapes to RoomMap; a view without seatShapes passes undefined` | AC1 |
| `item-art.test.ts` (SIM-105's per-mode cases, reused, not rewritten) | AC1 (check-in wiring) |

## Approach
1. **Re-read SIM-105's merged code first.** Confirm `art.shapes` on `buildDrawList`, `walkGrid(layout, lookup, shapes)`, `placedArtEntries(layout, items, shapes)` and `MapView.seatShapes` exist with those names. If SIM-105 changed a name, use the merged name and record it in the impl log.
2. **Marker flag (lib, `placement.ts`).** In the seat loop, after the devices step SIM-105 skips for chair-only, compute `devicesHere = shape.mode === "chair" && (seatDevices[seat.id]?.length ?? 0) > 0` and push the box as `{ ...box, ...(devicesHere ? { devicesHere: true as const } : {}) }`. Pure and testable without the DOM.
3. **Overlay anchoring check (lib).** Add the tests of AC2. Chair-only seats have a 1x1 seat item footprint (SIM-105), so `overlayFor` tints one tile, puts the cannot sign on the chair tile and the pending marker at the spot. Desk-only seats keep the Standard overlays (desk plus the reserved chair tile as the spot). If a test fails, fix `overlay.ts` or the `SeatItem` footprint in `placement.ts` and record it (R4: that is inside the ticket scope "seat state overlays anchored to the seat box").
4. **Wire the map (UI).** `RoomMapSection` passes `view.seatShapes`; `RoomMap` takes `seatShapes` and passes it to `buildDrawList` (`art.shapes`) and `walkGrid`. `CheckinPage` passes `mapView.seatShapes` to `placedArtEntries`, so `useCatalogImages` loads the right rows. A missing `seatShapes` (old cache, tests, the dev demo) means Standard, as in SIM-105.
5. **Marker (UI, `SeatOverlay.tsx`).** Inside the seat button: `<span aria-hidden="true" data-devices-here className="pointer-events-none absolute -top-1 -right-1 z-10 flex items-center gap-0.5 rounded-full bg-text-primary px-1 text-caption font-semibold text-surface">` with a small monitor glyph (inline SVG) and the text from `roomlayoutCopy.devicesHere` (the exact classes follow existing tag tokens). The shape (glyph plus text) carries the meaning, not colour. The accessible name is the aria-label suffix, so screen readers do not hear the span twice. The marker is screen-px sized like the name tags, so it keeps its size at every zoom. Pointer events pass through to the seat button (click and focus unchanged, AC4).
6. **Rules.** R1: `lib` stays pure; UI imports `@/lib/**` only (`pnpm check:layers`). R2/R6/R7: no schema, server or auth change. R3: no config. R4: the extra files above are recorded; presence visuals (SIM-110) and per-set art (SIM-111) stay out. R5: tests above; run every Check in `loop.config.md` (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`).

## Specialist input used
None (fast lane; no consults).

## Assumptions
- **A1, builds on SIM-105 (`work/tickets/SIM-105/plan.md`, READY).** SIM-105 A2 gives SIM-109: wiring `view.seatShapes` into `RoomMap.tsx` and `CheckinPage.tsx`, the "devices here" marker on chair-only seats with devices, and the overlay anchoring checks. Names used: `SeatShapeRef`, `MapView.seatShapes`, `art.shapes`, `walkGrid(layout, lookup, shapes)`, `placedArtEntries(layout, items, shapes)`, `seatParts`. SIM-105 already draws desk-only and chair-only seats from the parts and skips device sprites on chair-only seats, so ticket AC1 is "verified on the map" here and is not re-implemented. SIM-109 edits `placement.ts` only for the marker flag.
- **A2, builds on SIM-108 (`work/tickets/SIM-108/plan.md`, READY).** SIM-108 owns the editor (`EditorCanvas.tsx`, `LayoutEditor.tsx`, `reachability.ts`, `Palette.tsx`) and passes shapes there. SIM-109 does not touch those files. Shared file: `src/ui/copy/roomlayout.ts` (SIM-108 adds palette and warning copy; SIM-109 adds two marker strings; both append-only, trivial rebase). `src/ui/roomlayout/RoomMap.tsx`, `RoomMapSection.tsx` and `SeatOverlay.tsx` are not in SIM-108's list.
- **A3, hotspots.**
  - `placement.ts`: SIM-105 (merges first, rebase), later SIM-110.
  - `SeatOverlay.tsx` and `RoomMap.tsx`: SIM-110 (presence visuals; it depends on SIM-109).
  - `CheckinPage.tsx`: no other open ticket in this batch edits it.
  - SIM-093.3 (IN_PROGRESS) is unrelated.
- **A4.** Until SIM-106 and SIM-108 merge there is no API path to a non-default set, so the UI behaviour for Standard rooms must be byte-identical (AC1 of SIM-105). The marker never appears for Standard seats (device sprites still draw).
- **A5.** The marker shows whenever a chair-only seat has at least one device in `seatDevices`, regardless of the viewer's tier. `seatDevices` already holds only what the layout API gives that viewer (D69), so the marker never reveals more than the sprites do today. A User who holds none of the devices at the seat sees no marker.
- **A6.** One marker per seat, never one per device (spec: "one" marker).
- **A7.** The dev demo (`src/app/dev/roommap/**`) is left unchanged; manual verification of non-Standard seats uses the local DB steps in the manual row.

## Blocking questions
For the batch round. The plan follows each default and does not stop.
1. **Marker form.** Default: an HTML badge inside the seat button (small monitor glyph plus the words "Devices here", screen-px sized, top-right of the chair tile), no new sprite. Alternative: a sprite overlay `state.devices` in the atlas, which needs a new pixel frame in the sprite pack (`pnpm sprites:pack`, art from Ming) and a `OverlayItem` entry in `overlay.ts`.
2. **Marker text at small zoom.** Default: glyph plus text at all zooms (the badge may overlap an adjacent seat's tile at low zoom, but it does not take pointer events). Alternative: glyph only below zoom 1.0, with the text kept in the aria-label.

## Split proposal
None. Estimate: about 70 changed product lines (placement 8, RoomMap 8, RoomMapSection 2, SeatOverlay 25, copy 4, CheckinPage 2) plus tests.
