Status: READY

# Plan — GAME-028: Own character movement controller

No schema, no API, no High path. Pure lib plus UI wiring. Builds on two approved, not yet built plans: GAME-025
(`work/tickets/GAME-025/plan.md`) and GAME-027 (`work/tickets/GAME-027/plan.md`). Batch 2026-12-07-2, merge order
025 → 027 → 028.

## Scope summary
- PRE-09 *Who can move* (docs/spec-v1.md 1530-1539): "Only a member with an active check-in ... moves, and only their own
  character, and only while the shown room is the room of that check-in." / "Movement is tile-based in 4 directions on the
  PRE-07 grid and pathfinding (LAY-01 block rules). Destinations: any free tile ..., the member's own checked-in seat spot,
  and a free sit spot of a sittable item" / "Sitting on the member's own seat spot is visual only: it is not a PRE-03 move
  seat and writes no presence row. Back at their seat, the character draws exactly as PRE-06 present (typing idle, monitor on)."
- PRE-09 *Input* (1542-1543, 1551-1554, 1557-1558): "a new click while walking re-routes from the current tile" / "Arrow keys
  move one tile ...; holding a key repeats at the walk speed (357 ms per tile). ... the camera follows the character near
  the frame edge ... (OQ-118). Stepping onto a free sit spot or the own seat spot by arrow key sits; any arrow key from a
  sitting pose stands up and steps." / "the map's live region announces "You are at <seat or 'room'>" after a move ends,
  not every step."
- PRE-09 *Drawing* (1565-1566): "Walks use the PRE-07 speed and VIS-02 frames (`stand`, `walk`, `sit`; `sit↔stand` when VIS
  phase 3 ships). With `prefers-reduced-motion` the character jumps to the destination (own and others'), with no walk frames."
- PRE-09 *Shared positions* (1585-1589): "A position is cleared (the character draws at its seat spot again ...) when the
  member checks out (the walk-out starts from it first), checks in or moves seat (PRE-03), ... when they reload the page or
  open the room in a new page load". (Server side of this is GAME-030+; here only the local reset.)
- PRE-07 (1395-1399): "Esc ... skips every running walk to its end state" / "(PRE-09) Walk-in ends on the member's seat spot;
  walk-out starts from the character's current free position (standing tile or the public chair it sits on), not from the
  seat." / 1400: "A room with no door ... falls back to a short fade".
- PRE-06 (1378-1381): open tag "moves their presence there (PRE-03 move seat) and the character walks to that chair (D77)"
  / "walking or sitting anywhere under PRE-09, including the member's own seat, never moves presence."
- OQ-118 (2220-2222, D152): "the camera follows the character when it comes within 2 tiles of the frame edge".
- OQ-121 (2231): "empty chair, monitor stays on, no tag at the seat (the tag follows the character)" — drawing is GAME-029; see
  Assumptions (interim).
- D152 (decisions.md): OQ-118..126 answered with their defaults. D77: move seat walks to the new chair.
- Ticket scope: pure state machine (position, path following at PRE-07 speed, re-route from the current tile, sit at a sit
  spot or own seat with facing, stand on next move); reduced motion jumps; reset on load / room open, check-in, move seat,
  check-out (walk-out from current position); own-seat sit visual only. Out of scope: depth sort (GAME-029), server sync
  (GAME-030+).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A move intent mid-walk re-routes from the tile being entered, with no jump | `move.test.ts` › "re-route keeps the frame position" at f = 0, 0.5, 0.99 (`motionFrame` x/y before and after equal within 1e-9; new path starts `[a, b, ...]`); "reversal gives [a, b, a]"; "re-route during stand-up keeps the remaining lead"; "free walks are not capped" (20-tile walk lasts 20 × 357 ms + lead); manual: click, then click elsewhere mid-walk |
| 2 | Arriving at a sit spot or the own seat spot sits with that spot's facing; the next intent stands and walks | `move.test.ts` › "sit intent ends sitting with the spot's dir", "seat intent ends with restPose(own spot)", "next goto from sitting starts with the stand-up lead", "step onto a sit spot sits; held repeat stays latched until release", "step from sitting stands and steps"; `ownMove.test.ts` › "away flips on leave and back at the seat" |
| 3 | With reduced motion the character appears at the destination with no walk frames | `move.test.ts` › "reduced: goto/sit/seat set rest at once, walk null", "reduced: repeat step within 357 ms is a no-op", "reduced: presence in/out/move have no walk"; `ownMove.test.ts` › "reduced turned on mid-walk skips to the end state" |
| 4 | Reload, check-in or move seat puts the character at its seat; check-out walks out from where it stands | `move.test.ts` › "atSeat is the initial state", "presence in resets to the seat and plays the walk-in", "presence move from a tile walks from the current tile to the new seat spot", "presence out mid-walk starts at [a, b, ...] and ends at a door entry", "presence out from a sit spot starts with the stand-up lead", "presence out with no door fades at the current tile", "layout change: invalid rest snaps to the seat, valid rest stays"; `ownMove.test.ts` › "room change resets", "own presence intents never reach startWalks", "a running presence walk of the own seed is adopted"; manual: walk away, reload → seated; walk away, check out → walks out from that tile |
| 5 | No presence API call is made by sitting at the own seat | `ownMove.test.ts` › "seat and sit intents make no fetch" (`vi.stubGlobal("fetch", spy)`, run goto → seat → settle, `expect(spy).not.toHaveBeenCalled()`); code review: `move.ts`, `camera-follow.ts`, `ownMove.ts` import no `@/ui/api*` / presence client; CheckinPage's "Sit here"/"Back to my seat" call only `handle.current.intent({ kind: "seat" })` |
| 6 | Camera follow (OQ-118) and the "You are at …" live region (PRE-09 *Input*) | `camera-follow.test.ts` (table below); `ownMove.test.ts` › "announces once after a move ends, not per chained step"; manual: hold an arrow toward the frame edge |
| 7 | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
- Manual (local `pnpm dev`, desktop + 390 px), not reviewer-blocking: click a free tile, re-route mid-walk (no jump), sit on a
  sofa spot, "Back to my seat", hold an arrow (smooth 357 ms per tile, camera follows near the edge), reload (seated),
  check out from a standing tile (walks out from there), turn on OS reduced motion (jumps). Screen reader hears "You are
  at …" once per finished move. Visual look of the away seat is interim until GAME-029 (see Assumptions).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/move.ts` (new) | Pure controller: `Rest`, `Motion`, `atSeat`, `moveTo`, `presenceMove`, `motionFrame`, `settle`, `skip`, `release`, `revalidate`, `isAway`, `ownHiddenSeat`, `restLabel`, `splitOwn` | AC 1-5 (R1: logic in lib) | No |
| `src/lib/sprites/move.test.ts` (new) | Fake-clock unit tests | AC 1-4 | No |
| `src/lib/sprites/camera-follow.ts` (new) | `followScroll` (pure) | OQ-118 | No |
| `src/lib/sprites/camera-follow.test.ts` (new) | Table tests | OQ-118 | No |
| `src/lib/sprites/walk.ts` (l.131-188) | Export `plan` as `planWalk` (no behaviour change) so the controller reuses the PRE-07 walk-in / out / move from the seat (4.3 s cap kept there) | AC 4, Q2 | No |
| `src/ui/roomlayout/ownMove.ts` (new) | `createOwnMove` (testable store) + `useOwnMove` (`useSyncExternalStore`) | AC 2-6 glue | No |
| `src/ui/roomlayout/ownMove.test.ts` (new) | Store tests (node env, no DOM) | AC 2-6 | No |
| `src/ui/roomlayout/useWalks.ts` | New inputs `ownSeed`, `own` (store); route own-seed intents to `own.presence`, adopt a running own-seed walk, Esc skip also calls `own.skip` | AC 4, R-c | No |
| `src/ui/roomlayout/WalkLayer.tsx` | New props `own: Motion \| null`, `onOwnSettle`, `onOwnFrame`; draw own after others; loop while own walk runs; own excluded from `walksDone`/`onDone`; paint failure → `onOwnSettle` (skip), never clear | AC 1-3, R-d | No |
| `src/ui/roomlayout/RoomMap.tsx` | `useOwnMove`; click handler and `useKeySteer` call the store (`intent` / `release`) instead of `move.onIntent`/`move.onStepRelease`; own seat added to `hidden`; mount `WalkLayer` also when `own !== null`; camera follow via `followScroll` on `scrollRef`; sr-only `role="status"` live region; `MoveInputProps` changed (below) | AC 1-6 | No |
| `src/ui/checkin/CheckinPage.tsx` (GAME-027 seam block) | Replace stubs: `const moveHandle = useRef<MoveHandle \| null>(null)`, `const [away, setAway] = useState(false)`; pass `move = { ownSeatId, takenSitSpots: EMPTY_SET, onAwayChange: setAway, handle: moveHandle }`; "Sit here" / "Back to my seat" call `moveHandle.current?.intent({ kind: "seat" })`; `away` reset to false when `move` is not passed | AC 2, 5 | No |
| `src/ui/copy/movement.ts` | Add `youAreAtSeat(code)` → "You are at seat <code>", `youAreInRoom` → "You are in the room" | D36, live region | No |
| `src/lib/sprites/move-input.ts` (only if GAME-027 put `MoveInputProps` there) | Same prop change as in RoomMap | contract | No |

Not changed: `walk-path.ts` (GAME-025's `walkTarget`/`pathTo`/`WalkWho` used as is), `useKeySteer.ts`, `MoveCue.tsx`,
`SeatOverlay.tsx`, `RoomMapSection.tsx` (passes `presenceView` through unchanged). If the implementer needs any of them,
record why in impl-log.

### Prop contract change (adjusts GAME-027's `PresenceMapProps.move`)
```ts
// lib (move-input.ts, GAME-027): MoveIntent and MoveOutcome unchanged.
export type MoveHandle = { intent: (i: MoveIntent) => MoveOutcome };
export type MoveInputProps = {
  ownSeatId: string;
  takenSitSpots?: ReadonlySet<string>;           // unchanged; empty until GAME-030
  /** True while the own character's destination is not its seat ("Sit here" / "Back to my seat" show). */
  onAwayChange: (away: boolean) => void;
  /** RoomMap fills it; lets controls outside the map send intents. */
  handle: { current: MoveHandle | null };
};
```
`onIntent` and `onStepRelease` leave the prop: the controller needs the walk grid, which only RoomMap builds, so it lives
in RoomMap. GAME-027's click handler and `useKeySteer({ onStep, onRelease })` keep their shape and call the store:
`onStep(dir)` → `own.intent({ kind: "step", dir })` (outcome ignored: no cue for steps, Q3); `onRelease` → `own.release()`
(this is GAME-027's `onStepRelease`, confirmed, now internal). Clicks still show `MoveCue` on `{ ok: false }`.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| move.test › atSeat is the initial state; not away; no hidden seat | AC 4 |
| move.test › goto from the seat: path starts at the seat spot, lead = TRANSITION_MS when transition and the spot pose is sit, 0 otherwise | AC 2 |
| move.test › free walks are not capped (20 tiles → 20 × STEP_MS + lead) | speed (R-a, Q2) |
| move.test › re-route keeps the frame position at f = 0, 0.5, 0.99; path `[a, b, ...pathTo(b → goal)]`, leadMs 0 | AC 1 |
| move.test › reversal: goal = a gives `[a, b, a]` | AC 1 |
| move.test › re-route during stand-up keeps t0 and the remaining lead, new path from the start tile | AC 1 |
| move.test › sit intent ends sitting with the spot's dir (tail = TRANSITION_MS with transition); rest `sit` keyed by tile | AC 2 |
| move.test › seat intent ends with `restPose(grid.spots[own])`, rest `seat` | AC 2 |
| move.test › next goto from sitting starts with the stand-up lead | AC 2 |
| move.test › unreachable (walled tile) → outcome unreachable, motion unchanged; other seat spot / taken spot → invalid | input outcomes |
| move.test › step: one tile from rest; into a wall → invalid, unchanged; from sitting stands and steps; onto a sit spot or own seat spot sits and latches the dir until release | AC 2, PRE-09 input |
| move.test › step: repeat of the held dir while walking is a no-op; settle with held chains the next step at t0 = previous end (no gap); release stops the chain at the current tile | 357 ms cadence |
| move.test › reduced: goto/sit/seat set rest at once, walk null; repeat step within STEP_MS no-op, after STEP_MS moves | AC 3 |
| move.test › skip: free walk settles at its destination (never discarded); out walk → null | Esc, R-e |
| move.test › presence in: reset to the seat and `planWalk` walk-in (capped); reduced → seat, no walk | AC 4 |
| move.test › presence move: at seat → `planWalk` move; from a tile or mid-walk → walk from the current tile to the new seat spot, rest seat `to`; no path → snap to `to` | AC 4, Q1 |
| move.test › presence out: at seat → `planWalk` out; mid-walk → `[a, b, ...reverse(findPath(entries → b))]`, mode out, capped at MAX_WALK_MS with the frame position kept; from a sit spot → stand-up lead; no door / no path → fade out at the current tile | AC 4, PRE-07 |
| move.test › revalidate: rest tile now blocked or sit spot gone → atSeat; still valid → same object; own seat spot gone → null | R-f |
| move.test › isAway / ownHiddenSeat table (seat rest, seat rest walking in, tile rest, sit rest, null) | R-d |
| move.test › restLabel: seat → `{ kind: "seat", code }`, tile or sit → `{ kind: "room" }` | live region |
| move.test › splitOwn: own-seed in/out/move go to own, others stay; null seed → all others | R-c |
| camera-follow.test › inside the 2-tile margin → null; near right/bottom edge → scroll so the character sits 2 tiles in; near left/top → smaller scroll, clamped ≥ 0 and ≤ max; zoom 0.5 and 2; bounds origin offset | OQ-118 |
| ownMove.test › own presence intents never reach startWalks (via `splitOwn`) and set the motion | AC 4 |
| ownMove.test › a running presence walk of the own seed is adopted (removed from the presence walks, kept as the own walk) | double-drawer risk |
| ownMove.test › room change resets; ownSeatId null keeps the motion until the out walk ends | AC 4 |
| ownMove.test › away flips true on leave and false when the destination is the seat; onAwayChange called only on change | AC 2, OQ-122 |
| ownMove.test › announces once after a move ends (held null), not per chained step; text from restLabel | live region |
| ownMove.test › reduced turned on mid-walk skips to the end state | AC 3 |
| ownMove.test › seat and sit intents make no fetch (`vi.stubGlobal("fetch", spy)`) | AC 5 |
| existing walk.test, walk-path.test, move-input.test, useKeySteer.test | regression |

## Approach
1. **`walk.ts`**: rename `plan` → exported `planWalk` (same body). `startWalks` calls it. No other change (the 4.3 s cap,
   `MAX_WALKERS`, fades stay for presence walks).
2. **`move.ts`** (lib; imports `./walk`, `./walk-path`, `./character`, `./avatar`, `./move-input`, `./types`):
   - `type Rest = { kind: "seat" } | { kind: "stand"; tile: Tile; dir: Direction } | { kind: "sit"; tile: Tile; dir: Direction }`.
   - `type Motion = { seatId: string; who: Who; rest: Rest; walk: ActiveWalk | null; held: Direction | null; latched: Direction | null; stepAt: number }`.
     `rest` is the destination (where the character is, or will be when `walk` ends).
   - `type Ctx = { grid: WalkGrid; takenSitSpots?: ReadonlySet<string>; now: number; reduced: boolean; transition: boolean }`.
   - `atSeat(seatId, who): Motion` (rest seat, no walk).
   - `current(m, now)`: from `m.walk` via the same math as `walkFrame` → `{ a, b, f, inLead }` (tile left, tile entered,
     fraction); without a walk → the rest tile (seat → `grid.spots[seatId]`).
   - `moveTo(m, intent, ctx) → { motion; outcome: MoveOutcome; started: { tile: Tile; sit: boolean } | null }`.
     Destination: `goto` tile, `sit` spot, `seat` → `grid.spots[seatId]`, `step` → `b + dir`. Check with GAME-025
     `pathTo(grid, [b], dest, { ownSeatId: seatId, takenSitSpots })`; refusal reasons → `invalid`, `unreachable` →
     `unreachable`, motion unchanged. Walk built directly (no cap): path `[a, ...path]` when mid-segment (f > 0) else
     `path`; `walkMs = STEP_MS × segments`; `t0 = now − f × STEP_MS` (or, in the lead, the old `t0` with the old lead);
     `leadMs = TRANSITION_MS` only when starting from rest sit/seat-with-sit-pose and `transition`; `tailMs = TRANSITION_MS`
     when ending at a sit pose and `transition`; `startPose`/`endPose` from the rest and the target (`restPose` for the
     seat, `{ anim: "sit", dir }` for a sit spot, `null` = stand facing the last step); `mode: "move"`, `hideSeat: null`,
     `id: seed + "#own"`. Reduced → rest at destination, `walk: null`. Already resting at the destination → `noop`
     (`{ ok: true }`). `started` is returned for GAME-030/032 (one write per walk start, OQ-125); unused now.
   - Steps: `held = dir`; a step equal to `held` while a walk runs, or (no walk) within `STEP_MS` of `stepAt`, or equal to
     `latched` → no-op. A step that ends sitting sets `latched = dir`. `release(m)` clears `held` and `latched`.
   - `settle(m, ctx)`: when `walk` has ended: mode out → `null`; else `walk: null`, and if `held` and the target was not a
     sit → chain a step from the rest tile with `t0 = walk.t0 + walk.duration`. Called by WalkLayer when the own frame is done.
   - `skip(m)`: out → `null`; else `walk: null`, `held: null` (rest already holds the destination).
   - `presenceMove(m | null, intent: Intent, ctx) → Motion | null`:
     `in` → `atSeat(seat)` plus `planWalk` walk-in (reduced: none). `move` → if at seat with no walk: `planWalk` move;
     else walk from `current` to `grid.spots[to]` via `pathTo(..., { ownSeatId: to })` built like a presence walk (4.3 s
     cap, `t0` chosen so the frame position is kept); no path or reduced → `atSeat(to)`. `out` → if at seat with no walk:
     `planWalk` out; else path `[a, ...reverse(findPath(grid, grid.entries, b))]` (PRE-07 door rule, same as today's
     walk-outs), mode out, capped, stand-up lead when sitting; no door or no path → `fade` out at the current tile; reduced → `null`.
   - `revalidate(m, grid)`: own spot missing → `null`; rest stand/sit not `walkTarget(...).ok` → `atSeat`; else same object.
   - `isAway(m) = m !== null && m.rest.kind !== "seat"`; `ownHiddenSeat(m) = m && (isAway(m) || m.walk) ? m.seatId : null`.
   - `motionFrame(m, now)`: walk → `walkFrame`; rest stand → stand pose at the tile; rest sit → sit pose; rest seat → `null`
     (the static layer draws it, PRE-06 present).
   - `restLabel`, `splitOwn(intents, ownSeed)`.
3. **`camera-follow.ts`**: `followScroll({ scrollLeft, scrollTop, clientWidth, clientHeight, scrollWidth, scrollHeight },
   { x, y } /* tile units */, bounds, zoom) → { left, top } | null`; char px = `(x × TILE − bounds.x) × zoom`; margin
   `2 × TILE × zoom`; clamp to the scroll range.
4. **`ownMove.ts`**: `createOwnMove({ now, onAway, onAnnounce })` holds `Motion | null` and the seed; methods `sync({ grid,
   ownSeatId, seatViews, roomId, takenSitSpots, reduced, transition })` (room change → null; first own seat with a spot →
   `atSeat`; grid change → `revalidate`; reduced turning on → `skip`), `intent`, `release`, `presence(intents)`,
   `adopt(walk)`, `settle`, `skip`, `subscribe/get`. `onAway` fires on change of `isAway`; `onAnnounce(label)` fires when a
   walk settles with `held === null`, on a reduced-motion move, and on `release` after a reduced step chain. `useOwnMove`
   wraps it with `useSyncExternalStore` and `performance.now`. No timers; the clock is read per call.
5. **`useWalks.ts`**: inputs `ownSeed: string | null`, `own: OwnMove`. In the layout effect: `const { own: mine, others } =
   splitOwn(step.intents, ownSeed)`; `own.presence(mine)`; `startWalks(s, others, ...)`. When `ownSeed` becomes known, a
   running walk with that seed is removed from the state and passed to `own.adopt`. The Esc skip also calls `own.skip()`.
   `finish` (WalkLayer `onDone`) still only clears presence walks.
6. **`WalkLayer.tsx`**: props `own`, `onOwnSettle`, `onOwnFrame`. `draw` appends the own painter (from `motionFrame`)
   after the others; `walksDone`/`onDone` use only `walks`; the rAF loop runs while `walks.length > 0 || own?.walk`; when
   the own frame is done → `onOwnSettle()`; each own frame → `onOwnFrame(x, y)`; paint failure → `onOwnSettle()` (skip,
   never clear). Layout-effect redraw also on `own` change (resting character after idle).
7. **`RoomMap.tsx`**: `const own = useOwnMove({ grid, ownSeatId: presenceView?.move?.ownSeatId ?? null, ... })`;
   `ownSeed = seatViews[ownSeatId]?.avatarSeed` remembered in the store; `hidden` = `useWalks` hidden ∪ `ownHiddenSeat`;
   fill `presenceView.move.handle.current = { intent: own.intent }` in an effect (null on cleanup); `onAwayChange` from
   the store; mount `WalkLayer` also when `own.motion !== null`; `onOwnFrame` → `followScroll` → set
   `scrollRef.current.scrollLeft/Top`; an `sr-only` `<p role="status">` with the last announce text (`movementCopy`).
   Steering stays gated as in GAME-027 (no `move` → no intents); the motion itself stays until the walk-out ends.
8. **`CheckinPage.tsx`**: replace the GAME-027 seam block as listed above; `showSitHere`/`showBackToSeat` get the real
   `away`. No API call is added anywhere for movement (AC 5).
9. Rules: R1 (lib pure; ui → lib via `@/`; no server or API import in the new files), D36 (copy), R4 (no server sync, no
   depth sort), R5 (tests above), R2/R6/R7 not touched (no schema, no API).

## Specialist input used
- software-architect R-a (separate pure `move.ts`, `walk.ts` keeps presence walks, no cap on free walks): adopted.
- R-b (intent shape): adopted as pinned in GAME-027; `onStepRelease` kept as the store's `release`, moved inside RoomMap.
- R-c (controller is the only owner; `in` reset + walk-in, `move` from current position, `out` from the current frame
  to the nearest door, fade without door, own walks exempt from `MAX_WALKERS`): adopted; routing by avatar seed
  (`splitOwn`) plus adoption of an already running own-seed walk.
- R-d (separate own entry in `WalkLayer`, excluded from `onDone`, seat hidden while away, paint failure settles): adopted.
- R-e (reduced motion jumps; Esc and reduced-on mid-walk → `skip`): adopted.
- R-f (component memory, reset on room change, revalidate on layout change, no timers): adopted.
- R-g (AC 5 by structure + fetch stub; `started` returned for GAME-032): adopted; the test is on the store (node env has
  no DOM for a hook test).
- R-h (fake-clock test list): adopted in full.
- Architect open questions 1, 2, 4 → Blocking questions below with the coordinator's defaults; 3 (camera follow, live
  region in GAME-028) adopted.
- frontend-developer: pure state machine with injected clock, own-seat sit with no side effect, re-route from the
  entered tile, single writer: adopted. Server-driven resets (60 s expiry, layout invalidation from the server) → GAME-030+,
  agreed. Esc skip included (R-e). Hold-repeat not queuing: adopted (`held` no-op + chain at walk end). "Others reuse the
  same machine": `move.ts` is per character and generic, reuse is GAME-032's choice.

## Assumptions
- **Builds on unbuilt plans.** GAME-025 (`walkGrid` with `free`/`sitSpots`, `walkTarget`, `pathTo`, `WalkWho`,
  `SIT_RULES`/`sitSpotsOf`) and GAME-027 (`move-input.ts` `MoveIntent`/`MoveOutcome`, `PresenceMapProps.move`,
  `useKeySteer`, click handler, `MoveCue`, `movementCopy`, the CheckinPage seams `onMoveIntent` no-op and `away = false`)
  are approved but not built. If they merge with a different shape, only the call sites in `move.ts`, `RoomMap.tsx` and
  `CheckinPage.tsx` adapt. This plan adjusts GAME-027's `move` prop (above); `onStepRelease` is confirmed as a concept and
  becomes the store's `release`.
- **Interim look until GAME-029 (accepted):** while the member is away, the own seat is in `hidden`, so `drawPresence`
  draws it as PRE-06 "away" (not the OQ-121 empty chair with monitor on), the always-visible name tag stays at the seat
  (SeatOverlay gets the raw presence) and does not follow the character, and the walker paints on the overlay canvas above
  furniture (no depth sort).
- Own character identified by the seat's `avatarSeed` (same seed on all of a member's seats, as `diffPresence` already
  assumes); the seed is remembered after the `move` prop disappears so the check-out walk-out is still the controller's.
- Walk-out paths use today's PRE-07 rule (`findPath` over `grid.blocked`, may cross other seats' chair tiles, like
  everyone's walk-out today); free walks and move-seat use GAME-025's `pathTo` (never cross seat spots).
- Own walks are not counted in `MAX_WALKERS` (8 presence walkers + the own one).
- A step that ends sitting latches its direction until key release, so a held arrow does not sit and immediately stand.
- Camera follow sets `scrollLeft/Top` directly (no ease); it does not act while the user drags (`isPanning`).
- Live region copy: "You are at seat <code>" / "You are in the room" (spec "You are at <seat or 'room'>"); announced
  after a finished move, not per step, and not for presence walks.
- Reduced motion keeps arrow steps working (one tile per step, at most one per 357 ms for a held key).
- **Hotspots** (open tickets, batch 2026-12-07-2 and next): `RoomMap.tsx`, `CheckinPage.tsx`, `useWalks.ts`
  (GAME-027 edits them first), `walk.ts` (GAME-027 changes `isSkipEvent`), `movement.ts` (GAME-027 creates it),
  `WalkLayer.tsx` (GAME-029 rewrites drawing next), `walk-path.ts` (GAME-025, imported only). Expect a rebase after
  025 and 027 merge.
- Plan approval policy is `high-paths+P1`; this ticket is P1, so the orchestrator's batch approval round applies.

## Blocking questions
None blocking; planned with these defaults for the batch approval round (Ming may correct them):
1. Move seat (open tag) while the character is away from the seat — default: walk from the current position to the new
   seat spot (D77); with reduced motion snap to it.
2. The 4.3 s cap — default: stays for presence walks (walk-in, walk-out including the own walk-out from a free tile,
   move seat); free walks (clicks, arrows, "Sit here"/"Back to my seat") are uncapped at 357 ms per tile.
3. Arrow step into a wall or a non-destination — default: no cue, nothing happens (clicks keep GAME-027's cue).
4. Live region wording — default: "You are at seat <code>" at the own seat, "You are in the room" anywhere else (sit
   spots included).

## Split proposal
None. Estimate about 420-470 product lines (move.ts ~220, ownMove.ts ~110, the rest wiring) plus tests; slightly above
the ~400 guide but one coherent controller. If the implementation runs past ~500 product lines, move camera follow and the
live region (steps 3 and the RoomMap parts of 7) to a follow-up ticket and record it in impl-log.
