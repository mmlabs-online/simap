Status: READY

# Plan — SIM-105: Layout rules and placement take desk and chair from the seat's set

## Scope summary
- `docs/spec-v1.md` LAY-02 (l.558-559): "(D107, LAY-07 phase 2) A seat is one placed **seat set** (desk and chair, desk only, or chair only), not only one `desk.single`. Everything above applies to every set; a chair-only seat is placed and removed by its chair."
- LAY-07 phase 2 (l.644-645): "placed seats of a hidden set keep drawing and working, and a save that places a hidden set anew is refused (422)."
- LAY-07 phase 2 *Chair position* (l.653): "not configurable: one tile on the near side, centred, facing the desk, as today (OQ-86)."
- *Desk-only seat* (l.654-655): "The tile where the chair would be stays reserved (bounds and overlap checked as chair tiles are today) as the seat's standing spot. The seat box is the desk; devices draw on the desk as today (OQ-84)."
- *Chair-only seat* (l.656-658): "The seat's anchor and footprint is the 1 × 1 chair tile, rotation = the way the chair faces; the seat box is the chair tile. ... the map draws no device sprites there and shows one "devices here" marker (OQ-83, OQ-85)." (This ticket stops device sprites; the marker is SIM-109.)
- *Editor* (l.659-660), validation part only: "Validation (bounds, overlap, no fixture on a desk) uses the set's footprints."
- LAY-06 (l.595-597): "Each seat draws the desk and chair of its seat set; a desk-only seat draws no chair and a chair-only seat draws no desk. A chair-only seat draws no device sprites ..."
- `work/decisions.md` D107 (2) to (5): modes; desk is a `desk`-group item, 2 × 1; chair is a `chair`-group item, 1 × 1; chair position fixed; desk-only keeps the chair tile reserved as a standing spot; chair-only is a 1 × 1 seat at the chair, with no device sprites.
- Migration `db/migrations/20261203120000_seat_sets.sql` l.43 seeds Standard = (`desk_chair`, `desk.single`, `chair.office`). `seats.seat_set_id` is nullable, and the insert trigger fills it from the org default (l.59-68).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | For Standard seats, the validator, resolved layout, draw list, walk paths and art entries are identical to before | `pnpm test` is green. `git diff main -- 'src/**/*.test.ts' 'src/**/*.test.tsx'` shows only added tests, except `src/server/layout/save.test.ts`: there the call-sequence arrays gain one `"seat sets"` step and `kinds()` gets one regex, and no other expectation changes. These tests must pass unchanged: `validate/layout.test.ts`, `resolve-layout.test.ts`, `default-layout.test.ts`, `placement.test.ts`, `walk-path.test.ts`, `walk.test.ts`, `item-art.test.ts`, `signin-scene.test.ts`, `small-world-scenes.test.ts`, `map-view.test.ts`, `layout.db.test.ts` (CI). New identity tests: `placement.test.ts › explicit Standard shapes give the same draw list as no shapes`, `walk-path.test.ts › Standard spots equal the chair tiles`, `item-art.test.ts › explicit Standard shapes give the same entries`. |
| 2 | A desk-only seat reserves the near-side chair tile (bounds and overlap) and draws no chair | `validate/layout.test.ts › desk-only seat: spot off the grid → layout_out_of_bounds; spot under a blocking fixture or another seat's spot → layout_overlap`; `seat-parts.test.ts` table (desk mode); `placement.test.ts › desk-only seat draws the desk and no chair frame; seat box is the desk`; `walk-path.test.ts › desk-only: spot is the goal, no chairs entry` |
| 3 | A chair-only seat's footprint and seat box are the 1 × 1 chair tile, facing its rotation; no desk is drawn or reserved | `seat-parts.test.ts` table (chair mode × 4 rotations); `validate/layout.test.ts › chair-only seat: tile at the room edge ok, blocking fixture on its tile → layout_overlap, fixture next to it ok, no layout_fixture_on_desk`; `placement.test.ts › chair-only seat draws one chair.office.<dir> frame, no desk, no device sprites; seat box 1×1`; `resolve-layout.test.ts › chair-only fallback slot uses the chair key at rotation 180` |
| 4 | Placing a hidden set anew is refused with 422; placed seats of a hidden set still save | `save.test.ts › hidden set on a stored-unplaced seat → 422 layout_item_hidden, no seat update`, and `› hidden set on a placed seat saves` (unit, local). `layout.db.test.ts › hidden seat set: placing a stored-unplaced seat gives 422 and changes nothing; moving a placed seat saves` (`pnpm test:db`, CI) |
| 5 | No `"desk.single"` / `"chair.office"` literals remain outside the default set seed and the library | Run `rg -n '"desk\.single\|"chair\.office' src --glob '!**/*.test.*'`. Hits are allowed only in the exclusion list under Assumptions A1. None may be in `src/lib/validate/layout.ts`, `src/lib/sprites/{placement,resolve-layout,walk-path,walk,item-art,default-layout,seat-parts,frame-key}.ts` or `src/server/layout/{layout,save}.ts`. |
| — | Ticket test plan, manual: a Standard room is unchanged | Reviewer, locally: `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`, `pnpm dev`. Open a seeded room map and the layout editor, then save without changes. Desks, chairs, devices, avatars and overlays must look as on `main`, and the save returns 200. |

## Ming verification after merge
- After deploy, open one existing production room map (incl. presence view) and its editor, then save once. Both must look and behave exactly as before; all prod seats are Standard.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/seat-sets/shape.ts` (new) | `SeatShape` union type, `SeatShapeRef = SeatShape & { setId: string \| null }`, `STANDARD_SEAT_SHAPE` (the only lib literal, mirrors the migration seed), `anchorKey(shape)`, `toSeatShape(mode, deskKey, chairKey): SeatShape \| null` (checks mode and key consistency like `seat_sets_keys_check`) | One source for a seat's shape (AC1, AC5). A new file avoids the SIM-106 hotspot `types.ts` | no |
| `src/lib/seat-sets/shape.test.ts` (new) | unit tests | R5 | no |
| `src/lib/sprites/frame-key.ts` (new) | Move `ROTATION_TO_DIR` and `resolveFrameKey` here from `placement.ts:20,53-59` unchanged | Avoids a cycle: placement → seat-parts → placement | no |
| `src/lib/sprites/seat-parts.ts` (new) | Move `chairFor` here from `placement.ts:61-80`, add an optional `chairKey = STANDARD_SEAT_SHAPE.chairKey` and build the frame with `resolveFrameKey` (no literal). New `seatParts(p, shape, footprint, deskDir): SeatParts` (see Approach 2) | The pure helper named in the ticket scope | no |
| `src/lib/sprites/seat-parts.test.ts` (new) | 3 modes × 4 rotations table | R5, AC2, AC3 | no |
| `src/lib/sprites/placement.ts` | Re-export `ROTATION_TO_DIR`, `resolveFrameKey` and `chairFor`. In the seat loop (l.373-454), drive desk, chair, devices and seat box from `seatParts`. Add `art.shapes`. `SeatItem` (l.111-121) carries spot and dir. Avatar view from dir (l.518) | AC1, AC2, AC3; LAY-06 D107 bullet | no |
| `src/lib/sprites/avatar.ts` | Add `facingView(dir: Direction): AvatarView` (`"n"` gives `"back"`). `avatarView(chairKey)` stays as is | Desk-only seats have no chair key to read the view from | no |
| `src/lib/sprites/avatar.test.ts` | Add a `facingView` case | R5 | no |
| `src/lib/validate/layout.ts` | Seat items in the rules input get `shape?`. The sprite rule is per shape. Bounds and overlap use `seatParts`. `fixturesOnDesks` only counts seats with a desk. `checkLayoutBasics` accepts any `desk`/`chair`-group key as a seat sprite. `SEAT_SPRITES = [STANDARD_SEAT_SHAPE.deskKey]` (same value, no literal). Imports switch to `frame-key`/`seat-parts` | AC1, AC2, AC3, AC5 | no |
| `src/lib/validate/layout.test.ts` | Add per-mode cases | R5 | no |
| `src/lib/sprites/resolve-layout.ts` | `StoredSeat.shape?`. `take()` reserves cells with `seatParts`. A chair-only seat uses the shape's chair key as its sprite. The fallback slot uses the shape's anchor (l.140-148) | AC1, AC3, AC5 | no |
| `src/lib/sprites/resolve-layout.test.ts` | Add per-mode cases | R5 | no |
| `src/lib/sprites/default-layout.ts` | Seats may carry `shape?`. Sprite is the shape's anchor; rotation is 180 for chair-only, else 0. Removes the l.19 literal | AC5; an unsaved room with a chair-only seat | no |
| `src/lib/sprites/default-layout.test.ts` | Add a chair-only case | R5 | no |
| `src/lib/sprites/walk-path.ts` | `walkGrid(layout, lookup, shapes = {})`. Add `spots` (the goal of every seat, `{x, y, dir}`). `chairs` keeps its type, only for seats that draw a chair. `pathFromDoor` uses `spots` | AC1 (`chairs` unchanged for Standard), AC2, AC3 | no |
| `src/lib/sprites/walk-path.test.ts` | Add per-mode cases | R5 | no |
| `src/lib/sprites/walk.ts` | `plan()` (l.116-163) uses `grid.spots` and `facingView(spot.dir)` | A desk-only seat has no chair key | no |
| `src/lib/sprites/walk.test.ts` | Add a desk-only walk-in case | R5 | no |
| `src/lib/sprites/item-art.ts` | `placedArtEntries(layout, items, shapes = {})`: desk art only for desk modes, chair art from `shape.chairKey` at the chair's direction (l.112-116). Still no import of `./placement` | AC1, AC2, AC3, AC5 | no |
| `src/lib/sprites/item-art.test.ts` | Add per-mode cases | R5 | no |
| `src/lib/sprites/layout.ts` | `LayoutResponse.seatShapes: Record<string, SeatShapeRef>` (l.59-72) | GET contract (scope bullet 2) | no |
| `src/lib/sprites/map-view.ts` | `MapView.seatShapes?: Record<string, SeatShapeRef>`; `toMapView` parses it defensively (invalid entries dropped) | The client gets the shapes for SIM-108 and SIM-109 | no |
| `src/lib/sprites/map-view.test.ts` | Add `seatShapes` parsing cases | R5 | no |
| `src/server/layout/layout.ts` | The seat select left-joins the seat's set (or the org default). Shapes go to `resolveLayout`. The catalog keys and `used` come from the shapes (removes l.115, 117, 200 literals). Fill `seatShapes` | Scope bullet 2, AC5 | no |
| `src/server/layout/save.ts` | Add one locked seat-sets read (`for share`). Attach shapes before `checkLayoutRules`. Add the hidden-set seat branch. Drop the `desk.single` exemption (l.121) | AC4, AC5 | no |
| `src/server/layout/save.test.ts` | Add the `"seat sets"` step to the call sequences and `kinds()`. Add hidden-set and chair-only cases | R5, AC4 | no |
| `src/server/layout/layout.db.test.ts` | Add GET `seatShapes`/items cases and hidden-set save cases (CI `pnpm test:db`) | R5, AC4 | no |

No High path. There is no `.sql`, migration, auth, `src/server/http/**` or config file.

## Data model / migration
None. `seats.seat_set_id`, `seat_sets` and the index `seats_org_seat_set_idx` exist (SIM-104). This ticket never writes `seat_set_id`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/{id}/layout` | unchanged | Additive: `seatShapes: { [seatId]: { setId: string \| null, mode: "desk_chair" \| "desk" \| "chair", deskKey: string \| null, chairKey: string \| null } }` for every seat in the response (placed and unplaced, at most 500). `setId` is null only when neither the seat nor the org has a set (Standard applies). The set's `name`, `hidden` and `isDefault` are never sent (as D67 (2)). For a chair-only seat, `layout.seats[i].sprite` is the set's chair key. `items` holds the rows of the keys actually drawn, so a Standard room is identical to today | unchanged (200, 401/403 from the wrapper, 404) | unchanged (any member) |
| PUT | `/api/rooms/{id}/layout` | Body unchanged (strict keys). A seat's `sprite` must be its set's anchor: the desk key for `desk_chair` and `desk`, the chair key for `chair` | unchanged | New 422 `layout_item_hidden` when a seat stored unplaced (any of `tile_x`, `tile_y`, `tile_rotation`, `sprite_key` null, as `placementOf`) has a hidden set. A sprite that is not the anchor gives 422 `layout_unknown_sprite` (from the service, inside the tx, before any write). Every other code is unchanged | unchanged (Admin) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `shape.test.ts › toSeatShape accepts the three modes with consistent keys and refuses unknown mode, missing required key, extra key, non-string key` | shape parsing (server rows, client body) |
| `shape.test.ts › anchorKey is the desk key for desk_chair/desk and the chair key for chair; STANDARD_SEAT_SHAPE matches the migration seed` | AC5 seed mirror |
| `seat-parts.test.ts › Standard: chair and spot equal chairFor for s/n/e/w; box = desk footprint; pose sit` | AC1 |
| `seat-parts.test.ts › desk-only: same spot as Standard, chair null, pose stand, box = desk` | AC2 |
| `seat-parts.test.ts › chair-only at 0/90/180/270: desk null, box 1×1 at the anchor, chair frame chair.office.{s,e,n,w}, spot = anchor, dir = rotation dir` | AC3 |
| `seat-parts.test.ts › chairFor without a chair key returns the same keys as before` | AC1, AC5 |
| `validate/layout.test.ts › desk-only seat: spot off the grid → layout_out_of_bounds; spot under a blocking fixture → layout_overlap; two spots on one tile → layout_overlap` | AC2 |
| `validate/layout.test.ts › chair-only seat: ok at (0,0) and (w-1,h-1); blocking fixture on its tile → layout_overlap; a seat's spot on it → layout_overlap; prop next to it ok; never layout_fixture_on_desk` | AC3 |
| `validate/layout.test.ts › seat sprite must be the shape's anchor: chair-only with desk.single and desk-only with chair.office → layout_unknown_sprite` | per-set sprite rule |
| `validate/layout.test.ts › parseLayoutSave accepts a chair-group seat sprite and still refuses sofa / unknown` | route pre-check without shapes |
| `resolve-layout.test.ts › chair-only stored seat keeps its tile; a stale stored sprite is replaced by the shape's chair key` | AC3, SIM-106 chair swap |
| `resolve-layout.test.ts › waiting chair-only seat takes the first slot with the chair key at rotation 180; desk-only takes the Standard slot` | AC3, AC5 |
| `resolve-layout.test.ts › a desk-only seat's spot still blocks a blocking fixture on that tile` | AC2 |
| `default-layout.test.ts › a chair-only seat gets its chair key at rotation 180 on the same pitch` | AC5 |
| `placement.test.ts › explicit Standard shapes give the same draw list as no shapes` | AC1 |
| `placement.test.ts › desk-only seat draws the desk and no chair frame; avatar at the spot; seat box is the desk` | AC2 |
| `placement.test.ts › chair-only seat draws one chair frame and no desk; no device ops even with seatDevices; seat box is 1×1 at the anchor` | AC3, LAY-06 |
| `placement.test.ts › the chair uses the catalog row of shape.chairKey (custom art)` | AC5 |
| `avatar.test.ts › facingView n → back, s/e/w → front` | helper |
| `walk-path.test.ts › Standard spots equal the chair tiles`; `› desk-only: spot is the goal, no chairs entry`; `› chair-only: the anchor is the goal and is not blocked; pathFromDoor reaches it` | AC1, AC2, AC3 |
| `walk.test.ts › walk-in to a desk-only seat ends at its spot with the view from its direction` | spots in `plan()` |
| `item-art.test.ts › explicit Standard shapes give the same entries`; `› desk-only: desk art only`; `› chair-only: chair art at the rotation's direction, no desk` | AC1, AC2, AC3 |
| `map-view.test.ts › seatShapes: valid entries kept for placed and unplaced seats; invalid entries dropped; missing → {}` | GET contract |
| `save.test.ts › hidden set on a stored-unplaced seat → 422 layout_item_hidden; no seat update` | AC4 |
| `save.test.ts › hidden set on a placed seat saves` | AC4 |
| `save.test.ts › chair-only seat saves with the chair key; desk.single for it → 422 layout_unknown_sprite, no write` | per-set rules on save |
| `save.test.ts › the seat-sets read is scoped by org_id = $1, uses for share, and runs after the seat lock and before the catalog read` | R6, lock order |
| `layout.db.test.ts › seatShapes: seeded Standard has setId = the default set; no set and no default → Standard with setId null` | GET contract |
| `layout.db.test.ts › chair-only seat: sprite chair.office, items include chair.office and not desk.single; desk-only: items include desk.single and not chair.office` | read keys, AC5 |
| `layout.db.test.ts › hidden seat set: placing a stored-unplaced seat gives 422 and the snapshot is unchanged; moving a placed seat of that set saves` | AC4 |

## Approach
1. **Shape (lib).** `src/lib/seat-sets/shape.ts`:
   - Types:
     ```ts
     type SeatShape =
       | { mode: "desk_chair"; deskKey: string; chairKey: string }
       | { mode: "desk"; deskKey: string; chairKey: null }
       | { mode: "chair"; deskKey: null; chairKey: string };
     type SeatShapeRef = SeatShape & { setId: string | null };
     ```
   - `STANDARD_SEAT_SHAPE = { mode: "desk_chair", deskKey: "desk.single", chairKey: "chair.office" }`.
   - `anchorKey(shape)` and `toSeatShape(...)`.
   - Imports only `SeatSetMode`/`SEAT_SET_MODES` from `./types`.
2. **Helper (lib).**
   - Move `ROTATION_TO_DIR` and `resolveFrameKey` into `sprites/frame-key.ts`, and `chairFor` into `sprites/seat-parts.ts`. Re-export all three from `placement.ts` so every existing import keeps working.
   - `chairFor(desk, fp, dir, chairKey = STANDARD_SEAT_SHAPE.chairKey)` returns the same tile as today. Its key is `resolveFrameKey(chairKey, rotationOf(facing)) ?? \`${chairKey}.${facing}\``, where `facing` is the opposite of `dir`.
   - `seatParts({x, y, rotation}, shape, footprint, deskDir)` returns:
     - `anchorKey`;
     - `desk: {key, x, y, w, d} | null`;
     - `chair: {key, x, y} | null` (the drawn chair frame);
     - `spot: {x, y, dir, pose}`;
     - `box: {x, y, w, d}`.
   - Per mode:
     - **desk_chair:** desk = footprint at the anchor; chair and spot = `chairFor(...)`; `dir` = chair frame suffix; pose `sit`.
     - **desk:** same desk and spot; `chair: null`; pose `stand`.
     - **chair:** `desk: null`; box 1×1 at the anchor; chair frame `resolveFrameKey(chairKey, rotation)`; spot = anchor; `dir = ROTATION_TO_DIR[rotation]`; pose `sit`.
3. **Validator (`validate/layout.ts`).**
   - Seats in `LayoutRulesInput` become `RulesItem & { shape?: SeatShape }`. A missing shape means `STANDARD_SEAT_SHAPE`.
   - `checkGridSpritesRotations` takes a `seatRule`:
     - `checkLayoutRules`: the seat sprite must equal `anchorKey(shape)` and be in `SPRITES`.
     - `checkLayoutBasics` (route pre-check, no shapes): the seat sprite must be a registry key of group `desk` or `chair`.
   - In `checkLayoutRules` (l.215-231):
     - Desk modes push the desk into `placed`, as today.
     - Chair mode never pushes into `placed`, so a chair that blocks cannot overlap itself.
     - Every seat pushes `parts.spot` into `chairs`. Bounds and overlap order and logic are unchanged.
   - `fixturesOnDesks` only takes cells of seats whose shape has a desk.
   - Rotation checks are unchanged (`chair.office` is directional).
4. **Resolve and default (`resolve-layout.ts`, `default-layout.ts`).**
   - `StoredSeat` gets `shape?`.
   - For a chair-mode seat with a stored placement, use `sprite = shape.chairKey` before `take`. This covers the SIM-106 chair swap.
   - `take("seat", p, shape)`:
     - calls `checkLayoutRules` with `seats: [{...p, shape}]`;
     - adds desk cells only for desk modes that block;
     - always adds `seatParts(...).spot`.
   - The fallback slot uses `{sprite: anchorKey(shape), rotation: shape.mode === "chair" ? 180 : 0}`. The pitch is unchanged, because desks are 2×1 (D107 (2)).
   - `defaultLayout` uses the same anchor and rotation rule.
5. **Draw list (`placement.ts`).**
   - Add `art.shapes?: Readonly<Record<string, SeatShape>>`.
   - Per seat:
     - Draw the anchor with the existing desk code (`libraryOf` + row art). For a chair-only seat the anchor is the chair, at its rotation.
     - Then `parts = seatParts(...)`.
     - Only when `shape.mode === "desk_chair"`, draw `parts.chair` using `rows.get(shape.chairKey)` (replaces l.391).
     - `placeDevices` runs only when `parts.desk` is set: no device sprites on chair-only seats (LAY-06).
   - The `SeatItem` keeps the anchor footprint for overlays. `parts.box` gives 1×1 for chair-only.
   - Spot and dir replace the chair key; the avatar view is `facingView(dir)`.
   - A desk-only seat draws the seated avatar at its spot (standing visuals are SIM-110).
   - Overlays are unchanged (target `chair` gives the spot).
   - Standard output must be byte-identical; the identity test compares `toEqual`.
6. **Walk (`walk-path.ts`, `walk.ts`).**
   - `walkGrid(layout, lookup, shapes = {})`:
     - desk cells blocked as today, only for desk modes;
     - `spots[id] = {x, y, dir}` for every seat whose spot is in the room;
     - `chairs[id] = {x, y, key}` only for seats that draw a chair (Standard, and chair-only with its anchor frame). Today's `chairs` type is kept.
   - `pathFromDoor` and `walk.ts plan()` use `spots` and `facingView(spot.dir)`.
7. **Item art (`item-art.ts`).** `placedArtEntries(layout, items, shapes = {})`:
   - Desk modes add the desk row as today. `desk_chair` adds `shape.chairKey` at `OPPOSITE[ROTATION_DIR[rot]]`.
   - Chair mode adds the anchor (the chair row) at `itemArtDir(row, rot)`.
   - Keep the no-import-of-placement rule.
8. **Client contract.**
   - `LayoutResponse.seatShapes` is required (only the server builds it).
   - `MapView.seatShapes` is optional, so the existing MapView fixtures still compile (AC1).
   - `toMapView` checks each entry with `toSeatShape` plus a string-or-null `setId` and keeps entries for ids in `layout.seats` or `unplaced`.
9. **Server read (`server/layout/layout.ts`).**
   - Seat select (l.81-87): add
     ```sql
     left join seat_sets ss on ss.org_id = s.org_id
       and ss.id = coalesce(s.seat_set_id,
         (select d.id from seat_sets d where d.org_id = $1 and d.is_default))
     ```
     and select `ss.id as set_id, ss.mode as set_mode, ss.desk_key as set_desk_key, ss.chair_key as set_chair_key`.
   - Still one statement. The GET stays at 7 statements, so `layout.db.test.ts:330` is unchanged.
   - Shape = `toSeatShape(...) ?? STANDARD_SEAT_SHAPE`. `setId` is null when it falls back.
   - Catalog keys (l.110-119): stored sprites, fixture and floor keys, `"floor.wood"`, and the desk and chair keys of every seat's shape. This removes the two literals.
   - `used` (l.196-201): drop the `chair.office` literal. Add `shape.chairKey` for each placed `desk_chair` seat.
   - Return `seatShapes` for all `seats`.
   - R6: every statement keeps `org_id = $1`, and the join matches on `ss.org_id = s.org_id`.
10. **Server save (`save.ts`).**
    - After the seat lock (l.67-78) and before the catalog seed, add one statement:
      ```sql
      select s.id as seat_id,
             (s.tile_x is null or s.tile_y is null or s.tile_rotation is null or s.sprite_key is null) as unplaced,
             ss.id as set_id, ss.mode, ss.desk_key, ss.chair_key, ss.hidden
        from seats s
        join seat_sets ss on ss.org_id = s.org_id
         and ss.id = coalesce(s.seat_set_id,
               (select d.id from seat_sets d where d.org_id = $1 and d.is_default))
       where s.org_id = $1 and s.room_id = $2
       order by ss.id, s.id
       for share of ss
      ```
      Lock order: room → seats → seat_sets → map_items.
    - Call `checkLayoutRules({...value, seats: value.seats.map(s => ({...s, shape}))}, ...)`. A seat with no row is Standard.
    - The catalog key list is still the submitted sprites; the anchor sizes are all the rules need.
    - `refuseNewHidden`:
      - Run a new seat branch first, independent of `hidden.size`: any seat with `unplaced && hidden` gives `refuse(422, "layout_item_hidden")`.
      - Pass the catalog hidden set without the `desk.single` exemption. Seats are never compared with it, so fixtures and floors behave exactly as before.
    - The update still writes `sprite_key` (the anchor) and never touches `seat_set_id`.
    - R7: every refusal throws inside the tx before `update seats`, and no 401/403 is returned here.
11. **Rules.**
    - R1: lib stays pure, server imports lib only, no UI files (`pnpm check:layers`).
    - R2: no schema change.
    - R4: UI wiring is left to SIM-108 and SIM-109 (A3).
    - R5: tests above.
    - R6: org-scoped joins.
    - R7: domain 422 only.
    - Run every check in `loop.config.md`.

## Specialist input used
- Architect R1 (shape type, Standard constant, `seatParts`, frame-key move with re-export): adopted. The shape lives in a new `seat-sets/shape.ts`, not `types.ts`, to avoid the SIM-106 hotspot.
- Architect R2 option (a) (side map, optional shapes, Standard default): adopted. The API consult's alternative (`seats[i].setId` plus top-level `seatSets`) was rejected because it changes `RoomLayout` and breaks existing exact-match tests (architect finding 7).
- Architect R3 and API consult item 5 (validator per mode, keep today's chair-tile rule for non-blocking fixtures, `deskCells` for `fixturesOnDesks`): adopted.
- API consult item 2, sprite meaning: adopted. For a chair-only seat, `sprite` and `seats.sprite_key` are the chair key. The route pre-check is relaxed to the `desk`/`chair` groups, because shapes are only known inside the tx.
- Architect R4 (shape-aware fallback slot, `default-layout.ts` in scope): adopted.
- Architect R5 (draw, walk, art per mode; no device sprites on chair-only): adopted. Walk keeps `chairs` and adds `spots` instead of changing the `chairs` type, so the existing `walk-path`/`walk` tests stay unchanged (AC1).
- Architect R6 (read join with default fallback): adopted, folded into the existing seat select to keep the statement count. Not adopted: always loading the default set's keys for the editor tray. `items` is filtered by `used`, so those keys never reach the output.
- Architect R7 and API consult item 3 (stored-unplaced plus hidden set gives 422; drop the exemption; `for share` lock order): adopted. "Unplaced" uses the same four-column rule as `placementOf`.
- Architect risk (chair swap leaves `sprite_key` stale): resolved on the read side (Approach 4). SIM-106 does not need to rewrite seats.
- API consult item 4 (keep `chairFor` exported for a Standard identity test): adopted via the re-export with the default chair key.

## Assumptions
- **A1, AC5 scope.** Per the consults and the orchestrator, the allowed remaining literals are:
  - (a) the default set seed: `db/migrations/20261203120000_seat_sets.sql` and its mirror `STANDARD_SEAT_SHAPE` in `src/lib/seat-sets/shape.ts`;
  - (b) the library: `src/lib/map-items/library.ts`, `src/lib/sprites/keys.json` and the registry and sprite pack;
  - (c) editor files owned by SIM-108: `src/lib/layout-editor/{draft,place-tool,palette}.ts`, `src/ui/roomlayout/{LayoutEditor,Palette}.tsx`;
  - (d) demo data that always shows Standard: `src/lib/sprites/signin-scene.ts`, `src/lib/sprites/small-world-scenes.ts`, `src/app/dev/roommap/fixture.ts`;
  - (e) test files.

  The orchestrator should amend AC5's wording (or SIM-108's ACs) to match.
- **A2, ownership in batch 2026-12-03-2.**
  - **SIM-105 (this plan)** owns:
    - `shape.ts`, `seat-parts.ts` and `frame-key.ts`;
    - the validator per mode;
    - resolve and default layout;
    - the draw list per mode, including no chair for desk-only, no desk and no device sprites for chair-only, and the 1×1 seat box;
    - walk spots and item art per mode;
    - `LayoutResponse.seatShapes` and `toMapView` parsing;
    - the server read join;
    - the save's per-seat shapes, the hidden-set 422 for stored-unplaced seats, and removing the `desk.single` exemption.
  - **SIM-108** owns:
    - removing the editor literals and `SEAT_SPRITES`, including its use in `map-items/library.ts`;
    - the palette entries per set;
    - carrying the set on seat creation (seats POST writes `seat_set_id`, and refuses a hidden set there);
    - restoring a tray seat's set from `seatShapes[id].setId`;
    - passing shapes in the editor: `rulesInput` seats `shape`, `EditorCanvas` `buildDrawList(..., { shapes })`, `LayoutEditor` `placedArtEntries(..., shapes)`, `reachability` `walkGrid(..., shapes)`;
    - the editor warning for the 422.

    SIM-108 does not change the PUT body or `save.ts`'s hidden logic. Any `save.ts` edit rebases on SIM-105.
  - **SIM-109** owns:
    - wiring `view.seatShapes` into `src/ui/roomlayout/RoomMap.tsx` (`buildDrawList` `art.shapes`, `walkGrid`) and into `src/ui/checkin/CheckinPage.tsx` (`placedArtEntries`);
    - the "devices here" marker;
    - the overlay anchoring checks.

    SIM-109 AC1 becomes "verified on the map" and is not re-implemented in `placement.ts`; SIM-109 edits `placement.ts` only for the marker.
  - **SIM-106**: the in-use count counts every seat that references the set (placed or not), and edits lock the set with `for update` (or `for no key update`), which conflicts with this plan's `for share`. A chair swap need not touch `seats.sprite_key`.
  - **SIM-110** consumes `spot.pose`/`spots` for the standing visuals.
  - **SIM-111** adds per-set art on top of the `shape.chairKey`/`deskKey` lookups.

  Shared names: `SeatShape`, `SeatShapeRef`, `STANDARD_SEAT_SHAPE`, `anchorKey`, `toSeatShape`, `seatParts`, `LayoutResponse.seatShapes`, `MapView.seatShapes`, `art.shapes`.
- **A3, no UI wiring here.** Until SIM-108 and SIM-109 merge, the UI passes no shapes and draws Standard. That is correct today, because no API path can give a seat a non-default set before SIM-108 (seats POST) and SIM-106 (non-Standard sets).
- **A4.** A non-blocking fixture may lie on a chair-only seat's tile, as it may on a Standard chair tile today (architect finding 6; the spec says "as chair tiles are today").
- **A5.** A desk-only seat draws the seated avatar at its spot with no chair until SIM-110 adds the standing pose.
- **A6.** A seat stored unplaced whose set was hidden afterwards is still shown at a fallback slot by the GET, but saving the room is refused (422) until the Admin removes that seat. This follows "a save that places a hidden set anew is refused".
- **A7, hotspots.**
  - `placement.ts`: SIM-109, later SIM-110.
  - `save.ts`: SIM-108.
  - `validate/layout.ts`, `sprites/layout.ts`, `map-view.ts`: SIM-108.
  - `walk.ts`, `walk-path.ts`: SIM-110.

  SIM-105 merges first (dependency), and the others rebase. No IN_PROGRESS, REVIEW or DONE ticket edits these files (SIM-093.3 is unrelated).
- **A8.** Changing `save.test.ts`'s call-sequence arrays (one added `"seat sets"` step) is a required consequence of the new locked read, not a change to Standard output.

## Blocking questions
None.

## Split proposal
None. Estimate: about 450 changed product lines (about 60 of them a mechanical move of `ROTATION_TO_DIR`, `resolveFrameKey` and `chairFor`) plus tests. This is at the upper bound of one cycle. If the diff grows well past that, the fallback split is 105a (lib: Approach 1 to 8) and 105b (server: Approach 9 and 10, plus the DB tests).
