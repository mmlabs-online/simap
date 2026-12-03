Status: READY

# Plan — SIM-108: Place seats by seat set in the layout editor

> Batch 2026-12-03-2. This plan builds on three READY plans: `work/tickets/SIM-105/plan.md` (shapes, rules, GET `seatShapes`, PUT hidden check), `work/tickets/SIM-106/plan.md` (`/api/seat-sets` contract) and `work/tickets/SIM-107/plan.md` (`createSeatSetsApi`). It follows the **proposed defaults** under `## Blocking questions`, so it runs once Ming's batch round confirms them. No High path (Medium). It touches `src/server/`, so the security review trigger runs.

## Scope summary
- `docs/spec-v1.md` LAY-07 phase 2 *Editor* (l.659-660): "Each visible set is one palette entry in the editor's seat group; placing it creates a seat (code, ROO-02) that stores its set. Validation (bounds, overlap, no fixture on a desk) uses the set's footprints."
- *Several sets per org* (l.644-645): "hiding removes a set from the editor palette, placed seats of a hidden set keep drawing and working, and a save that places a hidden set anew is refused (422)."
- *Chair-only seat* (l.656): "The seat's anchor and footprint is the 1 × 1 chair tile, rotation = the way the chair faces; the seat box is the chair tile."
- LAY-02 (l.556-559): "Placing a desk creates a seat and its code (ROO-02). Removing a desk deletes the seat, with the SEA-01 guard." and "a chair-only seat is placed and removed by its chair."
- LAY-03 (l.562-564): the "Add items" palette is the org's catalog, "only items marked 'shown in palette'". LAY-05 (l.573-574): palette, place, rotate (R), delete, move, undo, "All of this is saved in one layout save."
- *Switching a placed seat's set* (l.663-665) is SIM-112, out of scope.
- `work/decisions.md` D107; ticket note "Ming accepted every default of OQ-79 to OQ-88".
- **Ticket wording corrected.** The ticket scope says "layout save stores `seat_set_id` for new seats". The layout PUT never creates seats. `src/server/layout/save.ts` refuses with 409 `layout_seats_changed` unless the submitted seat ids equal the stored ones. New seats are created earlier, in `runSave` (`src/lib/layout-editor/save-run.ts:89-101`), by `POST /api/rooms/{id}/seats` (`addSeats`, `src/server/seats/seats.ts:363-409`). This plan reads the scope line as: **"the layout save's seat-create step (seats POST) stores `seat_set_id` for new seats; the PUT body is unchanged"**. This matches both consults and SIM-105 A2. The orchestrator should amend the ticket line.
- **Files list extended beyond the ticket (R4).** The ticket lists `draft`, `place-tool`, `palette`, `LayoutEditor`, `Palette` and `save.ts`. This plan adds the seats POST (validator, route, service), the save runner and plan, editor state, the seat client, the page loader, the warnings, the canvas/reachability shape wiring and `map-items/library.ts` (SIM-105 A2 ownership). It **drops `src/server/layout/save.ts`**: SIM-105 owns its hidden-set logic, and SIM-108 does not edit it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Each visible set appears once in the palette with its preview; hidden sets do not | Unit: `palette.test.ts › seatSetPalette: visible sets only, default first then by name (Vietnamese names), one entry per id, invalid shape dropped, entry sprite = anchor key, set carried`. Component: `Palette.test.tsx › seat set entries: one button per set with accessible name "<name>, <mode>", aria-pressed by seat:<id>, preview span aria-hidden with 2 swatches for desk_chair and 1 for desk and chair; hidden set absent`. `LayoutEditorViews.test.tsx › palette lists the seat group first, then the catalog fixture groups (no seat catalog row)` |
| 2 | Placing a set creates a seat with a code (ROO-02) and the chosen set, using the set's footprint for overlap and bounds | Unit: `place-tool.test.ts › per mode (desk_chair, desk, chair): tryPlace with a set tool …` (rows in Tests). `save-plan.test.ts › createGroups …`. `save-run.test.ts › two sets: one add per set with its seatSetId, codes mapped by seq within each group, PUT has every new seat id`. DB (`pnpm test:db`, CI): `seats.db.test.ts › addSeats with seatSetId stores it; codes continue the room counter` |
| 3 | A chair-only seat is placed, moved, rotated and removed by its chair tile; removal keeps the SEA-01 guard | `draft.test.ts › chair-only seat: placed 1×1 at the anchor, moved, rotated 0→90→180→270→0, deleted into removed with its set`; `tiles.test.ts › itemAt / footprintBox of a chair-only seat is its one tile`; `save-run.test.ts › a refused DELETE (seat_not_empty) of a chair-only seat restores it at its baseline tile with its set (map), else to the tray with its set` |
| 4 | Save of a hidden set placed anew is refused (422) and shown in the editor warnings | Server: `seats.db.test.ts › hidden set → 422 layout_item_hidden, no seat rows, counter unchanged`; `› another org's set → 422 layout_item_hidden`; `seats.test.ts › set read is org-scoped, for key share, after the room lock and before the first seq allocation; refusal → no insert, no audit`. Client: `seat-sets.test.ts › hiddenNewSeatSets: new seat or a seat from the baseline tray with a hidden set → its name; a placed seat of a hidden set → none`; `editor-state.test.ts › savePayload refuses reason invalid, code layout_item_hidden; saveBlock invalid`; `EditorWarnings.test.tsx › hiddenSets renders a role=alert block naming the sets, apart from the "you can still save" list`. Manual (below) |
| 5 | Existing rooms open and save unchanged | Unchanged tests stay green: `draft.test.ts`, `place-tool.test.ts`, `history.test.ts`, `save-plan.test.ts`, `save-run.test.ts`, `editor-state.test.ts`, `tiles.test.ts`, `reachability.test.ts`, `FloorPicker.test.tsx`, `EditorWarnings.test.tsx`, `library.test.ts`. The only allowed edits to existing tests are listed under Assumptions A6. New: `editor-state.test.ts › a Standard view with seatShapes is not dirty and savePayload equals the body built without seatShapes`; `save-run.test.ts › Standard-only save: add calls carry seatSetId null (body {count} only) and the PUT body is unchanged`. `rg -n '"desk\.single\|"chair\.office' src/lib/layout-editor src/ui/roomlayout --glob '!**/*.test.*'` returns nothing; `rg -n SEAT_SPRITES src --glob '!src/lib/validate/**'` returns nothing |
| — | Ticket test plan, manual | Reviewer, locally: `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`, `pnpm dev`. (1) Open a seeded room in the editor and Save without changes: Save stays disabled (not dirty); move one desk, then Save → 200, and the map looks as on `main`. (2) With SIM-106 via the dev token, create a chair-only set and a desk-only set. Reload the editor: the palette's seat group lists Standard first, then both sets with previews. Place one of each and Save: new codes continue the room's sequence, and `select code, seat_set_id from seats` shows the chosen sets. (3) Hide the desk-only set via PATCH, place it from a stale palette (do not reload) and Save: you get the save banner with the `layout_item_hidden` message, and the warnings block names the set |

## Ming verification after merge
- None. (Optional after deploy: open one production room in the editor, save once, and check that it looks as before.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/types.ts` | `EditorItem.set?: SeatShapeRef` (seats only; absent = Standard, `setId` null). `SeatRef.set?: SeatShapeRef` | AC2, AC3, tray restore (SIM-105 A2) | no |
| `src/lib/layout-editor/seat-sets.ts` (new) | `STANDARD_REF`, `seatSetOf(item \| ref)`, `toShapeRef(dto)`, `draftShapes(draft)`, `hiddenNewSeatSets(draft, baseline, sets)` | One place for the per-item shape; pure | no |
| `src/lib/layout-editor/seat-sets.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/layout-editor/draft.ts` | `draftFromLayout(layout, unplaced, seatShapes?)` keeps the set on items and the tray. New `placeSeat(draft, set, x, y, rot, lookup)`. `placeItem` places a fixture, or a Standard seat when `sprite === STANDARD_SEAT_SHAPE.deskKey` (no literal). `placeFromTray` uses the tray ref's set and its anchor (removes l.138 literal). `deleteItems` keeps the set in `removed`. `rulesInput` passes `shape` per seat. Drop the `SEAT_SPRITES` import | AC2, AC3, AC5 | no |
| `src/lib/layout-editor/draft.test.ts` | New per-mode cases | R5 | no |
| `src/lib/layout-editor/tiles.test.ts` | Add chair-only hit-test cases (`tiles.ts` itself is unchanged) | R5, AC3 | no |
| `src/lib/layout-editor/place-tool.ts` | `Tool` desk kind becomes `{ kind: "desk"; set?: SeatShapeRef }`. Update `sameTool` (same `setId`), `tryPlace` (→ `placeSeat`), `placementPreview` (anchor footprint) and `reconcileTool(tool, draft, visibleSetIds?)`. The fixture guard uses `FIXTURE_GROUPS`, not `SEAT_SPRITES`. Removes l.45/65 literals | AC1, AC2 | no |
| `src/lib/layout-editor/place-tool.test.ts` | New per-mode cases | R5 | no |
| `src/lib/layout-editor/palette.ts` | `PaletteEntry.set?: SeatShapeRef`. New `seatSetPalette(sets, group)`, `paletteEntryKey(e)`, `toolPaletteKey(tool)`. `catalogPalette` lists only `fixture` rows. `paletteEntries()` takes seat keys from `LIBRARY_ITEMS` instead of `SEAT_SPRITES` | AC1 | no |
| `src/lib/layout-editor/palette.test.ts` | New cases; catalog seat-row expectation updated (A6) | R5 | no |
| `src/lib/layout-editor/save-plan.ts` | New `createGroups(draft, createKeys)` → `{ seatSetId: string \| null; keys: string[] }[]` (first-appearance order, add order inside). `planSave` and `assignCreatedSeats` are unchanged | AC2 | no |
| `src/lib/layout-editor/save-plan.test.ts` | New cases | R5 | no |
| `src/lib/layout-editor/save-run.ts` | `SaveApi.add(roomId, count, seatSetId?)`. The create stage loops over groups, then over 50-seat chunks, and calls `add(roomId, n, group.seatSetId)`. The dry run passes `draftShapes(draft)` to `validateLayoutSave` | AC2, AC4 | no |
| `src/lib/layout-editor/save-run.test.ts` | New cases; the fake records `seatSetId` in a separate list (existing `calls` assertions unchanged) | R5 | no |
| `src/lib/layout-editor/editor-state.ts` | `EditorState.seatSets: SeatSetDto[]`. `initEditor(view, palette, sets = [])` passes `view.seatShapes`. New action `{ type: "seatSets"; sets }` (stores them, drops an armed set that is no longer visible). `savePayload` refuses `layout_item_hidden` via `hiddenNewSeatSets` and passes shapes to `validateLayoutSave`. `saveDone` keeps `seatSets` | AC4, AC5 | no |
| `src/lib/layout-editor/editor-state.test.ts` | New cases | R5 | no |
| `src/lib/layout-editor/reachability.ts` | `walkGrid(layout, lookup, draftShapes(draft))` (SIM-105 signature) | Pass shapes in the editor (SIM-105 A2) | no |
| `src/lib/layout-editor/reachability.test.ts` | Add a chair-only reachability case | R5 | no |
| `src/lib/validate/layout.ts` | `validateLayoutSave(body, lookup, shapes?: Readonly<Record<string, SeatShape>>)`: seats whose id has an entry get `shape` before `checkLayoutRules`. Remove the `SEAT_SPRITES` export if nothing outside this file still imports it after this ticket (else leave it) | Client dry run of a chair-only/desk-only seat (SIM-105 sprite rule) | no |
| `src/lib/validate/layout.test.ts` | Add a case: chair-only seat passes with `shapes`, and fails `layout_unknown_sprite` without | R5 | no |
| `src/lib/map-items/library.ts` | Replace `SEAT_SPRITES.map(...)` (l.57) with a local `DESK_ITEMS` constant, the same pattern as `CHAIR_ITEMS` (l.16). Library literals are allowed (SIM-105 A1 (b)) | SIM-105 A2: SIM-108 removes `SEAT_SPRITES` use here | no |
| `src/lib/validate/seat.ts` | `SeatAddValue = { count; seatSetId: string \| null }`. `validateSeatAdd` accepts optional `seatSetId` (absent or null → null; canonical uuid; else 400 field `seatSetId`) | AC2, AC4 | no |
| `src/lib/validate/seat.test.ts` | New cases | R5 | no |
| `src/server/seats/seats.ts` | `addSeats(..., count, seatSetId: string \| null = null)`. When set, after `lockRoom`: `select hidden from seat_sets where org_id = $1 and id = $2 for key share`. No row or hidden → `refuse(422, "layout_item_hidden")`. The insert writes `seat_set_id` (`$5::uuid`, null lets the SIM-104 trigger default it). Audit meta gets `seatSetId`. `Refusal.code` gets `"layout_item_hidden"` | AC2, AC4, R6, R7 | no |
| `src/server/seats/seats.test.ts` | New unit cases (SQL order, scope, no write on refusal) | R5, R6, R7 | no |
| `src/server/seats/seats.db.test.ts` | New DB cases (CI `pnpm test:db`) | AC2, AC4 | no |
| `src/app/api/rooms/[id]/seats/route.ts` | `POST` passes `v.value.seatSetId` to `addSeats` | AC2 | no |
| `src/app/api/seats/seats-routes.test.ts` | l.182 expectation becomes `[ID, 2, null]`; add a `seatSetId` pass-through case and a bad `seatSetId` → 400 case | R5 | no |
| `src/ui/seats/seats-api.ts` | `add(roomId, count, seatSetId?: string \| null)`. The body is `{ count }`, plus `seatSetId` only when it is a string | AC2 (fits `SaveApi`) | no |
| `src/ui/seats/seats-api.test.ts` | New body cases | R5 | no |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | `seatSetsApi = useMemo(() => createSeatSetsApi(apiFetch))`, `seatSets = useList(seatSetsApi.list)`, passed to `LayoutEditor` | AC1 data | no |
| `src/ui/roomlayout/LayoutEditor.tsx` | New prop `seatSets: { status; items: SeatSetDto[]; reload }`. Dispatch `seatSets`. Palette groups = `[seatSetPalette(...), ...catalogPalette(...)]`. `armed` and `onArm` use `toolPaletteKey` and `e.set`. `toolName` comes from the armed entry's name. Palette status merges both loads, and Retry reloads both. `placedArtEntries(..., draftShapes(draft))`. On a failed save with `layout_item_hidden`, call `seatSets.reload()`. Pass `hiddenSets` to `EditorWarnings`. Removes l.123/239 literals | AC1, AC2, AC4 | no |
| `src/ui/roomlayout/Palette.tsx` | Key, `aria-pressed` and React key by `paletteEntryKey(e)`. Seat-set entries get an accessible name and a preview (`ItemSwatch` per part). New optional props `atlas`, `catalogImages`, `previewItems`. Fix the l.18 doc comment | AC1 | no |
| `src/ui/roomlayout/Palette.test.tsx` | Seat-set entry cases | AC1 (ticket "component test of the palette") | no |
| `src/ui/roomlayout/ItemSwatch.tsx` (new) | Move `ImageSwatch` and `Swatch` from `FloorPicker.tsx:16-68` unchanged, exported as `ItemSwatch({ item, atlas, catalogImages, label })` | Preview reuses the existing art code, no new drawing | no |
| `src/ui/roomlayout/FloorPicker.tsx` | Import `ItemSwatch`; no behaviour change | Move | no |
| `src/ui/roomlayout/EditorCanvas.tsx` | `buildDrawList(..., { items, image, shapes: draftShapes(draft) })` (l.93-100) | Pass shapes in the editor (SIM-105 A2) | no |
| `src/ui/roomlayout/EditorWarnings.tsx` | Optional `hiddenSets?: readonly string[]` renders a separate `role="alert"` block | AC4 (Q2 default) | no |
| `src/ui/roomlayout/EditorWarnings.test.tsx` | New case | R5 | no |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` | Palette expectation for the removed catalog seat row (A6); chair-only name case | R5 | no |
| `src/ui/copy/roomlayout.ts` | `palette.seatGroup`, `palette.seatModes` (`satisfies Record<SeatSetMode, string>`), `palette.seatEntryLabel(name, mode)`. `warnings.hiddenSets(names)`. `itemName` takes an optional `set` and names a chair-only seat "New seat" / "Seat <code>" | D36, AC3, AC4 | no |

Not changed: `src/server/layout/save.ts` and `layout.ts` (SIM-105), `src/lib/seat-sets/{shape,types}.ts` (SIM-105/SIM-106, imported only), `src/ui/mapItems/seat-sets-api.ts` (SIM-107, imported only; see A3), `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `save-errors.ts` (`layout_item_hidden` exists and is already `invalid`, `save-errors.ts:10`; Q3 default). No High path.

## Data model / migration
None. `seats.seat_set_id`, its composite FK `(org_id, seat_set_id)` and the default trigger exist (`db/migrations/20261203120000_seat_sets.sql:33-36, 60-68`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/{id}/seats` | Additive: `{ count: 1..50, seatSetId?: uuid \| null }` (strict keys). Absent or null = today: the trigger stores the org default (old clients, `AddSeatsDialog` and the previous image keep working, R2) | unchanged: 201 `{ items: SeatDto[] }` | New: 422 `layout_item_hidden` when the set is hidden, unknown, or of another org (one code, no existence leak, R6). 400 `invalid_request` for a non-uuid `seatSetId`. All other codes are unchanged; 401/403 come only from `withAuth` (R7) | unchanged (Admin) |
| PUT | `/api/rooms/{id}/layout` | **Unchanged** (no `seatSetId`; the server reads each seat's set, SIM-105) | unchanged | unchanged (SIM-105 adds 422 `layout_item_hidden` for a stored-unplaced seat of a hidden set) | unchanged |
| GET | `/api/seat-sets` | consumed as SIM-106 defines it (all sets, hidden included, default first) | — | — | any member |
| GET | `/api/rooms/{id}/layout` | consumed: SIM-105's `seatShapes` | — | — | — |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `seat-sets.test.ts › toShapeRef: valid DTOs per mode → ref with setId; inconsistent keys → null` | shape mapping |
| `seat-sets.test.ts › seatSetOf: item without set → STANDARD_REF (setId null)` | AC5 default |
| `seat-sets.test.ts › draftShapes keys by seatId, else by local key; fixtures absent` | draw/walk/art ids |
| `seat-sets.test.ts › hiddenNewSeatSets: new seat of a hidden set → [name]; a seat taken from the baseline tray with a hidden set → [name]; a placed seat of a hidden set → []; unknown setId → []; names unique, sorted` | AC4 |
| `draft.test.ts › draftFromLayout keeps seatShapes on items and tray refs; missing entry → no set (Standard)` | AC5, tray restore |
| `draft.test.ts › placeSeat desk_chair equals placeItem("desk.single") except the set` | AC5 |
| `draft.test.ts › placeSeat desk-only: spot tile off the grid → layout_out_of_bounds; spot under a blocking fixture → layout_overlap` | AC2 footprint |
| `draft.test.ts › placeSeat chair-only at (0,0) and (w-1,h-1) ok; sprite = chair key; on a blocking fixture → layout_overlap; never layout_fixture_on_desk` | AC2, AC3 |
| `draft.test.ts › chair-only seat: moveItems, rotateItems 0→90→180→270→0, deleteItems puts {id, code, set} in removed` | AC3 |
| `draft.test.ts › placeFromTray restores the tray ref's set and uses its anchor sprite` | tray restore |
| `tiles.test.ts › itemAt and footprintBox of a chair-only seat cover only its tile` | AC3 hit-test |
| `place-tool.test.ts › tryPlace with a set tool per mode (desk_chair, desk, chair): key n:<k>, item set = tool set, sprite = anchor; seat_limit still counts all seats and the tray` | AC2 |
| `place-tool.test.ts › placementPreview: chair-only ghost 1×1, desk modes 2×1; ok false where the desk-only spot is off the grid` | AC2 |
| `place-tool.test.ts › sameTool: two set tools equal only for the same setId; nextTool keeps a set tool; reconcileTool drops a set tool whose id is not visible` | AC1 |
| `place-tool.test.ts › a fixture tool with a desk or chair key → layout_unknown_sprite` | guard without `SEAT_SPRITES` |
| `palette.test.ts › seatSetPalette: hidden excluded; default first then byName ("Bàn đứng" before "Ghế"); duplicate id once; bad shape dropped; empty → null` | AC1 |
| `palette.test.ts › catalogPalette lists only fixture rows (a seat row is ignored)` | AC1 (no duplicate) |
| `palette.test.ts › paletteEntryKey / toolPaletteKey: seat:<id> for sets, sprite for fixtures, null for a tray tool` | armed key |
| `save-plan.test.ts › createGroups: two sets interleaved → two groups in first-appearance order, keys in add order; Standard placeItem → seatSetId null` | AC2 |
| `save-run.test.ts › two sets: add calls carry each group's seatSetId; seq mapping per group; PUT seat ids are the created ids` | AC2 |
| `save-run.test.ts › add refused layout_item_hidden for the second group: first group's seats keep ids (progress, reset true), code layout_item_hidden, stage create` | AC4 partial progress |
| `save-run.test.ts › Standard-only save: seatSetId null on every add, PUT body equal to today's` | AC5 |
| `save-run.test.ts › chair-only seat_not_empty restore: map when the tile is free, else tray, set kept` | AC3 SEA-01 |
| `editor-state.test.ts › Standard view with seatShapes: not dirty; savePayload value equals the one without seatShapes` | AC5 |
| `editor-state.test.ts › seatSets action: stores sets; an armed set that became hidden is disarmed; a fixture tool stays` | AC1 |
| `editor-state.test.ts › savePayload: new seat of a hidden set → {reason invalid, code layout_item_hidden}; editorFlags.saveBlock invalid` | AC4 |
| `editor-state.test.ts › place with a chair-only set then savePayload ok (shapes reach the dry run)` | AC2 |
| `reachability.test.ts › chair-only seat beside a door is reachable (shapes passed to walkGrid)` | shapes wiring |
| `validate/layout.test.ts › validateLayoutSave with shapes accepts a chair-only seat; without shapes → layout_unknown_sprite` | dry run |
| `validate/seat.test.ts › validateSeatAdd: seatSetId absent/null → null; canonical uuid ok; non-uuid, number, uppercase-invalid → field seatSetId` | AC2 boundary |
| `seats.test.ts › addSeats with seatSetId: set read "… where org_id = $1 and id = $2 for key share" after the room lock and before the counter update; insert values carry the id` | R6, lock order |
| `seats.test.ts › addSeats hidden or missing set → 422 layout_item_hidden; no counter update, no insert, no audit` | AC4, R7 |
| `seats.test.ts › addSeats without seatSetId issues no seat_sets read (SQL list as before)` | AC5 |
| `seats.db.test.ts › seatSetId absent → seat_set_id = org default; visible non-default set → stored; audit meta seatSetId` | AC2 |
| `seats.db.test.ts › hidden set → 422 layout_item_hidden, no rows, room counter unchanged; another org's set id → 422, nothing written` | AC4, R6 |
| `seats-routes.test.ts › POST passes seatSetId; bad seatSetId → 400 before the service` | route |
| `seats-api.test.ts › add body {count} without a set or with null; {count, seatSetId} with a set` | client |
| `Palette.test.tsx › seat set entries: aria-label "<name>, <mode>", aria-pressed for armed "seat:<id>", preview aria-hidden with 2/1/1 swatch slots for desk_chair/desk/chair, search by set name ("bàn" finds "Bàn đứng")` | AC1 |
| `EditorWarnings.test.tsx › hiddenSets ["Bàn đứng"]: role=alert block with the name, renders even without noDoor/unreachable; empty → nothing extra` | AC4 |
| `LayoutEditorViews.test.tsx › inspector names a chair-only seat "Seat <code>" and a new one "New seat"` | AC3 label |

## Approach
Build after SIM-105, SIM-106 and SIM-107 are merged (A1-A3). Steps 1-6 are slice **108a**, steps 7-10 are slice **108b** (see Split proposal).

1. **Seat shape on the draft (lib).** `src/lib/layout-editor/seat-sets.ts`:
   - `STANDARD_REF = { ...STANDARD_SEAT_SHAPE, setId: null }`.
   - `seatSetOf(x: { set?: SeatShapeRef }) = x.set ?? STANDARD_REF`.
   - `toShapeRef(dto: SeatSetDto)` returns `toSeatShape(dto.mode, dto.deskKey, dto.chairKey)` plus `setId: dto.id`, or null.
   - `draftShapes(draft): Record<string, SeatShape>` over seat items, keyed by `seatId ?? key` (the same ids as `draftToRoomLayout`).
   - `hiddenNewSeatSets(draft, baseline, sets): string[]`. A seat is "new" when `seatId === null` or `baseline.tray` holds its id (stored unplaced, as SIM-105's server rule). It counts when its set id is in `sets` with `hidden: true`. The result is the unique set names, sorted with `localeCompare(…, "en")`.
2. **Draft (`draft.ts`).**
   - `draftFromLayout(layout, unplaced, seatShapes = {})`: seat items and tray refs get `set: seatShapes[id]` when present. Otherwise there is no `set`, which means Standard; old fixtures and tests keep their exact shape.
   - `placeSeat(draft, set, x, y, rotation = 0, lookup)`: item `{ key: n:<k>, kind: "seat", sprite: anchorKey(set), set, … }`, then `checked`.
   - `placeItem`: `sprite === STANDARD_SEAT_SHAPE.deskKey` → `placeSeat(draft, STANDARD_REF, …)` without a stored `set`. That keeps existing tests and `isDirty` identical. Otherwise it places a fixture.
   - `placeFromTray`: `sprite = anchorKey(seatSetOf(ref))`, carry `ref.set`.
   - `deleteItems`: removed refs keep `set` (only when present).
   - `rulesInput`: `seats: items.filter(seat).map(i => ({ ...i, shape: seatSetOf(i) }))`.
   - Move, rotate and hit-test work unchanged: the item's `sprite` is the anchor (the chair key for chair-only, SIM-105). `spriteInfo(chairKey).directional` gives 4 rotations, and the catalog footprint gives 1×1. `restoreRemovedSeat` (`save-plan.ts:94-106`) restores the set through `placeFromTray`.
3. **Place tool (`place-tool.ts`).**
   - `Tool` desk kind becomes `{ kind: "desk"; set?: SeatShapeRef }` (absent = Standard; existing tests keep `{ kind: "desk" }`).
   - `sameTool`: desk tools are equal when `(a.set?.setId ?? null) === (b.set?.setId ?? null)`.
   - `tryPlace` desk: same `seat_limit` count, then `placeSeat(draft, seatSetOf(tool), …)`.
   - Fixture guard: `!FIXTURE_GROUPS.includes(spriteInfo(sprite)?.group ?? "")` → `layout_unknown_sprite`, before `placeItem`.
   - `placementPreview`: sprite = `anchorKey(seatSetOf(tool))` for desk tools.
   - `reconcileTool(tool, draft, visibleSetIds?)`: when given, a desk tool whose `set.setId` is not in it → null.
4. **Save (`save-plan.ts`, `save-run.ts`).**
   - `createGroups(draft, createKeys)` groups by `seatSetOf(item).setId` in first-appearance order. `planSave` is unchanged.
   - `runSave` create stage: `for group of createGroups(...)`, then `for chunk of 50`, then `api.add(roomId, chunk.length, group.seatSetId)` and `assignCreatedSeats(draft, chunk, r.value)`. Each call is mapped by its own `seq` order, so groups cannot mix (API consult risk). `created` counts across groups. Progress and retry are unchanged.
   - Dry run: `validateLayoutSave(built.value, input.footprints, draftShapes(draft))`.
   - Codes: seats are numbered per group, so a set placed later but grouped first can get lower codes (A7).
5. **Seats POST (server, R1/R6/R7).**
   - `validateSeatAdd` keys: `count`, `seatSetId`.
   - `addSeats`:
     1. `lockRoom`.
     2. If `seatSetId !== null`: `orgQuery(c, scope, "select hidden from seat_sets where org_id = $1 and id = $2 for key share", [seatSetId])`. No row, or `hidden` → `throw refuse(422, "layout_item_hidden")` (inside the tx, before any write).
     3. Allocate seqs.
     4. `insert into seats (org_id, room_id, seq, code, seat_set_id) select o.org_id, $2::uuid, v.seq, v.code, $5::uuid …`.
     5. Audit `meta: { code, room, seatSetId }`.
   - Lock order: room → seat_sets. It never takes the seats-then-sets path of SIM-105's save in reverse. SIM-106 `for update` on a set conflicts with `for key share`, so a concurrent hide waits or is seen.
   - The route passes `v.value.seatSetId`. The client `seats-api.add` omits the key when null.
6. **Shapes in the editor (SIM-105 A2).**
   - `validateLayoutSave(body, lookup, shapes?)` attaches `shape: shapes[s.id]` when present.
   - `savePayload` uses `draftShapes(withPlaceholderSeatIds(draft))`.
   - `reachability.draftWarnings` → `walkGrid(layout, lookup, draftShapes(draft))`.
   - `EditorCanvas` → `art.shapes`.
   - `LayoutEditor` → `placedArtEntries(…, draftShapes(draft))`.
   - `library.ts`: `const DESK_ITEMS: readonly string[] = ["desk.single"]` replaces `SEAT_SPRITES` (l.57).
   - `palette.ts paletteEntries()`: seat entries from `LIBRARY_ITEMS.filter(i => i.kind === "seat")`.
   - Remove `SEAT_SPRITES` imports from `draft.ts`, `place-tool.ts` and `palette.ts`. Delete the export in `validate/layout.ts` if unused.
7. **Palette data (`palette.ts`).**
   - `seatSetPalette(sets, group): { group; entries } | null`:
     - visible sets only, valid `toShapeRef` only, one per id;
     - sorted `isDefault` first, then `byName`, then id;
     - entry `{ sprite: anchorKey(ref), name: set.name, kind: "seat", group, directional: spriteInfo(anchor)?.directional ?? false, set: ref }`.
   - `catalogPalette` keeps `kind === "fixture"` rows only (seat rows would duplicate the set group).
   - `paletteEntryKey(e) = e.set ? "seat:" + e.set.setId : e.sprite`.
   - `toolPaletteKey(tool)`: fixture → sprite; desk with set → `seat:<id>`; else null.
8. **Editor state (`editor-state.ts`).**
   - `seatSets` in the state; `initEditor(view, palette, sets = [])` passes `view.seatShapes ?? {}`.
   - Action `seatSets`: set the list and `tool: reconcileTool(state.tool, present, visibleIds(sets))`.
   - `savePayload`: after `planSave`, `hiddenNewSeatSets(draft, state.baseline, state.seatSets).length > 0` → `{ ok: false, reason: "invalid", code: "layout_item_hidden" }`.
   - `saveDone`: `initEditor(view, state.palette, state.seatSets)`.
9. **UI.**
   - `LayoutEditorPage`: `createSeatSetsApi` (SIM-107) plus `useList` (`src/ui/groups/useList.ts`, `load` stable through `useMemo`).
   - `LayoutEditor`:
     - `seatSets` prop; effect dispatches `seatSets`;
     - `groups = useMemo(() => [seatSetPalette(seatSets.items, copy.palette.seatGroup), ...catalogPalette(palette.items)].filter(Boolean))`;
     - palette status: `error` if either failed, `loading` if either loads, else `ready`; `onRetry` reloads both;
     - `armed = toolPaletteKey(tool)`; `onArm(e)` → `e.set ? { kind: "desk", set: e.set } : { kind: "fixture", sprite: e.sprite }`;
     - `toolName`: fixture as today; desk tool → the armed entry's name; tray → `itemName` with the tray ref's set;
     - after `runSave` fails with `layout_item_hidden`, call `seatSets.reload()` (this refreshes `hiddenNewSeatSets`);
     - `<EditorWarnings … hiddenSets={hiddenNewSeatSets(draft, state.baseline, state.seatSets)} />`.
   - `ItemSwatch.tsx`: a pure move from `FloorPicker`.
   - `Palette.tsx`:
     - `key` and `aria-pressed` via `paletteEntryKey`;
     - seat-set entries render `aria-label={c.seatEntryLabel(name, c.seatModes[mode])}`;
     - a preview `<span aria-hidden="true" className="flex gap-0.5">` holds an `ItemSwatch` for the desk row (desk modes) and the chair row (chair modes), looked up in `previewItems` (the editor's `artItems` by key; a missing row renders the empty slot), then the name.
   - `EditorWarnings`: if `hiddenSets.length > 0`, render a separate `<div role="alert">` (danger tint) with `copy.hiddenSets(names)`, before the non-blocking status block.
   - Copy (`roomlayout.ts`, English, no diacritics):
     - `seatGroup: "Seats"`;
     - `seatModes: { desk_chair: "desk and chair", desk: "desk only", chair: "chair only" }`;
     - `seatEntryLabel: (name, mode) => \`${name}, ${mode}\``;
     - `hiddenSets: (names) => \`Can't save: new seats use a hidden seat set (${names.join(", ")}). Remove them, or show the set again on the Map items page.\``;
     - `itemName`: a chair-mode `set` gives "New seat" / `Seat ${code}`, otherwise as today.
10. **Rules.**
    - R1: `src/lib/**` imports only lib (`seat-sets/shape`, `seat-sets/types`, `map-items/library`). The UI imports `@/lib/**` and `../mapItems/seat-sets-api`. Only the route imports `@/server/seats` (`pnpm check:layers`).
    - R2: no schema change; the POST field is additive.
    - R6: the set read is `org_id = $1`; another org's id is refused like a hidden one.
    - R7: 422 thrown in the tx before any write; no 401/403 outside `withAuth`.
    - R3: no config. R4: no set switching (SIM-112), no map wiring (SIM-109), no per-set art (SIM-111).
    - R5: the tests above. Run every Check in `loop.config.md`; `pnpm test:db` runs in CI.

## Specialist input used
- Frontend 1, API 1-3 (the PUT never creates seats; the set rides on the seats POST): adopted, and the ticket line is reworded.
- Frontend 2, API A (grouped create, `seq` mapping per group): adopted as `createGroups` plus a per-call `assignCreatedSeats`. `planSave`'s shape is kept to avoid churn in existing tests.
- Frontend R-A (`seatSetId` on `EditorItem`/`SeatRef`): adopted as an optional `set: SeatShapeRef` (SIM-105's type), not a bare id. Draft operations, rules, draw and walk then need no lookup, and existing literals stay valid.
- Frontend R-B (new `{ kind: "seat"; setId }` tool): **modified**. The kind stays `"desk"` with an optional `set`, so the existing `{ kind: "desk" }` tests and the `seat_limit` path stay unchanged (AC5).
- Frontend R-C (`seatSetPalette`, key `seat:<id>`, accessible name, preview via existing art components): adopted. The preview reuses `FloorPicker`'s swatch, moved to `ItemSwatch.tsx`.
- Frontend R-D, API A (server: optional `seatSetId`, org scope, hidden → 422, absent → default): adopted. Lock `for key share` and audit meta as API A.
- Frontend R-E (chair-only selected, moved, rotated by its chair tile): met by the anchor-sprite model (SIM-105). No separate hit-test code; `itemName` is fixed.
- Frontend R-F, API C (hidden check at POST, `layout_item_hidden`, editor warning, refresh the sets): adopted, plus a client pre-check (API risk "dry run should refuse a set the client knows is hidden"). The PUT defence is SIM-105's, not repeated here.
- Frontend R-G (Standard regression, `normalised` both sides): adopted. An absent `set` means Standard, so a load without `seatShapes` is byte-identical.
- Frontend R-H (loader mirroring `palette.items`): adopted via SIM-107's client plus the existing `useList`.
- Frontend Q5 (`PlacePanel` x,y = chair tile): adopted. The anchor is the chair tile, so no code is needed.
- API B (no `seatSetId` in the PUT): adopted. API D/E: covered by SIM-105.
- API Q3 (`count` limit): kept; the client chunks at 50 per group.

## Assumptions
- **A1, SIM-105 (`work/tickets/SIM-105/plan.md`, READY).**
  - Names used: `SeatShape`, `SeatShapeRef`, `STANDARD_SEAT_SHAPE`, `anchorKey`, `toSeatShape` (`src/lib/seat-sets/shape.ts`), `MapView.seatShapes`, `art.shapes` in `buildDrawList`, `walkGrid(layout, lookup, shapes)`, `placedArtEntries(layout, items, shapes)`, and `checkLayoutRules` seats with `shape?`.
  - A chair-only seat's `sprite` is the chair key.
  - Per SIM-105 A2, SIM-108 owns:
    - the editor literals and `SEAT_SPRITES` (incl. `map-items/library.ts`);
    - carrying the set on seat creation (seats POST, hidden-set refusal there);
    - restoring a tray seat's set from `seatShapes[id].setId`;
    - passing shapes in the editor;
    - the editor warning for the 422.
  - The PUT body is unchanged, and SIM-108 does not edit `save.ts`.
  - SIM-105 A1 (c) lets the editor files keep literals, but this plan removes them all anyway (AC5 row).
- **A2, SIM-106 (`work/tickets/SIM-106/plan.md`, READY).**
  - `GET /api/seat-sets` returns `{ sets: SeatSetDto[] }` to any member, hidden sets included, default first.
  - `SeatSetDto` is `{ id, name, mode, deskKey, chairKey, hidden, isDefault }`.
  - SIM-106 edits lock the set `for update`, which serializes with this plan's `for key share`.
  - No SIM-106 error code is used here.
- **A3, SIM-107 (`work/tickets/SIM-107/plan.md`, READY).** The editor imports `createSeatSetsApi` from `src/ui/mapItems/seat-sets-api.ts` (SIM-107 A4) and uses only `list()`. SIM-107 is ahead of SIM-108 on the board, so it merges first. If it has not merged when SIM-108 starts, the implementer creates that file with only `list` and SIM-107's exact signature, and records the expected rebase in the impl log.
- **A4.** "Placed anew" = a new seat, or a seat stored unplaced (in the baseline tray). This matches SIM-105's PUT rule. A placed seat of a hidden set moves and saves freely.
- **A5.** An unknown or other-org `seatSetId` gives the same 422 `layout_item_hidden` as a hidden set. Sets are never deleted, so only a forged or cross-org id reaches it, and one code avoids an existence leak (R6).
- **A6, existing test edits (allowed, each a direct consequence).**
  - `palette.test.ts` and `LayoutEditorViews.test.tsx` (l.198-225): catalog seat rows no longer form a palette group; the "Desks" group and its button go.
  - `seats-routes.test.ts` l.182: `[ID, 2]` → `[ID, 2, null]`.
  - No other existing expectation changes.
- **A7.** New seats are created one group per set, in the order each set first appears. Codes follow that order, not strict placement order across sets. Inside one set, the order is as today.
- **A8, hotspots.**
  - `src/lib/validate/layout.ts`, `src/lib/sprites/*` callers and `map-view.ts`: SIM-105 (merges first; rebase).
  - `src/ui/roomlayout/EditorCanvas.tsx`: SIM-109 edits `RoomMap.tsx`, not this file.
  - `src/server/seats/seats.ts`, `src/lib/validate/seat.ts`: no other open ticket.
  - `src/ui/copy/roomlayout.ts`: SIM-109 may add marker copy; append-only, trivial rebase.
  - SIM-093.3 (IN_PROGRESS) does not touch these files. SIM-112 (BACKLOG) will build on `EditorItem.set`.
- **A9.** Seat-set previews use the item art of the set's desk and chair (per-set art is SIM-111). Without an atlas (tests, loading), the preview slot is empty and the name still shows.

## Blocking questions
For the batch round. The plan follows each default and does not stop.
1. **Palette preview.** Default: a small thumbnail per entry, built from the set's desk and chair item art (reusing the floor swatch), next to the name. Alternative: name-only entries for now, with thumbnails added with SIM-111.
2. **Where the hidden-set refusal shows.** Default: a blocking `role="alert"` block at the top of `EditorWarnings`, naming the set(s), with Save disabled before any call. A server 422 (stale palette or a concurrent hide) also shows the existing save banner message and refreshes the sets so the block appears. Alternative: the save error banner only (no client pre-check).
3. **Error code.** Default: reuse `layout_item_hidden` (already in `API_ERROR_CODES`, `save-errors.ts` "invalid" and `copy/api.ts:33`; the same code as SIM-105's PUT). Alternative: a new `seat_set_hidden` (422) with its own copy. That adds edits to `src/lib/api/error.ts` and `src/ui/copy/api.ts`, a hotspot with SIM-106 and SIM-093.3.
4. **Seat group name in the palette.** Default: a fixed copy heading "Seats", listed first. Alternative: the Admin's catalog group name of the default set's desk item.

## Split proposal
Estimate about 520 changed product lines plus tests:
- lib ≈ 260: draft 40, place-tool 30, palette 50, seat-sets 60, save 30, editor-state 40, validate 10;
- server ≈ 40;
- UI and copy ≈ 220, of which about 55 are a pure move into `ItemSwatch.tsx`.

This is above the ~400 guide. Run it as one cycle only if the implementer stays near this estimate. Otherwise the fallback split is:
- **108a (Approach 1-6): seat set through the save.** `EditorItem`/`SeatRef` set, draft/tray restore, place-tool with an optional set, grouped create, seats POST `seatSetId` with the hidden 422, shapes in the editor, the `SEAT_SPRITES`/literal removal. Ships with the palette still showing Standard only (the desk tool without a set). It covers AC3, AC5 and the server half of AC2/AC4.
- **108b (Approach 7-9): palette per set and warnings.** `seatSetPalette`, palette previews, the sets loader, the `seatSets` action, the client hidden-set pre-check and `EditorWarnings`. It covers AC1 and the UI halves of AC2/AC4.

If split, 108a's Files are every row above except `Palette.tsx`/`.test.tsx`, `ItemSwatch.tsx`, `FloorPicker.tsx`, `LayoutEditorPage.tsx`, `EditorWarnings.tsx`/`.test.tsx` and the palette/warning copy, which go to 108b.
