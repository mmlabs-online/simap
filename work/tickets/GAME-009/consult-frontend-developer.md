# Consult: frontend-developer (GAME-009, 2026-12-03)

## Findings (rendering side, GAME-009)

**Current pipeline**
- Static layer: `RoomMap.tsx` builds `buildDrawList(...)` (memoized) and `paintRoom` (paint.ts:83) clears and redraws the whole canvas in a `useLayoutEffect`. It runs only when atlas, list, zoom or catalogImages change. Never tick it.
- Overlay layer: `WalkLayer.tsx` is a second absolutely positioned canvas. It is mounted only when `walks.length>0 || idle.length>0`. `paintWalkers` (paint.ts:230) does a full clear of that overlay and redraws every walker and idle character.
- The idle ticker is `setInterval(IDLE_TICK_MS=50)`. It repaints only when `idleFrameKey(idle, now) !== lastKey`. It is gated by `idleTicking({seats, hidden})`, with `hidden` coming from a `visibilitychange` store. While a walk runs, the rAF loop repaints every frame instead (up to 60 fps, which is the existing walk behaviour).
- Reduced motion: `idleOn` is false when `reduced`. The list is then built with `idle:false`, so characters are baked into the static layer and the overlay is not mounted.
- Monitor glow already exists in static form. `placement.ts:600-603` emits a `screen` op (a `SCREEN_FILL` rect, layer overlay) for each `s.monitors` rect when `c.presence === "present"`. `presence` comes from `art.presence[seatId]` and is skipped for "away" and for empty seats. The map without `presenceView` has `presence` undefined, so there is no glow. This is the "checked in" signal, so no new data source is needed. Check-out flips the presence prop, which rebuilds the list and removes the op. AC2 therefore already holds in a flat form. GAME-009 only adds animation, a manifest on/off state, and sprite frames.
- Editor: `EditorCanvas.tsx` calls only `paintRoom` with no presence, no idle and no WalkLayer. It is static as long as ambient code lives only in WalkLayer (or a new layer mounted only from RoomMap). AC5 is satisfied by construction. Add a test asserting that no ambient output is produced without a presence view or when the editor builds the list.
- Manifest: `SpriteFrame` (types.ts) has no state or animation fields. `validateSpriteManifest` (`src/lib/validate/sprite-manifest.ts`) has a strict `TOP_KEYS` set (tile, frames, layers, meta). Unknown top-level keys are rejected. Per-frame fields are probably also strict, so check the loop at line 54. `keys.json` holds the registry (`shadow:false` on every entry seen). `shadow` ops are currently synthetic rects (`SHADOW_FILL`).

**Where ambient animation should go**
- Do not tick `paintRoom`. A full redraw of a large room is costly (many ops, tint cache lookups, and canvas resize and clear).
- Recommended: extend the existing overlay canvas, not a third canvas. WalkLayer already owns timing, the hidden gate, the failure fallback and the same bounds and zoom. Steps:
  1. The draw list also returns `ambient: AmbientItem[]` (key, x, y, w, h, states and frames resolved from the manifest, plus `on` for monitor glow). Static `paintRoom` draws the frame-0 or "off" frame as today. This keeps AC1 and AC4 working with no overlay at all.
  2. The overlay paints the animated frame over its own rect. A different frame can have different pixels than the static one, so either mask the static frame (erase it, as `eraseMask` does with `destination-out` for desk masks) or make ambient frames overlay-only additions (steam, glow, plant sway as extra frames, drawn on top of an unchanged base). Overlay-only additions are cheaper and safer. Plant sway needs the base erased, so use the mask approach there, or sway as a separate leaf frame over a trunk.
  3. Order: ambient items can sit under characters. Draw ambient first, then idle and walkers (this matches the current `[...idlePainters, ...walkers]` order only if ambient is added first).
- Dirty-rect alternative: `clearRect` plus redraw only of changed items. This is more complex because characters overlap items and masks, so a per-item rect clear would erase characters. Not recommended. The full overlay clear is cheap, because the overlay has only a few sprites (at most 8 walkers, N idle, K ambient items). The savings come from repainting only on frame change, not from rects.
- Shadows: "soft contact shadows" are static, so they belong in the static layer (new or restyled `shadow` ops or a frame). They need no animation. Keep them out of the ambient path.
- Monitor glow animation: a glow pulse at 2-4 frames via the frame picker. Pass `glowOn` per monitor from the existing `screen` ops. Keep emitting the `screen` op in the static layer only when the ambient overlay is not active (reduced motion or overlay failed). Otherwise skip the static op and let the overlay draw the on/off state. Alternatively, keep the static op as the base and let the overlay add a brighter pulse. The simpler option is to keep the static op and draw only pulse frames on top. That keeps reduced motion and fallback correct with no extra logic.

**Scheduler (≤ 8 fps, repaint on frame change)**
- Add `src/lib/sprites/ambient.ts` (pure):
  - `ambientFrame(states, on, now, seed)` returns a frame index from the list, or the static frame when `on` is false. Pick by `floor((now+phase)/msPerFrame) % n`, and clamp `msPerFrame >= 125` (8 fps cap enforced in the picker AND in the validator).
  - `ambientFrameKey(items, now)` is analogous to `idleFrameKey` and changes only on a frame change. Per-item phases should come from the item id (`fnv1a`), so the items don't pulse in sync.
  - `ambientTicking({items, hidden, reduced})`.
- Tick period: `IDLE_TICK_MS=50` polls at 20 Hz, and repaints only when a key changes. An ambient frame length of ≥125 ms means that ≤ 8 repaints per second come from ambient alone. But idle typing (250 ms) and blink (150 ms) frames and the ambient frames could fall on different ticks and add up to more than 8 repaints per second. The cap is on ambient animation, so make the combined key (`idleFrameKey + ambientFrameKey`) the repaint trigger and say whether the 8 fps cap is global or per-source. This is the open question below. A single interval for both keeps one timer and one repaint per tick. Also consider that 125 ms quantisation plus 50 ms tick yields at most 8 repaints/s from ambient alone, so the cap holds.
- Mounting: the `WalkLayer` mount condition in RoomMap must become `walks||idle||ambient`, and `ticking` must include ambient items. Reduced motion should not mount ambient (static frames, AC4). `idleOn` already blocks idle for reduced; add the equivalent `ambientOn` (presenceView not required: ambient plants and steam would also look right on the plain room page, but the ticket says to keep it to the map. Check the spec VIS-05 for whether the room page without a presenceView animates). Hidden: reuse `hidden` from the `useSyncExternalStore`. On re-show, the first tick repaints because the key differs (`draw()` is already called when `ticking` flips to true).
- During a walk, the rAF loop already repaints everything every frame, so ambient frames come for free there. But note that while walking, repaint is 60 fps. That is a pre-existing walk behaviour, not ambient. The "never exceeds 8 fps" AC applies to ambient, not to the walk. Say so explicitly in the plan to avoid a reviewer reading it as a violation.

**CPU with 8 walkers**
- Each overlay repaint clears the full canvas (canvas-sized, up to `fitsCanvas` limit) and draws about (8 walkers × ~6 layered frame ops + idle seats × ~6 + K ambient). The tint cache avoids per-frame `getImageData`. Cost is dominated by the full-canvas `clearRect` and compositing a large canvas. A large overlay at zoom is the real cost, not the sprite count.
- Cheap mitigation: replace the full clear by clearing only the union bounding box of what was drawn last frame plus this frame (track `prevDirty` in WalkLayer). It is optional; measure first.
- Ambient adds only ~2-8 repaints per second while no walk runs, which is negligible next to the 60 fps walk loop.
- Cache: ambient frames with a tint go through `tintedFrame`. The LRU cap is 512, which is fine, but frame count × tints could grow, so state keys are drawn from the manifest, not tinted.

**Tests (practical)**
- Pure: `ambientFrame` timing (frame boundaries, wraparound, phase offset differs per seed, `on:false` returns the static frame, ms below 125 clamped); `ambientFrameKey` stable within a frame and changes on a boundary; `ambientTicking` for hidden/reduced/empty.
- Manifest validator tests: valid `states`/`frames`, bad ms (<125, non-integer), empty list, unknown frame key, frame missing from `frames`, extra field rejected. Backward compat: a manifest without states validates and `buildDrawList` is byte-identical (AC1: add a snapshot or deep-equal on existing fixtures).
- `placement` tests: `buildDrawList` returns `ambient` items only for present seats' monitors, and none without presence (editor case, AC5).
- Paint: record ctx calls as in `paint.test.ts` (fake canvas): `paintWalkers` draws the ambient frame at its `screenRect`, unchanged for none; and a test that `paintRoom` makes no ambient calls.
- Scheduler: `WalkLayer` with fake timers (`vi.useFakeTimers`, mock `performance.now`, `document.hidden`/`visibilitychange`): count draws over 1 s ≤ 8 with only ambient; none while hidden; resumes on visible; none under reduced motion (the overlay does not mount). There are existing RoomMap tests (`RoomMap.test.tsx`) to extend; check how they mock canvas.
- Manual: busy room with 8 walkers (Performance panel, check main-thread time), background tab, and `prefers-reduced-motion`.

## Recommendations
1. AC1: add optional per-key states to the manifest and keep `buildDrawList` output identical when absent. Validate in `sprite-manifest.ts` and update `TOP_KEYS` or per-frame fields consistently; update `sprite-map.json` and `sprites:pack` tooling only if the packer drops unknown fields (check `scripts` that emit `office.json`).
2. AC2/3: keep the monitor glow keyed to the existing `presence === "present"` check, and draw the pulse in the overlay only.
3. AC3: cap in the pure picker and in the validator (min ms 125); one shared interval; repaint on the combined key.
4. AC4: ambient not mounted under reduced motion; static layer draws the base frame.
5. AC5: no ambient code path in `EditorCanvas`/`paintRoom`; add the test.
6. Put frame data in `src/lib/sprites/ambient.ts` (pure, lib layer) so R1 holds. UI copy is not needed (aria-hidden canvas).

## Risks
- Overlay-only frames can mismatch the static base (plants swaying need the base hidden). Stay with additive frames, or mask.
- Desk-facing seats with a mask: `eraseMask` uses `destination-out` per walker, and could erase ambient items drawn earlier. Draw ambient AFTER masks or before characters, and test the order for a seat facing south with a monitor glow.
- Z-order: ambient draws on the overlay canvas, so it always sits above the static layer, including above furniture that should cover it (a mug behind a taller item). Items with `layer: "overlay"` or tall neighbours may look wrong. Limit ambient to items that are never covered, or accept it.
- The canvas size changes while WalkLayer is mounted (zoom): `paintWalkers` resizes only when size changes, which is fine.
- Mount lifecycle: if the overlay is not mounted when there are no walks, idle or ambient, then adding ambient items to the mount condition makes it mount in every room with a plant, which affects `RoomMap.test.tsx` expectations and memory (one extra canvas).
- Failure fallback: `onIdleFail` sets `idleFailed`, and `idleOn` then turns idle off. Ambient needs the same fail path, or else it silently disappears.

## Open questions
- Is the 8 fps cap per-source (ambient only) or global for the overlay including typing and blink? (Typing is 4 fps and blink is a change twice per cycle, so the combined rate can pass 8 repaints/s in the worst case.)
- Does ambient animation run on the plain room page (no `presenceView`) or only on the check-in presence view? Spec VIS-05 and `docs/spec-v1.md` decide. Monitor glow only has a signal in the presence view.
- Which keys get states (plant, mug, monitor frame keys)? Does `sprite-map.json` and the art pipeline already have the extra frames, or are new sprites part of this ticket (placeholders via `sprites:pack --no-map`)?
- Do contact shadows replace the current `shadow: true` rect ops, or add to them?
- Should the glow in the static layer stay when the overlay fails or reduced motion is on (my recommendation: yes, keep the static `screen` op).

Files: /home/user/simap/src/ui/roomlayout/WalkLayer.tsx, /home/user/simap/src/ui/roomlayout/paint.ts, /home/user/simap/src/ui/roomlayout/RoomMap.tsx, /home/user/simap/src/ui/roomlayout/EditorCanvas.tsx, /home/user/simap/src/lib/sprites/idle.ts, /home/user/simap/src/lib/sprites/placement.ts (lines 60-78, 504-610), /home/user/simap/src/lib/sprites/types.ts, /home/user/simap/src/lib/validate/sprite-manifest.ts, /home/user/simap/src/ui/roomlayout/paint.test.ts.
