## SIM-165 consult: Software Architect (read-only)

### Findings

1. **Where the jukebox footprint comes from.**
   - Stored layout fixtures are `{ id, sprite, x, y, rotation }`. They carry no `w` or `d`.
   - The size comes from the item spec lookup: `footprintOfSpec(spec, rotation)` (`src/lib/sprites/item-spec.ts:239`) over `catalogSpecs(items, registrySpecs)` (`item-spec.ts:205`).
   - LAY-07 allows a catalog row to resize the built-in `jukebox`, so the registry size alone can be wrong. RoomMap already builds this lookup at `src/ui/roomlayout/RoomMap.tsx:206`. CheckinPage has `mapView.layout` and `mapView.items` (`CheckinPage.tsx:162`).
   - The draw list's `jukeboxBox` (`placement.ts:762-766`) is in pixels and only exists when `art.jukebox` is set. Do not use it for audio.
2. **How many jukeboxes.**
   - **More than one:** refused at save (`src/lib/validate/layout.ts:170`, `jukebox_limit`). Both `placement.ts:764` and the server take the first fixture with `sprite === JUKEBOX_KEY`.
   - **None:** the server stops a jukebox source when the room has no jukebox (`reconcile` in `src/lib/music/playback.ts:78`), so the source goes silent anyway. The only gap is the short time between a layout change and the music re-read.
3. **What "viewer with no character" means in the code.**
   - It is `steer === false`, where `canSteer` is `myRoomId !== null && myRoomId === shownRoomId` (`src/lib/sprites/move-input.ts:23`).
   - That covers not checked in, checked in to another room, browse mode and the D86 super-admin (no member row, so no presence). This matches the spec's "not checked in here, browse mode, the D86 super-admin".
   - `presenceView.move` exists only when `steer && my` (`CheckinPage.tsx:457-468`).
4. **Contract problem: RoomMap cannot send `null` through `move`.** If `onListenerTile` lives on `presenceView.move`, then `move` is `undefined` exactly when the listener should be null, so RoomMap has nothing to call. The null case has to come from `steer` in CheckinPage, not from RoomMap.
5. **Where the own position is available.**
   - **While walking:** WalkLayer calls `onOwnFrame(x, y)` per frame in tile-index units, fractional while walking (`WalkLayer.tsx:172-173`, `walk.ts:217`). It fires only while `own.walk` is set.
   - **Early return in `followOwn`:** `followOwn` (`RoomMap.tsx:503`) returns early when the scroll element is missing or `isPanning()`. A listener call placed after that return is lost while the user pans.
   - **At rest:** `motionFrame(m)` (`src/lib/sprites/move.ts:285`) returns the rest tile, or `null` when the character sits at its seat. In that case the position is `grid.spots[ownSeatId]`.
   - **Changes with no frame at all:** `ownMotion` (`own.snap.motion`) is React state, and it also changes without any frame:
     - instant `adoptRemote` (BUG-022);
     - `revalidate` after a layout change;
     - a paint failure (`onOwnSettle(true)`, `WalkLayer.tsx:163`);
     - reduced-motion and fade walks.

     "Settle and mount" alone misses these.
6. **Units.** Fixture `x, y` and walk positions are both tile indices of the top-left. The spec says "distance in tiles … to the nearest tile of the jukebox". Euclidean distance to the continuous rectangle `[x, x+w] × [y, y+d]` would be off by one on two sides: a character on tile `x+w` gets distance 0, while one on tile `x−1` gets 1.
7. **Lounge must stay at 1.** `playbackPlan(dto, hearLounge)` (`src/lib/music/sync.ts:25`) only decides whether a lounge is heard. The ticket's `listenGain({ listener })` has no source input. If it is applied as written, a lounge listener far from a (silent) placed jukebox, or with a null listener, would be faded or dropped to 30%. That breaks PRE-15 "one volume for every listener, with no distance falloff".
8. **Player shape.**
   - `createMusicPlayer` already goes through a port, `AudioPort` (`src/ui/music/player.ts:14`). `htmlAudioPort()` builds one element per player.
   - The player is created per `[api, roomId]` and disposed on a room switch (`useMusicListening.ts:101-118`).
   - `unlock()` runs inside the gesture. However, `unlocked` can also become true from `navigator.userActivation.hasBeenActive` without `unlock()` ever running (`useMusicListening.ts:98`).
9. **R1 layers:** `src/lib/music/falloff.ts` importing `@/lib/sprites/item-spec` and `@/lib/sprites/jukebox` is lib → lib, which is fine. RoomMap and CheckinPage (ui) → lib is fine. None of the listed files is a High path.

### Recommendations

1. **Pure lib (`src/lib/music/falloff.ts`, AC 1)** should hold all of the policy:
   - `jukeboxRect(fixtures, specs): { x, y, w, d } | null`: the first fixture with `sprite === JUKEBOX_KEY`, sized with `footprintOfSpec`. Return null when there is no fixture or no spec.
   - `distanceToFootprint(p, rect)`: clamp `p` into `[x, x+w−1] × [y, y+d−1]` (tile-index space), then take the Euclidean distance. This gives 0 on or inside the footprint, 1 next to it and √2 diagonally next to it. It is continuous for fractional walk positions. Add tests for all four sides, so the off-by-one in finding 6 cannot creep in.
   - `falloffGain(d)`: as in the ticket. Clamp the result to [0, 1].
   - `listenGain({ source, rect, listener })`:
     - `source === "lounge"` → 1 always (whether it is heard at all stays with `playbackPlan`);
     - `listener === null` → 0.3;
     - `rect === null` → 0 (the jukebox was just removed and the server stop is on its way; silence is the safe side);
     - otherwise `falloffGain(distanceToFootprint(...))`.

     This deviates from the ticket's `listenGain({ listener })` signature. It covers the lounge requirement without changing hearing rules (SIM-161 stays out of scope).
   - Optionally `ownListenerTile(motion, spots, ownSeatId)`, which uses `motionFrame(m)?.x/y`, else `spots[ownSeatId]`, else null. It is pure and easy to unit-test.
2. **RoomMap contract (ui):**
   - Add an optional `onListenerTile?: (x: number, y: number) => void` to `MoveInputProps`. RoomMap reports only a tile, never null.
   - **Per frame:** call it at the top of `followOwn`, before the `isPanning()` early return. Better still, wire it as a separate callback into `onOwnFrame`.
   - **At rest:** report from a `useLayoutEffect` keyed on `ownMotion`, `grid` and `move?.ownSeatId`, using `ownListenerTile`. This one effect covers mount, settle, instant adoption, revalidate, paint failure and reduced motion, so the ticket does not have to list every case.
   - No React state per frame: read the callback through the existing `latest` or ref pattern.
3. **Hook (`useMusicListening`) owns the gain wiring.** CheckinPage stays thin.
   - Extend the hook's input with `{ steer, layout, items }` and compute `rect` with `useMemo(jukeboxRect(layout.fixtures, catalogSpecs(items, registrySpecs)))`.
   - Return a stable `onListenerTile` that stores the tile in a ref and calls `player.setGain(listenGain(...))`.
   - Recompute the gain whenever `steer`, `rect`, `music.state.source` or the player changes.
   - When `steer` is false, the listener is null (0.3).
   - When `steer` becomes true, the listener is "unknown" until the first report. Hold the gain at 0 until then (see Open question 2).
4. **Player and audio graph (ui, AC 2 and AC 3):**
   - Add `setGain(g)` to `AudioPort`. The fake ports in `player.test.ts` record it. `player.setGain(g)` stores the value and passes it to the port even when idle, so a new element starts at the right gain.
   - Throttle to about 10 Hz in the player (or a tiny lib throttle) with a **trailing call**, so the last value of a walk always lands.
   - In `htmlAudioPort`, build `createMediaElementSource(el) → GainNode → destination` lazily. Ramp with `gain.setTargetAtTime(g, ctx.currentTime, 0.15)`. Element volume stays 1.
   - **Use one module-level, lazily created AudioContext** shared by all players. Each player only connects and disconnects its own nodes on `dispose`; it does not create or close a context.
     - Reason: a context created per player on a room switch starts suspended on iOS and needs a new gesture, so audio would stop after every room change.
     - iOS also limits how many contexts can exist at once.
   - `unlock()` calls `ctx.resume()`. Also try `resume()` in `apply()` and on the visibility re-read (it is allowed after sticky activation in Chrome, and recovers Safari's "interrupted" state after a lock).
   - If `ctx.state !== "running"` after a successful `play()`, report `needs-gesture`, not `playing`. Otherwise the button shows "on" while nothing is heard (see finding 8).
   - Fallback: if there is no `AudioContext` or `createMediaElementSource` throws, set `el.volume` (works everywhere except iOS).
   - At gain 0 the element keeps playing and the drift check keeps running, so sync holds (AC 3). Never pause on gain 0.
5. **Tests:**
   - Falloff at 0, 2, 7, 12 and 13; inside the footprint; on each of the four sides; diagonal; null listener; lounge → 1; no rect → 0.
   - `jukeboxRect` with a rotated or catalog-resized jukebox, two jukeboxes (first wins) and none.
   - Player: `setGain` reaches the port; trailing throttle; gain is kept across a track load.
   - Hook: `steer=false` → 0.3; lounge → 1.

### Risks

- **Off-by-one in distance** if the rectangle is treated as continuous `[x, x+w]` (finding 6).
- **Lounge regression** (finding 7) if `listenGain` has no `source` input.
- **Silent "playing" state** when the AudioContext is suspended after an auto-unlock from `hasBeenActive`.
- **iOS silence after a room switch** if each player gets its own AudioContext.
- **A one-element-per-player assumption:** `createMediaElementSource` can be called only once per element. The current design (one element per player, `audio = null` on dispose) is fine. A later element-reuse refactor must keep this in mind.
- **Lost frames:** per-frame reports are lost during pan if wired after the `isPanning()` return. Stale gains are possible if only settle and mount are covered (finding 5).
- **Hidden tabs:** Chrome may throttle timers in a hidden tab whose output is silent (gain 0). Track-end re-reads already rely on `ended`, which mitigates this.
- **`setTargetAtTime` on an idle context:** scheduling against `ctx.currentTime` while the context is suspended is harmless, but the first value should be set with `gain.value = g` before playback so a track does not start at 1 and then ramp down.

### Open questions (with defaults)

1. **Can `listenGain` take `source` and `rect`?** The ticket text only says `listenGain({ listener })`. Default: yes. It is needed to keep the lounge at 1, and it stays inside AC 1. This is not a spec conflict, just a refinement.
2. **What gain does a checked-in viewer get before the map has placed their character** (layout or atlas still loading)? Default: 0, ramped up on the first report. 0.3 would also do, but it could step on a far character.
3. **What if `steer` is true but there is no own motion and no seat spot** (the seat has no walkable spot)? Default: null → 0.3, the same as a viewer with no character.
4. **Distance metric:** Euclidean in tile-index space, as the SIM-158 consult proposed and D174 implies ("ignores walls"). The spec only says "distance in tiles". Ming should confirm if he expects grid steps (Chebyshev).

### Spec conflicts

None blocking. The spec (PRE-14 *Who hears*, around line 1788 of `docs/spec-v1.md`) and the ticket agree once two things hold:
- the rectangle is in tile-index space, so "nearest tile" matches;
- the lounge is kept at 1, as PRE-15 (around line 1803) requires.

The ticket's `listenGain({ listener })` signature needs the `source` input (and the rectangle) to satisfy PRE-15.

### Relevant files

- d:\project\simap-game-ui\work\tickets\SIM-165\ticket.md
- d:\project\simap-game-ui\docs\spec-v1.md (lines 1749-1765, 1788-1793, 1803-1804)
- d:\project\simap-game-ui\work\tickets\SIM-158\plan.md (lines 260-276) and d:\project\simap-game-ui\work\tickets\SIM-158\consult-software-architect.md
- d:\project\simap-game-ui\src\ui\music\player.ts
- d:\project\simap-game-ui\src\ui\music\useMusicListening.ts
- d:\project\simap-game-ui\src\lib\music\sync.ts
- d:\project\simap-game-ui\src\lib\music\types.ts
- d:\project\simap-game-ui\src\ui\roomlayout\RoomMap.tsx (lines 88-103, 206, 503-511, 558)
- d:\project\simap-game-ui\src\ui\roomlayout\WalkLayer.tsx (lines 163-175)
- d:\project\simap-game-ui\src\lib\sprites\move.ts (line 285)
- d:\project\simap-game-ui\src\lib\sprites\move-input.ts (line 23)
- d:\project\simap-game-ui\src\lib\sprites\item-spec.ts (lines 205, 239)
- d:\project\simap-game-ui\src\lib\sprites\placement.ts (line 764)
- d:\project\simap-game-ui\src\lib\validate\layout.ts (line 170)
- d:\project\simap-game-ui\src\ui\checkin\CheckinPage.tsx (lines 333, 349, 433-470)
