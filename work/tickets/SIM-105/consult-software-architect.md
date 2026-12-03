# Consult — software-architect (SIM-105)

## SIM-105 consult (software architect): seat parts from the seat's set

Read-only consult. Main files read: `work/tickets/SIM-105/ticket.md`, `work/decisions.md` D107, `docs/spec-v1.md` lines 555-559, 592-597 and 637-665, `db/migrations/20261203120000_seat_sets.sql`, `src/lib/validate/layout.ts`, `src/lib/sprites/{placement,resolve-layout,walk-path,item-art,layout,avatar}.ts`, `src/server/layout/{layout,save}.ts`, `src/server/seat-sets/seat-sets.ts`, `src/lib/seat-sets/types.ts`, and the SIM-106, SIM-108 and SIM-109 tickets.

### Findings
1. **The chair rule is copied in four places, each with `chair.office` hardcoded.**
   - `chairFor` (`placement.ts:62-80`) returns `chair.office.<dir>`.
   - It is called from `validate/layout.ts:229`, `resolve-layout.ts:96`, `walk-path.ts:69` and `placement.ts:390`.
   - `placement.ts:391` and `item-art.ts:115` hardcode `chair.office` again.
   - The avatar's facing comes from the chair key's text: `avatarView(chairKey)` checks for `.n` (`avatar.ts:52`; also `walk.ts:118` and `placement.ts:518`). A desk-only seat has no chair key, so this breaks for desk-only seats unless facing becomes a direction.
2. **Seat sprites are fixed in code.**
   - `SEAT_SPRITES = ["desk.single"]` (`validate/layout.ts:46`) controls which seat sprites are accepted (`spriteOk`).
   - It is also imported by editor code that SIM-108 owns: `layout-editor/{draft,palette,place-tool}.ts` and `map-items/library.ts`.
3. **Where a seat's set comes from today.**
   - Neither `RoomLayout`/`Placement` nor the save body (`parseShape` requires the exact keys `id, sprite, x, y, rotation`) carries a set.
   - The only source is `seats.seat_set_id`. It is nullable, and the `seats_default_seat_set_trg` trigger fills it with the org's default set on insert.
   - `saveRoomLayout` never creates seats, so a "new placement" in SIM-105 means a seat stored with `tile_x is null` that the payload now places.
4. **Read and save.**
   - `layout.ts:115-117` always loads the `desk.single`, `floor.wood` and `chair.office` catalog rows, and `layout.ts:200` adds `chair.office` to the used keys whenever the room has any seats.
   - `save.ts:121`: the `!== "desk.single"` exemption has no real effect. The hidden-key set is only compared against fixtures and floors, and seats are not fixtures.
5. **Fallback placement uses literals.**
   - `resolve-layout.ts:140-147` uses `desk.single` at rotation 0 for the fallback pitch slot.
   - `default-layout.ts:19` (not in the ticket's file list) uses the same literal for unsaved rooms.
6. **Chair tiles are reserved but do not block.**
   - `chair.office.*` has `blocks: false`. Chair cells are only checked against blocking footprints and against other chairs.
   - So a non-blocking fixture may sit on a chair tile today.
   - `fixturesOnDesks` uses the seat's `sprite` footprint. A chair-only seat whose `sprite` is the chair key would therefore count as a "desk", which is wrong.
7. **Existing exact-match tests that a new field on seats would break.** `layout.db.test.ts:147` (`res.layout.seats` toEqual) and `map-view.test.ts:40`. AC1 says existing tests stay unchanged, which argues against adding a field to `RoomLayout.seats`.
8. **AC5 does not fit the ticket's scope.** `"desk.single"`/`"chair.office"` literals also remain in:
   - editor files (SIM-108): `draft.ts:138`, `place-tool.ts:45,65`, `LayoutEditor.tsx:123,239`, `Palette.tsx:18`;
   - `default-layout.ts`;
   - demo scenes: `signin-scene.ts`, `small-world-scenes.ts`, `app/dev/roommap/fixture.ts`.
9. **SIM-109 overlaps with this ticket.** SIM-109 AC1 ("desk-only seats draw only the desk; chair-only seats draw only the chair") repeats SIM-105 AC2 and AC3 in `placement.ts`.

### Recommendations
- **R1, one source for a seat's shape (AC1, AC5; D107 (2)-(5)).**
  - Add `SeatShape = { mode, deskKey, chairKey }` and one `STANDARD_SEAT_SHAPE` constant to `src/lib/seat-sets/types.ts`. The constant mirrors the migration seed and is the only lib literal, counting as "the default set seed" for AC5.
  - Add a pure `seatParts(p, shape, lookup)` in `src/lib/sprites/seat-parts.ts`. It returns:
    - `desk: { key, x, y, w, d } | null`;
    - `chair: { key, x, y } | null`, the drawn chair;
    - `spot: { x, y, dir, pose: "sit" | "stand" }`;
    - `reserved` cells (desk footprint if it blocks, plus the spot cell);
    - `deskCells` (only for desk modes, used by `fixturesOnDesks`);
    - `box`, the seat box (the desk, or the chair tile for chair-only).
  - The near-side, centred position from `chairFor` (OQ-86) becomes the single function behind `spot`.
  - Chair-only: the anchor is the chair tile, the size is fixed at 1×1, and the chair frame is `resolveFrameKey(chairKey, rotation)`. Rotation 180 then looks like a Standard chair.
  - Avoid an import cycle (placement → seat-parts → placement): move `ROTATION_TO_DIR` and `resolveFrameKey` into a small `sprites/frame-key.ts` and re-export them from `placement.ts`, so existing imports stay valid. `library.ts:97-99` shows the project already avoids load-order cycles.
- **R2, how the shape reaches pure code (AC1). I recommend option (a).**
  - **(a) Recommended:**
    - `LayoutRulesInput` seat items get an optional `shape?`; when it is missing, Standard applies. Ids stay out of the rules input.
    - `LayoutResponse` gets a side map `seatShapes: Record<seatId, SeatShape & { setId }>`, the same pattern as `seatViews`/`seatDevices`.
    - `buildDrawList`, `walkGrid` and `placedArtEntries` take an optional shape lookup that defaults to Standard.
    - Result: `RoomLayout`, `LayoutSaveValue`, the save request body and every existing fixture and toEqual stay as they are (AC1).
    - Do not send the set's hidden flag in the GET response (same as D67 (2) for items).
  - **(b) Alternative:** put the set inline on each `RoomLayout` seat. Simpler signatures, but it changes the response and breaks Finding 7's tests and the dev and scene fixtures.
- **R3, validator (AC2, AC3).**
  - `spriteOk(seat)`: replace the `SEAT_SPRITES` check with "sprite equals the shape's anchor key" (desk key for the desk modes, chair key for chair-only).
  - Bounds and overlap use `seatParts().reserved`. A desk-only seat reserves the spot exactly as a chair tile does today, including the rule that non-blocking fixtures are not checked against chair tiles (Finding 6). A chair-only seat reserves only its own tile.
  - `fixturesOnDesks` uses `deskCells` only, so a chair-only seat has none.
  - Keep `SEAT_SPRITES` exported, unchanged, for the editor until SIM-108 removes it. Otherwise the editor breaks in between.
- **R4, resolve-layout and default-layout.** Fallback slots use the seat's shape: the desk key at rotation 0 for the desk modes, and the chair key at rotation 180 for chair-only. The 3×2 pitch still fits, because D107 fixes desks at 2×1. Bring `default-layout.ts` into scope, since it is needed for AC5.
- **R5, draw list, walk path, item art (AC2, AC3).**
  - `buildDrawList`:
    - Draw the desk only when `parts.desk` is set and the chair only when `parts.chair` is set, using the catalog row of the shape's `chairKey` rather than `rows.get("chair.office")`.
    - `SeatItem` and the seat box come from `parts`.
    - Replace the chair key in `seatItems` with `spot` plus `dir`.
    - Change `avatarView` to take a direction (`n` gives the back view).
  - `WalkGrid.chairs` becomes `{ x, y, dir }`, and the spot is the walk goal for every mode. The standing visuals stay in SIM-110.
  - `placedArtEntries` adds desk art only when there is a desk and chair art from the shape's `chairKey`. Per-set art stays in SIM-111.
  - For chair-only seats, skip `placeDevices`: devices sit on a desk, and placing them on a 1×1 chair tile gives odd output. The "devices here" marker stays in SIM-109.
- **R6, server read (`layout.ts`; R6 org scoping).**
  - Join `seat_sets ss on ss.org_id = s.org_id and ss.id = s.seat_set_id`. When `seat_set_id` is null, fall back to the org's default set, and to `STANDARD_SEAT_SHAPE` if the org has no default set.
  - Catalog keys: the desk and chair keys of every set the room's seats use, plus the org's default set. The tray placement in the current editor needs the default set's keys until SIM-108.
  - The `used` keys include each seat's chair key only when its mode has a chair.
  - Fill `seatShapes` and pass the shapes to `resolveLayout`.
- **R7, save (AC4; R7).**
  - Extend the locked seats select with `seat_set_id` and `tile_x is null as unplaced`.
  - Read the sets with `for share` in id order, after the seats and before `map_items`, to keep one lock order. Attach the shapes before `checkLayoutRules`.
  - A seat that was stored unplaced and whose set is hidden gives 422 `layout_item_hidden`. Placed seats of a hidden set save normally.
  - Seats are never compared against catalog hidden keys. Drop the `desk.single` exemption, so fixtures and floors keep exactly their current logic.
  - No 401/403 after a write: every refusal happens inside the transaction before the `update seats` (R7).
  - Test this with a DB test that hides a non-default set through SQL. Before SIM-108, no API path can put a seat on a non-default set.
- **R8, tests (R5).**
  - A unit table of `seatParts` cases: 3 modes × 4 rotations.
  - Validator cases: a desk-only seat's spot out of bounds or overlapping; a chair-only seat at the room edge; a fixture next to a chair-only seat being allowed.
  - Fallback slot for chair-only.
  - Draw list without the chair op or without the desk op.
  - Walk goal per mode.
  - The DB test from R7.
  - All existing fixtures run unchanged, which is the evidence for AC1.

### Risks
- **Medium: overlap with SIM-109 on `placement.ts`.** Both tickets cover drawing per mode. Proposed split: SIM-105 owns the parts-driven draw (no chair, no desk, no devices on chair-only); SIM-109 owns overlay anchoring checks, the marker and its tests. Edit SIM-109 AC1 so it says "verified" rather than "implemented".
- **Medium: SIM-106 chair swap.** For chair-only seats, `seats.sprite_key` stores the chair key, so swapping the chair (allowed by D107 (6)) leaves it stale. The read should override the placement sprite with the shape's current anchor key, so the editor sends back the current key and the next save fixes the row. Alternatively, SIM-106 updates `sprite_key` in the same transaction. Pick one and write it into both plans.
- **Medium: SIM-106's in-use count.** It should count every seat that references the set, placed or not. Otherwise a mode change can run at the same moment as the first placement. The `for share` lock in R7 covers placed seats only if SIM-106 reads with `for update`.
- **Low: the frame-key move.** Moving `resolveFrameKey`/`ROTATION_TO_DIR` touches many imports. The re-export keeps it mechanical.
- **Low: chair-only seat on a non-blocking fixture.** Keeping today's chair-tile rule (Finding 6) lets a non-blocking fixture lie under a chair-only seat. This matches current behaviour.

### Open questions
1. **AC5 scope (R4 conflict).** Literals in the editor files (SIM-108's scope), `default-layout.ts` and the demo scenes and dev fixture fall outside SIM-105's file list. Proposal: SIM-105 clears its listed files and `default-layout.ts`; SIM-108 takes the editor literals; the scenes and dev fixture import `STANDARD_SEAT_SHAPE` or are listed as accepted demo data. The orchestrator should amend AC5 or SIM-108 accordingly.
2. **AC4 overlap with SIM-108 AC4.** Proposed split: SIM-105 makes the server refuse a hidden set based on the seat's stored set; SIM-108 adds `setId` to the save request for tray seats and shows the editor warning. Should this go into both plans?
3. **R2 (a) or (b)?** I recommend (a), the side map plus optional shapes, because it keeps every existing response and test unchanged.
4. **Devices on chair-only seats.** Should SIM-105 skip them on the map as R5 proposes, or leave that to SIM-109?
