Status: READY

# Plan — SIM-158: Listening client: map mute button, opt-in, synced offset and distance falloff

> **Gate:** stays `none`. No file in this plan matches a High path in `.claude/loop.config.md` / `.github/risk-tiers.yml`.
> The CSP change goes in `src/lib/security/headers.ts`, which matches no High glob. `src/proxy.ts` (High, `src/proxy.*`)
> is **not** edited. Policy `high-paths+P1` and the ticket is P3, so no plan-approval gate is required. This is still a
> security-policy change, so Ming should confirm assumption A1 explicitly in the batch round (see "Ming to confirm"
> below). The orchestrator should also run `security-ai-generated-code-auditor` by hand at REVIEW, because no
> trigger path matches `src/lib/security/`.
>
> **Split:** the whole ticket is well over one implement/review cycle (about 750 production lines plus about 700 test
> lines). This plan covers **slice 1 only**: synced listening, the mute button, now playing, stop/hidden-tab behaviour
> and the CSP. **Distance falloff (AC 3) moves to SIM-158.1** (see `## Split proposal`).

## Scope summary
Spec `docs/spec-v1.md` PRE-13 (lines 1719-1765):
- *Storage and serving*: "The client fetches the file with the bearer and plays it from a local object URL: never a token in a URL, never a public Drive link."
- *Playback state*: "each viewer re-reads the room's music state once … Clients compute the offset themselves (server time minus `started_at`, corrected for clock skew by the server time in the read) and re-read when the current track ends. While the stream is down, the PRE-06 fallback poll also re-reads the music state."
- **Sync target**: "two listeners of one source hear the same position within about 1 s; a client that drifts more than about 0.5 s seeks back to the computed offset (method: plan choice). Fetching the next track early is a plan choice."
- *Listening*: "Audio is **off by default**. A **mute button in the top-right corner of the map** … drawn over the map frame on the check-in view and always shown there, turns listening on or off with one click: a speaker icon with a text label or tooltip, `aria-pressed`, never by colour alone (D98), a 44 px touch target at 390 px, and it never covers the map's own controls. The choice is one global mute **remembered per browser** (local storage; not a server setting, not per org or room). Browsers block autoplay: when listening is on but the page has had no user gesture yet, the mute button reads "Click to listen" and the first click or key on the page starts audio. Off: nothing is fetched or played."
- "Only the shown room's source plays. Switching rooms or leaving the check-in view stops it at once. A hidden tab keeps playing (the signal stream still pauses, PRE-06); while hidden the client makes only the track-end re-read, and it re-reads again when the tab shows."
- "When the shown room has a source with a current track, the view shows a "now playing" line (title, artist, playing or paused), screen-reader labelled and never by colour alone (D98). With `prefers-reduced-motion` nothing in it or on the map animates for music."
- "Every control is keyboard-operable and screen-reader labelled, and works at 390 px."

PRE-14 **Who hears** (line 1788) is the scope of SIM-158.1 (falloff). It is quoted there, not implemented here.

Decisions: D173 ("Audio is muted by default and the user opts in; one global mute is remembered per browser") and D174 ("a hidden tab keeps playing; a mute button sits in the top-right corner of the map").

## Acceptance criteria → verification
Slice 1 covers AC 1, 2, 4 and 5. AC 3 moves to SIM-158.1.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Audio is off on first visit. The top-right map button turns it on, and the choice survives a reload in the same browser. It never covers the map's own controls and is 44 px at 390 px. | `listen.test.ts` (missing key or throwing storage → off; write on/off round trip). `useMusicListening.test.tsx` ("first visit is off and fetches nothing"; "toggle on writes storage and unlocks"). `MuteButton.test.tsx` (min-h-11/min-w-11 class). `RoomMap.test.tsx` ("topRight renders in the corner wrapper, top-right, apart from the zoom stepper"). Manual in `pnpm dev`: toggle, reload, button still on (shows "Click to listen"); 390 px viewport: button is top-right, ZoomStepper bottom-left, nothing overlaps. |
| 2 | With listening on, two clients of the same room are within about 1 s of each other (offset computed from the server time, unit-tested). | `sync.test.ts` ("two clients with different clocks and RTTs land within 1 s"; RTT clamp; paused; ended). `player.test.ts` ("offset computed after the download finishes"; "seeks only when drift > 500 ms, with a 3 s cooldown"). Manual: two browsers on the same room within about 1 s by ear. |
| 4 | Switching rooms or leaving the check-in view stops audio at once; hiding the tab keeps it playing. | `player.test.ts` ("dispose pauses, clears src, aborts the fetch and revokes the URL"). `useMusicListening.test.tsx` ("room change disposes the player"; "unmount disposes"). `room-music-sync.test.ts` ("hidden tab: no fallback poll, track-end re-read still runs"; "visible again re-reads"). Grep: no `visibilitychange` → `pause` path in `src/ui/music/`. Manual: switch room → silence at once; navigate away → silence; hide tab across a track end → next track plays. |
| 5 | The button and now playing line are keyboard-operable, labelled, `aria-pressed`, never by colour alone. | `MuteButton.test.tsx` (native `<button>`, name "Music", `aria-pressed` false/true, icon name differs per state, "Click to listen" visible text; Enter and Space toggle). `NowPlaying.test.tsx` (`role="status"`, text "Now playing: Title – Artist (playing/paused)", renders nothing without a track; no animation classes). Manual: Tab to the button and press Space. |

The volume rule (AC 3) is out of slice 1. Slice 1 plays at full element volume (see A10).

## Ming verification after merge
- iOS Safari and desktop Safari: the first tap after a reload starts audio, with listening stored on.
- Two real devices on different networks (one mobile) stay within about 1 s.
- A 10 MB track on a slow mobile link: it starts late but in sync. The OQ-152 whole-file download is accepted.
- Production CSP: no `media-src` violation in the browser console on the check-in view.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/security/headers.ts` | Add `"media-src 'self' blob:"` after `img-src` (line 37) in `buildCsp`. | Without it, `default-src 'self'` blocks `<audio src="blob:…">`, so nothing plays (PRE-13 object URL). | No (headers.ts matches no High glob; `src/proxy.ts`, which is High, is untouched) |
| `src/lib/security/headers.test.ts` | Update the exact-policy test (lines 10-28). Add `it("media-src allows only 'self' and blob:")`. | R5. Keeps the policy pinned. | No (low: `*.test.ts`) |
| `src/lib/music/sync.ts` | New, pure: `playbackPlan`, `anchorFrom`, `expectedOffsetMs`, `syncAction`, `trackEndDelayMs`, constants. | AC 2: offset maths testable without a DOM. | No |
| `src/lib/music/sync.test.ts` | New. | AC 2, R5. | No |
| `src/lib/music/listen.ts` | New, pure: `MUSIC_LISTEN_KEY`, `readListening`, `writeListening`, `listenView`. Modelled on `src/lib/push/hint.ts`. | AC 1: per-browser opt-in. | No |
| `src/lib/music/listen.test.ts` | New. | AC 1, R5. | No |
| `src/ui/music/room-music-api.ts` | New: `createRoomMusicApi(apiFetch)` with `read(roomId)` (timed, validated) and `audio(trackId, signal)` (blob). | One client for the music state and the bearer audio fetch. Kept apart from `music-api.ts`, which SIM-163 edits. | No |
| `src/ui/music/room-music-api.test.ts` | New. | R5. | No |
| `src/ui/music/useRoomMusic.ts` | New: framework-free `createRoomMusicSync` plus the `useRoomMusic` hook (state + anchor of the shown room, coalesced reads, fallback poll, track-end and visible re-reads). | Single music-state source for the player, now playing, `jukebox.playing` and later SIM-159. | No |
| `src/ui/music/room-music-sync.test.ts` | New: tests `createRoomMusicSync` with fakes. | R5, AC 4. | No |
| `src/ui/music/player.ts` | New: framework-free `createMusicPlayer(ports)` around one audio element. | AC 2 and AC 4. Testable with fakes (jsdom has no working `play()`). | No |
| `src/ui/music/player.test.ts` | New. | R5. | No |
| `src/ui/music/useMusicListening.ts` | New hook: preference (useSyncExternalStore), gesture unlock, owns the player keyed by `[apiFetch, roomId]`. | AC 1 and AC 4 wiring. | No |
| `src/ui/music/useMusicListening.test.tsx` | New (testing-library `renderHook` with a fake player factory). | R5. | No |
| `src/ui/music/MuteButton.tsx` | New, presentational. | AC 1, AC 5. | No |
| `src/ui/music/MuteButton.test.tsx` | New. | R5. | No |
| `src/ui/music/NowPlaying.tsx` | New, presentational "now playing" line. | Ticket scope "Now playing line"; AC 5. | No |
| `src/ui/music/NowPlaying.test.tsx` | New. | R5. | No |
| `src/ui/copy/music.ts` | Add a `listen` block: `button: "Music"`, `clickToListen`, `titleOn`, `titleOff`, `nowPlaying(title, artist, status)`, `unavailable`. | D36. | No |
| `src/lib/icons.ts` | Add `"volume_off"`, `"volume_up"` (alphabetical, after `"upload"`). | Speaker vs crossed speaker icon, so the state is never shown by colour alone. | No |
| `src/ui/roomlayout/RoomMap.tsx` | New optional prop `topRight?: ReactNode` (Props, lines 133-187). Render the `relative` wrapper (lines 672-681) when `(onZoom && corner) \|\| topRight`, with the slot in `absolute top-3 right-5 z-10 flex flex-col items-end gap-1`. | Mute button over the map's top-right corner (AC 1). | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | Add slot tests. | R5. | No |
| `src/ui/roomlayout/RoomMapSection.tsx` | Pass `topRight` through (props near lines 31-66, render 106-121). | CheckinPage renders the map through RoomMapSection. | No |
| `src/ui/roomlayout/RoomMapSection.test.tsx` | Add "passes topRight to RoomMap" (as the `mapActions` test at line 190). | R5. | No |
| `src/ui/checkin/CheckinPage.tsx` | Add `music` to the `refetch` ref (172-177, 225-232), `onMusic` and `onReady` (178-189). Call `useRoomMusic` and `useMusicListening`. Set `jukebox.playing` (line 428) from the state. Pass `topRight={<MuteButton/><NowPlaying/>}` to `RoomMapSection` (574-618). | Wiring. Keep the addition to about 30 lines: no logic here. | No |

## Data model / migration
None. Playback state stays in server memory (PRE-13). No schema change.

## API contract
None. Slice 1 only reads the existing endpoints:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/:id/music` (existing, SIM-157) | bearer | `MusicStateDto`, `Cache-Control: no-store` | 200; 404 other org or gone; auth codes from the wrapper only | any member of the org |
| GET | `/api/music/tracks/:id/audio` (existing, SIM-162) | bearer | whole file, `audio/mpeg` or `audio/mp4`, ETag, `private, no-cache` | 200; 404 hidden (non-Admin) or other org | any member of the org |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/security/headers.test.ts › equals the agreed policy exactly (prod)` (updated with `media-src 'self' blob:`) | CSP |
| `headers.test.ts › media-src allows only 'self' and blob: (no data:, no https:, no *)` | CSP stays narrow |
| `src/lib/music/sync.test.ts › playbackPlan: stopped / no track → silent` | stop |
| `sync.test.ts › playbackPlan: source other than "jukebox" → silent` (DTO cast with `source: "lounge"`) | SIM-160 widening |
| `sync.test.ts › playbackPlan: paused → paused at pausedOffsetMs; playing → playing` | states |
| `sync.test.ts › anchorFrom: offset = serverTime + rtt/2 − startedAt at receive` | AC 2 |
| `sync.test.ts › anchorFrom: RTT clamped to [0, 2000]` (negative and 10 s RTTs) | AC 2 |
| `sync.test.ts › two clients with different perf origins and RTTs (40 ms, 900 ms) land within 1 s of the true offset` | AC 2 |
| `sync.test.ts › client wall clock is never read` (anchor uses only perf times + server fields; a ±1 h `Date.now` change has no effect) | AC 2 |
| `sync.test.ts › syncAction: |drift| ≤ 500 → none; > 500 → seek; cooldown 3 s → none; expected ≥ duration → ended` | sync target |
| `sync.test.ts › trackEndDelayMs: remaining + 250 ms margin, never negative` | track end |
| `src/lib/music/listen.test.ts › missing key → off; "1" → on; throwing getter → off` | AC 1 |
| `listen.test.ts › writeListening(true) sets "1"; false removes the key; a throwing setter is swallowed` | AC 1 |
| `listen.test.ts › listenView: off; on+no gesture → needs-gesture; on+unlocked → on` | AC 1 |
| `src/ui/music/room-music-api.test.ts › read: 200 valid → value with sentAt/receivedAt from the injected clock` | AC 2 |
| `room-music-api.test.ts › read: accepts an unknown source string (no validation failure)` | SIM-160 |
| `room-music-api.test.ts › read: bad body → internal; 404 → not_found; ApiAccessError → its code` | errors |
| `room-music-api.test.ts › audio: GET /api/music/tracks/<encoded id>/audio with the signal; 200 → blob; 404 → not_found; abort → cancelled` | bearer fetch |
| `src/ui/music/room-music-sync.test.ts › open(room) reads once; answer for an old room is dropped` | AC 4 |
| `room-music-sync.test.ts › refresh while loading coalesces into one more read` | load |
| `room-music-sync.test.ts › playing answer schedules a re-read at trackEndDelayMs; open(other) clears it` | track end |
| `room-music-sync.test.ts › stale answer (same track, still past the end) retries after 1 s, at most 3 times` | no tight loop |
| `room-music-sync.test.ts › hidden tab: no fallback poll, track-end re-read still runs` | AC 4 |
| `room-music-sync.test.ts › becoming visible re-reads once; setLive(false) polls every 30 s while visible` | PRE-06 fallback |
| `src/ui/music/player.test.ts › listening off: setState fetches nothing and plays nothing` | spec "Off: nothing is fetched" |
| `player.test.ts › playing: fetch → createObjectURL → currentTime = offset computed after the download → play()` | AC 2 |
| `player.test.ts › track changes during download: the stale blob is dropped and its URL never set` | stale load |
| `player.test.ts › track change revokes the old URL and aborts the old fetch` | leaks |
| `player.test.ts › same track: seek only when drift > 500 ms; second seek within 3 s skipped` | sync target |
| `player.test.ts › expected ≥ duration at ready time or 'ended' event → onTrackEnd()` | track end |
| `player.test.ts › one-track loop: same id with a new startedAt reuses the blob and seeks` | loop |
| `player.test.ts › paused status → pause() at the paused offset; stopped/silent → pause, clear src, revoke` | states |
| `player.test.ts › play() rejecting NotAllowedError → status needs-gesture; unlock() then plays` | autoplay |
| `player.test.ts › audio 404 / decode error → status unavailable, onStale() once, no throw` | errors |
| `player.test.ts › dispose pauses, clears src, aborts the fetch and revokes the URL` | AC 4 |
| `player.test.ts › periodic drift check every 5 s while playing; cleared on dispose` | sync target |
| `src/ui/music/useMusicListening.test.tsx › first visit is off and creates no fetch` | AC 1 |
| `useMusicListening.test.tsx › toggle on writes storage and calls player.unlock() synchronously; toggle off writes off and setListening(false)` | AC 1 |
| `useMusicListening.test.tsx › stored on + no gesture → needs-gesture; first document pointerdown/keydown unlocks once, listener removed` | spec "first click or key" |
| `useMusicListening.test.tsx › room change disposes the player and creates a new one; unmount disposes` | AC 4 |
| `src/ui/music/MuteButton.test.tsx › native button named "Music", aria-pressed false → true, icon volume_off vs volume_up` | AC 5 |
| `MuteButton.test.tsx › needs-gesture shows visible "Click to listen" and aria-pressed true` | AC 1 |
| `MuteButton.test.tsx › Enter and Space call onToggle; has min-h-11 min-w-11` | AC 1, AC 5 |
| `src/ui/music/NowPlaying.test.tsx › role=status text with title, artist and playing/paused; artist null omitted; nothing without a track; no animate-* class` | AC 5, reduced motion |
| `src/ui/roomlayout/RoomMap.test.tsx › topRight renders top-right in the corner wrapper beside the zoom stepper` | AC 1 |
| `RoomMap.test.tsx › topRight without onZoom still gets a relative wrapper; no topRight → markup unchanged` | no regression |
| `src/ui/roomlayout/RoomMapSection.test.tsx › passes topRight to RoomMap` | wiring |

## Approach
1. **CSP** (`headers.ts:37`): insert `"media-src 'self' blob:"` after `img-src`. Update the exact test. `scripts/check-headers.mjs` needs no change: it checks specific directives and builds from `buildCsp` in its test.
2. **`src/lib/music/sync.ts`** (pure, no DOM, R1 lib layer):
   - `playbackPlan(dto)` → `{kind:"silent"} | {kind:"paused", track, offsetMs} | {kind:"playing", track}`. It returns `silent` when `dto.source !== "jukebox"`, when `status === "stopped"`, or when `track === null`. The source check is written as a string comparison, so SIM-160's union widening compiles unchanged and stays silent.
   - `anchorFrom({ startedAtMs, serverTimeMs, sentAtPerf, receivedAtPerf })`: `rtt = clamp(received − sent, 0, 2000)`, `elapsed = serverTimeMs + rtt/2 − startedAtMs`, returns `{ zeroAtPerf: receivedAtPerf − elapsed }`. Only the server's own difference crosses clocks, so skew cancels. `Date.now()` is never used.
   - `expectedOffsetMs(anchor, nowPerf) = nowPerf − zeroAtPerf`.
   - `syncAction({ expectedMs, actualMs, durationMs, nowPerf, lastSeekPerf })` → `ended` when `expectedMs >= durationMs`. Otherwise `seek` when `|diff| > SEEK_THRESHOLD_MS (500)` and `nowPerf − lastSeekPerf ≥ SEEK_COOLDOWN_MS (3000)`. Otherwise `none`.
   - `trackEndDelayMs(anchor, durationMs, nowPerf) = max(0, durationMs − expected) + 250`.
3. **`src/lib/music/listen.ts`**: same shape as `hint.ts`. Key `simap.music-listening`. `"1"` means on; off removes the key. `listenView({ on, unlocked })` returns `off`, `needs-gesture` or `on`.
4. **`room-music-api.ts`**:
   - `read(roomId)` calls `apiCall` from `mapItems/map-items-api` (as `music-api.ts:25`) and records `now()` (injected, default `performance.now`) before and after. It validates `roomId`, `status`, `serverTimeMs` (number) and `track` (null or object with id/durationMs). `source` is any string.
   - `audio(trackId, signal)` uses `fetcher(path, { signal })` and `res.blob()`. Errors are handled as in `music-api.ts` `upload` (lines 42-57).
   - Both go through `apiFetch` only (R1, R7: GETs, so the 401/403 re-send is harmless).
5. **`useRoomMusic.ts`**: `createRoomMusicSync({ api, now, isVisible, onState })` copies the `createPositionsSync` shape (`src/ui/checkin/usePositions.ts:111-160`):
   - `open(roomId)`, `refresh()` (one read in flight plus an `again` flag), `setLive(live)` (30 s poll while down and visible), `visible()` (one re-read), `dispose()`.
   - After a playing answer it schedules one track-end re-read with `trackEndDelayMs`. If the answer is still the same track past its end, it retries at 1 s, at most 3 times.
   - The hook adds a `visibilitychange` listener that calls `visible()` only on becoming visible. It never pauses.
   - It returns `{ state, anchor, refresh }` for the shown room only.
6. **`player.ts`**: `createMusicPlayer({ fetchAudio, createAudio, urls, now, setTimer, clearTimer, onStatus, onTrackEnd, onStale })`.
   - One lazily created element. `setState(plan, anchor)`, `setListening(on)`, `unlock()`, `dispose()`.
   - Off: release everything and fetch nothing.
   - On with a new track: abort the previous fetch, revoke the previous URL, and fetch with a load token. On arrival, if the token is current: set `src`, compute the offset now (after the download, the main OQ-152 risk), set `currentTime`, then `play()`. A `NotAllowedError` gives `needs-gesture`; any other error gives `unavailable`.
   - Same track: `syncAction` drives the seek. A drift check runs every 5 s while playing. The `ended` event calls `onTrackEnd`.
   - `unlock()` is called synchronously inside the gesture handler. It calls `play()` on the element if `src` is set; otherwise `load()` plus `play().catch(noop)`, to unlock the element on Safari.
   - No `visibilitychange` handling (hidden tab keeps playing).
   - Element volume stays 1 in slice 1. SIM-158.1 adds `setGain`.
7. **`useMusicListening.ts`** takes `{ apiFetch, roomId, music }`:
   - The preference comes from `useSyncExternalStore` over `listen.ts`, with server snapshot `false` so prerender does not mismatch, and a tiny module emitter for in-tab writes.
   - `unlocked` starts at `navigator.userActivation?.hasBeenActive ?? false`.
   - While the preference is on and not unlocked: one capture-phase `pointerdown` + `keydown` listener on `document`, which calls `player.unlock()` and removes itself.
   - The player is created in an effect keyed `[apiFetch, roomId]`; the cleanup `dispose()` gives AC 4 and clears the blob on an org token change.
   - `setState` is fed from `music` through an effect.
   - `toggle()`: turning on writes storage, then `setListening(true)` and `unlock()` synchronously inside the click. Turning off writes storage, then `setListening(false)`.
   - Returns `{ view, status, toggle }`.
8. **`MuteButton.tsx`**:
   - Native `<button type="button">` with `aria-pressed={view !== "off"}` and the constant visible name "Music" (copy).
   - Icon `volume_up` when on, `volume_off` otherwise. In `needs-gesture` the visible text is "Click to listen".
   - `title` holds the on/off hint. Classes `min-h-11 min-w-11`, focus ring, opaque surface background so it reads over the map.
   - The state is never shown by colour alone: icon shape plus text plus `aria-pressed`.
9. **`NowPlaying.tsx`**:
   - A `role="status"` `<p>` showing "Now playing: {title} – {artist} ({Playing|Paused})". It renders nothing without a track.
   - `pointer-events-none`, `truncate`, `max-w-[14rem]`, no animation (reduced motion trivially satisfied).
   - Placed under the button in the top-right slot.
10. **RoomMap / RoomMapSection**:
    - Add the `topRight` prop. The wrapper renders when `(onZoom && corner) || topRight`. The ZoomStepper keeps `bottom-3 left-3`.
    - The slot sits at `top-3 right-5`, inset past a classic vertical scrollbar of about 15 px, so it never covers the stepper or the scrollbar.
    - The slot is outside the stage, so `onStageClick` is unaffected.
11. **CheckinPage**: wire the pieces as in the files table.
    - `jukebox: { playing: music.state?.status === "playing" && music.state.source === "jukebox", onOpen: openMusicPanel }`, and update the comment at line 427.
    - `music.refresh` goes into `refetch`, `onMusic` and `onReady`.
    - Pass `useRoomMusic(... ).setLive(events.live)` the same way as positions.
12. Run `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test` and `pnpm build`.

Rules:
- **R1:** `src/lib/music/*` stays pure. `src/ui/music/*` imports only `@/lib/*` and ui. There are no server imports.
- **R3:** no config.
- **R4:** the falloff is deferred to SIM-158.1. Prefetching the next track is a follow-up.
- **R5:** tests as above.
- **R6/R7:** client only. Reads are org-scoped by the token through the existing routes.
- **D36:** copy in `src/ui/copy/music.ts`.
- **D98:** no state is shown by colour alone.

## Specialist input used
- **software-architect 1 (CSP)**: adopted as A1, with headers.ts changed and the proxy untouched.
- **software-architect (anchor model with `performance.now`, RTT/2, 2 s clamp; seek cooldown 3 s; `ended` primary plus timer fallback; single state source `useRoomMusic` for SIM-159; unknown source plays nothing)**: adopted.
- **software-architect (GainNode audio graph, `onListenerTile` from `followOwn`, `distanceToFootprint`)**: deferred to SIM-158.1 with the falloff.
- **software-architect (2-entry blob cache with next-track prefetch)**: rejected for slice 1, which keeps one blob. Prefetch is optional in the spec ("plan choice") and becomes a follow-up.
- **software-architect (`useCheckinMusic` to keep CheckinPage small)**: adopted in spirit. The logic lives in `useRoomMusic` and `useMusicListening`, and CheckinPage only wires them.
- **frontend-developer (framework-free player with injected ports, stale-load token, offset at ready time, revoke on every path, `hint.ts` storage shape, MuteButton a11y, `role=status` now playing announced on track change)**: adopted.
- **frontend-developer Q1 (any first gesture vs button only)**: answered by the spec ("the first click or key on the page starts audio"). Adopted.
- **frontend-developer Q6 (key scoped per account)**: rejected. The spec says "one global mute remembered per browser … not per org or room" (D173).
- **frontend-developer (put the getter in `music-api.ts`)**: rejected. It goes in a new `room-music-api.ts` to avoid a conflict with SIM-163.

## Assumptions
Numbered. Those marked **[Ming confirm]** should be confirmed explicitly in the batch approval round.

1. **A1 [Ming confirm] CSP `media-src 'self' blob:`.**
   - This is in the plan, because the spec's object-URL design cannot work without it.
   - Narrowest form: no `data:`, no remote origins. `'self'` keeps today's effective `default-src` permission.
   - Not a High path, so the gate stays `none`. The orchestrator should run the security auditor by hand.
   - Default if Ming says no: BLOCK slice 1. There is no workable alternative: `decodeAudioData` costs about 230 MB PCM per 10-minute track.
2. **A2 [Ming confirm] Split.**
   - SIM-158 (this plan) ships listening without distance falloff. Every listener hears full volume until SIM-158.1 merges.
   - SIM-158.1 runs right after SIM-158 and before SIM-159.
   - Default: accept.
3. **A3 [Ming confirm] `jukebox.playing` is filled by SIM-158.** The map's jukebox playing state (VIS-05) comes from the new music state (`CheckinPage.tsx:428`). It is a one-line R4 stretch, but the comment says SIM-157 should have done it and nothing else reads the state. Default: include.
4. **A4 [Ming confirm] Now playing line placement.** It sits in the top-right map overlay under the mute button: compact, truncated, `pointer-events-none`, so it never blocks a click on the map. SIM-159's panel shows the full now playing. Default: as planned.
5. **A5** The mute button is shown on every check-in map, including rooms with no jukebox or nothing playing ("always shown there"). There it only stores the preference. It is not shown while the map is loading or errored, since RoomMap returns a status view there.
6. **A6** Storage key `simap.music-listening`, global per browser ("1" = on, key removed = off). There is no cross-tab `storage` event sync; each tab reads the key on load.
7. **A7** Autoplay:
   - Stored "on" plus no gesture yet shows "Click to listen" (aria-pressed true).
   - The first `pointerdown` or `keydown` anywhere on the page unlocks it, per the spec.
   - `navigator.userActivation.hasBeenActive` counts an earlier in-app gesture.
   - On iOS a second tap may be needed if the blob was not ready at the first one: the player falls back to `needs-gesture` and the next tap plays.
8. **A8** With the preference on, including `needs-gesture`, the current track's blob is downloaded so the first gesture plays at once. With it off, nothing is fetched (spec).
9. **A9** Any `source` other than `"jukebox"` gives a silent player (no fetch). The now playing line still shows any source with a track; SIM-161 decides lounge hearing. The response validator accepts any source string, so SIM-160's widening needs no change here.
10. **A10** In slice 1 the element volume is fixed at 1 for everyone, the 30%-for-no-character included. SIM-158.1 adds the gain path.
11. **A11** Track end:
    - The `ended` event is the primary trigger. A timer at `trackEndDelayMs` (+250 ms) is the fallback.
    - A stale answer retries at 1 s, at most 3 times, then waits for a signal or poll.
    - A one-track playlist reuses the blob and re-seeks.
12. **A12** Drift:
    - A 5 s periodic check while playing, plus a check on every state answer.
    - Seek when drift is over 500 ms, at most once per 3 s.
    - RTT correction is clamped at 2 s.
13. **A13** Errors on the audio fetch (404 hidden track, 403, network, decode) show a quiet "Music unavailable" (`title` on the button). One state re-read follows. There is no toast and no throw.
14. **A14 Hotspots** (expect a rebase):
    - `src/ui/copy/music.ts` and `src/lib/icons.ts` are also edited by SIM-163, which is in this batch and also adds icons near the end of the list.
    - `src/ui/copy/music.ts` and `CheckinPage.tsx` are also edited by SIM-159 and SIM-161, which come later.
    - SIM-160 (in this batch) edits `src/lib/music/types.ts` to widen `source`. This plan does not edit `types.ts`, and its code compiles before and after that change.
    - `src/ui/music/music-api.ts` is deliberately not edited.
15. **A15** Follow-ups (not in this ticket):
    - Prefetch of the next track.
    - Cross-tab sync of the mute preference.
    - Adding a `media-src` assertion to `scripts/check-headers.mjs` (a deploy-time check). That script is `scripts/`, not High, but outside this ticket.

**Ming should explicitly confirm: A1, A2, A3, A4.**

## Blocking questions
None. Every open question is resolved as a numbered assumption above with a default.

## Split proposal
The ticket as written is larger than one cycle: about 750 production lines and about 700 test lines.

- **Slice 1 — SIM-158 (this plan):** AC 1, 2, 4 and 5.
  - CSP.
  - `sync.ts` and `listen.ts`.
  - The room music reader with signal, poll and track-end wiring, plus `jukebox.playing`.
  - The player: blob, sync/seek, autoplay unlock, stop on room switch or unmount, hidden tab keeps playing.
  - MuteButton, NowPlaying and the RoomMap top-right slot.
  - Estimate: about 550 production lines and about 550 test lines, mostly tests. Size M.
- **Slice 2 — SIM-158.1 "Listening: distance falloff" (new ticket; depends on SIM-158):** AC 3.
  - `src/lib/music/falloff.ts`: `distanceToFootprint` (Euclidean to the nearest point of the jukebox rectangle, from `mapView.layout` fixtures with `sprite === JUKEBOX_KEY`), `falloffGain` (1 when d ≤ 2, `(12 − d)/10` between, 0 when d ≥ 12) and `listenGain({ listener: point | null })` (null → 0.3). Unit tests at 0, 2, 7, 12 and 13, inside the footprint, diagonal, and null.
  - `RoomMap` `presenceView.move.onListenerTile(x, y)`: called from `followOwn` (`RoomMap.tsx:500`) per frame (tile units, `WalkLayer.tsx:22`), and on rest from `rest.tile` or `grid.spots[ownSeatId]` (the pattern at `RoomMap.tsx:288-290`).
  - `null` listener when `!steer`.
  - Player audio graph `MediaElementAudioSourceNode → GainNode` with `setTargetAtTime(g, t, 0.15)`, because element volume is read-only on iOS. `AudioContext.resume()` goes in `unlock()`.
  - `setGain` is throttled to about 10 Hz.
  - Estimate: about 200 production lines and about 200 test lines. Size S/M.
