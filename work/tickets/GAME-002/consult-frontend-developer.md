# Consult: frontend-developer (GAME-002, 2026-12-03)

**Findings**
- Pose model: `Pose = {anim: "stand"|"walk"|"sit", dir, frame}` in `src/lib/sprites/character.ts`. `characterOps` -> `resolveCharacter` -> `candidateKeys`. `poseSuffix` makes `walk.<dir>.<frame>` or `<anim>.<dir>`. Fallback chain: item pose, item stand, base pose, `.front`/`.back` for sit s/n, base `stand.<d>`, legacy front/back. `w` tries its own key, then `e` mirrored. A missing frame never throws. `Anim` has no `type`/`blink`; the suffix would render `avatar.body.type.s`, which falls back to `stand`, not `sit`, so `type` and `blink` must be mapped explicitly. `hairCandidates` only handles walk and plain dir.
- Seated and walking callers bypass the pose: seated avatars use `avatarFrames(look, facingView(dir))`, which collapses to front/back (`placement.ts` ~512). So `sit.e`/`sit.w` is never requested today. The walker uses `viewPose(view)` or `{walk, dir, step}` in `walk.ts` `walkerOps`.
- Walk: `WALK_STEPS = 2` and `walkFrameKeys()` (`avatar.ts`) hard-code 2-step keys. `walkFrame` uses `step = floor(pos*2) % 2`, i.e. 178 ms per frame. `bob` is the separate 1 px lift. The 4-frame target at 357 ms/tile is ~89 ms per frame: `frame = floor(pos*4) % 4`, since pos counts tiles. The path is continuous across segments, so the phase carries over. Today's art has only keys 0-1. Add a fallback in `candidateKeys` (`walk.d.3 -> walk.d.1`, `.2 -> .0`, or `frame % 2`). Do not require 4 keys in the manifest until GAME-005. `avatar.test.ts` and `walkFrameKeys` expect 2 steps.
- Idle: `idle.ts` has `idleBob(now)` (500 ms), `idlePainters`, `idleOn` and `idleTicking`. `IdleSeat` carries pre-resolved ops (`placement.ts` 198, 513-528), and only for present seats with a monitor. This is wrong for chair-only seats, which have no monitor and so draw statically with no blink.
- Seat modes do not reach the renderer. `seatShapes` arrives in the map view (`map-view.ts` 142, `layout.ts`), but `RoomMap.tsx` 153 calls `buildDrawList` without `art.shapes` and `walkGrid` without shapes. Everything is therefore treated as desk+chair. `seatParts` already yields `spot.pose` ("sit"|"stand") and `spot.dir`, and `buildDrawList` computes `parts` per seat but does not keep it in `SeatItem`.
- Draw order: avatar ops are emitted at the end of the draw list in layer "avatar". Layers sort globally by `manifest.layers`, so the character is always above furniture, whatever the chair direction. Seated order vs the desk therefore does not exist yet. Chair `n` is the person behind the desk, so it needs a draw after the desk. Chair `s` needs a draw before the desk, which means the character must sit in the furniture sort (`sortRow`/`tier`) or in an extra layer slot.
- Overlay: `WalkLayer` repaints every `rAF` while walks run, else `setInterval(IDLE_MS)`. It already stops when the tab is hidden (`idleTicking`) and when reduced (`idleOn`), but the interval draws even if the frame did not change. `useWalks` returns `NO_WALKS` when reduced.

**Recommendations**
1. In `character.ts`, widen `Anim` to include `type` and `blink`, and give them explicit candidates: `type.<d>`, then `sit.<d>`, then the sit chain. `blink` falls back to the pose it overlays (`sit` or `stand`). Add `FRAMES_PER_WALK = 4`, update `WALK_STEPS` (`avatar.ts`) and the `walkFrameKeys` test, and add the walk fallback for 2-key art.
2. In `idle.ts`, add pure `typeFrame(now, seed): 0|1` (period ~500 ms, phase `fnv1a(sub) % period`) and `blinkOn(now, seed): boolean` (e.g. ~3-5 s cycle, ~120 ms closed, per-seed offset and cycle length). Also add `seatPose(mode, dir, now, seed, reduced): Pose` and `framesKey(...)`, a small key (pose + frame) for change detection. Delete `idleBob`/`idlePainters` bobbing.
3. Change `IdleSeat` to `{seatId, seed, look, x, y, mode, dir}`, not pre-baked ops. Put the idle seat in `idle` for every present seat, not only seats with a monitor. `WalkLayer` then calls `characterOps` per paint. Stand/sit/type/blink map as: desk+chair = type + blink, chair-only = sit + blink, desk-only = stand + blink.
4. Plumb `seatShapes` in `RoomMap.tsx` to `buildDrawList({shapes})` and `walkGrid`. Keep `parts.spot.{dir,pose}` in `SeatItem`.
5. Draw order: for `s`/`e`/`w`, draw the character before the desk (row sort by chair row, `tier` below the desk); for `n`, draw it after the desk. Put this in `buildDrawList` as a pure `seatedOrder(dir)`, not a layer hack. The idle seats on the overlay canvas sit above the desk anyway. A chair `s` seat painted on overlay would hide the desk, so the overlay may need to draw only the face/hand slot above the desk, or the static layer should draw the body and the overlay only the changing frame. Decide this first.
6. `WalkLayer`: compute the key per frame and repaint only when it changes. One timer at about 90 ms while a walk runs. When idle only, use one `setTimeout` to the next boundary of `typeFrame`/`blinkOn`, or a coarse 100 ms tick that skips `paintWalkers` when the key is unchanged. Keep the hidden-tab stop.
7. Reduced motion: `seatPose` returns static `sit`/`stand`. `startWalks` already skips walks. `idleOn` stays off so no timers run.

**Risks**
- With no per-chair draw-order fix, the `s` chair shows the person in front of the desk.
- The overlay canvas painting a seated person above a desk is wrong for `s`.
- The 4-frame fallback must not break the `walk.test.ts` / `avatar.test.ts` snapshots.
- Per-seed phases from `fnv1a(sub)` must differ across a room, so test with several seeds.
- A 90 ms tick with many walkers (max 8) is fine; ticking idle seats at 90 ms is wasteful unless gated by key change.

**Testable in Vitest**
- `typeFrame` / `blinkOn`: determinism, period, phase offsets differ between seeds, blink duty cycle.
- `seatPose`: mode x dir x reduced.
- `candidateKeys` fallbacks for `type`/`blink`/walk 2-key art and `sit.e`/`sit.w` (w flips e).
- `walkFrame`: frame at pos for 4 frames, 357 ms per tile, start and end on stand.
- Draw order from `buildDrawList` per chair direction (assert op index of avatar vs desk frame).
- `idleTicking` with hidden and `idleOn` with reduced.
- `WalkLayer` repaint count under fake timers (jsdom, existing `RoomMap.test.tsx` style).

**Open questions**
- Should `type`/`blink` use new art keys (`avatar.body.type.s`), or a blink face overlay (the `face` slot) over any pose? Does `sit.e`/`sit.w` need new placeholder keys in the manifest before GAME-005?
- Blink in desk-only (stand) seats: the person stands at the desk edge, with the desk drawn before or after them?
- Does the static layer draw the sat person (key `sit`) and the overlay only the animated frames, or does the overlay own all present seats (as now)?
- Is `RoomMap` not passing `shapes` a known gap (maybe GAME-001 deferred), or should this ticket fix it?
