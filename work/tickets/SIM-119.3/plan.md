Status: READY (Ming approved defaults 2026-12-11, D191)

# Plan — SIM-119.3: AI layout plan schema, compiler and repair loop (pure lib)

This ticket is larger than one implement/review cycle, so the plan splits it (see `## Split proposal`). This plan covers
**slice A**: the contracts and input side (plan and size-suggestion schema, JSON-schema builder, validator, catalog
brief, room frame, D113 seat mapping and `minimumDeskCount`). **Slice B** (new ticket SIM-119.3b) covers the compiler,
walls and openings, desk-group expansion, the repair step and the output DTO. The interfaces of slice B are fixed
below under `## Exported interfaces`, so SIM-119.3b and SIM-119.4 can both plan against them.

One blocking question remains: how to read D113 "at least that many desks" (Q1, with a proposed default). Every other
consult question is answered below from the spec or decisions. If Ming accepts the default, the plan does not change:
only this status line flips to READY.

## Scope summary
- Spec LAY-08 step 2 (`docs/spec-v1.md` l.859–862): "the model returns a semantic plan (walls, doors, windows, floor
  zones, desk groups, furniture, decor, summary) using only catalog items shown in the palette (LAY-07), with the
  minimum desk count from D113. A pure compiler (`src/lib/layout-ai/`) turns the plan into a `RoomLayout`;
  `checkLayoutRules` validates it; errors go back to the model up to 2 times; items that still fail are dropped with
  a warning."
- Spec LAY-08 step 1 (l.855–858): "the model suggests a room size; the dialog shows `w × h` tiles and a short reason …
  confirming saves it to the room at once (`grid_w`, `grid_h`)". Step 0 (l.852–854): "the model classifies the
  prompt … Invalid → 422 `ai_prompt_invalid` with a short reason".
- Spec LAY-08 seat sets (l.863–865): "Desks in the plan come only from the org's visible seat sets; each desk group
  names a set (default "Standard") and the compiler uses that set's footprints. A reused seat (below) keeps its
  current set; switching a placed seat's set … is not done by the generator."
- Spec LAY-08 seat reuse (l.866–868) = D113: "New desks take the room's existing seats in sequence order; extra desks
  create seats; surplus seats are deleted only if they hold no device and no pending request (SEA-01), otherwise the
  draft must have at least that many desks. Existing fixtures are replaced in the draft."
- Spec LAY-07 phase 3 (l.830–831, OQ-116): "LAY-08 offers new items shown in palette to the model by name, group,
  size and kind, like library items."
- Spec LAY-07 phase 2 (l.769–772): a set is desk and chair, desk only or chair only; the desk item is "of library
  group `desk` with the 2 × 1 footprint".
- D110: "The result is always an unsaved editor draft; the normal layout save (LAY-01/02) applies."
- D190: D110–D117 confirmed as a whole; LAY-08 unblocked.
- Ticket scope bullets 1 and 4 (schema/validator; seat reuse mapping) in full; bullets 2 and 3 (compiler; validation
  and repair) as contracts only (slice B implements them).

### Consult open questions, resolved
| # | Question | Answer | Source |
|---|---|---|---|
| 1 | D113 "at least that many desks" | **Open → Q1** (blocking). Default: (a) the number of protected seats. | D113 text supports both (a) and (b), see Q1 |
| 2 | Too few desks after the last repair | Not decided in slice A, because `mapSeats` reports the shortfall (`unplaced`, `shortBy`) the same way under every policy. Proposed for SIM-119.3b: leftover protected seats go to the draft's tray, with a `too_few_desks` warning. The existing `planSave` "unplaced" block then stops the save until the Admin places them, and nothing is deleted. Ming should confirm this before 119.3b (non-blocking here). | D110 ("unsaved editor draft; the normal layout save applies"); `src/lib/layout-editor/save-plan.ts:31` `planSave` |
| 3 | Windows on which walls | **Any of the four walls.** The spec lists "doors, windows" with no wall restriction, and a window is non-directional (rotation 0 only). Rule (slice B): a window lies inside its wall's thickness, aligned to the wall's inner edge, and its footprint across the wall must fit that thickness. A `window.double` (2 × 1) therefore fits N/S walls but not the 1-tile E/W walls (`opening_too_deep`). The brief tells the model which walls each window fits. Ming checks the look after merge. | LAY-08 l.859; LAY-01 l.642 ("a non-directional item saves rotation 0"); ticket AC3 |
| 4 | Do `w`/`h` include the walls | **Yes: total grid.** The suggested size is saved as `grid_w`/`grid_h`, and walls are items placed on that grid. `roomFrame()` gives the interior box, which the brief states. | LAY-08 l.857 (saves `grid_w`, `grid_h`); LAY-01 l.639–641 ("A room has a size in tiles … Items: … walls/floor") |
| 5 | Who owns the prompt text (F8) | **Lib (119.3)** owns everything the validator must agree with: the JSON schemas and their field descriptions, the catalog brief and its deterministic text rendering, the room frame, `minimumDeskCount`, and (slice B) the repair message text. **Server (SIM-119.4)** owns the system-prompt prose, the "already tried" summaries and request assembly in `src/server/ai/`. **SIM-119.2** owns transport only and passes the schema object as-is. This matches both tickets: 119.3 excludes "prompts sent over the network". The orchestrator should reword SIM-119.2's Out-of-scope line to "plan schema, catalog brief and compiler (SIM-119.3); prompt prose (SIM-119.4)". | ticket.md "Out of scope"; SIM-119.2 ticket "Out of scope" and AC "parsed by a validator in `src/lib/`" |
| 6 | Split 119.3 a/b | **Yes.** About 1,500–2,000 changed lines, well over one cycle. See `## Split proposal`. | planner rule 2; consult Risks |
| 7 | Unreachable seats / no door | **Warnings only.** They never drop items or block. In slice B they are added to a repair message only when a repair round runs for a hard error anyway. | Spec PRE l.1590–1591: "may warn … (warning only, never blocks a save)"; `reachability.ts:14` "nothing here gates a save" |

## Acceptance criteria → verification
Slice A criteria. Ticket AC2 (palette and bounds part) and AC4 are delivered here. AC1, AC3, AC5 and the overlap part
of AC2 move to SIM-119.3b (see `## Split proposal`).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| A1 | (AC2) A plan item whose key is not a visible catalog item of the right role, or whose seat set is not visible, is removed from the parsed plan and reported as a `PlanIssue` (`ref`, `code`, `hint`) that slice B can send back. | `src/lib/validate/layout-ai.test.ts` › "rejects hidden, unknown and wrong-role items", "rejects hidden or unknown seat set", "accepts a custom.<n> row shown in palette" |
| A2 | (AC2) A plan item outside the room is reported: furniture, decor, floor zones and desk-group anchors outside the interior (wall-layer items: outside the grid), and opening offsets beyond their wall's length. | `layout-ai.test.ts` › "outside_room for each array", "wall-layer decor may sit on the wall ring", "outside_wall for an opening offset" |
| A3 | Output that is not a plan at the top level (not an object, a required array missing or not an array) gives `{ ok:false, code:"bad_output" }`. Per-entry problems never fail the whole plan. | `layout-ai.test.ts` › "bad_output for non-object and missing arrays", "a bad entry is an issue, not bad_output" |
| A4 | Caps and hygiene: array caps, `rows*cols` and total-desk caps, id format and uniqueness, the floor-cell cap (running sum), and control characters stripped from `summary`/`reason` with NFC applied (Vietnamese diacritics kept). Only known properties are read. | `layout-ai.test.ts` › "caps", "duplicate_id", "floor_cap on the zone that crosses the cap", "summary keeps diacritics and drops control chars", "ignores extra and prototype keys" |
| A5 | The size suggestion parses to `valid:true` with integer `w`,`h` in 1..64 and reasons ≤ 200 chars, or to `valid:false` with a reason. Anything else is `bad_output`. | `layout-ai.test.ts` › "parseSizeSuggestion valid / invalid / out of range / bad types" |
| A6 | `buildPlanJsonSchema(brief)` uses only the common subset (`type`, `properties`, `required`, `items`, `enum`, `description`, `additionalProperties:false`). It has enums of visible keys per role and visible set names, never an empty enum, and with `{ enums:false }` gives plain strings. | `src/lib/layout-ai/schema.test.ts` › "only allowed keywords (deep walk)", "enums per role", "no empty enum", "enums:false", "every property is required" |
| A7 | The brief lists only items shown in palette (library and `custom.<n>`) and visible seat sets. Each item has role, size, layer, blocks, directional, allowed facings and the walls it fits (windows). Order is deterministic, and the text rendering is stable. | `src/lib/layout-ai/brief.test.ts` › "hidden rows and sets left out", "roles from registry group", "custom row offered as furniture/floor", "stable order and text (inline snapshot)" |
| A8 | (AC4) `mapSeats` keeps ids and codes of reused seats and their own set, puts seats in sequence order onto slots of their geometry class, creates new seats for extra slots, removes only unprotected surplus seats, never removes a seat with a device or pending request, and reports `shortBy` plus `unplaced` when there are too few slots. | `src/lib/layout-ai/seat-map.test.ts` (cases listed under Tests) |
| A9 | (AC4) `minimumDeskCount(seats)` returns the per-class minimum under the Q1 reading. | `seat-map.test.ts` › "minimumDeskCount …" |
| A10 | Pure lib (R1): no `server-only`, env, `fetch`, `Date` or `Math.random`; imports only `@/lib/*`. | `pnpm check:layers`; `grep -rn "Date\|Math.random\|process.env\|fetch(" src/lib/layout-ai src/lib/validate/layout-ai.ts` is empty |
| A11 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- None for slice A (no UI, no endpoint). For SIM-119.3b (recorded here so it is not lost): a visual pass on compiled
  rooms (wall ring tiles, doors on each wall, windows on E/W/S walls).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-ai/types.ts` | create | Shared types: plan, size suggestion, brief, room frame, existing seat, desk slot, seat mapping, issue codes (exact shapes under `## Exported interfaces`) | No |
| `src/lib/layout-ai/frame.ts` | create | `WALL_RING`, `roomFrame(w, h, perimeter)`: interior box used by brief, validator and compiler | No |
| `src/lib/layout-ai/brief.ts` | create | `buildBrief`, `itemRole`, `briefText`: the visible vocabulary (OQ-116, LAY-03 "only items marked shown in palette") | No |
| `src/lib/layout-ai/schema.ts` | create | `PLAN_LIMITS`, `buildPlanJsonSchema(brief, opts)`, `SIZE_JSON_SCHEMA`, `JsonSchemaNode` type | No |
| `src/lib/validate/layout-ai.ts` | create | `parsePlan`, `parseSizeSuggestion` (CLAUDE.md R1: validators in `src/lib/validate/`, consult F9) | No |
| `src/lib/layout-ai/seat-map.ts` | create | `seatClassOf`, `isProtected`, `minimumDeskCount`, `mapSeats` (D113) | No |
| `src/lib/layout-ai/test-catalog.ts` | create | Shared test fixture: catalog rows (library, one hidden row, one `custom.<n>` furniture row, one custom floor row, one Vietnamese name), seat sets (Standard default, a desk-only set, a chair-only set, a hidden set), seats. Precedent: `src/lib/layout-editor/editor.golden-harness.ts` | No |
| `src/lib/layout-ai/frame.test.ts` | create | Tests | No |
| `src/lib/layout-ai/brief.test.ts` | create | Tests | No |
| `src/lib/layout-ai/schema.test.ts` | create | Tests | No |
| `src/lib/layout-ai/seat-map.test.ts` | create | Tests | No |
| `src/lib/validate/layout-ai.test.ts` | create | Tests | No |

Read-only references for the implementer (do not modify):
- `src/lib/validate/layout.ts:25` (`LAYOUT_LIMITS`), `:229` (`checkLayoutRulesSpec`), `:305` (`floorCellsWithinCap`)
- `src/lib/sprites/item-spec.ts:21` (`ItemSpec`), `:208` (`catalogSpecs`), `:242` (`footprintOfSpec`)
- `src/lib/seat-sets/shape.ts` (`SeatShape`, `SeatShapeRef`, `toSeatShape`)
- `src/lib/seat-sets/types.ts:17` (`SeatSetDto`)
- `src/lib/map-items/types.ts:27` (`MapItemDto`)
- `src/lib/layout-editor/seat-sets.ts:17` (`toShapeRef`)
- `src/lib/layout-editor/palette.ts:54` (`catalogPalette`, the hidden filter to mirror)
- `src/lib/sprites/frame-key.ts:5` (`ROTATION_TO_DIR`, `allowedRotations`)
- `src/lib/sprites/walk-path.ts:74` (only sprite `door` counts as a door)
- `src/lib/report/contract.ts:72` (`stripControl` pattern)

## Data model / migration
None.

## API contract
None. Pure lib. The routes are SIM-119.4.

## Exported interfaces
Names and shapes are binding for SIM-119.3b and SIM-119.4. Field descriptions are comments to write in code.
`Facing`/`WallSide` = `"n" | "e" | "s" | "w"`.

### 1. Plan schema (`src/lib/layout-ai/types.ts`, slice A)
```ts
export type WallSide = "n" | "e" | "s" | "w";
export type Facing = "n" | "e" | "s" | "w";            // for desks: the way the PEOPLE face (see 6)
export type PlanOpening  = { id: string; wall: WallSide; offset: number; item: string };   // offset: tiles from the wall's start (n/s: from x=0 west; e/w: from y=0 north) to the opening's first tile
export type PlanFloorZone = { id: string; item: string; x: number; y: number; w: number; h: number };
export type PlanDeskGroup = { id: string; seatSet: string; x: number; y: number; rows: number; cols: number; facing: Facing; aisle: number }; // x,y = top-left of the group box; aisle >= 1
export type PlanItem = { id: string; item: string; x: number; y: number; facing: Facing };  // facing ignored (rotation 0) for non-directional items
export type LayoutPlanV1 = {
  summary: string;                       // <= 200 chars after cleaning
  walls: { perimeter: boolean };         // v1: perimeter ring only
  doors: PlanOpening[]; windows: PlanOpening[];
  floorZones: PlanFloorZone[]; deskGroups: PlanDeskGroup[];
  furniture: PlanItem[]; decor: PlanItem[];
};
export type SizeSuggestion =
  | { valid: true; reason: string; w: number; h: number; sizeReason: string }
  | { valid: false; reason: string };
export type PlanIssueCode =
  | "bad_field" | "duplicate_id" | "too_many" | "not_in_palette" | "wrong_kind"
  | "unknown_seat_set" | "outside_room" | "outside_wall" | "no_perimeter"
  | "bad_facing" | "floor_cap" | "room_too_small";
export type PlanIssue = { ref: string; code: PlanIssueCode; hint: string }; // ref = entry id, else "<array>[<index>]"; hint <= 80 chars, English
```
- All coordinates are absolute grid tiles, 0-based, the top-left of the footprint.
- Every property is required in the JSON schema, with no nullables, so one schema works for both providers. The model
  sends a `facing` even when the item ignores it.
- `seatSet` defaults to the org's default set when the model sends `""` (spec "default "Standard"").

`PLAN_LIMITS` (`schema.ts`):
- `id`: 1–40 chars `[A-Za-z0-9_-]`, unique across the whole plan.
- `summary`/`reason`/`sizeReason`: ≤ 200 chars.
- Array caps: doors 8, windows 16, floorZones 32 (≤ `LAYOUT_LIMITS.floors`), deskGroups 16, furniture 200, decor 200.
- Desk counts: per group `rows*cols` ≤ 100, total desks ≤ `LAYOUT_LIMITS.seats`.
- `aisle`: 1–4. `offset`: integer ≥ 0.
- Entries past a cap: `too_many` on `"<array>"`; the first N are kept.

### 2. JSON schema builder (`schema.ts`, slice A)
```ts
export type JsonSchemaNode = {
  type: "object" | "array" | "string" | "integer" | "boolean";
  description?: string; enum?: readonly string[];
  properties?: Record<string, JsonSchemaNode>; required?: readonly string[];
  additionalProperties?: false; items?: JsonSchemaNode;
};
export function buildPlanJsonSchema(brief: CatalogBrief, opts?: { enums?: boolean }): JsonSchemaNode; // enums default true
export const SIZE_JSON_SCHEMA: JsonSchemaNode; // { valid, reason, w, h, sizeReason }, all required; w/h described as "total grid incl. walls, 1..64"
```
- Allowed keywords: only those listed in `JsonSchemaNode`. No `$ref`, `oneOf`, `anyOf`, `minimum`, `maxItems`,
  `pattern` or `patternProperties`.
- Limits go into `description` text and are enforced by the validator.
- Enums: door items, window items, floor items, furniture/decor items (the same list for both), set names. An enum is
  emitted only when non-empty, else a plain string.
- `{ enums:false }` is the fallback when a provider rejects large enums (consult Risk "Schema limits"). SIM-119.2/.4
  decide when to use it.
- Deterministic: same brief in, deep-equal schema out.

### 3. Brief and room frame (`brief.ts`, `frame.ts`, slice A)
```ts
export type ItemRole = "door" | "window" | "wall" | "floor" | "furniture";
export type BriefItem = {
  key: string; name: string; group: string;        // catalog name and group as the Admin set them
  role: Exclude<ItemRole, "wall">;
  w: number; h: number;                            // catalog size at rotation 0
  layer: "floor" | "wall" | "furniture"; blocks: boolean; directional: boolean;
  facings: Facing[];                               // from spec.rotations via ROTATION_TO_DIR; ["s"] when not directional
  fitsWalls: WallSide[];                           // windows: walls whose thickness fits the footprint (rule in 7); all four for doors; [] otherwise
};
export type BriefSeatSet = { name: string; mode: SeatSetMode; isDefault: boolean; setId: string };
export type CatalogBrief = { items: BriefItem[]; seatSets: BriefSeatSet[] };
export function itemRole(key: string, spec: ItemSpec): ItemRole | null;  // null = not offered (seat/chair kinds, kind null)
export function buildBrief(input: { items: readonly MapItemDto[]; seatSets: readonly SeatSetDto[] }): CatalogBrief;
export function briefText(brief: CatalogBrief, extra?: { frame?: RoomFrame; minimum?: MinimumDesks }): string;

export const WALL_RING: { readonly n: 2; readonly e: 1; readonly s: 1; readonly w: 1 };
export type Box = { x: number; y: number; w: number; h: number };
export type RoomFrame = { w: number; h: number; perimeter: boolean; interior: Box | null }; // null = no free interior
export function roomFrame(w: number, h: number, perimeter: boolean): RoomFrame;
```
- `itemRole`: the specs come from `catalogSpecs(items)`.
  - Library row (`spec.libraryKey !== null`): key `door` → door (the same test as `walk-path.ts:74`); registry
    `spec.group === "window"` → window; `"wall"` → wall (the compiler owns walls, so the brief leaves them out);
    `spec.kind === "floor"` → floor; `spec.kind === "fixture"` → furniture.
  - Custom row: floor → floor; furniture/wall kind → furniture.
  - Add a comment: this is the first behavioural read of `ItemSpec.group`, and it reads the registry group, never the
    Admin's `group_name`.
- Visible means `!hidden` (as `catalogPalette`, `palette.ts:59`, and `floor-options.ts`). Sets: `!hidden` and a valid
  shape via `toShapeRef` (as `seatSetPalette`).
- Sort items by role, then `name` with `localeCompare("en", { sensitivity: "base" })`, then key. Sort sets with the
  default first, then by name, then by id.
- `briefText`: one line per item and set, English, fixed field order. It includes the frame (grid, interior box,
  wall thickness) and the minimum desks when given. It has no prose instructions (those belong to SIM-119.4).
- `roomFrame`: with a perimeter, interior = `{ x:1, y:2, w:w-2, h:h-3 }`. The north wall is 2 rows (top + face)
  because spec l.626 says "walls with a top face (3/4 view)", and `small-world-scenes.ts:11–12` uses the same
  convention. The interior is null when `w < 3` or `h < 4`. Without a perimeter, interior = the whole grid.

### 4. Validator (`src/lib/validate/layout-ai.ts`, slice A)
```ts
export function parseSizeSuggestion(raw: unknown): { ok: true; value: SizeSuggestion } | { ok: false; code: "bad_output"; field: string };
export function parsePlan(raw: unknown, brief: CatalogBrief, frame: RoomFrame):
  | { ok: true; plan: LayoutPlanV1; issues: PlanIssue[] }      // plan holds only entries without issues
  | { ok: false; code: "bad_output"; field: string };
```
- `bad_output` only when: `raw` is not a plain object; `summary` is not a string; `walls` is not an object; or any of
  the seven arrays is missing or not an array.
- Everything else is a per-entry `PlanIssue`, and the entry is dropped from `plan`.
- Per-entry checks, in this order (first failure only):
  1. field types and integers (`bad_field`);
  2. id format and uniqueness (`duplicate_id`);
  3. the key is in `brief.items` with the array's role (`not_in_palette` when unknown or hidden, `wrong_kind` when the
     role differs; door → doors, window → windows, floor → floorZones, furniture → furniture/decor);
  4. the set name matches a visible set: exact first, then NFC, trimmed, collapsed spaces, lower-case
     (`unknown_seat_set`);
  5. `facing` is in the item's `facings`; non-directional items accept any value and save rotation 0 (`bad_facing`);
  6. bounds (`outside_room`, `outside_wall`, `no_perimeter`);
  7. floor cap by running sum, in plan order, against `w*h*LAYOUT_LIMITS.floorCells` (`floor_cap`).
- Bounds rules:
  - floor zones and non-wall-layer items: fully inside `frame.interior`, using the catalog size at the rotation.
  - wall-layer furniture/decor (e.g. `picture.wall`, custom wall kind): inside the grid.
  - desk groups: the anchor must lie inside the interior (the full group box is checked by slice B's expansion).
  - openings: `no_perimeter` when `walls.perimeter` is false; `outside_wall` when `offset + along-wall extent`
    exceeds the wall's inner length (n/s: `w-2`, counted from x=1; e/w: interior height, counted from the interior
    top).
- `frame.interior === null` with any deskGroups/furniture/floorZones gives one `room_too_small` issue on `"plan"`,
  and those entries are dropped.
- `summary`/`reason`/`sizeReason`: C0/C1 control characters (including newlines) become a space, then the text is
  collapsed, trimmed, normalised to NFC and cut to 200 code points.
- Read only the known property names; never iterate the model's keys; ignore `__proto__` and extra keys.
- `parseSizeSuggestion`: when `valid` is false, `w`/`h` are ignored.

### 5. Seat mapping and `minimumDeskCount` (`seat-map.ts`, slice A)
```ts
export type ExistingSeat = { id: string; code: string; seq: number; set: SeatShapeRef; hasDevice: boolean; hasPendingRequest: boolean }; // route supplies, org-scoped (R6)
export type SeatClass = "desk" | "chair";          // desk = modes desk_chair|desk (2x1 desk + spot); chair = chair only (1x1)
export type DeskSlot = { slotKey: string; seatClass: SeatClass; set: SeatShapeRef };  // slotKey = `${groupId}:${index}`, in group then grid order
export type MinimumDesks = { desk: number; chair: number; total: number };
export type SeatRefOut = { id: string; code: string; set: SeatShapeRef };
export type SeatMapping = {
  assigned: { slotKey: string; seat: SeatRefOut | null }[];   // one per slot, slot order; null = new seat of slot.set
  removed: SeatRefOut[];                                     // unprotected surplus (deleted by the normal save)
  unplaced: SeatRefOut[];                                    // protected seats without a slot (too few slots)
  shortBy: MinimumDesks | null;                              // extra slots per class still needed; null = enough
};
export function seatClassOf(shape: SeatShape): SeatClass;
export function isProtected(seat: ExistingSeat): boolean;   // hasDevice || hasPendingRequest (D113)
export function minimumDeskCount(seats: readonly ExistingSeat[]): MinimumDesks;
export function mapSeats(slots: readonly DeskSlot[], seats: readonly ExistingSeat[]): SeatMapping;
```
- Algorithm, per class (default reading (a) of Q1):
  1. Sort the class's seats by `seq`, then `id`. N = the class's slot count, P = the class's protected seats.
  2. If |P| ≥ N, the kept seats are the first N of P; the rest of P are `unplaced`.
  3. Otherwise, the kept seats are P plus the earliest `N-|P|` unprotected seats.
  4. Put the kept seats, re-sorted by `seq`, onto the class's slots in slot order. Slots left over get `null` (new
     seat). Unprotected seats not kept go to `removed`.
  5. `shortBy` = `unplaced` count per class.
- `minimumDeskCount`: per class, the count of protected seats.
- A seat always keeps its own `set`, even if that set is hidden or differs from the slot's set. Both are in the same
  class, so the footprint is identical (LAY-07 phase 2 l.770–772: every desk item is 2 × 1). This is the SIM-112
  boundary.
- Do not change inputs.
- If Ming picks reading (b) in Q1: `minimumDeskCount` = the 1-based position, within its class, of the last protected
  seat. The kept seats = the first N in `seq` order. Steps 1, 4 and 5 stay the same.

### 6. Compiler (`compile.ts`, `walls.ts`, `desks.ts`, slice B, fixed here)
```ts
export type CompileContext = {
  frame: RoomFrame; brief: CatalogBrief;
  specs: ItemSpecLookup;                 // catalogSpecs(all rows, hidden included)
  seatSets: readonly SeatSetDto[];       // all; new desks only from visible ones
  seats: readonly ExistingSeat[];
};
export type CompileErrorCode = PlanIssueCode | "overlap" | "fixture_on_desk" | "blocks_aisle" | "blocks_door" | "opening_too_deep" | "limit" | "too_few_desks";
export type ModelError = { ref: string; code: CompileErrorCode; hint: string };
export type AiWarning = { code: "dropped_item" | "too_few_desks" | "no_door" | "unreachable_seat" | "walls_missing"; ref?: string; detail?: string };
export type CompileResult = { result: Omit<AiLayoutResult, "summary" | "warnings">; errors: ModelError[]; soft: AiWarning[] };
export function compilePlan(plan: LayoutPlanV1, ctx: CompileContext): CompileResult;
```
- `result` always passes `checkLayoutRulesSpec` and the save path's extra checks (hidden-new, floor cap, limits).
  Failing items are left out and reported in `errors`, in a stable order.
- Fixed order:
  1. the perimeter ring (the role → key table, pinned by a golden test; a hidden key falls back to `wall.base`; if
     every wall key is hidden, no walls and a `walls_missing` warning);
  2. doors, then windows (each replaces the wall tiles it covers);
  3. floor zones;
  4. desk groups (atomic: one failing desk drops the whole group);
  5. furniture;
  6. decor.
- Each candidate is checked by adding it to the accumulated layout and running `checkLayoutRulesSpec`, so a failure
  belongs to that item.
- Desk facing: person facing `f` → desk dir `opposite(f)` → rotation via `{s:0,e:90,n:180,w:270}`. Chair-only
  rotation = `f` (consult F6, `seat-parts.ts:10`).
- Rows run perpendicular to the facing. Consecutive rows are separated by `aisle` reserved tiles; blocking
  furniture/decor on them gives `blocks_aisle`.
- Door placement: flush with the wall's outer edge. A door deeper than the wall reaches into the interior, and the
  extra tile is reserved; the walk entry tile beside a door is also reserved (`blocks_door`).
- Seats come from `mapSeats(slots, ctx.seats)`. A `shortBy` gives a `too_few_desks` error.
- Reachability via `draftWarnings` gives `no_door`/`unreachable_seat` soft warnings only (Q7).

### 7. Repair step (`repair.ts`, slice B, fixed here)
```ts
export const AI_REPAIR_LIMIT = 2;                        // spec: "errors go back to the model up to 2 times"
export type RepairState = { readonly round: number; readonly ctx: CompileContext };
export type RepairStep =
  | { kind: "done"; result: AiLayoutResult }
  | { kind: "repair"; state: RepairState; message: string }
  | { kind: "bad_output"; field: string };              // route maps to 502/422 `ai_bad_output`
export function startRepair(ctx: CompileContext): RepairState;              // round 0
export function repairStep(state: RepairState, modelOutput: unknown): RepairStep;
export function formatErrorsForModel(errors: readonly ModelError[], soft?: readonly AiWarning[]): string;
```
- `repairStep` runs `parsePlan`, then `compilePlan`, and merges the issues and errors.
- If there are errors and `round < AI_REPAIR_LIMIT`, it returns `repair` with `round + 1`.
- Otherwise it returns `done`: each error becomes a `dropped_item` warning (or `too_few_desks`, with leftover
  protected seats in `unplacedSeatIds`, per the Q2 proposal), plus the soft warnings.
- `formatErrorsForModel`: one line per error, `<ref>: <code> <hint>`, sorted by ref then code. At most 20 lines and
  2,000 bytes, then "+N more".
- Pure and synchronous. The route owns provider calls, timeouts, run rows and audit.

### 8. Output DTO (`types.ts` addition in slice B, fixed here)
```ts
export type AiLayoutSeat = { seatId: string | null; code: string | null; setId: string | null; sprite: string; x: number; y: number; rotation: Rotation };
export type AiLayoutResult = {
  w: number; h: number;
  floors: FloorZone[];
  fixtures: Omit<Placement, "id">[];     // replaces every existing fixture (D113)
  seats: AiLayoutSeat[];                 // reused: seatId/code/setId of the seat; new: seatId null, code null, setId of the group's set
  removedSeatIds: string[];              // unprotected surplus
  unplacedSeatIds: string[];             // protected seats left for the tray
  warnings: AiWarning[];
  summary: string;
};
```
- A JSON-safe wire shape that the route returns as-is.
- The editor builds its `Draft` from it in SIM-119.5 (`draftFromAiResult` lives there, not here). `Draft.nextKey` and
  the item keys stay editor-internal (consult R-e).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/layout-ai/frame.test.ts` › "interior with perimeter is x1 y2 w-2 h-3" / "null below 3x4" / "no perimeter = whole grid" | A2, Q4 |
| `src/lib/layout-ai/brief.test.ts` › "hidden rows and hidden sets left out" | A7, A1 |
| `brief.test.ts` › "roles from registry group: door, window, wall excluded, floor, furniture" | A7 |
| `brief.test.ts` › "custom.<n> furniture and floor rows offered (OQ-116)" | A7 |
| `brief.test.ts` › "facings from spec.rotations; non-directional → [s]" | A7 |
| `brief.test.ts` › "window.single fits all walls; window.double fits n/s only" | A7, Q3 |
| `brief.test.ts` › "stable order with Vietnamese names; input order does not matter; inputs not mutated" | A7, domain focus |
| `brief.test.ts` › "briefText inline snapshot with frame and minimum" | A7 |
| `src/lib/layout-ai/schema.test.ts` › "only allowed keywords (deep walk)" / "every property required, additionalProperties false" | A6 |
| `schema.test.ts` › "enums per role and set names" / "no empty enum when no door is visible" / "enums:false gives plain strings" / "deterministic" | A6 |
| `schema.test.ts` › "SIZE_JSON_SCHEMA shape" | A5, A6 |
| `src/lib/validate/layout-ai.test.ts` › "valid plan parses with no issues" | A1–A4 |
| `layout-ai.test.ts` › "bad_output for non-object, null, array, missing or non-array field" | A3 |
| `layout-ai.test.ts` › "a bad entry is an issue, not bad_output; other entries kept" | A3 |
| `layout-ai.test.ts` › "not_in_palette for unknown and hidden keys; wrong_kind for a floor key in furniture" | A1 |
| `layout-ai.test.ts` › "unknown_seat_set for hidden/unknown; empty name → default set; case/space-insensitive match" | A1 |
| `layout-ai.test.ts` › "accepts custom.<n> row shown in palette" | A1, OQ-116 |
| `layout-ai.test.ts` › "outside_room for each array incl. rotated footprint (90° swaps w/h)" | A2 |
| `layout-ai.test.ts` › "wall-layer decor may sit on the wall ring" | A2 |
| `layout-ai.test.ts` › "outside_wall for offsets at both ends of each wall; no_perimeter" | A2 |
| `layout-ai.test.ts` › "bad_facing for a facing outside spec.rotations; ignored for non-directional" | A1 |
| `layout-ai.test.ts` › "room_too_small when interior is null" | A2 |
| `layout-ai.test.ts` › "caps: too_many keeps first N; rows*cols and total desk caps" | A4 |
| `layout-ai.test.ts` › "duplicate_id across arrays; bad id format" | A4 |
| `layout-ai.test.ts` › "floor_cap on the zone that crosses the cap" | A4 |
| `layout-ai.test.ts` › "summary keeps diacritics (NFC) and drops control chars; cut at 200" | A4, domain focus |
| `layout-ai.test.ts` › "ignores extra and __proto__ keys" | A4 |
| `layout-ai.test.ts` › "parseSizeSuggestion valid / invalid ignores w,h / out of range 0 and 65 / non-integer / bad types" | A5 |
| `src/lib/layout-ai/seat-map.test.ts` › "zero seats: every slot new, nothing removed" | A8 |
| `seat-map.test.ts` › "more slots than seats: all reused in seq order, extras new" | A8 |
| `seat-map.test.ts` › "fewer slots: unprotected surplus removed, highest seq first out" | A8 |
| `seat-map.test.ts` › "protected seat at a high seq is kept (reading a) and never removed" | A8, Q1 |
| `seat-map.test.ts` › "device-only and pending-only seats are both protected" | A8 |
| `seat-map.test.ts` › "more protected seats than slots → unplaced + shortBy, nothing protected removed" | A8 |
| `seat-map.test.ts` › "chair-only seat with only desk slots → unplaced, shortBy.chair" | A8 |
| `seat-map.test.ts` › "reused seat keeps its own set (hidden set, or set differing from slot's set)" | A8, SIM-112 boundary |
| `seat-map.test.ts` › "ties in seq broken by id; inputs not mutated; deterministic" | A8 |
| `seat-map.test.ts` › "minimumDeskCount: none, desk and chair classes counted separately" | A9 |

## Approach
1. `types.ts`, then `frame.ts` with its test.
2. `brief.ts` with its test (build specs once with `catalogSpecs(items)` and test them through `test-catalog.ts`).
3. `schema.ts` with its test; build the enums from `brief` only.
4. `src/lib/validate/layout-ai.ts` with its test; small private helpers per array, each file under ~300 lines.
5. `seat-map.ts` with its test; put the D113 rule and the Q1 reading in a comment above `mapSeats`.
6. Run all checks.
- Rules: R1 (everything in `src/lib`, imports `@/lib/*` only, no `server-only`); R3 (no env); R6 (`ExistingSeat` is
  supplied org-scoped by the route; lib reads nothing across orgs); R4 (only the files listed); R5 (tests above). R2
  and R7 do not apply (no schema change, no route).
- Commit as `SIM-119.3: …`; consider staged commits (types/frame/brief, schema/validator, seat map).

## Specialist input used
- Adopted from `consult-software-architect.md`:
  - R-a: module layout, with the validator in `src/lib/validate/` (F9).
  - R-b: semantic schema, ids on every entry, per-request enums, common subset, caps, control-char stripping.
  - R-c: the compiler order, incremental `checkLayoutRulesSpec` attribution, atomic desk groups, wall fallback (fixed
    for slice B).
  - R-d: seat mapping per geometry class (F5), with reading (a) as the Q1 default.
  - R-e: a pure step function, the `bad_output` path, and the DTO rather than `Draft`.
  - R-f: brief data in lib, prose in server (Q5).
  - R-g: fixture catalog with custom, hidden and chair-only rows.
  - F1, F2, F6, F7.
- Changed:
  - `compilePlan` has no `{ dropFailing }` flag. The compiler always leaves failing items out, and the repair step
    decides whether they become a repair message or `dropped_item` warnings. One code path; the same AC5 behaviour.
  - All JSON-schema properties are required, with no optionals or nullables (`facing` always sent), for one
    cross-provider schema.
  - `minimumDeskCount` returns per-class counts (F5: a reused seat cannot change class).
- Rejected:
  - Windows on the north wall only (Q3): the spec puts no restriction, and planner rule 1 forbids inventing one.
    The fit rule covers the art risk.
  - Consult's `walls: { item?: key }`: the compiler picks wall tiles by role, so a single wall key adds nothing.
    `walls: { perimeter }` is kept.

## Assumptions
- `ExistingSeat.hasDevice`/`hasPendingRequest` are computed by SIM-119.4 in the same org-scoped read as the seats.
  The occupant check (409 `room_occupied`) also stays in the route.
- Only the library key `door` is a door, because walk-path detects doors by that sprite (`walk-path.ts:74`).
  Custom wall-kind items are offered as wall-mounted furniture/decor.
- Plan coordinates are absolute grid tiles. The brief states the interior box, so the model never needs to subtract
  the wall ring.
- Ticket AC1, AC3, AC5 and the overlap part of AC2 move to SIM-119.3b, which SIM-119.4 must then also depend on.
  The orchestrator creates SIM-119.3b and updates SIM-119.4 "Depends on" and SIM-119.2's Out-of-scope wording (Q5).
  This plan edits no other file.
- Hotspots: slice A only creates new files, so it shares no file with other open tickets.
- Q2 (too few desks after the repairs): the proposed default for SIM-119.3b is tray plus warning. It must be
  confirmed before that ticket is planned; it does not change slice A.

## Blocking questions
- **Q1. How should D113 "otherwise the draft must have at least that many desks" be read?**
  - Example: a room has 10 seats; seat no. 10 has a device; the AI plan has 3 desks.
  - (a) Keep every seat with a device or pending request, plus the earliest other seats, up to the desk count.
    Minimum desks = the number of protected seats. In the example: seats 1, 2 and 10 are kept and 3–9 are deleted;
    minimum = 1.
  - (b) Keep strict sequence order: desks take seats 1..N, so the plan needs as many desks as the position of the
    last protected seat. In the example: minimum = 10 desks.
  - (c) All existing seats count (never delete). Excluded, because D113 says surplus seats "are deleted".
  - The D113 text ("new desks take existing seats in sequence order … surplus seats are deleted only if …,
    otherwise …") supports both (a) and (b). The choice changes `mapSeats`, `minimumDeskCount` and their tests.
  - **Proposed default: (a)**. It keeps every printed label, device and pending request (D113's reason) without
    forcing the model to produce desks the Admin did not ask for.

## Split proposal
Total estimate about 1,500–2,000 changed lines (consult Risks), so more than one cycle.

| Slice | Content | Ticket ACs | Estimate |
|---|---|---|---|
| **A: this plan (SIM-119.3)** | `types.ts`, `frame.ts`, `brief.ts`, `schema.ts`, `validate/layout-ai.ts`, `seat-map.ts`, tests | AC2 (palette and bounds), AC4; plus the schema, brief and `minimumDeskCount` scope | ~650 product + ~600 test lines |
| **B: new ticket SIM-119.3b** "AI layout compiler and repair step (pure lib)" | `walls.ts` (ring + openings, golden test), `desks.ts` (group expansion → `DeskSlot[]` + placements), `compile.ts` (incremental placement, aisle/door reservations, final gate also through `validateLayoutSaveSpec`), `repair.ts` (`startRepair`, `repairStep`, `formatErrorsForModel`), `AiLayoutResult` | AC1, AC3, AC5, AC2 (overlap / fixture-on-desk) | ~800 product + ~700 test lines |

- Slice A is still above the ~400-line guide, but it is one cohesive contract layer with no rendering logic. Splitting
  it further would separate the validator from the schema it must match.
- Slice B depends on slice A and on the Q2 answer. SIM-119.4 depends on both slices.
