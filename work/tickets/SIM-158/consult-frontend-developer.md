# SIM-158 consult: listening client (components and state) — frontend-developer

Read-only. I read the ticket, CheckinPage, CheckinView, RoomMap (lines 470-685), useRoomEvents, `src/lib/music/{playback,types}.ts`, music-api, the audio route and push/hint.ts. I did not read `ownMotion` or the `own.snap` internals, or the positions types, in detail.

## Findings (what exists)
- `MusicStateDto` gives `status`, `track{id,title,artist,durationMs}`, `startedAtMs`, `pausedOffsetMs`, `serverTimeMs` and `hasJukebox`. The GET read is `/api/rooms/:id/music`. There is no client function for it yet. `src/ui/music/music-api.ts` only has `createMusicApi` for the library, using `apiCall` from `mapItems/map-items-api`.
- The audio route `/api/music/tracks/:id/audio` returns the whole file. It sends an ETag and `Cache-Control: private, no-cache`, with `Accept-Ranges: none`, and Range is ignored. The comment says the client plays from a blob URL. It needs the bearer, so `<audio src>` cannot be pointed at it.
- `useRoomEvents` already dispatches the `music` signal to an optional `onMusic`. `onReady` also fires on every stream (re)connect. CheckinPage has a `refetch` ref bag with `presence`, `chat`, `positions` and `emotes`. `music` needs adding to the ref bag, to `onMusic` and to `onReady`.
- CheckinPage currently has `const openMusicPanel = () => {}` and `jukebox: { playing: false, onOpen }` at about line 428, marked "SIM-157 supplies playing". SIM-158 should wire `playing` to the music state.
- RoomMap already has a corner-overlay pattern. With `zoomPlacement: "corner"` (set by `CHECKIN_MAP`), `ZoomStepper` sits in `absolute bottom-3 left-3 z-10` inside a `relative` wrapper around the scroll region. The top-right is free. The wrapper is only rendered when `onZoom && corner`, so a mute slot needs its own rendering path.
- `mapActions` renders in the export row below the map, so it is not the right place for the mute button.
- `list.jukebox` is a pixel `Rect` (placement.ts:122), computed in the `RoomMap` list. The click handler uses `tileAtPoint` and `TILE` for tile maths.
- Per-browser storage helpers are `readHintDismissed(getStorage)` / `writeHintDismissed` in `src/lib/push/hint.ts`. They wrap storage in try/catch with an injectable getter. Reuse that shape.
- The own character's live tile is inside RoomMap (`own.snap.motion`, `onOwnFrame` in WalkLayer). The tile the server knows is `ownRemote` in CheckinPage, i.e. `ownRemote` or the entry in `hold.positions`/`remote` for `my.seatId`.

## Recommendations

**Pure code in `src/lib` (unit tested; satisfies the criteria for sync and falloff)**
1. `src/lib/music/falloff.ts`
   - `tileDistance(a, b)`: Euclidean in tiles.
   - `volumeAt(distance | null)`: `d <= 2` gives 1, `d >= 12` gives 0, and linear in between: `1 - (d - 2) / 10`.
   - A `null` listener position (no character) gives 0.3.
   - Clamp to [0, 1].
   - Decide Euclidean versus Chebyshev and write it into the test. The spec text says "tile distance" and the ticket says "walls ignored".
   - The jukebox tile is the tile at the centre of `list.jukebox`. Add a small `jukeboxTile(rect)` helper next to it.
   - Test boundary values 2, 7, 12 and 13, monotonic with no steps, and `null` giving 0.3.
2. `src/lib/music/sync.ts`
   - `clockSkew(serverTimeMs, clientNowMs, rttMs?)` gives `skew = serverTimeMs - clientNow`. Using half the request round trip is cheap and keeps the two clients within about 1 s. Take the client time at response time, or the midpoint of request and response.
   - `targetOffsetMs(state, clientNowMs, skew)`. If playing: `serverNow = clientNow + skew`, `elapsed = serverNow - startedAtMs`, and if `elapsed >= durationMs` apply a track-end rule (below). If paused: `pausedOffsetMs`, and the client does not play.
   - `needsSeek(currentTimeMs, targetMs)` is true when `|diff| > 500`.
   - A pure `nextAction(state, ...)` returning `{play|pause|stop, trackId, offsetMs}` makes the player thin and testable.
   - Track end: the server computes the next track lazily, with no timer and no signal (see `advance` in playback.ts, which says a plain track end never signals). On `ended`, or when `elapsed >= durationMs`, re-read `/music` rather than guessing. Also schedule a re-read at about `durationMs - elapsed + small jitter`, so clients re-read slightly apart. Treat a stale answer (same track, elapsed still beyond duration) with a short backoff and not a tight loop.
   - Test with fixed times: two clients with different skews land within 1 s, plus paused, stopped, and elapsed at or beyond duration.
3. `src/lib/music/listen.ts` (or inside sync.ts): `listenStorage` read/write for the mute flag, modelled on hint.ts. A new key such as `simap.music-listening` stores "1" when on. Default is off when it is missing or storage throws.

**UI**
4. `src/ui/music/player.ts` is a framework-free controller around an injectable `AudioLike`
   (`src, currentTime, volume, play(): Promise, pause(), addEventListener`), an injectable `createObjectURL`/`revokeObjectURL`, an injected `fetchAudio`, and `now`. API:
   - `apply(musicState, clockSkew)`
   - `setVolume(v)`
   - `setListening(bool)`
   - `dispose()`
   - Blob cache keyed by track id, one blob URL at a time (revoke the old one on a track change, on dispose and on a room switch).
   - Fetch via `apiFetch(`/api/music/tracks/${id}/audio`)`, then `res.blob()` and `URL.createObjectURL`.
   - Guard against stale loads with a token or AbortController: if the track changed while downloading, drop the result.
   - Seek to the target offset when the blob is ready, because time has passed while downloading. Compute the offset after the download finishes, not before it starts. This is the main sync risk with a whole-file download (OQ-152).
   - A 304/ETag path is unlikely to matter with a blob held in memory, so skip it.
   - A 404 or 403 from audio, or a decode error, gives a quiet "unavailable" state and no throw.
5. `src/ui/music/useRoomMusic.ts` (hook) holds the `MusicStateDto` and skew for the shown room. It reads once per `roomId`, on `onMusic`, on `onReady`, and at the track-end timer. It resets on a room change. Add `getMusic(roomId)` to a new `createRoomMusicApi(apiFetch)` in `music-api.ts` or a new `room-music-api.ts`, using `apiCall` with response validation like `load`. It must record the client time around the request for the skew.
6. `src/ui/music/useMusicListening.ts` ties the pieces together. Inputs are `{apiFetch, roomId, state, listening, distance|null}`. It owns the player, with one `useEffect` keyed by `roomId` whose cleanup calls `dispose()`. That gives "stops on room switch or leaving the view" for free, since CheckinPage unmounts when you navigate away. Volume updates go to `player.setVolume` through a ref, not through React state. Smooth the volume with a short ramp of about 150-300 ms using `requestAnimationFrame` or stepped `setInterval` inside player.ts, since HTMLAudioElement volume has no native ramp. A ramp keeps it "without steps" as the criterion says.
7. `src/ui/music/MuteButton.tsx` is a presentational button:
   - `aria-pressed`, a text or icon label that changes ("Music on" / "Music off", plus a visible "Click to listen" state before any gesture).
   - Never colour only: use an icon change (speaker vs speaker-crossed) plus text.
   - `min-h-11 min-w-11` (44 px at 390 px).
   - Focus ring, native `<button>`.
   - A separate `role="status"` live "Now playing: title - artist" line. Keep it `sr-only` for the live announcement and also visible, unobtrusive text (the criterion says "now playing line"). Do not announce on every re-read, only when the track id changes.
   - Copy goes in `src/ui/copy/music.ts` under `musicCopy.listen` (D36). I would also keep the strings in one place for the mute label, title, and "Click to listen".

**Autoplay and opt-in policy**
8. State machine with three user-visible states: `off` (default, storage unset), `needs-gesture`, `on`.
   - Stored "on" plus no gesture yet in this page load means the button shows "Click to listen" and the player is not started. The audio element does not play until a user gesture. Chrome and Safari block `play()` before one, and `play()` rejects with `NotAllowedError`.
   - Catch that rejection and drop into `needs-gesture`, never an error toast.
   - A click on the mute button is the gesture. Create or unlock the `Audio` element synchronously inside the click handler (call `play()` there, or `audio.muted=false; audio.play()` after setting `src`) so the later `play()` calls on signals work. Safari is the strictest, so unlock in the handler and swap `src` afterwards.
   - Optionally also use any first pointer or key gesture on the page to flip `needs-gesture` to `on` (a one-shot `pointerdown` listener) when the stored state is on. That is friendlier on reload. Keep it as an option, since ticket text only says "Click to listen" until a user gesture. Ask Ming (see Open questions).
   - Turning it off clears storage and pauses and releases the blob. Do not keep downloading while off.
   - Do not fetch the audio while listening is off, to save bandwidth (the file download is whole).
9. Hidden tab keeps playing: do not pause on `visibilitychange`. The existing `useRoomEvents` `isVisible` only changes the polling cadence, so the `music` signal path stays live in a background tab. Browsers throttle timers in background tabs (about 1 s, or 1/min for intensive throttling), so the track-end re-read can run late. Prefer the `ended` event of the audio element as the primary track-end trigger. It is not throttled, and the timer is the fallback. On `visibilitychange` to visible, run a drift check and a re-read, since timers may have lagged. A document playing audio is exempt from most throttling, but do not rely on it.

**Where to touch existing files (minimal)**
- `src/ui/checkin/CheckinPage.tsx`:
  - Add `music: () => ...` to the `refetch` ref and `onMusic`, plus `onReady`.
  - Call the new `useRoomMusic` and `useMusicListening` hooks.
  - Feed `jukebox.playing` from `music.status === "playing"`.
  - Pass a mute slot to the map.
  - Compute the listener tile (own position if `steer`, else the `ownRemote` or `remote` entry for `my.seatId`, else the seat tile, else null for the 30% case).
  - Live walking: `ownRemote` only updates on writes, so the volume would step per destination. For smooth falloff while walking, expose the own tile from the RoomMap own motion store. `onOwnFrame` gives pixel coords, so add an optional `presenceView.onListenerTile(tile)` callback in RoomMap that throttles to tile changes, or a `useSyncExternalStore` over `own.store`. Without it the criterion "fades linearly without steps" is only approximately met when others' positions are used. I did not read the own store API; the implementer should check `own.store` and `own.snap.motion.rest.tile`/walk.
  - `list.jukebox` is only available inside RoomMap, so either compute the jukebox tile in RoomMap and report it up, or have RoomMap hold the whole falloff and call `presenceView.music.onListener(dist)`. Cleaner option: RoomMap reports `{ jukeboxTile, ownTile }` through one callback, and CheckinPage runs `volumeAt`.
- `src/ui/roomlayout/RoomMap.tsx` (and `RoomMapSection.tsx` for the prop pass-through): add a `topRight?: ReactNode` slot. Render it in the existing `relative` wrapper as `absolute top-3 right-3 z-10`. That wrapper only exists when `onZoom && corner`, so change it to wrap whenever a slot is given. Check it does not overlap the zoom stepper (bottom-left) or the scroll region's scrollbars, and that it stays above the stage `onClick`: stage click already ignores clicks inside `button`/`a`/`[role=button]` via `insideControl`, but the slot sits outside the stage, so it is fine.
- `src/ui/checkin/CheckinView.tsx`: no change needed unless the now playing line goes there. I would put the line inside the map overlay next to the button or as part of the same slot. Do not reflow the grid.
- `src/ui/copy/music.ts`: add `listen` strings.
- Do not touch the server, `useRoomEvents.ts` (already has `onMusic`), the jukebox overlay, or `playback.ts`.
- Run `pnpm check:layers`: `src/lib/music/*` must stay pure (no DOM), and `src/ui/music/*` imports only lib and ui.

**Tests**
- Unit in `src/lib`: falloff and sync as above, plus the storage helper (throwing storage, missing key).
- `player.ts` with fakes: the apply sequence (fetch, then seek to the offset computed at ready time), stale-load drop, revoke on a track change and on dispose, `NotAllowedError` leading to `needs-gesture`, seek only when drift is above 0.5 s, pause when status is paused or stopped, volume ramp with fake timers.
- `MuteButton.test.tsx` renders with testing-library: `aria-pressed`, label per state, keyboard (Enter and Space), min size class, "Click to listen" text. `CheckinPage` has no heavy integration test I could see, so test via `useMusicListening` with a fake player.
- Add a test that `dispatchSignal` for `music` reaches the new handler (extend `useRoomEvents.test.ts`, which already covers `onMusic`).
- Manual check list for the ticket's test plan: reload with the stored choice, two browsers in sync within about 1 s, walk 2 to 12 tiles, room switch, tab hidden for a track end, Safari/iOS first-gesture.

## Risks
- Whole-file download before play (OQ-152): a large file (the library limit is 1 GB with per-file limits in `MUSIC_LIMITS`) on a slow link delays start and shifts the offset. Compute the seek target at ready time, and keep one blob in memory. A mobile data user with listening on pays for the full file, so keep it off by default as the ticket says.
- Autoplay: stored "on" cannot auto-start after a reload without a gesture. Expect `needs-gesture` on every fresh page load, which looks like "off" to the user. Make the button label make that clear.
- iOS Safari: `HTMLAudioElement.volume` is read-only on iOS (always 1), so distance falloff does nothing there. Use Web Audio `GainNode` through `createMediaElementSource` if iOS matters. The cost is an `AudioContext` that must also be resumed in a gesture. Decide with Ming (see Open questions). mp4 (AAC) in a blob needs the right MIME type: the server sends `audio/mpeg` / `audio/mp4`, so `res.blob()` keeps the type.
- Clock sync: the skew from one read can include network delay (up to a second on mobile). Re-read on signals and at drift checks to correct it, and keep the 0.5 s seek threshold so small jitter does not cause audible seeks. Do not seek on every signal, only when drift exceeds the threshold, so playback is not choppy.
- The own live tile is not exposed by RoomMap today. If the implementer uses `ownRemote` only, falloff steps per walk write.
- R7/R1: the audio and music reads go through `apiFetch` only (client layer to route handlers), with no server imports from ui. `apiFetch` re-sends once on 401/403, which is fine for GET.
- Blob URL leaks: revoke on every path (track change, listening off, room switch, unmount, fetch error after creation).
- `ended` when the playlist has one track: the server restarts it, so the re-read after `ended` should play it again from offset 0, not stay stopped.
- A hidden track removed while playing: the music signal changes the track (see `reconcile`), so a re-read must swap the blob. A 404 or 403 on a stale track id should trigger a re-read, not an error.

## Open questions for Ming
1. After a reload with listening stored as "on", should any first click or key press on the page start the audio, or only a click on the mute button? (The ticket says "Click to listen until a user gesture".)
2. iOS Safari volume: accept no falloff on iOS (volume is fixed at 1 there), or add a Web Audio gain path? This changes the player design.
3. Distance metric: Euclidean or Chebyshev tiles? What is the listener tile for a character that is sitting? (Use the sit tile of the seat.)
4. A viewer who is not checked in to the shown room, who has a seat elsewhere or is only browsing: does the 30% rule apply to them? The ticket says "viewers with no character", and SIM-161 holds lounge rules. Confirm that checked-in-elsewhere counts as "no character here".
5. When a room has no jukebox (`hasJukebox` false), should the mute button still be shown? The ticket says "always shown". Confirm that includes rooms with no jukebox, where it would do nothing. I suggest showing it disabled with a label or hiding it. The ticket's wording favours showing it.
6. Should a chosen "on" be remembered per browser or per account and org? Storage is per browser, and `accountId.ts`/`orgId.ts` suggest others scope their keys. Shared computers could carry one person's choice to another, so scope the key by account id.
