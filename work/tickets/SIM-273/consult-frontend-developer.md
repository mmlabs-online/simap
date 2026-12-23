# SIM-273 frontend consult (read-only; nothing run or measured, all from code)

Paths are under `/home/user/simap/`.

### Findings

**A. Where the animation goes**
- One source exists already. `arenaPainters`, `arenaFrameKey` and `effectStep` are in `src/lib/sprites/arena-painters.ts:47-68,189-216`. `WalkLayer` paints only when `timerKey` changes, on a 50 ms interval (`src/ui/roomlayout/WalkLayer.tsx:204-205,337-355`). `arenaMoves` is already true for the whole reveal (`arena-painters.ts:56`). No new canvas, loop or `WalkLayer` change is needed.
- Today a reveal costs about 4 overlay repaints (4 steps of 125 ms).

**B. Timing (the main issue)**
- A round resolved by the deadline reaches a spectator late. `ROOM_MARGIN_MS = 1000` (`src/ui/pet-battle/useRoomBattle.ts:12`, `battle-sync.ts:69`) plus round trip, out of `SHOW_MS = 2000`. A second pick notifies the room (`src/server/pet-battle/play.ts:90`), and so can a fighter's earlier read, so latency varies (not measured).
- So a lunge at 0-400 ms after `resolvedAt` would often be skipped. Missed choices are always deadline rounds, so that AC case would rarely be seen.
- `t0` is recomputed from each read's clock (`src/ui/roomlayout/useArenaScene.ts:60`). `rtt / 2` differs per read, and `keep()` updates the clock even when the state is unchanged. A second read mid-reveal can move `t0`, replaying the hit and putting the old hearts back.

**C. Old HP**
- The API's `hp` already includes the resolved round (`src/lib/pet-battle/view.ts:103-108`).
- `hp + last.damage` is wrong, because HP is clamped at 0 (`rules.ts:53`): 1 HP hit for 2 gives 0, and 0 + 2 = 2.
- The scene carries only `last` (`arena-scene.ts:86,94`), so the old value must be replayed there from `battle.past.slice(0, -1)`.

**D. Hearts on screen**
- The canvas is room px × zoom with no device pixel ratio, upscaled pixelated (`WalkLayer.tsx:362-365`, `paint.ts:315`). 1x and 2x screens show the same CSS size.
- `screenRect` rounds edges (`src/lib/sprites/zoom.ts:37-55`), so 1 room px details vanish or go uneven below zoom 1. A 7 px heart at zoom 0.4 is about 3 CSS px.
- The pet centres are 48 room px apart, which is 19 CSS px at zoom 0.4. Three 7 px hearts need about 23 px.
- `PixelOp` has only `ink` and `paper` (`paint.ts:202-203,336`). `paper` `#eef1f5` is exactly the rope colour (`scripts/sprites/arena.mjs:50`), with the back ropes at footprint y 3-4 and 10-11.
- Standing body top, footprint y: 32 x 48 is -3, 32 x 32 is 13, 16 x 16 is 29. A flier is 6 higher. A 32 x 32 pet's hearts land on the ropes.
- The arena art starts at y = -16 and the DOM board sits 4 screen px above that (`arena-board.ts:37,55`). A "-1" floating above a 32 x 48 pet's hearts would go under the board.
- Depth: masks apply to occluders with `baseY` below the arena's bottom line (`arena-painters.ts:199,204`). A character one row in front sorts after the pets and can cover hearts.
- A pet with no loaded frames yields no ops (`arena-painters.ts:74`). Hearts derived from the body op would disappear with it.
- DOM name tags, the board and the time tint all sit above the canvas (`RoomMap.tsx:910-993`).

**E. Canvas failure**
- `onArenaFail` sets `arenaFailed`, the stage becomes null and the pets return to their owners, while the board stays (`RoomMap.tsx:547-580,907`). With hearts removed from the board, HP would be visible nowhere (only the screen reader line, `ArenaBoard.tsx:133-136`).

**F. Who uses the board size**
- `ARENA_BOARD_H.match` drives `top` and `lift` (`arena-board.ts:9,41-65`).
- Those feed `ArenaOverlay` lift (`RoomMap.tsx:1017`), tag obstacles (`RoomMap.tsx:972-974`, `SeatOverlay.tsx:300,455`) and `BusyRoomDemo.tsx:165`.
- Tests: `arena-board.test.ts` mostly uses the constant, but `RESULT_LINE = 44` (line 92) is a hard-coded offset inside a 92 px board. `ArenaBoard.test.tsx:12` has a literal 92.

### Recommendations

1. **One pure pose function (AC1, AC4).** `revealPose(elapsed, moves, before, after, still)` returns, per side, `dx`, hearts shown, float offset and effect step. Use it in both `arenaPainters` and `arenaFrameKey`; build the key from the pose values, so identical poses do not repaint.
   - `dx` is added after `inBox` to body and shadow. At most about 8 px for 32 px wide pets (the box gap is 16). Recoil goes outward.
   - Keep the 125 ms grid. Expect about 8-10 repaints per reveal against 4 today (estimate).
2. **Timeline from `resolvedAt` (AC1, AC4).** 0: moves and effect, old hearts. About 875: lunge. About 1125: hit, hearts change, recoil and float. Done by 1750. A viewer arriving after that sees the end state. Check the 1125 against measured spectator latency.
3. **Latch `t0`** per (battle id, round number) in `useArenaScene.ts`, so later reads cannot move it (AC4).
4. **Old HP (AC2, AC4).** Add `hpBefore` to `MatchScene`, built in `arena-scene.ts` by replaying `past` with `max(0, hp - damage)`. Float the hearts actually lost (`before - after`), not raw `damage`. `ArenaStage` needs current `hp` in every phase and `hpBefore` in `reveal`.
   - Final round: `reveal` (result still null) then `result`, where the loser lies down. The timeline must end before `SHOW_MS`.
   - Forfeit goes straight to `result` (`phase.ts:31`): no animation, current HP.
   - Hidden then shown: `useArenaScene.ts:36-40` and the pose function give the right moment with no extra code.
   - Wrong wall clock: no effect on the timing, which uses the server clock and `performance.now`. Only wing frames use `Date.now`.
5. **Canvas hearts, not DOM (AC2).** They move with the recoil, share the frame key and need no second timer.
   - Add a heart op drawn in whole screen px with cell = `max(1, round(zoom))`: row about 23 CSS px below zoom 1.5, 46 at zoom 2, 69 at zoom 3.
   - Filled is red with an ink outline; empty is paper with an ink outline. Never a paper-only outline.
   - Place them from the unshifted box, about 8 px above the cell top, so they hold still during the lunge and exist without pet frames. Grow each row outward from the arena centre line so the two never overlap.
   - Draw unmasked and in front of the overlay's characters.
   - Keep the "-1" below y = -16 (beside the hearts, or a short rise). It needs small pixel glyphs.
   - Lying loser: keep the same height, all hearts empty.
   - Add the hearts' screen boxes to the tag obstacles. Walking tags will still cover them.
6. **Board number fallback (AC2).** Pass `showHp = arenaFailed || zoom < 1` to `ArenaBoard` and print `2/3` on the name line, so the height does not change. The threshold of 1 is my judgement; confirm it on screenshots. The board number should use the same old/new timing, or show the new value only when the canvas has failed or in reduced motion.
7. **Reduced motion (AC5).** `still` gives the end pose at once: no `dx`, no float, new hearts immediately. No hit blink. The frame key stays `""`.
8. **Board height (AC3).** Drop to about 72 (names 16, move 20, status 32, border 2; today 92). Set `RESULT_LINE` to the new offset and add heart boxes to the phone position test. By hand calculation, the `top = 0` case at `arena-board.test.ts:47-50` still holds at 72.
9. **Performance (AC6).** Do not use "% of frames over 20 ms" as the bar (SIM-266 `impl-log.md:86-90`, noise up to 9%).
   - Unit test: count distinct `arenaFrameKey` values over a 2 s reveal and set a cap.
   - Browser: count overlay repaints per reveal and time inside `paintWalkers`; then CDP `ScriptDuration` per frame, 7 or more interleaved runs against `main`, which already has `?battle=1`. Include an A/A pair so the noise floor is stated. Keep the arena in view.
   - Check that the demo (`BusyRoomDemo.tsx:129-147`) actually plays the reveal through; extend it for the nine pairs and a missed choice.

### Risks
- Late delivery can still skip the hit on slow networks; that is the intended end state, but the GIF will not show it.
- With a flier, the wing grid (`Date.now`) and the reveal grid (`t0`) are not aligned, so up to about 16 repaints/s for 2 s. SIM-266 already saw 11-12 with a Butterfly.
- Where the board is clamped over the arena (small maps), it can cover hearts.
- Name tags over the hearts and result line remain (M-266, `SIM-266/review.md:230-235`).

### Open questions
1. Who lunges? `Guard` beats `Attack` and deals damage (`rules.ts:19`), so "the attacking pet" is ambiguous. Suggested: every side that deals damage (including a guard counter and a hit on a pet that missed), plus sides that chose Attack or Special in a no-damage round. Both missed: nothing moves.
2. May the hit land about 1.1 s after the round resolves, so late spectators still see it?
3. The board's move line prints `damage`, which can exceed the hearts actually lost (`ArenaBoard.tsx:89`). Keep the text as is?
4. M-266: should name tags be kept off, or drawn under, the board and hearts? This is Ming's call, as the ticket notes.
