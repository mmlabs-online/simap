Status: READY (Ming approved defaults 2026-12-11, D191)

# Plan — SIM-119.3b: AI layout compiler and repair step (pure lib)

Slice B of the SIM-119.3 split. It implements the compiler (`walls.ts`, `desks.ts`, `compile.ts`), the repair step
(`repair.ts`) and the output DTO `AiLayoutResult`. It follows the interfaces fixed in the SIM-119.3 plan
(`/home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md` → `## Exported interfaces` §6–§8) and makes three additive
changes there (listed under `## Exported interfaces` → "Changes to the SIM-119.3 contract"): the early-finish path
SIM-119.4 asked for, a `last` compile kept in `RepairState`, and the visible wall keys in `CompileContext`.

One blocking question remains: Q1, what happens when the plan still has too few desks after the last repair (default:
the leftover protected seats go to the tray, with a `too_few_desks` warning). If Ming accepts the default, the plan
does not change; only this status line flips to READY.

## Scope summary
- Spec LAY-08 step 2 (`docs/spec-v1.md` l.859–862): "A pure compiler (`src/lib/layout-ai/`) turns the plan into a
  `RoomLayout`; `checkLayoutRules` validates it; errors go back to the model up to 2 times; items that still fail are
  dropped with a warning."
- Spec LAY-08 seat sets (l.863–865): "Desks in the plan come only from the org's visible seat sets; each desk group
  names a set (default "Standard") and the compiler uses that set's footprints. A reused seat (below) keeps its
  current set; switching a placed seat's set … is not done by the generator."
- Spec LAY-08 seat reuse (l.866–868) = D113: "New desks take the room's existing seats in sequence order; extra desks
  create seats; surplus seats are deleted only if they hold no device and no pending request (SEA-01), otherwise the
  draft must have at least that many desks. Existing fixtures are replaced in the draft."
- Spec LAY-08 (l.869–871): "The result loads as an unsaved draft (D110) … Save uses the normal path (LAY-01/02)."
- D110: "The result is always an unsaved editor draft; the normal layout save (LAY-01/02) applies."
- D115: "Only a valid prompt becomes a layout" — the prompt check is SIM-119.4's step 0; this ticket only ever sees a
  plan from a checked prompt and adds nothing for D115.
- Ticket scope (`ticket.md` l.24–29): `walls.ts` (wall ring and openings, golden test), `desks.ts` (desk-group expansion
  into `DeskSlot[]` and placements), `compile.ts` (`compilePlan`, incremental placement, aisle and door reservations,
  failing items left out, final result also passes `validateLayoutSaveSpec`), `repair.ts` (`startRepair`,
  `repairStep`, `formatErrorsForModel`, `AI_REPAIR_LIMIT = 2`, early-finish path), and the DTO `AiLayoutResult`.
- SIM-119.3 plan answers this plan relies on: Q3 (windows on any wall; a window must fit the wall's thickness, else
  `opening_too_deep`), Q4 (`w`/`h` are the total grid; `roomFrame` gives the interior), Q7 (no door / unreachable
  seats are warnings only, never drop or block; they go into a repair message only when a round runs for a hard
  error anyway). Q2 (too few desks after the repairs) is this plan's Q1.

## Acceptance criteria → verification
Ticket ACs: SIM-119.3 AC1, AC3, AC5 and the overlap / fixture-on-desk part of AC2, plus "pure lib, deterministic, tests
cover each module".

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| B1 | (119.3 AC1) A valid plan compiles to a layout that passes `checkLayoutRulesSpec` for the org's catalog (`catalogSpecs` of the rows, no registry fallback, like `save.ts:165–169`), and the same result, turned into a save body with placeholder ids for new seats, passes `validateLayoutSaveSpec` (shape, rules, floor cap, counts). | `src/lib/layout-ai/compile.test.ts` › "valid plan passes checkLayoutRulesSpec and validateLayoutSaveSpec", "every fixture and floor key is visible (brief or visible wall key)" |
| B2 | (119.3 AC2, slice B part) An item that overlaps a blocking item, a fixture on a desk, a chair spot on a blocking tile, or a desk group whose full box leaves the interior is left out and reported as a `ModelError` (`ref` = the plan entry id, `code`, `hint` ≤ 80 chars) the repair step can send back. The failure is attributed to the later item in placement order. | `compile.test.ts` › "overlap is attributed to the later item, hint names the earlier ref", "fixture_on_desk", "chair spot on a blocking item", "desk group box outside the interior → outside_room" |
| B3 | (119.3 AC3) Doors and windows sit in the wall ring and replace the wall tiles they cover; a window that does not fit the wall's thickness gives `opening_too_deep`; a door reaching into the room reserves its inner tile and the walk entry tile (`blocks_door`). Desk groups keep their aisles (`blocks_aisle` for blocking items or other desks on them). Nothing overlaps where the catalog blocks. | `src/lib/layout-ai/walls.test.ts` › golden ring, "door on each wall", "window on each wall", "window.double on e/w → opening_too_deep"; `compile.test.ts` › "blocks_aisle", "blocks_door", "non-blocking rug on an aisle is fine" |
| B4 | Desk groups expand deterministically: rows perpendicular to the facing, `aisle` tiles between rows, person facing `f` → desk rotation of `opposite(f)`, chair-only rotation = `f`, slot keys `${groupId}:${index}` in row-then-column order. A group is atomic: one failing desk drops the whole group. | `src/lib/layout-ai/desks.test.ts` › "facing table (4 directions × desk_chair / desk / chair)", "rows, cols and aisle geometry", "slot order"; `compile.test.ts` › "atomic group drop" |
| B5 | Seats come from `mapSeats` over the slots of the groups that were placed: reused seats keep id, code and their own set (sprite = their set's anchor); new seats have `seatId`/`code` null and the group's `setId`; `removedSeatIds` and `unplacedSeatIds` come from the mapping; a `shortBy` gives a `too_few_desks` error naming the missing desk/chair counts. | `compile.test.ts` › "reused seats keep id, code and own set; new seats null", "surplus removed, protected never removed", "too_few_desks error with counts and unplacedSeatIds" |
| B6 | (119.3 AC5) `repairStep` returns `repair` (round + 1, message from `formatErrorsForModel`) while errors remain and `round < AI_REPAIR_LIMIT`; after the limit it returns `done` with the layout without failing items and one `dropped_item` warning per error (or `too_few_desks`, Q1), plus the soft warnings. Top-level bad output gives `bad_output`. | `src/lib/layout-ai/repair.test.ts` › "fake model: errors, errors, errors → repair, repair, done with dropped_item", "clean first output → done at round 0", "bad_output", "too_few_desks warning keeps unplacedSeatIds" |
| B7 | Early finish for SIM-119.4's deadline: `repairStep(state, output, { canRepair: false })` returns `done` even with errors; `finishRepair(state)` returns the last compiled result as `done`-equivalent `AiLayoutResult` (no model call), or `null` before any compile. | `repair.test.ts` › "canRepair:false finishes at round 0 with dropped_item", "finishRepair null at start", "finishRepair after a repair-round bad_output returns the last compile" |
| B8 | `formatErrorsForModel`: one line per error `<ref>: <code> <hint>`, sorted by ref then code, soft warnings after the errors, at most 20 lines and 2,000 UTF-8 bytes, then `+N more`. | `repair.test.ts` › "format sorted", "20-line cap with +N more", "2,000-byte cap never cuts a line", "soft warnings only appended" |
| B9 | No door / unreachable seats are soft warnings only (`no_door`, `unreachable_seat`), computed with `walkGrid` + `pathFromDoor`; they never drop an item and never trigger a repair round alone. Walls missing (every usable wall key hidden) is a `walls_missing` soft warning. | `compile.test.ts` › "no_door soft warning, nothing dropped", "unreachable_seat ref = slot key"; `repair.test.ts` › "soft warnings alone → done at round 0"; `walls.test.ts` › "all wall keys hidden → no walls + walls_missing" |
| B10 | Deterministic and pure (R1): compiling twice gives deep-equal output; inputs are not mutated; no `server-only`, env, `fetch`, `Date` or `Math.random`; imports only `@/lib/*`. | `compile.test.ts` › "deterministic; inputs frozen"; `pnpm check:layers`; `grep -rn "Date\|Math.random\|process.env\|fetch(" src/lib/layout-ai` is empty |
| B11 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- A visual pass on compiled rooms once SIM-119.5 can show them (carried over from the SIM-119.3 plan): wall ring tiles
  and corners, doors on each wall (a door reaches one tile into the room on the e/s/w walls), windows on the E/W/S
  walls. The golden test pins the tiles, not the look.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-ai/types.ts` | modify (slice A file) | Add the slice B shared types: `AiLayoutSeat`, `AiLayoutResult` (§8), `AiWarning`, `ModelError`, `CompileErrorCode`, `CompileContext`, `CompileResult`. Kept here so `walls`/`desks`/`compile`/`repair` share them without import cycles; `compile.ts` re-exports them (the SIM-119.3 plan names `compile.ts` as their home). ~45 lines | No |
| `src/lib/layout-ai/walls.ts` | create | `WALL_TILES` (role → key table), `visibleWallKeys`, `wallRing`, `placeOpening` (doors and windows, reserved tiles, `opening_too_deep`). ~150 lines | No |
| `src/lib/layout-ai/desks.ts` | create | `deskGeometry`, `expandDeskGroup` → slots, seat placements, aisle tiles, group box. ~170 lines | No |
| `src/lib/layout-ai/compile.ts` | create | `buildCompileContext`, `compilePlan`: accumulator, incremental `checkLayoutRulesSpec`, reservations, rule-code → error mapping, `mapSeats`, final gate (`validateLayoutSaveSpec`), soft warnings. ~280 lines | No |
| `src/lib/layout-ai/repair.ts` | create | `AI_REPAIR_LIMIT`, `startRepair`, `repairStep`, `finishRepair`, `formatErrorsForModel`, error → warning mapping. ~140 lines | No |
| `src/lib/layout-ai/test-catalog.ts` | modify (slice A file), only if needed | Add any rows slice B tests need that slice A's fixture lacks: the wall keys of `WALL_TILES` plus `wall.base` (one hidden), `door`, `window.single`, `window.double`, a non-blocking rug, a blocking plant, a wall-layer decor item | No |
| `src/lib/layout-ai/walls.test.ts` | create | Tests (golden ring as inline snapshot) | No |
| `src/lib/layout-ai/desks.test.ts` | create | Tests | No |
| `src/lib/layout-ai/compile.test.ts` | create | Tests | No |
| `src/lib/layout-ai/repair.test.ts` | create | Tests | No |

Read-only references for the implementer (do not modify):
- `src/lib/validate/layout.ts:25` (`LAYOUT_LIMITS`), `:36` (`LayoutRuleCode`), `:229–294` (`checkLayoutRulesSpec`, first
  failure only), `:305` (`floorCellsWithinCap`), `:397` (`validateLayoutSaveSpec`; seat ids must be canonical UUIDs,
  `:359`)
- `src/lib/sprites/item-spec.ts:21` (`ItemSpec`), `:208` (`catalogSpecs`), `:242` (`footprintOfSpec`)
- `src/lib/sprites/seat-parts.ts:6–7` (`ROTATION_OF`, `OPPOSITE`, private: copy the two tables), `:10` (`chairFor`:
  desk rotation 0 = chair south, person faces north), `:48` (`seatParts`)
- `src/lib/sprites/frame-key.ts:5` (`ROTATION_TO_DIR`)
- `src/lib/seat-sets/shape.ts:20` (`anchorKey`), `src/lib/layout-editor/seat-sets.ts:17` (`toShapeRef`)
- `src/lib/sprites/walk-path.ts:48` (`walkGrid`), `:74` (only sprite `door` is a door), `:152` (`pathFromDoor`)
- `src/lib/layout-editor/reachability.ts:15–27` (`draftWarnings`: the same no-door / unreachable rule, over a `Draft`)
- `src/lib/layout-editor/save-plan.ts:145–153` (`withPlaceholderSeatIds`: placeholder UUID pattern for new desks)
- `src/lib/sprites/keys.json:2901–2932` (door frames: `door.n/s` 1×2, `door.e/w` 2×1), `:3457–3648` (wall keys),
  `:3657–3680` (windows: non-directional, `window.double` 2×1)
- `src/lib/sprites/small-world-scenes.ts:11–12, 40` (2-row north wall `wall.top` + `wall.face`; window on the face row)
- `src/server/layout/save.ts:165–177, 279–310` (the save's catalog lookup without fallback and the hidden rules the
  compiler must not trip)
- Slice A (SIM-119.3): `frame.ts` (`roomFrame`, `WALL_RING`), `brief.ts`, `validate/layout-ai.ts` (`parsePlan`),
  `seat-map.ts` (`mapSeats`, `seatClassOf`)

## Data model / migration
None.

## API contract
None. Pure lib; the routes are SIM-119.4.

## Exported interfaces
The SIM-119.3 plan §6–§8 shapes stay as written, except the three additive changes below.

### Changes to the SIM-119.3 contract (all additive)
1. **`CompileContext.visibleWalls: ReadonlySet<string>`** — the brief leaves wall keys out (SIM-119.3 §3), so the
   compiler cannot otherwise know which wall keys are hidden. Built by `visibleWallKeys(items)`.
2. **`buildCompileContext`** — one builder so SIM-119.4 does not assemble `specs`, `brief` and `visibleWalls` itself
   and cannot drift from the save path:
   ```ts
   export function buildCompileContext(input: {
     frame: RoomFrame; items: readonly MapItemDto[]; seatSets: readonly SeatSetDto[]; seats: readonly ExistingSeat[];
   }): CompileContext; // specs = catalogSpecs(items) (hidden included, no fallback), brief = buildBrief(...)
   ```
3. **Early finish (SIM-119.4 consult §E)** and the last compile in the state:
   ```ts
   export type LastCompile = { readonly compiled: CompileResult; readonly issues: readonly ModelError[]; readonly summary: string };
   export type RepairState = { readonly round: number; readonly ctx: CompileContext; readonly last: LastCompile | null };
   export type RepairOptions = { canRepair?: boolean };                          // default true
   export function repairStep(state: RepairState, modelOutput: unknown, opts?: RepairOptions): RepairStep;
   export function finishRepair(state: RepairState): AiLayoutResult | null;     // null = nothing compiled yet
   ```
   - `canRepair: false`: finish with this output even if errors remain (deadline close, aborted request).
   - `finishRepair`: finish from the last compile without a model call (deadline hit before the next call, a
     repair-round provider error, or a repair-round `bad_output`). Round 0 has no last compile, so the route returns
     its error there, as the consult says.
   - `repairStep` stays pure; a `bad_output` never changes the state, so the route can call `finishRepair(state)`.

### Shapes used as written (SIM-119.3 §6–§8)
`CompileErrorCode`, `ModelError`, `AiWarning`, `CompileResult`, `compilePlan(plan, ctx)`, `AI_REPAIR_LIMIT = 2`,
`RepairStep`, `startRepair(ctx)` (round 0, `last: null`), `formatErrorsForModel(errors, soft?)`, `AiLayoutSeat`,
`AiLayoutResult`.

### Rules the implementation follows
- **Rule-code mapping** (from `checkLayoutRulesSpec` on accumulated + candidate): `layout_overlap` → `overlap`,
  `layout_fixture_on_desk` → `fixture_on_desk`, `layout_out_of_bounds` → `outside_room`, `layout_bad_rotation` →
  `bad_facing`, `layout_unknown_sprite` → `not_in_palette`, `jukebox_limit` → `limit`; `invalid_request` (counts,
  floor cap in the gate) → `limit`.
- **Hints**: a fixed English table per code, ≤ 80 chars. An `overlap` hint names the earlier item's ref when a
  cell → ref map of placed blocking tiles finds it (e.g. `overlaps desks-a`); walls are named `wall`.
- **Walls** (`walls.ts`, perimeter on, `WALL_RING` n:2 e:1 s:1 w:1):

  | Role | Tiles | Key |
  |---|---|---|
  | corner nw top / ne top | (0,0) / (w-1,0) | `wall.corner.nw` / `wall.corner.ne` |
  | north top | (1..w-2, 0) | `wall.top` |
  | corner nw face / ne face | (0,1) / (w-1,1) | `wall.corner.nw.face` / `wall.corner.ne.face` |
  | north face | (1..w-2, 1) | `wall.face` |
  | west / east side | (0, 2..h-2) / (w-1, 2..h-2) | `wall.side.w` / `wall.side.e` |
  | corner sw / se | (0,h-1) / (w-1,h-1) | `wall.corner.sw` / `wall.corner.se` |
  | south | (1..w-2, h-1) | `wall.front` |

  - A key is usable when it is in `visibleWalls` and its spec is a 1×1 fixture (an Admin-resized row is not usable).
    An unusable role key falls back to `wall.base`; if that is unusable too, the role's tiles are left empty and one
    `walls_missing` soft warning lists those roles in `detail`. With every role empty there are no walls.
  - Walls are placed as one batch, rotation 0, in row-major order (stable output order).
- **Openings** (along-wall start as the validator counts it: n/s `x = 1 + offset`; e/w `y = interior.y + offset`):
  - Door: rotation = the wall side (`n` 180, `e` 90, `s` 0, `w` 270), flush with the wall's outer edge (n: `y=0`;
    s: `y = h - fpH`; e: `x = w - fpW`; w: `x = 0`). Its across-wall extent may exceed the wall thickness by at most
    one tile (else `opening_too_deep`); a tile inside the interior is part of the door. The interior tile next to the
    door's innermost tile, inward (the walk entry, `walk-path.ts:100–106`), is reserved.
  - Window: rotation 0; its across-wall extent must be ≤ the wall thickness (else `opening_too_deep`); aligned to the
    wall's inner edge (n: `y = 2 - fpH`, i.e. the face row for a 1-tall window; s: `y = h-1`; e: `x = w-1`; w: `x = 0`).
  - An opening removes the wall tiles it covers; a door's rotation not in `spec.rotations` gives `bad_facing`.
- **Desk groups** (`desks.ts`): the unit = bounding box of the desk footprint (from `ctx.specs` at the rotation) and
  its spot (`seatParts`), or 1×1 for chair-only. Facing n/s: a row runs along x (`cols` units), rows stack along y with
  pitch `unit.d + aisle`. Facing e/w: a row runs along y, rows stack along x with pitch `unit.w + aisle`. Rows are
  numbered from the group's top-left; slot index = `row * cols + col`. The `aisle` tiles between consecutive rows
  (full group width) are reserved. The full box must lie in `frame.interior` (`outside_room`).
- **Reservations**: a blocking furniture/decor item, a desk tile or a chair/stand spot on a reserved tile gives
  `blocks_door` or `blocks_aisle`; a group's own aisle never counts against itself; non-blocking items are allowed.
- **Seat set of a group**: the canonical visible set by name (exact, then NFC + trim + collapsed spaces + lower case;
  `""` = default), shape via `toShapeRef`. If not found (a caller that skipped `parsePlan`) → `unknown_seat_set`.
- **Seats**: after all groups, `mapSeats(placedSlots, ctx.seats)`. Reused seat: sprite = `anchorKey` of its own set,
  `setId` = its set's id. New seat: the group's set. Geometry is the slot's (same class, same footprint, F5).
- **Final gate**: build the save body (reused ids, placeholder UUIDs for new seats as in `withPlaceholderSeatIds`,
  shapes by id) and run `validateLayoutSaveSpec`; also check every fixture/floor key is in the brief or
  `visibleWalls`. A gate failure is a compiler bug: drop the last-placed item and retry until it passes, reporting each
  as an error with the mapped code (tests assert it never happens on the fixtures).
- **Soft warnings**: build a `RoomLayout` from the result and run `walkGrid(layout, specs, shapes)` + `pathFromDoor`
  per seat (the rule `draftWarnings` wraps, without building an editor `Draft`, consult R-e): seats and no entry →
  one `no_door`; else `unreachable_seat` with `ref` = slot key and `detail` = the seat code when reused.
- **Repair `done` warnings**: each error → `dropped_item { ref, detail: code }`, except `too_few_desks` →
  `too_few_desks { detail: "desk:<n> chair:<n>" }` (Q1); sorted by ref then code; then the soft warnings in compile
  order. `summary` comes from the parsed plan.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/layout-ai/walls.test.ts` › "golden ring 6×5 and 12×8 (inline snapshot of key@x,y)" | B3 |
| `walls.test.ts` › "hidden wall.top falls back to wall.base; resized wall row falls back" | B3 |
| `walls.test.ts` › "all wall keys and wall.base hidden → no walls + walls_missing; some roles → walls_missing detail" | B9 |
| `walls.test.ts` › "door on each wall: rotation, position flush with outer edge, wall tiles removed, entry tile reserved" | B3 |
| `walls.test.ts` › "window on each wall: inner edge, wall tile removed; window.double on e/w → opening_too_deep" | B3, Q3 |
| `walls.test.ts` › "door deeper than wall + 1 → opening_too_deep" | B3 |
| `src/lib/layout-ai/desks.test.ts` › "facing table: n/e/s/w × desk_chair, desk, chair → rotation, desk tiles, spot" | B4 |
| `desks.test.ts` › "rows, cols and aisle geometry for n and e facings; box size" | B4 |
| `desks.test.ts` › "slot keys in row-then-column order; slot set and class" | B4, B5 |
| `desks.test.ts` › "aisle tiles between rows only; none for one row" | B4 |
| `desks.test.ts` › "group box outside the interior → outside_room" | B2 |
| `src/lib/layout-ai/compile.test.ts` › "valid plan passes checkLayoutRulesSpec and validateLayoutSaveSpec" | B1 |
| `compile.test.ts` › "every fixture and floor key is visible (brief or visible wall key)" | B1 |
| `compile.test.ts` › "overlap is attributed to the later item, hint names the earlier ref" | B2 |
| `compile.test.ts` › "fixture_on_desk" / "chair spot on a blocking item" | B2 |
| `compile.test.ts` › "atomic group drop: one desk on a plant drops the whole group" | B4 |
| `compile.test.ts` › "blocks_aisle for a blocking plant and for another group; non-blocking rug on an aisle is fine" | B3 |
| `compile.test.ts` › "blocks_door for an item on the entry tile" | B3 |
| `compile.test.ts` › "wall-layer decor on the ring: non-blocking ok, blocking → overlap" | B2 |
| `compile.test.ts` › "reused seats keep id, code and own set (hidden set too); new seats null with group setId" | B5, SIM-112 boundary |
| `compile.test.ts` › "surplus removed, protected never removed" | B5 |
| `compile.test.ts` › "too_few_desks error with counts; unplacedSeatIds set" | B5, Q1 |
| `compile.test.ts` › "dropped group's slots get no seats (mapSeats sees placed slots only)" | B5 |
| `compile.test.ts` › "no_door soft warning, nothing dropped" / "unreachable_seat ref = slot key" | B9, Q7 |
| `compile.test.ts` › "no perimeter: no walls, interior = whole grid" / "empty plan: walls only" / "zero existing seats" | B1, domain focus |
| `compile.test.ts` › "limit when fixtures exceed LAYOUT_LIMITS.fixtures" | B1 |
| `compile.test.ts` › "deterministic (twice deep-equal); inputs deep-frozen" | B10 |
| `src/lib/layout-ai/repair.test.ts` › "fake model: errors, errors, errors → repair, repair, done with dropped_item" | B6 |
| `repair.test.ts` › "clean first output → done at round 0; summary passed through" | B6 |
| `repair.test.ts` › "errors then clean → done at round 1 with no warnings" | B6 |
| `repair.test.ts` › "bad_output for non-plan output; state unchanged" | B6 |
| `repair.test.ts` › "canRepair:false finishes at round 0 with dropped_item" | B7 |
| `repair.test.ts` › "finishRepair null at start; after a repair-round bad_output returns the last compile" | B7 |
| `repair.test.ts` › "too_few_desks warning keeps unplacedSeatIds" | B6, Q1 |
| `repair.test.ts` › "soft warnings alone → done at round 0" | B9 |
| `repair.test.ts` › "format sorted by ref then code; soft lines after errors" | B8 |
| `repair.test.ts` › "20-line cap with +N more; 2,000-byte cap never cuts a line" | B8 |
| `repair.test.ts` › "parse issues and compile errors merged in one message" | B6 |

## Approach
1. Prerequisite: SIM-119.3 (slice A) is merged; rebase `ticket/SIM-119.3b` on `main` first (slice A's files do not
   exist on this branch yet).
2. `types.ts` additions; `compile.ts` re-exports them.
3. `walls.ts` + `walls.test.ts` (extend `test-catalog.ts` if rows are missing).
4. `desks.ts` + `desks.test.ts`; copy `ROTATION_OF`/`OPPOSITE` from `seat-parts.ts:6–7` with a comment (person facing
   vs desk dir, consult F6) rather than exporting from `sprites` (keeps the change inside the ticket).
5. `compile.ts` + `compile.test.ts`: accumulator (`floors`, `seats` with shapes, `fixtures`, cell → ref map, reserved
   tiles), one private `tryPlace(candidates, ref)` that runs `checkLayoutRulesSpec` on accumulated + candidates and
   commits only on success. Fixed order: walls, doors, windows, floor zones, desk groups, furniture, decor; then
   `mapSeats`, the gate, the soft warnings.
6. `repair.ts` + `repair.test.ts`; comment on `AI_REPAIR_LIMIT` quoting LAY-08 "errors go back to the model up to 2
   times", and on the `too_few_desks` branch citing D113 and Q1.
7. Run all checks. Keep each file under ~300 lines.
- Rules: R1 (all in `src/lib/layout-ai`, imports `@/lib/*` only, no `server-only`); R3 (no env); R6 (`ExistingSeat`
  and the catalog are supplied org-scoped by the route; nothing here reads across orgs); R4 (only the listed files);
  R5 (tests above). R2 and R7 do not apply (no schema change, no route).
- Commit as `SIM-119.3b: …`; staged commits are fine (walls/desks, compile, repair).

## Specialist input used
Consult: `/home/user/wt-SIM-119.3/work/tickets/SIM-119.3/consult-software-architect.md` (used as this ticket's consult)
and `/home/user/wt-SIM-119.4/work/tickets/SIM-119.4/consult-api-platform-engineer.md` §E.
- Adopted:
  - R-c: fixed placement order, incremental `checkLayoutRulesSpec` attribution, atomic desk groups, walls as one batch,
    `wall.base` fallback, golden wall test, final gate, `draftWarnings`-style soft warnings.
  - F3/Risk "Wall art": 2-row north wall (`small-world-scenes.ts`), doors reaching into the room.
  - F5/F6: geometry per class; the facing table test.
  - Risk "Drift from the save path": the gate runs `validateLayoutSaveSpec` and the visible-key check.
  - R-e: pure synchronous step, `bad_output` path, DTO not `Draft`.
  - SIM-119.4 §E: the early-finish path (`canRepair:false`, `finishRepair`) and "degrade from the last compile"
    (`RepairState.last`).
- Changed:
  - Reachability uses `walkGrid` + `pathFromDoor` directly instead of `draftWarnings`: same rule
    (`reachability.ts:15–27`), without building an editor `Draft` in lib (R-e keeps `Draft` editor-internal).
  - Final gate failure: dropped items are reported as errors (lib cannot log); tests show it does not happen.
- Rejected:
  - `compilePlan(..., { dropFailing })` (already rejected in the SIM-119.3 plan): the compiler always leaves failing
    items out; the repair step decides.
  - Letting `repairStep` itself degrade on a repair-round `bad_output`: the route owns that choice (SIM-119.4 Q8), so
    `repairStep` reports `bad_output` and the route may call `finishRepair`.

## Assumptions
- This plan builds on the SIM-119.3 plan, which is BLOCKED only on its Q1 (the D113 reading, default (a)). If Q1
  changes, only `mapSeats` / `minimumDeskCount` in slice A change, not this ticket: the compiler calls `mapSeats` and
  uses its `assigned` / `removed` / `unplaced` / `shortBy` the same way under either reading.
- SIM-119.3 is merged before this ticket is implemented. Its files (`types.ts`, `frame.ts`, `brief.ts`, `schema.ts`,
  `validate/layout-ai.ts`, `seat-map.ts`, `test-catalog.ts`) do not exist on this branch yet.
- `parsePlan` returns `deskGroups[].seatSet` as given (or canonical); the compiler resolves the name itself with the
  same matching rule, so either works.
- Every desk item of a desk-bearing set has the same footprint (LAY-07 phase 2 l.770–772: library group `desk`, 2 × 1;
  seat sizes are fixed, `MapItemDto.fixedSize`). So a reused seat of another set in the same class fits its slot. If a
  set's desk footprint differed, the final gate would catch it and drop the group's seats as errors.
- Wall, door and window keys are library rows of the org catalog (the library seed); a missing row counts as hidden.
- Hotspots: `types.ts` and `test-catalog.ts` are SIM-119.3 files (state PLANNING/BLOCKED). Slice B only appends to
  them after slice A merges, so expect a rebase, not a conflict. SIM-119.4 (not yet planned) depends on this ticket's
  interfaces, including the three additive changes above.
- Not handled here (noted for SIM-119.4/119.5): `save.ts:173–176` refuses a stored-unplaced seat whose set is hidden
  when it is placed anew. `ExistingSeat` has no "placed" flag, so the compiler may put such a seat on a slot and the
  normal save would answer 422 `layout_item_hidden`. The editor's `hiddenNewSeatSets` already warns about it.

## Blocking questions
- **Q1. The plan still has too few desks after the last repair (more protected seats than desk slots in their class).
  What should the result be?** (SIM-119.3 Q2, architect consult open question 2.)
  - Example: seats 4 and 7 have a device; the model's final plan has 1 desk.
  - (a) Load the draft. The leftover protected seats go to the editor's tray (`unplacedSeatIds`), and a
    `too_few_desks` warning says how many desks are missing. The normal save stays blocked until the Admin places
    them (`planSave` "unplaced", `save-plan.ts:31–32`). Nothing is deleted (D113), the result is still an unsaved
    draft (D110).
  - (b) The compiler adds the missing desks itself, in the first free interior space. This goes beyond the model's
    plan, may not find space, and needs a placement search.
  - (c) Fail the whole generation with `ai_bad_output`. The Admin gets nothing for a nearly good plan.
  - **Proposed default: (a).** It keeps every protected seat, uses existing editor behaviour, and the warning tells the
    Admin what to fix. Only the `too_few_desks` branch of `repair.ts` (and its tests) depends on the answer.

## Split proposal
None. Estimate about 790 product lines (types ~45, walls ~150, desks ~170, compile ~280, repair ~140) and about 700
test lines, in line with the ~800-line target of the SIM-119.3 split. If `compile.ts` grows past ~300 lines, move the
gate and soft warnings to a private `compile-gate.ts` in the same PR rather than splitting the ticket.
