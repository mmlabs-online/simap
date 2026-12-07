# Consult — software-architect — GAME-028 (2026-12-07)

Bottom line: free movement needs a state the walk code does not have. Today a walker is a temporary animation that disappears when it finishes; the seat layer then draws the character at its seat. Put a per-character resting-state model in a separate lib file and make it the only owner of the member's own character.

## Findings
1. **No resting state off the seat.** `src/lib/sprites/walk.ts` `ActiveWalk`/`WalkState` are animations only. `WalkLayer.tsx` (91-101) calls `onDone()` when all walks finish or a paint fails; `useWalks.finish` clears every walk (`skipAll` → `NO_WALKS`); the loop stops when `walks` is empty. A character ending on a free tile would vanish one frame after arriving; Esc and the reduced-motion effect drop the walker too.
2. **The walk cap speeds up long free walks.** `plan()` caps at `MAX_WALK_MS` (4.3 s). PRE-09 requires 357 ms per tile; held arrows repeat at 357 ms; GAME-032 replays at the same speed. Free walks must not be capped.
3. **`MAX_WALKERS` can drop a walk** in `startWalks`; the own move must never be dropped.
4. **Own presence walks collide with free movement.** `diffPresence`/`plan()` start move and check-out walks from the seat's chair (`grid.spots[seat]`); `startWalks` replaces walks per `seed`. Running the own character in both breaks AC4 / PRE-07 "walk-out from the current position" and the two overwrite each other.
5. **Seat must stay hidden while away.** `hiddenSeats` only hides during a walk to the seat; a member away from a still-present seat would be drawn twice. Until GAME-029, `hidden` → `drawPresence` draws the seat "away" (dark monitor, no tag), not the OQ-121 look — acceptable, state it.
6. **Re-route without a jump is possible:** `walkFrame` is constant speed per segment (`pos = p * segments`); a new walk `path = [a, b, ...findPath(b → goal)]` with `t0 = now - f * STEP_MS` continues smoothly (`a` tile left, `b` tile entered, `f` fraction). `findPath` accepts a blocked start (seat/sit spot).
7. **Gaps between 027 and 028:** camera follow near the edge (OQ-118), the "You are at <seat or room>" live region (PRE-09 *Input*), and "can't reach" (only the controller knows the current tile).

## Recommendations
- **R-a. New pure `src/lib/sprites/move.ts`; keep `walk.ts` for presence walks** (R1; AC1-3). Per character `Motion = { rest: Rest; walk: ActiveWalk | null }`; `Rest` = at seat | standing on a tile with facing | sitting at a sit spot (keyed by tile) with facing. Pure functions with injected `now`: `moveTo(motion, intent, grid, now, opts)` → new motion + outcome `walking | sat | unreachable | invalid | noop`; `motionFrame(motion, now)` reusing `walkFrame`; `settle(motion, now)`; `skip(motion)`. Build `ActiveWalk` directly without the 4.3 s cap; `leadMs`/`tailMs` only for stand-up/sit-down; `leadMs = 0` on re-route. Generic per character so GAME-032 can reuse it. (Alternative — rest state inside `walk.ts` `WalkState` — not recommended.)
- **R-b. Intent shape agreed with GAME-027 now**, defined in lib, emitted by GAME-027:
  `type MoveIntent = { kind: "goto"; tile: Tile } | { kind: "sit"; spot: Tile } | { kind: "seat" } | { kind: "step"; dir: Direction }`.
  `seat` = "Sit here" / "Back to my seat". Arrows emit `step` (controller computes `b + dir`; held key chains). Stepping onto the own seat spot or a free sit spot sits; a step from sitting stands first. Controller returns `unreachable`/`invalid`; GAME-027's cue shows them.
- **R-c. Controller is the only owner of the own character** (AC4). Own seat id into `useWalks`; presence intents for that seat go to the controller, not `plan()`. `in`: reset to seat, keep PRE-07 walk-in. `move`: default walk from the current position to the new seat (D77; Q1). `out`: walk from the current frame position (tile being entered) to the nearest door entry via `findPath(grid, entries, current)` reversed; no door/path → fade where it stands. Own walks exempt from `MAX_WALKERS`.
- **R-d. Rendering until GAME-029** (AC2-3). Own motion passed to `WalkLayer` as a separate entry drawn while away; excluded from `walksDone`/`onDone`; keeps the loop running only while its walk runs; resting character redrawn on idle repaint. Own seat in `hidden` whenever rest is not "at seat" or a walk runs; cleared back at the seat (PRE-06 present look). Paint failure → settle at destination, never clear.
- **R-e. Reduced motion and Esc.** Reduced motion: `moveTo` sets rest at the destination, `walk: null` (AC3). Turning it on mid-walk or Esc → `skip` (settle, never discard). OQ-119: Esc ends the own free walk.
- **R-f. Reset:** component memory (reload resets); reset on `roomId` change; on layout change re-check the rest tile/spot with GAME-025's check and snap to seat only if invalid. No timers; positions from the clock.
- **R-g. AC5 by structure:** `move.ts` and the hook import no API client; hook test stubs `fetch`/`apiFetch`, asserts no call after `seat`. `moveTo` also returns `started: Destination | null` (unused now) for GAME-032's one write per walk start (OQ-125).
- **R-h. Fake-clock tests:** re-route at f = 0, 0.5, 0.99; reversal `[a, b, a]`; re-route during stand-up (keep remaining lead); held-arrow chain; sit with spot facing then stand on next intent; check-out mid-walk; reduced motion; skip; layout invalidation; walk-out with no door.

## Risks
- **High:** own character vanishes or snaps to seat via `onDone`/`finish`/`skipAll` if R-a/R-d are not followed — test explicitly.
- **High:** double character or walk-out from the seat if the own seat id does not keep presence walks off the own character (R-c).
- **Medium:** speed mismatch if the 4.3 s cap leaks into free walks.
- **Medium:** intent contract drift with GAME-027 (tile vs `step`); pin R-b in both plans.
- **Low/accepted until GAME-029:** seat draws "away" while away, no name tag follows; record in the plan.
- **Interim:** depends on GAME-025's grid API (sit spot tile and facing, own-seat goal); key `Rest` by tile.

## Open questions
1. Move seat while away: walk from current position or snap? Default walk (snap with reduced motion); orchestrator decision unless contested.
2. Keep the 4.3 s cap for PRE-07 presence walks including the own walk-out? Suggest keep; confirm at PLAN.
3. Camera follow (OQ-118) and "You are at …" live region: suggest GAME-028.
4. "Can't reach" cue for invalid arrow steps? Suggest no cue, no-op.

Files read: GAME-025/027/028/029/030 tickets (031-033 scope lines), `src/lib/sprites/walk.ts`, `walk-path.ts`, `src/ui/roomlayout/useWalks.ts`, `WalkLayer.tsx`, `docs/spec-v1.md` (PRE-06/07 1370-1404, PRE-09 1521-1599, OQ-118-126 2217-2252).
