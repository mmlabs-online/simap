Status: READY

# Plan — SIM-165: Listening: distance falloff from the jukebox (Web Audio gain)

## Scope summary
Slice 2 of SIM-158 (SIM-158 plan.md:270-276, AC 3 of SIM-158, already approved by Ming).

- `docs/spec-v1.md:1788-1793` PRE-14 *Who hears* (OQ-161):
  > The volume falls off with the distance in tiles from the listener's character to the nearest tile of the jukebox:
  > the character's PRE-09 position, else their checked-in seat spot when checked in to this room. Full volume within 2
  > tiles, falling linearly to silent at 12 tiles; walls and furniture do not damp it. A viewer with no character in the
  > room (not checked in here, browse mode, the D86 super-admin) hears it at a fixed 30%. While a character walks, the
  > volume follows smoothly (no steps or clicks).
- `docs/spec-v1.md:1803-1804` PRE-15 *One source per room*:
  > in a lounge the room's jukebox, if placed, is silent and its controls are hidden (its playlist is kept); the lounge
  > plays room-wide at one volume for every listener, with no distance falloff.
- `docs/spec-v1.md:1757-1759` PRE-13 *Listening*: "A hidden tab keeps playing"; `:1745-1746` sync target (two listeners
  within about 1 s; seek back on drift over about 0.5 s).
- `docs/spec-v1.md:2797-2799` OQ-161 (D174): "walls are ignored. Default kept: full volume within 2 tiles, linear to
  silent at 12; a viewer with no character in the room hears a fixed 30%".
- `docs/spec-v1.md:1768` PRE-14: the jukebox is "1 × 1 … resizable under the LAY-07 rules"; `:1770` at most one per
  room.
- Ticket goal: "full within 2 tiles, linear to silent at 12, 30% for a viewer with no character, smooth while walking
  and working on iOS".

Who hears a lounge at all (SIM-161, `playbackPlan(dto, hearLounge)`, `src/lib/music/sync.ts:25-34`) is unchanged. This
ticket only makes sure the gain for a lounge is a constant 1 (PRE-15), never the falloff or the 30%.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Walking from 2 to 12 tiles away fades the volume linearly to silent without steps. A viewer with no character hears 30% of a jukebox. The pure falloff function is unit-tested in `src/lib`. | `pnpm test`: `falloff.test.ts` › `falloffGain` (0, 2, 7, 12, 13, continuity, monotonic), `distanceToFootprint` (inside, four sides, diagonal, multi-tile, fractional), `listenGain` (null listener → 0.3). `player.test.ts` › "setGain is throttled to about 10 Hz and the last value always lands". `gain-route.test.ts` › "every gain change is a setTargetAtTime with tau 0.15". |
| 2 | The fade works on iOS Safari: it uses a gain node, not element volume. | `pnpm test`: `gain-route.test.ts` › "routes element → gain → destination once and never writes element volume while routed"; "resume() in the gesture builds the graph and resumes the shared context synchronously"; "a running shared context builds the graph for a new element without a gesture (room switch)". Code read: `unlock()` calls `resume()` before `play()`. The real device check is under Ming verification. |
| 3 | Beyond 12 tiles the track keeps playing silently, so sync holds when walking back. | `pnpm test`: `player.test.ts` › "gain 0 never pauses: the drift check still seeks while silent". Manual in `pnpm dev`: walk past 12 tiles, wait about 20 s, walk back; the track is at the same position as a second browser. |
| 4 | **(PRE-15)** A music lounge plays at full volume with no falloff for every listener: far from a placed jukebox, with no character (listener null), before the first position report, and with no jukebox rect. | `pnpm test`: `falloff.test.ts` › "a lounge is always 1: far, null listener, unknown listener, no rect". `useMusicListening.test.ts` › "gainFor: lounge source gives 1 for a viewer with no character". Manual: in a lounge room, walk to the far corner; the volume does not change. |
| 5 | The gain follows the listener's character: per walk frame, and at rest (mount, settle, instant adoption, layout revalidate) from the rest tile or the seat spot. A viewer who cannot steer is the no-character case. | `pnpm test`: `falloff.test.ts` › `listenerRestTile` (stand, sit, seat → spot, motion null → spot, no spot → null) and `listenerOf` (not steering → null; steering with no report for this room → "unknown"; report for another room → "unknown"). Code read: `followOwn` calls `onListenerTile` before the `isPanning()` early return; the rest effect is keyed on `ownMotion`, `grid`, `ownSeatId`. Manual: pan the map while walking; the volume keeps changing. |

## Ming verification after merge
- iOS Safari (real iPhone): turn listening on, walk toward and away from the jukebox. The volume fades smoothly and is
  silent past 12 tiles (AC 2). Then switch to another room with a jukebox and back without tapping: the falloff still
  works (shared context). Then lock the phone for about 10 s and unlock it: note whether audio comes back without a
  tap (a known iOS "interrupted" case; see Assumptions A9).
- Desktop Chrome and Firefox: the same walk, with no audible steps or clicks.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/falloff.ts` (new) | Constants `FULL_RADIUS = 2`, `SILENT_RADIUS = 12`, `NO_CHARACTER_GAIN = 0.3`. `type FootRect = { x; y; w; d }` (tiles). `jukeboxRect(fixtures, specs)`, `distanceToFootprint(p, rect)`, `falloffGain(d)`, `type Listener = Tile \| null \| "unknown"`, `listenGain({ spatial, rect, listener })`, `listenerRestTile(motion, spots, ownSeatId)`, `listenerOf({ steer, roomId, report })`. | AC 1, 4, 5: all policy in pure lib code (CLAUDE.md R1; planner rule 6). | No |
| `src/lib/music/falloff.test.ts` (new) | Unit tests listed below. | AC 1, 4, 5; R5. | No |
| `src/ui/music/gain-route.ts` (new) | `sharedAudioContext()` (module-level, lazy, try/catch, `AudioContext ?? webkitAudioContext`). `createGainRoute(el, getContext)` returning `{ setGain(g), resume(), ensureRunning(), detach() }`: builds `createMediaElementSource(el) → createGain() → destination` once per element, uses `setTargetAtTime(g, ctx.currentTime, 0.15)`, falls back to `el.volume` when there is no graph. | AC 2: the Web Audio code in an injectable unit, so it is testable without a browser. | No |
| `src/ui/music/gain-route.test.ts` (new) | Tests with a fake context and fake nodes. | AC 2; R5. | No |
| `src/ui/music/player.ts` | `AudioPort` gets optional `setGain?(g)`, `resume?()`, `detach?()`. `htmlAudioPort()` wires them to `createGainRoute(a, sharedAudioContext)`, and its `play` calls `route.ensureRunning()` first. Player: `GAIN_INTERVAL_MS = 100`, `setGain(g)` (clamp, NaN guard, leading and trailing throttle, dead band 0.005), the stored gain is applied in `element()` on creation, `unlock()` calls `resume()` first, `dispose()` cancels the gain timer and calls `detach()`. | AC 1 (throttle), AC 2 (resume in gesture), AC 3 (gain never touches `apply()`). | No |
| `src/ui/music/player.test.ts` | Extend the fake `audio` in `setup()` (lines 20-41) with `setGain`, `resume`, `detach` spies, and add the tests below. The existing tests stay unchanged. | AC 1, 2, 3; R5. | No |
| `src/ui/music/useMusicListening.ts` | New 6th parameter `jukebox: FootRect \| null`. A report ref `{ roomId, tile }`, a stable `onListenerTile(tile \| null)` that stores the tile and pushes the gain, and an effect on `[player, steer(hearLounge), jukebox, source, roomId]` that pushes `gainFor(...)`. Export a pure `gainFor({ source, steer, roomId, report, rect })`. Return `onListenerTile` alongside `view`, `status` and `toggle`. | AC 1, 4, 5: the gain wiring. | No |
| `src/ui/music/useMusicListening.test.ts` | Tests of `gainFor`. | AC 4, 5; R5. | No |
| `src/ui/roomlayout/RoomMap.tsx` | `MoveInputProps` (lines 89-103) gets `onListenerTile?: (tile: Tile \| null) => void`. `followOwn` (lines 503-511) calls it first, before the `isPanning()` return. A new `useLayoutEffect` after `ownMotion` (line 218) reports `listenerRestTile(...)` when `ownMotion?.walk` is null, keyed on `[ownMotion, grid, move?.ownSeatId]`, reading the callback through a ref. | AC 5. | No |
| `src/ui/checkin/CheckinPage.tsx` | `useMemo` jukebox rect from `mapView` only when `map.roomId === roomId` (pattern at line 257), using `jukeboxRect(mapView.layout.fixtures, catalogSpecs(mapView.items ?? [], registrySpecs))`. Pass it as the 6th argument at line 349. Add `onListenerTile: listening.onListenerTile` to `presenceView.move` (lines 459-467). | AC 1, 5: the inputs reach the hook. | No |

None of these files match a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None. No endpoint change. No CSP change: the existing `media-src 'self' blob:` covers the blob element, and a same-origin
blob URL is not CORS-muted by `createMediaElementSource` (consult-frontend-developer.md, "Footprint sources" /
Web Audio).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/falloff.test.ts` › `falloffGain`: d = 0, 2, 7, 12, 13 → 1, 1, 0.5, 0, 0 | AC 1 |
| › `falloffGain`: continuous at 2 and 12 (2 + 1e-9 and 12 − 1e-9), non-increasing over a 0..15 sweep in 0.25 steps, NaN → 0, negative → 1, result always in [0, 1] | AC 1 (no steps) |
| › `distanceToFootprint`: on the 1×1 tile → 0; inside a 3×2 rect → 0; one tile left, right, above, below a 1×1 at (10,10) → 1 on each of the four sides (off-by-one guard); diagonal neighbour → √2; (6,6) to rect (10,10,2,1) → hypot(4,4); fractional walk point (8.5, 10) to (10,10,1,1) → 1.5 | AC 1 |
| › `listenGain` jukebox: null listener → 0.3 (also with rect null); "unknown" → 0; rect null with a tile → 0; a tile 7 tiles away → 0.5 | AC 1, A3, A4 |
| › "a lounge is always 1: far, null listener, unknown listener, no rect" (`spatial: false`) | AC 4 (PRE-15) |
| › `jukeboxRect`: none → null; a 1×1 jukebox; a catalog-resized 2×3 jukebox at rotation 90 → w 3, d 2; two jukeboxes → the first; unknown spec → null | AC 1, A5 |
| › `listenerRestTile`: stand → tile; sit → tile; seat → `spots[seatId]`; motion null → `spots[ownSeatId]`; no spot → null | AC 5 |
| › `listenerOf`: not steering → null; steering, no report → "unknown"; report for another room → "unknown"; report for this room → its tile (or null) | AC 5, A3 |
| `src/ui/music/gain-route.test.ts` › "routes element → gain → destination once and never writes element volume while routed" (`createMediaElementSource` called once across many `setGain`, `resume`, `ensureRunning`) | AC 2 |
| › "every gain change is a setTargetAtTime with tau 0.15 at ctx.currentTime; the first value is set as gain.value before routing" | AC 1, 2 |
| › "resume() in the gesture builds the graph and resumes the shared context synchronously; a rejected resume is swallowed" | AC 2 |
| › "without a running context and before any resume(), setGain writes el.volume (fallback) and builds no graph" | A7 |
| › "a running shared context builds the graph for a new element without a gesture (room switch)" | AC 2, A7 |
| › "createMediaElementSource throwing, or no context, falls back to el.volume and never throws" | A8 |
| › "detach() disconnects the gain node and never closes the shared context" | lifecycle |
| `src/ui/music/player.test.ts` › "setGain before the element exists is applied when the element is created" | AC 1 |
| › "setGain is throttled to about 10 Hz and the last value always lands" (60 calls over 1 s → at most 11 port calls, the last equal to the last input; dead band skips a change under 0.005) | AC 1 |
| › "unlock() calls resume() before play()" (order via `log`) | AC 2 |
| › "gain 0 never pauses: the drift check still seeks while silent" (`setGain(0)`, play, advance past `DRIFT_CHECK_MS` with drift > 500 ms → `currentTime` set, no `pause` in `log`) | AC 3 |
| › "dispose() cancels a pending trailing gain and calls detach()" | lifecycle |
| `src/ui/music/useMusicListening.test.ts` › "gainFor: lounge source gives 1 for a viewer with no character" (and far, and unknown) | AC 4 |
| › "gainFor: jukebox, not steering → 0.3; steering before a report → 0; report 7 tiles away → 0.5; report for another room → 0" | AC 1, 5 |

## Approach
1. **`src/lib/music/falloff.ts`** (lib → lib only: `@/lib/sprites/item-spec`, `@/lib/sprites/jukebox`,
   `@/lib/sprites/move` types, `@/lib/sprites/walk-path` `Tile`/`WalkGrid` types; R1).
   - `jukeboxRect(fixtures, specs)`: the first fixture with `sprite === JUKEBOX_KEY`
     (`src/lib/sprites/jukebox.ts:2`). Size it with `footprintAtSpec(f.sprite, f.rotation, specs)`
     (`item-spec.ts:247-255`). Return `{ x, y, w, d }`, or null. This is the same rule `walk-path.ts:70-75` uses for
     blocking.
   - `distanceToFootprint(p, r)`: clamp `p` into `[r.x, r.x + r.w − 1] × [r.y, r.y + r.d − 1]`, then `Math.hypot`.
     These are tile-index coordinates (A1).
   - `falloffGain(d)`: NaN → 0; `d <= 2` → 1; `d >= 12` → 0; else `(12 − d) / 10`, clamped to [0, 1].
   - `listenGain({ spatial, rect, listener })`, in this order:
     - `!spatial` → 1;
     - `listener === null` → 0.3;
     - `listener === "unknown"` → 0;
     - `rect === null` → 0;
     - else `falloffGain(distanceToFootprint(listener, rect))`.
   - `listenerRestTile(motion, spots, ownSeatId)`: for rest `stand` or `sit`, the rest tile. For rest `seat` or a null
     motion, `spots[motion?.seatId ?? ownSeatId]` as `{x, y}`, else null. This mirrors `motionFrame`
     (`move.ts:285-296`) and the seat-spot pattern at `RoomMap.tsx:290-293`.
   - `listenerOf({ steer, roomId, report })`:
     - `!steer` → null;
     - `report?.roomId === roomId` → `report.tile`;
     - else "unknown".
2. **`src/ui/music/gain-route.ts`**.
   - Shared context: a module-level `let ctx` and `sharedAudioContext(create: boolean)`. It is never created at
     module load. It is never closed.
   - `createGainRoute(el, getContext)` keeps `gain` (default 1) and `route: { source, node } | null`.
     - `build(c)`:
       1. `node = c.createGain()` and `node.gain.value = gain`;
       2. `c.createMediaElementSource(el).connect(node)` and `node.connect(c.destination)`;
       3. `el.volume = 1`.
       Wrap it in try/catch. A failure leaves `route` null and uses the fallback.
     - `resume()` (in the gesture):
       1. `c = getContext(true)`;
       2. `void c.resume().catch(() => {})`, synchronously;
       3. `build(c)` when there is no route.
     - `ensureRunning()`:
       - if a route exists and its state is not `"running"`, `void c.resume().catch(() => {})`, best effort;
       - else, when there is no route and `getContext(false)?.state === "running"`, `build`.
     - `setGain(g)`: store it, then call `ensureRunning()`. With a route, call
       `node.gain.setTargetAtTime(g, c.currentTime, 0.15)`; else set `el.volume = g`.
     - `detach()`: `node.disconnect()` in try/catch, then drop the refs.
3. **`player.ts`**.
   - `htmlAudioPort()` creates the route over its `Audio` and exposes `setGain`, `resume` and `detach`. `play: () => {
     route.ensureRunning(); return a.play(); }`.
   - Player state: `let gain = 1`, `let sentGain = NaN`, `let lastGainAt = -Infinity`,
     `let gainTimer: ReturnType<typeof setTimeout> | null`.
   - `setGain(g)` sanitises `g` (NaN → 0, clamp). If `|g − sentGain| < 0.005`, it clears the pending timer and returns.
     If `p.now() − lastGainAt >= 100`, it sends now. Else it sets one trailing `setTimeout` for the rest of the interval,
     which sends the latest `gain`.
   - "Send" means `audio?.setGain?.(gain)`, then update `sentGain` and `lastGainAt`.
   - `element()` calls `a.setGain?.(gain)` right after `p.createAudio()`.
   - `unlock()`: after the `disposed` check, `if (listening) element().resume?.()` comes first. It is followed by the
     existing `loaded === null` load/play block, then `apply()`.
   - `dispose()` clears `gainTimer` and calls `audio?.detach?.()` before `audio = null`.
   - `apply()`, `release()` and `play()` keep their logic. Gain 0 never pauses (AC 3).
4. **`useMusicListening.ts`**.
   - Export pure `gainFor({ source, steer, roomId, report, rect })`, which is
     `listenGain({ spatial: source === "jukebox", rect, listener: listenerOf({ steer, roomId, report }) })`.
   - The hook keeps `reportRef = useRef<{ roomId; tile } | null>(null)`. `latest` also holds `roomId`, `steer`,
     `jukebox` and `source`.
   - `onListenerTile` is stable (`useCallback([])`). It sets `reportRef.current = { roomId: latest.current.roomId,
     tile }`, then calls `latest.current.player?.setGain(gainFor(...latest))`.
   - Add one `useEffect` on `[player, hearLounge, jukebox, music?.state.source, roomId]` that pushes `gainFor(...)`.
     Child layout effects in RoomMap run before this effect, so the report is never overwritten. There is no reset
     effect: `listenerOf` ignores a report for another room or while not steering.
5. **`RoomMap.tsx`**.
   - Add the prop and its doc comment at lines 89-103.
   - Add `const listenerCb = useRef(move?.onListenerTile); listenerCb.current = move?.onListenerTile;`.
   - Add `useLayoutEffect(() => { if (!move || !grid || ownMotion?.walk) return;
     listenerCb.current?.(listenerRestTile(ownMotion, grid.spots, move.ownSeatId)); }, [ownMotion, grid,
     move?.ownSeatId])`. This one effect covers mount, settle, instant adoption, revalidate, paint failure and
     reduced motion (consult-software-architect.md, finding 5).
   - In `followOwn`, the first line is `move?.onListenerTile?.({ x, y })`.
6. **`CheckinPage.tsx`**. Import `jukeboxRect` (`@/lib/music/falloff`) and `catalogSpecs, registrySpecs`
   (`@/lib/sprites/item-spec`); ui → lib is allowed (R1). Add the memo, the 6th argument and the `move` field as listed.
7. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Use fnm
   activation in PowerShell.

Rules:
- R1 is met: lib is pure, and ui only imports lib.
- R3: no env and no secrets.
- R4: only the files above.
- R5: tests are listed.
- R2, R6 and R7 are not touched (no schema, no server, no route).
- D36: no new UI copy.

## Specialist input used
- **Adopted from the software architect:**
  - Tile-index clamp `[x, x+w−1]` for distance (finding 6). This avoids the off-by-one of a continuous rectangle.
  - The footprint comes from fixtures plus `catalogSpecs`, not the pixel draw list (finding 1). The draw-list box exists
    only when `art.jukebox` is set, and LAY-07 resizing must count.
  - `listenGain` takes `spatial` and `rect` (finding 7).
  - One `useLayoutEffect` keyed on `ownMotion` for every rest change (finding 5 / recommendation 2).
  - The null listener comes from `steer`, not from RoomMap (finding 4).
  - Gain 0 before the first report (open question 2).
  - Rect null → 0 (recommendation 1).
  - One shared, never-closed AudioContext.
  - Gain 0 never pauses.
- **Adopted from the frontend developer:**
  - Call the listener callback before the `isPanning()` early return.
  - A trailing-edge throttle with a dead band, so the last value always lands.
  - Set `gain.value` before routing so nothing starts at 1.
  - Smooth with `setTargetAtTime`, never repeated ramps.
  - A `createMediaElementSource` once per element.
  - The `el.volume` fallback.
  - A lounge test with no character.
  - `resume()` synchronously in `unlock()` before `play()`.
- **Rejected or changed:**
  - Frontend "rect null → 0.3" was rejected. The 30% rule is for a viewer with no character. A known position with no
    jukebox means the jukebox was just removed, and the server stop follows (`reconcile`, consult-software-architect.md
    finding 2). Note that a null listener still gets 0.3 even when the rect is null.
  - Frontend "derive from `list.jukebox / TILE`" was rejected for the architect's reason above.
  - Frontend "separate `GainPort` on `PlayerPorts`" was changed: the gain methods are optional on `AudioPort`, so the
    source node is tied to its element by construction, and the Web Audio logic is unit-tested in `gain-route.ts`.
  - Both consultants proposed "report `needs-gesture` when the context is not running after `play()`". It is not
    needed with the build rule in A7: an element is routed only through a context resumed in a gesture or already
    running, so auto-unlock (`hasBeenActive`) plays unrouted at `el.volume` instead of silently. Recorded as a
    possible follow-up (A9).
  - Both proposed keeping `onFirstGesture` armed until the context runs. This was rejected for the same reason (A7).
  - The frontend's separate `src/lib/music/throttle.ts` was not adopted: the throttle lives in the player, which
    already has fake-timer tests.

## Assumptions
- **A1 Distance metric (default chosen).**
  - Euclidean distance in tile-index space, to the nearest tile of the footprint: clamp into `[x, x+w−1] × [y, y+d−1]`.
  - Walk frames and rest tiles use the same top-left tile-index convention (`WalkLayer.tsx:22-23`,
    `move.ts:285-296`), so there is no jump at settle.
  - The spec says "distance in tiles … to the nearest tile" and "walls … do not damp it" (D174). Euclidean is the
    natural reading. If Ming wants grid steps (Chebyshev), only `distanceToFootprint` changes.
- **A2 PRE-15 lounge.**
  - `listenGain` returns 1 whenever the source is not `"jukebox"`, whatever the listener or rect.
  - Whether a lounge is heard at all stays with `playbackPlan` (SIM-161).
  - The ticket's `listenGain({ listener })` signature is widened to `{ spatial, rect, listener }` for this.
- **A3 Before the first position report (default chosen).**
  - A viewer who can steer gets gain 0 until RoomMap reports, then glides up with tau 0.15.
  - This avoids a 30% blip for a character standing far away.
  - The report comes in RoomMap's first layout effect once the map renders, before the audio download normally
    finishes.
  - If the map never renders (layout error), the steering viewer stays silent. That is acceptable, because the map
    error is shown.
- **A4 No jukebox rect (default chosen).**
  - For a known listener (tile), no rect gives 0: the jukebox was removed or the map is not loaded for this room, and
    the server stops a jukebox source with no fixture.
  - A null listener (no character) gets 0.3 regardless of the rect, because the spec's fixed 30% does not depend on
    the position.
- **A5 Footprint derivation (default chosen).**
  - The rect is derived in lib (`jukeboxRect`) from `mapView.layout.fixtures` and
    `catalogSpecs(mapView.items ?? [], registrySpecs)`, the same lookup RoomMap builds at line 206.
  - It is used only when `map.roomId === roomId`.
  - It is not derived from the pixel draw list.
- **A6 Steering with no position.** The viewer is steering, but there is no own motion and no seat spot. RoomMap
  reports `null`, which gives 0.3, the same as a viewer with no character (consult-software-architect.md, open
  question 3).
- **A7 When the Web Audio graph is built.**
  - Only inside `resume()` (called synchronously from `unlock()` in a click or key), or when the shared context
    already exists and is `running`. The second case covers a room switch, where the player and element are new but
    the gesture is in the past.
  - Otherwise the element plays unrouted and the gain goes to `el.volume`. That works on desktop. On iOS it is
    ignored, and iOS then plays at full volume until the next tap.
  - This avoids the "suspended context makes a playing track silent" failure both consultants flagged.
- **A8 Fallback.** If there is no `AudioContext`/`webkitAudioContext`, or `createMediaElementSource` throws, the player
  falls back to `el.volume` (consult open question 5). A graph error never stops playback or the sync loop.
- **A9 iOS interruption.**
  - After a lock screen or a call, Safari may leave the shared context `interrupted`.
  - `ensureRunning()` tries `resume()` on the next `setGain` or `play`, best effort.
  - A `statechange` handler and a `needs-gesture` status for this case are out of scope (follow-up candidate if
    Ming's device check shows silence).
- **A10 Signature deviation.** The ticket names `onListenerTile(x, y)`. The plan uses `onListenerTile(tile: Tile |
  null)` so RoomMap can report "steering but no spot" (A6). This means one small object per walk frame, which is
  negligible next to WalkLayer's own per-frame frames.
- **A11 Size.** About 290 production lines (falloff about 90, gain-route about 90, player +45, hook +40, RoomMap +20,
  CheckinPage +12) and about 300 test lines. It fits one cycle; the tests are mostly table cases.
- **Hotspots:** no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on `work/backlog.md` (only SIM-165, at line 329).
  No rebase is expected.
- **Environment:** Node and pnpm need fnm activation in PowerShell (memory note `simap-local-env.md`). There is no
  Python.

## Blocking questions
None.

## Split proposal
None. This is already slice 2 of SIM-158.
