Status: READY

# Plan — GAME-025: Walk grid: free tiles and sit targets

Fast lane (Size S, no consult). Pure lib, no schema, no API, no High path.

## Scope summary
- Spec LAY-01 (PRE-09): "Walking uses the same block rules: a tile is walkable when it is inside the room and no placed item blocks it. A sittable item (LAY-07 *Sittable items*) blocks walking through it, but its sit spots are walk destinations. Seat desks, seat chairs and desk-only standing spots are never free tiles."
- Spec LAY-07 *Sittable items*: "A library item may declare **sit spots** (tile and facing per rotation); this is a library property, not an Admin setting." ... "`sofa` (all variants): one sit spot per tile of its seating row, facing the sofa's direction; a resized sofa gets one per tile of its width; back-row tiles stay blocking (OQ-123)."
- OQ-123 / D152 (answered with default): "one spot per tile of the seating row facing the sofa's direction, one per tile of width when the Admin resized it; back-row tiles block."
- Ticket: free-tile set, sit spots from library metadata (tile + facing), own seat spot allowed, other members' seat spots excluded, `findPath` may end on a blocked sit tile as last step only.
- Out of scope: the `chair.public` item and art (GAME-026); input, controller, rendering (GAME-027 to 029).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Destination check returns allowed / not allowed for free tile, blocked tile, out of bounds, own seat spot, another member's seat spot, free sit spot | `sit-spots`/`walk-path.test.ts` › "walkTarget" cases (one `it` per kind); `pnpm test` |
| 2 | A path to a sit spot ends on the spot with its facing; no path crosses a blocking tile | `walk-path.test.ts` › "pathTo ends on a sit spot with its facing", "pathTo never crosses a blocked tile, a sit tile or another seat spot" |
| 3 | Sofa of width N exposes N sit spots on its seating row; back row stays blocked | `sit-spots.test.ts` › "sofa 2x1 has 2 spots", "resized sofa width 4 has 4", "sofa 3x2 has 3 spots on the front row and the back row is blocked and not a spot" |
| 4 | Existing PRE-07 walk-in/out paths unchanged | existing `walk-path.test.ts` passes unmodified; `pathFromDoor` and `findPath` are not changed |
| 5 | Checks | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/sit-spots.ts` (new) | Sit rule table keyed by library key + `sitSpotsOf` | library metadata for sit spots (pure) | No |
| `src/lib/sprites/sit-spots.test.ts` (new) | Unit tests for the rules | AC 3 | No |
| `src/lib/sprites/walk-path.ts` | `walkGrid` also returns `free` and `sitSpots`, marks sit tiles blocked; new `walkTarget`, `pathTo`; `findPath` and `pathFromDoor` unchanged | AC 1, 2 | No |
| `src/lib/sprites/walk-path.test.ts` | Add cases (existing ones untouched) | AC 1, 2, 4 | No |

`keys.json` / `registry.ts` / `item-spec.ts` are NOT changed: the sit rule lives in `sit-spots.ts` (keys.json is registry art data; `sofa` there is one non-directional 2x1 key at keys.json:3233). The rule is found through `spec.libraryKey`, so catalog-resized rows work. GAME-026 adds its `chair.public` entry to the rule table.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| sit-spots.test › sofa 2x1 gives 2 spots facing south, keyed by tile | AC 3 |
| sit-spots.test › resized sofa (w=4) gives 4 spots | AC 3, resize risk |
| sit-spots.test › sofa 3x2: spots only on the front row | AC 3 back row |
| sit-spots.test › rotation rule: 1x1 item at 90 faces east (rule `dir: "rotation"`) | for GAME-026 |
| sit-spots.test › unknown key gives no spots | edge |
| walk-path.test › walkGrid: free excludes blocked, seat desk, chair tile, desk-only standing spot | AC 1 |
| walk-path.test › walkTarget: free / blocked / out of bounds / own seat / other seat / free sit spot / taken sit spot | AC 1 |
| walk-path.test › pathTo ends on sit spot with facing; own seat gives its spot dir | AC 2 |
| walk-path.test › pathTo never steps on blocked, sit or other-seat tiles except the goal; null when walled in | AC 2 |
| walk-path.test › pathTo from a start standing on a blocked/seat tile (character leaving a seat) still works | walk-out |
| existing walk-path tests | AC 4 |

## Approach
1. `sit-spots.ts` (lib, imports only `./layout`, `./types`, `./frame-key`):
   - `type SitRule = { dir: Direction | "rotation" }` (`"rotation"` = `ROTATION_TO_DIR[rotation]`).
   - `const SIT_RULES: Readonly<Record<string, SitRule>> = { sofa: { dir: "s" } }`.
   - `type SitSpot = { x: number; y: number; dir: Direction }`.
   - `sitSpotsOf(libraryKey: string | null, x, y, fw, fh, rotation): SitSpot[]` where fw/fh is the rotated footprint from `footprintOfSpec`. Seating row = the footprint edge on the facing side (s: bottom row; n: top; e: right column; w: left column); one spot per tile of that edge, all with the facing. Spots are keyed by tile, never by fixture id.
2. `walkGrid` (walk-path.ts:43): after the fixture fill, for each fixture with a rule add its spots (in room only) to `sitSpots: Record<"x,y", SitSpot>` and set those tiles `blocked = 1` (a sittable item blocks walking through; no change for sofa, already blocking). Compute `free: Uint8Array` = in room, `!blocked`, and not the tile of any `spots` entry (covers seat chairs, desk-only standing spots, chair-only anchors). Seat desks are already blocked. Existing fields and their values are unchanged.
3. New exports (contract for GAME-026..028):
   - `type WalkWho = { ownSeatId?: string | null; takenSitSpots?: ReadonlySet<string> }` (tile keys `"x,y"`, derived by the caller from the room positions).
   - `walkTarget(grid, dest: Tile, who?): WalkTarget` with `WalkTarget = { ok: true; kind: "free" | "sit" | "own_seat"; dir?: Direction; pose?: "sit" | "stand" } | { ok: false; reason: "out_of_bounds" | "blocked" | "seat" | "taken" }`. Order: out of bounds; own seat spot (`grid.spots[ownSeatId]` tile) -> own_seat with the spot's dir and pose; any other seat spot -> `seat`; sit spot -> `taken` if in `takenSitSpots` else `sit` with dir; `free` -> free; else `blocked`.
   - `pathTo(grid, starts: readonly Tile[], dest: Tile, who?): { path: Tile[]; target: Extract<WalkTarget, {ok: true}> } | { path: null; reason: WalkTarget reason | "unreachable" }`. Runs `walkTarget`, then `findPath` over a grid whose `blocked` is `blocked | !free-and-not-sit/own-goal` i.e. all seat-spot tiles are impassable too, with the goal the only allowed non-free tile (findPath already allows a blocked goal only as the last step, since it tests `next !== target`). Starts are always allowed (a character may start on a seat or sit tile). No new algorithm; `findPath` and `pathFromDoor` stay as they are, so PRE-07 paths are unchanged.
4. Rules: R1 (lib imports lib only, `@/` alias for cross-dir), no UI, no server code.

## Specialist input used
None.

## Assumptions
- Hotspots: GAME-026 (adds `chair.public` rule entry in `sit-spots.ts`, touches registry/item-spec), GAME-027/028 import `walkTarget` / `pathTo` / `WalkWho`; `walk-path.ts` is edited by later batch tickets, so expect rebases (merge order 025 first).
- `sofa` is one non-directional 2x1 library key (keys.json:3233); "all variants" = this key plus any catalog row resized from it (`spec.libraryKey === "sofa"`). A custom catalog row (`libraryKey: null`) has no sit spots.
- All seat spots except the member's own are never destinations (the spec says seats are never free tiles); no "occupied" check needed for seats. A sit spot taken by another member is refused via `takenSitSpots`.
- A walk may not cross other seats' chair tiles either (they are not free tiles).

## Blocking questions
None blocking; planning with these defaults (Ming may correct them later):
1. Sofa facing: the `sofa` key is non-directional (rotation 0 only, no `.n/.e/.s/.w` art), so "the sofa's direction" has no value. Default: sit facing south (`s`); the seating row is the bottom row of the footprint.
2. A default 2x1 sofa has one row, so there is no back row until an Admin resizes it taller. Default: seating row = front (bottom) row only; extra rows are blocking non-spots (as in the 3x2 test).
3. Sit tiles stay blocking for pass-through (a person cannot walk across a free `chair.public` or a sofa seat) and are only reached as the final step. Default: yes (spec LAY-01 PRE-09 wording).

## Split proposal
None (about 200 lines including tests).
