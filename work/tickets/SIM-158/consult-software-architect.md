# SIM-158 consult: software architect (read-only)

I read the ticket, spec PRE-13/PRE-14/PRE-15 (lines 1692-1826), `src/lib/music/{types,playback}.ts`, `GET /api/rooms/[id]/music`, the audio route, `useRoomEvents.ts`, `usePositions.ts`, `CheckinPage.tsx`, `RoomMap.tsx`, `JukeboxOverlay.tsx`, `src/lib/security/headers.ts` and the risk tiers.

## Findings

1. **The CSP will block playback (the main blocker).** `src/lib/security/headers.ts` `buildCsp` has no `media-src`, so `default-src 'self'` applies, and `blob:` URLs are not covered by `'self'`. Spec PRE-13 *Storage and serving* requires the client to "play it from a local object URL", so `<audio src="blob:…">` will be refused in every browser. The fix is to add `media-src 'self' blob:`. That means changes to `headers.ts` and `headers.test.ts`, and maybe a check in `scripts/check-headers.mjs`. The CSP is applied by `src/proxy.ts`, which is a High path. `headers.ts` does not match any High glob, but it is the security policy. The ticket lists no such file and says Gate `none`.
   - One alternative avoids the CSP change: `fetch` then `decodeAudioData` into an `AudioBufferSourceNode`. It costs about 230 MB of PCM for a 10-minute stereo 48 kHz track, so I rule it out.
2. **The data path already exists on the server.**
   - `MusicStateDto` carries `status`, `track`, `startedAtMs`, `pausedOffsetMs`, `serverTimeMs` and `playlist` (with durations).
   - `reconcile()` says outright that "a plain track end is computed by every client and never signals". So the client has to re-read at track end. If it doesn't, it falls silent or loops the old track.
   - `useRoomEvents` already routes `music` to an optional `onMusic`. `CheckinPage` wires neither `onMusic` nor a music refetch in `onReady` (lines 172-189, 225-232). There is no music fallback poll yet.
3. **`jukebox.playing` is still hard-coded `false`** (`CheckinPage.tsx:428`, with the comment "SIM-157 supplies `playing`"). SIM-157 is merged and did not wire it. The music state that SIM-158 introduces is the natural source for it.
4. **The live position of the own character exists only inside RoomMap.** `WalkLayer` calls `onOwnFrame(x, y)` once per frame, in tile units, while the own walk is running. RoomMap uses it only for the camera (`followOwn`). The rest position is the own PRE-09 entry, else the seat spot. Without the per-frame feed, the volume can only change at the walk destination. That would be a step and fail AC 3.
5. **The jukebox position** is the layout item with `key === JUKEBOX_KEY` (`x, y, w, d` in tiles). The draw list exposes it only in pixels (`list.jukebox`, via `placement.ts:764`). Falloff should read tiles from `mapView.layout`, not RoomMap internals.
6. **Map corner layout.** In `zoomPlacement="corner"` mode RoomMap already wraps the scroll region in a `relative` box with the ZoomStepper at `bottom-3 left-3` (lines 672-678). That box is the place for a top-right slot. The scroll region is `overflow-auto`, so a vertical scrollbar can sit under a `right-*` overlay.
7. **The audio route** sends `Accept-Ranges: none`, ETag and `private, no-cache`. It gives Admins hidden tracks and returns 404 for hidden tracks to everyone else. A whole-file fetch (OQ-152) is the only option.
8. **High paths.** None of the planned ticket files (`src/ui/music/*`, `src/lib/music/{sync,falloff}.ts`, check-in view, RoomMap) is a High path. Finding 1 is the only change touching security headers.

## Recommendations

**Module boundaries (R1, AC 2 and AC 3)**

- **`src/lib/music/sync.ts`** (pure, unit-tested; AC 2):
  - `anchorFrom({ serverTimeMs, startedAtMs, sentAtPerf, receivedAtPerf })` returns `zeroAtPerf`, the `performance.now()` value at which offset 0 played. Use `serverNowAtReceive ≈ serverTimeMs + rtt/2`, with the RTT clamped (for example to 2 s).
  - `expectedOffsetMs(anchor, nowPerf)`.
  - `syncAction(expected, actual, durationMs)` returns `none`, `seek` (when |drift| > 500 ms) or `ended` (when expected ≥ duration, which means re-read rather than seek past the end).
  - Use `performance.now()`, never `Date.now()`, after the read. Wall-clock jumps (NTP, sleep) then never cause drift.
  - Only the difference `serverTimeMs - startedAtMs` crosses clocks, so skew cancels and needs no separate offset table.
- **`src/lib/music/falloff.ts`** (pure, unit-tested; AC 3):
  - `distanceToFootprint(point, rect)`: Euclidean distance to the nearest point of the jukebox rectangle (clamp the point into the rect). This is continuous for fractional walk positions.
  - `falloffGain(d)`: 1 when d ≤ 2, `(12 - d) / 10` between, 0 when d ≥ 12.
  - `listenGain({ source, listener: point | null })`: `null` listener gives 0.3. Keep this as the single "who hears / how loud" policy. SIM-161 then adds a `lounge` branch (1.0 if checked in here, else 0) without touching the player.
  - Reuse `advance()` from `src/lib/music/playback.ts` with the DTO playlist to predict the next track for prefetch.
- **`src/ui/music/player.ts`**: a framework-free controller, `createMusicPlayer(deps)`, in the style of `createPositionsSync`. Its ports are injected (`fetchBlob`, `createAudio`, `createContext`, `now`, `setTimer`) so Vitest can drive it; jsdom has no `AudioContext` and no working `play()`. It owns the lifetimes of the one audio element, the AudioContext, the object URLs and the AbortController. Its methods are `setState(dto, anchor)`, `setListening(on)`, `setGain(g)`, `unlock()` and `dispose()`.
- **`src/ui/music/useRoomMusic.ts`** (a separate hook): one music-state source that coalesces reads (one in flight, one queued), drops answers for an old room, and runs the fallback poll while the stream is down and the tab is visible (as `usePositions.setLive`).
  - Wire it into `refetch.current` and `onReady` in `CheckinPage`.
  - SIM-158's player, the now-playing line, `jukebox.playing` and SIM-159's panel all consume it. SIM-159 must not add a second read.
- **`src/ui/music/MuteButton.tsx`** and **`NowPlaying.tsx`** are presentational, with copy in `src/ui/copy/music.ts`.
  - Store the listening flag through `useSyncExternalStore`, with server snapshot `false` so prerender does not cause a hydration mismatch.
  - Use one global key (for example `simap.music.listening`), not per org or room.
  - Optionally listen to `storage` events so all tabs follow one toggle.
- **Add a top-right slot prop to RoomMap** (for example `cornerTopRight?: ReactNode`) inside the existing corner wrapper. Keep it inset past the scrollbar and away from the ZoomStepper and JukeboxOverlay (AC 1).

**Audio graph (AC 3, iOS)**

- Route the element through `MediaElementAudioSourceNode` → `GainNode` → destination, and set volume with `gain.setTargetAtTime(g, t, ~0.15)`.
  - `HTMLMediaElement.volume` is read-only on iOS Safari, so element volume cannot do falloff at 390 px.
  - Writing `.volume` directly also steps.
- Call `createMediaElementSource` once per element, so keep one element for the player's lifetime and swap `src`.
- At gain 0 (beyond 12 tiles), keep playing silently so sync holds.

**Own listener position (smooth walking)**

- Add an optional callback such as `onListenerTile?(x, y)` on `presenceView.move`.
  - RoomMap calls it from `followOwn`, once per frame.
  - It also calls it with the rest tile on settle and on mount: the own PRE-09 entry, else the seat spot.
- No React state per frame. CheckinPage forwards it into `player.setGain(listenGain(...))`, throttled to about 10 Hz; the gain ramp smooths what remains.
- `listener = null` when `!steer`, which covers not checked in here, browse mode and the D86 super-admin.

**Autoplay**

- Register one capture-phase `pointerdown` / `keydown` listener on `document`, removed after it first fires. It calls `player.unlock()` synchronously: `ctx.resume()` plus `audio.play()` on the shared element.
- Show "Click to listen" while listening is on and `!navigator.userActivation?.hasBeenActive && !unlocked`.

**Track blobs and memory**

- Keep a cache keyed by track id with at most 2 entries (current and next, at most 20 MB).
- Revoke the object URL on eviction and in `dispose()` (leaving the check-in view).
- Clear the cache when `apiFetch` identity changes (org switch). Track ids are global UUIDs, but the cache should not outlive the org token (R6 spirit).
- Abort in-flight 10 MB fetches on room switch, mute and unmount.
- Prefetch the predicted next track about 30 s before the end, and only while listening.
- When listening is off, fetch nothing (spec). The music state read still runs, because the now-playing line shows regardless.

**Track end and hidden tab**

- Use the element's `ended` event as the primary trigger: it fires in background tabs.
- Back it up with a timer at the anchored end time plus a small margin.
- If the re-read still names the same track with offset at or past its end, retry once at the server-computed end.
- A one-track playlist loops with the same id and a new `startedAtMs`: re-seek and reuse the blob.
- While hidden, make only the track-end re-read. The stream's `onReady` on show gives the re-read on show for free.

**Stop on room switch or unmount (AC 4)**

- Run the stop synchronously in the effect cleanup keyed on `roomId`: pause, clear `src`, abort fetches.
- Drop any read answer whose `roomId` ≠ the shown room.

**Hand-offs**

- Fill `jukebox.playing` from the music state if Ming agrees it is in SIM-158's scope (R4). Otherwise record it as a follow-up for SIM-159.
- Unknown `source` values must play nothing. `MusicStateDto.source` is literally `"jukebox"` today, and SIM-160 will widen it.

**Tests (R5)**

- Unit tests for `sync.ts` (skew both ways, RTT correction, paused, ended, drift threshold) and `falloff.ts` (2, 7, 12, inside footprint, diagonal, null listener).
- A `player.ts` controller test with fake ports: stop on room change, revoke on eviction, seek above 0.5 s only, gesture unlock.
- A `MuteButton` render test: `aria-pressed`, label text, 44 px class.

## Risks

- **CSP (Finding 1):** without `media-src 'self' blob:` nothing plays in production or dev. The change touches the security-header policy, so the orchestrator should raise it to Ming, consider a plan gate, and run the security-review trigger.
- **iOS Safari:** element volume is ignored, so the GainNode path is required. Safari can also suspend the AudioContext when a tab is backgrounded or the device locks; re-sync on the `visibilitychange` re-read.
- **Silent hidden tabs:** Chrome may throttle timers in a hidden tab whose output is silent (gain 0). The `ended` event mitigates this.
- **Whole-file download (OQ-152):** the first play of a 10 MB track on a slow link can take several seconds. The anchor model joins mid-track correctly, but listeners hear nothing until the download finishes. Prefetch hides this only for later tracks.
- **Seek loops:** if decode latency keeps drift near 0.5 s, the player can seek repeatedly. Add a cooldown (for example at most one seek per 3 s) or hysteresis.
- **Perceived loudness:** the linear-amplitude fade sounds steep near 12 tiles. It matches the spec ("linearly"), so keep it.
- **`CheckinPage.tsx` size:** the file is already about 600 lines. Put the music wiring in one `useCheckinMusic` hook, or it becomes a review hotspot.

## Open questions

1. Can SIM-158 add `media-src 'self' blob:` to `src/lib/security/headers.ts`? It is required by the spec's object-URL design, but it is a security-policy change and the ticket's Gate is `none`. This needs Ming's yes.
2. Distance metric: the spec says "distance in tiles to the nearest tile" and does not define it. I recommend Euclidean to the footprint rectangle. Chebyshev or Manhattan would give visibly different contours.
3. Does SIM-158 also fill `jukebox.playing` on the map (VIS-05 state), or does SIM-159 do it?
4. Where does the now-playing line go relative to the map (above, below, or in the side panel)? SIM-159 also shows now playing in the panel, so a ux consult is useful.
5. While a member is checked in here but their character is in another tab (GAME-035 own entry), should this tab use the adopted `ownRemote` position for falloff? I recommend yes, falling back to 30% only when there is no character.

Key files: `src/lib/security/headers.ts`, `src/ui/checkin/CheckinPage.tsx`, `src/ui/checkin/useRoomEvents.ts`, `src/ui/checkin/usePositions.ts`, `src/ui/roomlayout/RoomMap.tsx`, `src/ui/roomlayout/WalkLayer.tsx`, `src/lib/music/types.ts`, `src/lib/music/playback.ts`, `src/lib/sprites/placement.ts`, `src/app/api/music/tracks/[id]/audio/route.ts`.
