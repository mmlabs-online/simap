## SIM-165 consult: distance falloff (read-only, no files changed)

### Findings

**Spec and scope**
- Spec PRE-14 "Who hears" (docs/spec-v1.md:1788-1793) matches the ticket. Falloff is measured from the character's PRE-09 position, else the checked-in seat spot, to the nearest tile of the jukebox. Full volume within 2 tiles, linear to silent at 12, walls ignored. A viewer with no character in the room (not checked in, browse mode, D86 super-admin) hears a fixed 30%. The walking fade must have no steps or clicks.
- PRE-15 (spec:1803-1804): a lounge plays room-wide at one volume with no falloff, and the jukebox is silent in a lounge. So falloff applies only when `music.state.source === "jukebox"`. The lounge gain must be a constant 1, even for a viewer with no character, who would otherwise get 30%. Neither the ticket nor the SIM-158 split proposal says this explicitly, so it must be added to the plan and the tests.

**Current code**
- `src/ui/music/player.ts`
  - `createMusicPlayer(p: PlayerPorts)` owns one lazily created `AudioPort` via `element()`.
  - `AudioPort` has no gain and no source node. `htmlAudioPort()` wraps `new Audio()`.
  - `PlaybackPlan` (src/lib/music/sync.ts:16) carries no source field.
  - `unlock()` runs inside a click or key handler. It calls `a.load()` and `a.play().catch()` only when `listening && loaded === null`, then `apply()`.
  - `dispose()` calls `release()` and sets `audio = null`. `release()` and `startLoad()` call `audio.clear()` (pause, remove src, load) and revoke the object URL. The same element is reused across tracks.
- `src/ui/music/useMusicListening.ts`
  - Creates the player in an effect keyed on `[api, roomId]` and disposes it on a room change.
  - Its inputs are `music` (the snapshot, with `state.source`) and `hearLounge`. The CheckinPage `steer` flag is passed as `hearLounge`.
  - `toggleListening` and `onFirstGesture` both call `player.unlock()`.
  - It has no listener-position input yet.
- `src/ui/checkin/CheckinPage.tsx`
  - Line 349 calls `useMusicListening(roomMusicApi, roomId, music.snapshot, music.refresh, steer)`.
  - `presenceView.move` (lines 457-468) is built only when `steer && my`. That is exactly the "viewer can steer" condition, and `move` is undefined otherwise.
  - `presenceView` is built each render, so any new callback must be stable or read through a ref.
- `src/ui/roomlayout/RoomMap.tsx`
  - `MoveInputProps` (line 89) is where `onListenerTile` goes.
  - `followOwn(x, y)` (line 503) is passed as `WalkLayer onOwnFrame`. WalkLayer calls it per animation frame at line 173 (`cur.onOwnFrame(mine.x, mine.y)`).
  - `x, y` are in tile units. I did not read WalkLayer.tsx:22 to confirm this beyond the SIM-158 plan, so the implementer should check it.
  - `onOwnSettle` fires when `mine.done`.
  - `own.snap.motion` is `Motion | null`, from `src/lib/sprites/move.ts:25`. `rest` is `seat | stand{tile} | sit{tile}`, and `walk` is null at rest.
  - Seat spot: `grid.spots[move.ownSeatId]` (the pattern at lines 288-291).
  - The draw list already exposes the jukebox footprint. `DrawList.jukebox?: Rect | null` (placement.ts:122, 762-765) is in room px, built as `item.x*TILE, item.y*TILE, item.w*TILE, item.d*TILE`. It uses the real item spec, rotation included, and is returned only when `art.jukebox` is passed.
- Footprint sources
  - `RoomLayout.fixtures` (`src/lib/sprites/layout.ts`) are `Placement {sprite,x,y,rotation}` with no size.
  - Size needs `footprintAtSpec` or `footprintOfSpec` (item-spec.ts:239/247) with `catalogSpecs(items, registrySpecs)`. RoomMap already builds `specs` this way.
  - `JUKEBOX_KEY` is in `src/lib/sprites/jukebox.ts`.
- Web Audio: there is no `AudioContext` anywhere in `src`. CSP `media-src 'self' blob:` already allows the blob element. A blob URL is same-origin, so `createMediaElementSource` is not CORS-muted. `connect-src` is not affected by Web Audio.

### Recommendations

**1. `src/lib/music/falloff.ts` (pure, in lib)**
- Use these constants: `FULL_RADIUS = 2`, `SILENT_RADIUS = 12`, `NO_CHARACTER_GAIN = 0.3`.
- `type Rect = { x, y, w, h }` in tiles, and `type TilePoint = { x, y }`.
- `distanceToFootprint(p, rect)`:
  - `dx = max(rect.x - p.x, 0, p.x - (rect.x + rect.w))`, and the same for `dy`. The result is `hypot(dx, dy)`, which is 0 inside the rectangle.
  - Decide and state the point convention. Walk `x, y` may be fractional tile coordinates, probably the tile's top-left or centre. Check `mine.x` in walk.ts. Rest tiles are integers, so the rest tile and mid-walk values must use the same convention or there is a visible jump at settle. Convert a rest tile to the same convention as `mine.x`, likely tile + 0.5 if frames are centre-based.
- `falloffGain(d)`: 1 if `d <= 2`, 0 if `d >= 12`, else `(12 - d) / 10`. Add a NaN guard that returns 0 or 1, because the audio graph throws on a NaN gain.
- `listenGain({ listener: TilePoint | null, jukebox: Rect | null, spatial: boolean })`:
  - `!spatial` (lounge) returns 1.
  - `listener === null` returns 0.3.
  - A jukebox playing without a footprint (rect null) should return 1 or 0.3. State the choice. Suggest 0.3, since it is the "no position" rule.
  - Otherwise `falloffGain(distanceToFootprint(...))`.
- A small `jukeboxTiles(layout, specs): Rect | null` helper can go in lib. It finds the fixture with `sprite === JUKEBOX_KEY` and uses `footprintAtSpec`. Alternatively derive the rect from `list.jukebox / TILE`, which avoids duplicating footprint logic. Either way, check that this agrees with `placement.ts:765`. Prefer reusing `list.jukebox` and dividing by `TILE`, with one source of truth and a test that compares the two.
- Beyond 12 tiles gain is 0 but playback is not paused. Do not touch `apply()`. This is AC 3, and the sync check in `apply()` keeps working with the element still advancing.

**2. Listener tile wiring**
- Add `onListenerTile?: (p: TilePoint | null) => void` to `MoveInputProps` (RoomMap.tsx:89).
- In RoomMap call it from three places:
  1. Inside `followOwn`, before the `isPanning()` and scroll-element early return. The current early return would skip it while panning. Do the callback first.
  2. On settle and mount, in an effect keyed on `ownMotion?.rest` and `ownMotion?.walk === null`, using `rest.tile` for stand and sit, or `grid.spots[ownSeatId]` for the seat rest. The 10 Hz throttle must make sure the final value is delivered (see Throttling).
  3. `null` when `!move`. In CheckinPage this is simply `steer` false, so push null from a `useEffect` on `steer`, or have `useMusicListening` treat the position as null when `!steer`.
- Do not use React state per frame. Store the point in a `useRef` in CheckinPage (`listenerRef`) and have the hook read it. `useMusicListening` should take `listener: { current: TilePoint | null }`, or expose a `setListener(p)` callback that calls `player.setGain` directly.
- Layering: `src/ui/checkin` and `src/ui/music` are both ui, and the lib falloff helpers are importable from either.

**3. How the gain gets to the player**
- Add a method `setGain(g: number)` to `createMusicPlayer`, and a gain port on `PlayerPorts`: `createAudio` stays, and a new `audioGraph?: () => GainPort | null`, where `GainPort = { setTarget(g: number, tau: number): void; resume(): Promise<void>; connect(el): void; close(): void }`.
  - Optional or null so existing tests and non-Web-Audio browsers still work.
  - Fallback if there is no `AudioContext` (`!window.AudioContext && !window.webkitAudioContext`): set element volume where it is writable, and accept that iOS then plays at full volume.
- The player stores `desiredGain` (default 1, or 0.3 until a position is known) and applies it whenever the graph exists. This matters because `setGain` may arrive before the element and graph exist.
- In `useMusicListening`, compute the gain each time one of its inputs changes: `listenGain({ listener, jukebox, spatial: music?.state.source === "jukebox" })`. The inputs are the listener ref (changes at 60 Hz), the jukebox rect and `music.state.source` (both slow).
  - `spatial` depends on `music.snapshot.state.source` and so does the `jukebox` rect. Plumb `jukeboxRect` from CheckinPage (it has `mapView.layout`) into the hook.
  - Prefer the player owning the maths. Give it `setListener(p: TilePoint | null)` and `setSpatial(rect | null)`, or push the final gain from the hook through a throttled function.
  - Simplest for tests: the hook owns the throttled `pushGain` and the player only has `setGain(g)`.

**4. Web Audio graph lifecycle (inside the port, not in `createMusicPlayer`)**
- One `AudioContext` for the whole page, module-level and lazy, created on the first `unlock()` or first play. It is not per player, because the player is recreated on every room change and browsers cap the number of contexts (Chrome around 6; Safari is stricter). Never close the shared context in `dispose()`.
- `MediaElementAudioSourceNode` can be created once per `HTMLMediaElement`, and a second `createMediaElementSource(el)` on the same element throws `InvalidStateError`. Create the element and its source and gain together in the port factory.
  - The element is created lazily by `element()` and reused for the player's lifetime, so create the source node once in the same place.
  - Keep a `WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>` as a guard.
  - On `dispose()` disconnect the gain node from `ctx.destination` and drop the references. The orphaned source node is garbage collected with the element. Do not call `createMediaElementSource` again for a recreated player, because the new player gets a new `Audio()`.
  - `clear()` (remove src, `load()`) does not break the graph. The source keeps working across new sources.
- Graph: `MediaElementAudioSourceNode -> GainNode -> ctx.destination`. Create the `GainNode` with initial `gain.value` set from `desiredGain` before the first sound, so nothing blasts at 1 before the first `setTargetAtTime`.
- Once an element is routed through a `MediaElementSource`, its output is silent if the context is suspended, and `HTMLMediaElement.volume` no longer affects it (iOS does not allow volume writes anyway). So the context must be resumed before or at the same time as `play()`.
- iOS unlock and resume
  - `ctx.resume()` must be called synchronously inside a user gesture. `unlock()` is already the gesture entry (mute button click and `onFirstGesture`). Call `ctx.resume()` first in `unlock()`, before the `a.play()` call and before any await, and ignore the rejection (`.catch(() => {})`).
  - `unlock()` is skipped when `disposed`. It also currently only touches the element when `listening && loaded === null`. Do the context resume unconditionally when listening is on, since the context may be created in the gesture while the element appears later. A context created outside a gesture starts `suspended` on iOS and stays that way.
  - Create the shared context in `unlock()` too, not at module load, so it is born inside a gesture.
  - iOS Safari moves a context to `interrupted` or `suspended` on lock screen, a phone call or a tab switch. Add a `statechange` handler, or call `resume()` in `apply()` when `ctx.state !== "running"` and a gesture is available. When the state is not running after a play attempt, set `needs-gesture`. Otherwise a muted-but-"playing" status (currentTime advancing, no audible output) would be shown.
  - Also try `resume()` from the drift tick, but a resume without a gesture will be rejected, so the status path matters most.
  - Treat a context stuck at `suspended` after `play()` resolves as `needs-gesture`.
- Smoothing: `gain.setTargetAtTime(g, ctx.currentTime, 0.15)` on every update. This is a first-order smoothing, so frequent updates glide with no steps. Do not use `linearRampToValueAtTime` repeatedly without `cancelScheduledValues`. `setTargetAtTime` events do not need cancelling (a later event takes over from the current value). Clamp `g` to `[0, 1]`. Avoid `setValueAtTime(0)`. Never assign `gain.value` directly except for the initial value.
- Gain beyond 12 tiles is 0, and `setTargetAtTime` approaches 0 asymptotically, which is fine.
- Reduce clicks at the start by building the graph before the first `play()` and setting the initial gain.

**5. Throttling (about 10 Hz)**
- Pure helper `src/lib/music/throttle.ts` (or inline in the hook): `createGainThrottle({ intervalMs: 100, now, send })`. It uses leading and trailing edges, so the first value goes out immediately and the last value is always delivered after the interval, which covers the settle case. A trailing timer via injected `setTimeout`.
- Skip a send when `|g - lastSent| < 0.005`, which stops idle traffic.
- `followOwn` runs per frame at 60 Hz, and it must not allocate. Only one throttle call per frame, and no React state.
- Also cancel the trailing timer in `dispose()` and on `setListening(false)`.
- Flush on settle, mount, `steer` changing, `source` changing and room change, so the final value is exact: call `flush()` there.

**6. Wiring `unlock()` and listening**
- `setListening(false)` already calls `release()` (silent, element cleared) via `apply()`. Keep the graph, just skip further gain updates.
- When a lounge is playing, call `setGain(1)` (the rule in section 1). When the source changes from jukebox to lounge, the gain glides to 1 and not a jump, which is acceptable.

**7. Vitest strategy (no real Web Audio)**
- `src/lib/music/falloff.test.ts`
  - Distance 0, 2, 7, 12 and 13 gives 1, 1, 0.5, 0, 0. Listener inside the footprint gives 1. A diagonal case: for example a rect at (10,10,2,1) and a point at (6,6) with d = hypot(4,4) ≈ 5.66, so gain = (12 - 5.66)/10. Null gives 0.3. `spatial: false` gives 1, even with a null listener. Rect null gives the chosen default. Continuity at the boundaries (d = 2 and 12) and monotonic non-increasing. NaN and negative inputs. A rect of non-unit w and h.
- `src/ui/music/player.test.ts` (extend the existing `setup()` with a fake graph)
  - Fake `GainPort` recording calls: `setTarget(g, tau)`, `resume`, `connect`, and `close`. Inject it through `PlayerPorts`. No `AudioContext` is needed. `vi.useFakeTimers` is already used there.
  - Assert: `setGain(0.4)` before the element exists is applied when the graph is first built. The graph is created exactly once per element across `startLoad`, `release` and a second track. `unlock()` calls `resume()` once, synchronously (it is called before `play`). `resume()` rejection is swallowed. The tau is 0.15. `dispose()` disconnects and does not close the shared context. An absent graph port means the old behaviour (existing tests unchanged). Gain 0 does not pause or stop the element, so `apply()` still seeks and the drift check still runs ("beyond 12 tiles keeps playing silently").
  - A suspended context after `play()` resolves leads to `needs-gesture`, if you implement that.
- Throttle test: with `vi.useFakeTimers`, 60 calls over 1 s yield about 10 sends and a final trailing send with the last value. The dead-band skips tiny changes. `flush()` sends immediately. Cancel on dispose.
- Hook test (`useMusicListening.test.ts` already exists for the pure helpers `toggleListening` and `onFirstGesture`): keep logic out of React by testing the pure gain-selection function (`gainFor({ source, listener, jukebox })`) in lib. Avoid renderHook if the repo does not use it for hooks.
- `RoomMap.test.tsx` uses `renderToStaticMarkup`, which cannot run effects or frames. Test the listener-point derivation as a pure function in lib (`listenerPoint({ motion, grid, ownSeatId })`: rest `stand` or `sit` gives the tile, rest `seat` gives `grid.spots[ownSeatId]`, no `move` gives null) and test that the frame callback is invoked from `WalkLayer` only if an existing frame-loop test exists.
- Manual: `pnpm dev`, walk from 2 to 12 tiles, no steps. Check iOS Safari (gain node, not element volume). Walk away beyond 12 tiles, wait, walk back, and confirm sync holds. Lounge room at full volume wherever the character stands, and with no character.

### Risks
- iOS: a suspended context makes audio silent while the element runs. This is the main failure mode. Cover it with `resume()` in the gesture and a `needs-gesture` fallback. Also test the reload case (`navigator.userActivation.hasBeenActive` makes `unlocked` true before any gesture, so `onFirstGesture` is not armed. A context created without a gesture then stays suspended and the user hears nothing).
  - Consider arming `onFirstGesture` while `ctx.state !== "running"`, not only while `!unlocked`. This is a design question for the plan.
- `createMediaElementSource` throws on reuse. Avoid by structure (one factory, WeakMap guard). If a hot reload or the SIM-158 player recreate path reuses an element, it will throw.
- Routing through Web Audio changes behaviour when the context is not running. Fall back to plain element playback (no graph) when `AudioContext` is unavailable or construction throws (wrap in try/catch), and never let a graph error stop playback or the sync loop.
- Position convention mismatch (continuous walk `x,y` versus integer rest tile) causes a volume jump at settle. Verify against `mine.x` in walk.ts and add a unit test of the helper.
- `followOwn` currently returns early when `isPanning()` or no scroll element. Place the listener call before that early return, or the gain freezes while panning.
- `presenceView` is rebuilt every render, so a non-memoised `onListenerTile` closure is fine, but anything that captures it in an effect will re-run it. Read it through a ref.
- The jukebox rect is null until `art.jukebox` is passed and the draw list is built (RoomMap uses `jukebox` only when `presenceView.jukebox` is set). Make sure the same footprint feeds both the map and the audio.
- Lounge regression: a lounge viewer who is not checked in does not hear the lounge at all (`hearLounge`), but a checked-in lounge listener with no moved character would get 0.3 if `spatial` is not respected. Cover with a test.
- Several jukebox fixtures: spec says at most one per room (validate/layout.ts:170), so taking the first is fine.
- Size: about 200 lines each of production and test code, as the plan estimated, but adding the shared `AudioContext` management, throttle and fallback pushes it toward the top of S/M.

### Open questions
1. `x, y` convention from `WalkLayer`'s `onOwnFrame`: tile top-left or centre, and is it fractional? The implementer must read `walk.ts` (`mine.x`) and `WalkLayer.tsx` around line 22 to decide the rest-tile conversion.
2. Should the 30% no-character gain apply when the jukebox is playing but the room has no jukebox footprint? Suggested: 0.3.
3. Where does the hook get the jukebox rect: `list.jukebox` from the RoomMap draw list (needs a callback up to CheckinPage) or recomputed from `mapView.layout` in CheckinPage with `catalogSpecs`? Recommend one derivation, shared in lib, to avoid two footprint rules.
4. Should `onFirstGesture` stay armed until the context is `running` (not just until `navigator.userActivation.hasBeenActive`)? Recommended yes.
5. Fallback when Web Audio is unavailable: set `audio.volume` where possible, or leave full volume? Suggested: set volume (works on desktop) and accept full volume on iOS.
6. Add an explicit AC or test line for "lounge stays at full volume with no falloff" (SIM-161 behaviour, PRE-15), since the ticket text does not mention it.

### Files to touch (paths)
- d:\project\simap-game-ui\src\lib\music\falloff.ts (new) and falloff.test.ts (new)
- d:\project\simap-game-ui\src\lib\music\throttle.ts (new, optional) and its test
- d:\project\simap-game-ui\src\ui\music\player.ts and player.test.ts
- d:\project\simap-game-ui\src\ui\music\useMusicListening.ts and useMusicListening.test.ts
- d:\project\simap-game-ui\src\ui\roomlayout\RoomMap.tsx (`MoveInputProps`, `followOwn`, settle and mount effect)
- d:\project\simap-game-ui\src\ui\checkin\CheckinPage.tsx (line 349 hook call, `presenceView.move`, listener ref, jukebox rect)
- Read only: d:\project\simap-game-ui\src\lib\sprites\placement.ts (762-765, 914), item-spec.ts (239, 247), move.ts, walk.ts, WalkLayer.tsx (173-174), src\lib\music\sync.ts, docs\spec-v1.md (1788-1793, 1803-1804)
