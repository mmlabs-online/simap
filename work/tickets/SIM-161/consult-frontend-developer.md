# Consult — frontend-developer — SIM-161

## SIM-161 consult (frontend/UX), read-only

### Findings

**Contract the UI consumes (SIM-160, merged)**
- `MusicStateDto` (`src/lib/music/types.ts:64`) now has `source: "jukebox" | "lounge"`, `hasJukebox`, `queue: LoungeItemDto[]` (head first). `queue[0]` is the playing item and equals `track`. Each item is `{ id, track: JukeboxTrackDto, addedBy: { memberId, name } }`.
- `GET /api/rooms/[id]/music` is the one read for every viewer, and `useRoomMusic` already re-reads it on the `music` signal. So the panel needs no new read path. It only needs `state.queue`. No `queue` is present on a non-lounge room (it is `[]`).
- Write endpoints: `POST /api/rooms/[id]/music/queue` with body `{trackId}` returns 200 with the `MusicStateDto`. `DELETE /api/rooms/[id]/music/queue/[itemId]` returns 200 with the state, and also when the item is already gone. A User or Manager gets 422 `not_allowed`.
- Add refusal codes, in server order: 409 `not_a_lounge`, 422 `not_allowed`, 409 `not_checked_in`, 422 `not_checked_in_here`, 404 `not_found`, 422 `track_hidden`, 409 `already_queued`, 409 `queue_limit`, 409 `queue_full`.
- The four new codes are already in `src/lib/api/error.ts` and `src/ui/copy/api.ts` (SIM-160). Check what `api.ts` says for them. The AC wants "clear messages", so the ticket may not need new copy for those.

**Client code to change**
- `src/lib/music/sync.ts:21-29` `playbackPlan` returns `silent` for any source other than `"jukebox"`. A lounge branch is needed there, not only in `player.ts`. The ticket's file list names `player.ts`, but the gate is really in `sync.ts` and `useMusicListening.ts`. Treat a lounge as `playing` with `track` = head (a lounge is never paused: `pausedOffsetMs` is null).
- `useMusicListening(api, roomId, music, refresh)` (`src/ui/music/useMusicListening.ts:82`) has no notion of check-in. The cleanest fix is an `enabled`/`mayHear` input. Pass `false` to `setState(silent)` or `setListening(false)`, so that `player.release()` stops audio and fetches at once, with no change to the persisted mute choice. The key `simap.music-listening` is global and must not be written by check-in changes.
- Do not put the check-in gate inside `player.ts`. It is framework-free and only knows `listening`. Pure logic belongs in `src/lib`, for example `loungeAudible(state, myRoomId, roomId)`, with unit tests.
- Check-in truth is in `CheckinPage.tsx`: `my = myPresence.data?.presence`, `my?.roomId`, and `steer = canSteer({myRoomId, shownRoomId})` (line 327). Hears the lounge = `state.source === "lounge" && my?.roomId === roomId`. Verify that `my` means an active check-in (and not "browse mode"). Also confirm the D86 super-admin has no presence, so they hear nothing.
- The existing jukebox rule ("every viewer hears it, with falloff") is unchanged. Whatever SIM-159 does for volume, a lounge must be full volume with no falloff. There is no volume port in `AudioPort` today, so SIM-159 will probably add one. Coordinate: SIM-161 should pass "no falloff" and not touch volume.
- The audio fetch (`/api/music/tracks/[id]/audio`) is not room-gated. "Hears nothing" is a client-side rule here, as the spec says (OQ-165 is about UX, not security). Flag it, but do not change it (R4).
- On a check-in or check-out, the player must start or stop without a new read. Because `music.snapshot` is already held, the new `mayHear` effect only re-applies the plan with the same anchor. The anchor stays valid because it is tied to the read.
- Stopping when the viewer moves to another room: `useMusicListening` already disposes the player per `[api, roomId]`. The "checked in elsewhere while still viewing the lounge" case is the new one.
- `needs-gesture`: a member who checks in without any click since page load may hit autoplay. Check-in is a click, so it normally unlocks. Make sure `waiting = on && (!unlocked || status === "needs-gesture")` still works when audio is allowed only after check-in. Test this manually.

**Midnight re-read (SIM-160 Assumption 4)**
- `createRoomMusicSync.schedule` (`useRoomMusic.ts:44-62`) sets one timer at `trackEndDelayMs` (end plus 250 ms). For a lounge it must be `min(track end, next UTC+7 midnight)`. The server clock is only known through `serverTimeMs`, so compute the delay from `state.serverTimeMs` to the next UTC+7 midnight, minus the elapsed time since the answer was received (`receivedAtPerf`). Put the pure function in `src/lib/music` (UTC+7 midnight in ms from a server epoch). `src/lib/music/lounge.ts` and `presence/work-date` already carry the work-date logic, so reuse it and do not duplicate the offset.
- Tracks are ≤ 10 minutes, so the existing end-timer would still give at most a 10-minute overshoot. The AC does not list this. Decide whether to implement it (recommended, small) or log it as a known follow-up.
- Also note `schedule` returns early with no timer when the room is stopped (queue empty). The lounge then relies on the `music` signal or the 30 s poll when the stream is down. That is acceptable, because a queue add sends a signal.
- The stale-read retry logic (`STALE_RETRIES`) applies to a head that is past its end in the answer. It also works for lounge reads.

**Panel and add-track UX**
- Placement: ticket says "lounge panel on the check-in view". `CheckinPage.tsx:635-644` has `topRight` with `MuteButton` and `NowPlaying` (`max-w-56 truncate`, pointer-events none). SIM-159 plans a music panel opened by activating the jukebox on the map. SIM-161 should use the same panel/dialog shell and a distinct trigger (a "Lounge" button beside the mute button, visible when `state.source === "lounge"`). The planner should read SIM-159's plan before choosing the shell, to avoid two panel components. Ask for a shared shell, or sequence the two.
- `NowPlaying` currently shows only title/artist/status. The panel needs "added by" for the head (use `queue[0].addedBy.name`). Keep the `NowPlaying` pill as is, and change it only if the planner wants "added by" there.
- "Add track" needs the library list (any member can read `GET /api/music/tracks`, per spec line 1704). Use `src/ui/music/music-api.ts` `list`, and `visibleTracks(tracks, "shown")` from `music-state.ts` (it already filters hidden). Search by title and artist is a pure function: put `filterTracks(tracks, query)` in `src/lib`, case-insensitive, with a unit test. No library hook exists for non-admin pages (`MusicView` is admin-oriented), so a small `useLoungeLibrary` or similar is new code. Load the library lazily, when the add dialog opens, and not on every lounge view.
- Use a native `<dialog>` or the project's existing dialog component (look at `RenameDialog.tsx` / `UploadDialog.tsx` for the pattern: focus return, Esc) for the add list, with a search `input` (labelled), a list of buttons per track, a polite `role="status"` for the result, and an `aria-live` area for refusals. Each row needs an accessible name such as "Add <title> by <artist>". Focus returns to "Add track" after closing.
- After a successful add, the response is a `MusicStateDto`. Update from the response and also let the `music` signal refresh. Whether the dialog stays open for multiple adds is a UX decision. Staying open with a "Added" status message is better for 10 items.
- Disable "Add" per track when it is already pending (`queue.some(i => i.track.id === t.id)` -> label "Already in the queue"). The server still enforces it. Also pre-disable at the member's 10-item limit (count by `addedBy.memberId === my memberId`) and at 50. Do not rely only on this; map the server codes to messages.
- Refusal copy: `musicCopy.errors.not_allowed` currently reads "Only an Admin can change the music library", which is wrong for add (the D86 super-admin gets `not_allowed` there) and for remove. Use a separate `loungeErrors` map in `src/ui/copy/music.ts` (D36), with messages like "Check in to this room to add tracks" for `not_checked_in` / `not_checked_in_here`, "Each member can have 10 tracks in the queue" for `queue_limit`, "This track is already in the queue" for `already_queued`, "The queue is full (50 tracks)", "This track is hidden" for `track_hidden`, "This room is not a music lounge" for `not_a_lounge`, and a generic fallback for unknown codes.
- Remove: a button per item, shown only when the tier is Admin (use `canManageMusic(tier)` from `music-state.ts`; is the D86 super-admin an `admin` tier on the client? check how the tier reaches `CheckinPage`). Accessible name "Remove <title> from the queue". A confirmation step is probably unnecessary, but the head's removal skips the playing track: consider a lighter label like "Skip and remove" for the head. After removal, move focus to the next item or the list heading. Re-sent DELETE is a 200, so no special handling.
- The queue list: an ordered list `<ol>` with item names, the position, the adder, and a duration. Use `line-clamp`/`truncate` and `min-w-0` for 390 px. Use tap targets of at least 44 px. The panel at 390 px should be a bottom sheet or full-width, not a floating card next to the map. No horizontal scroll.
- Status updates (queue changed by someone else): do not steal focus. Use `aria-live="polite"` only for own action results, to avoid chatter when others add.

### Recommendations (tied to ACs)
1. AC1: build `LoungePanel` from `state.queue` for every viewer (`source === "lounge"`). "Add track" is shown only when `my?.roomId === roomId` and the viewer is an active member (not the D86 super-admin: it has no presence, so the same check covers it).
2. AC2: a `loungeApi` module (`addToQueue(roomId, trackId)`, `removeFromQueue(roomId, itemId)`) in `src/ui/music/`, in the style of `room-music-api.ts` (`apiCall`, resolves, never throws), with tests. Map codes through a lounge copy map. Apply the returned state, or call `music.refresh`.
3. AC3: only render remove when the tier is admin; the server remains the authority (422).
4. AC4: add a pure `loungeAudible` and a `mayHear` option to `useMusicListening`; extend `playbackPlan` to play a lounge head; unit tests in `sync.test.ts`, `useMusicListening.test.ts`, `player.test.ts` (check-in / check-out / move room).
5. Midnight re-read: pure helper plus a unit test for `schedule` in `room-music-sync.test.ts` (min of end and midnight, boundary 23:59:59 UTC+7).
6. AC5: tests with `@testing-library` style as in `MuteButton.test.tsx` and `NowPlaying.test.tsx`; manual check at 390 px.
7. Tests: the ticket's "route handler tests for every refusal code" is already done in SIM-160 (`queue-routes.test.ts`). SIM-161 is UI-only, so replace this with UI/unit tests for the code to message map (one case per code), plus the ticket's manual walkthrough. Flag to the planner that the ticket's test-plan line is stale.

### Risks
- **Scope collision with SIM-159** (panel shell, volume port, `useRoomMusic` snapshot use, `CheckinPage.tsx` `topRight`, `src/ui/copy/music.ts`, `player.ts`). Both tickets touch `CheckinPage.tsx` (a large file) and `copy/music.ts`. Plan an order or a shared shell.
- **SIM-166** (Admin toggle) is independent, but until it merges a lounge can only be created by SQL. Manual verification of SIM-161 needs a locally marked room (SIM-160 note: `update rooms set music_lounge = true` on dev DB only).
- **Wrong error copy** if `musicCopy.errors` is reused (see above).
- **Autoplay/gesture** after check-in: a check-in via a keyboard or a tap counts as activation, but a check-in by another device (presence appears via poll) does not. Status `needs-gesture` then must show the existing MuteButton hint.
- **Stale state window**: a viewer who was removed from check-in elsewhere keeps hearing until the presence answer updates (`my` is polled). Acceptable; note it. Conversely, the server does not refuse audio fetches by check-in.
- **Same-track chaining**: `already_queued` prevents the same track twice pending, so the head's track id changes at each advance and the player always reloads. A track re-added after finishing is fine. A one-item queue that ends and has the same track re-added during the stale-retry window could be mistaken for the old one. Very unlikely; the anchor comes from a new `startedAtMs`, and `player.apply` uses `loaded.trackId === trackId`, which would not re-seek the same track. If this matters, key the player's loaded state by `(trackId, startedAtMs)` for lounges. Flag for the planner, probably accept.
- File size/limit: `CheckinPage.tsx` is already large. Keep new logic in `src/ui/music/` and import one component.

### Open questions for the planner
1. Shared panel shell with SIM-159: which ticket creates it, and what is the trigger for the lounge (a button in `topRight`, since a lounge has no fixture)? Does SIM-159 hide its jukebox controls when `source === "lounge"` (the spec says hidden)?
2. Does the add dialog stay open after a successful add (recommended: yes, with a status message), or close?
3. Should the member's own pending items be marked ("You")? (Not in the spec; cheap with `addedBy.memberId`.) Needs the current member id on the client: confirm it is available in `CheckinPage` state (`my`?).
4. Implement the min(track end, UTC+7 midnight) re-read now (Assumption 4 says the client "should") or defer? Recommended: now, as a small pure function.
5. Does the `Tier` reach `CheckinPage` for the Admin check, and does the D86 super-admin count as `admin` there? If not, `canManageMusic` may show no remove button for the super-admin, which the server allows. Verify with `grep tier` in `CheckinPage.tsx` / the session hook.
6. Is `my?.roomId` set only for an active check-in (not for "browse mode")? Confirm in the presence DTO before using it as the hearing gate.
7. The ticket sizes this M, but panel + add dialog + gate + midnight + tests is likely M-L. Does the planner want to split the audio gate (small, testable) from the panel UI?

### Key files
- work/tickets/SIM-161/ticket.md
- work/tickets/SIM-160/plan.md
- docs/spec-v1.md (PRE-15 lines 1798-1826; PRE-14 "Who hears" line 1788)
- src/lib/music/sync.ts (line 21, `playbackPlan`)
- src/lib/music/types.ts (lines 53-79)
- src/ui/music/useMusicListening.ts, useRoomMusic.ts (line 44, `schedule`), player.ts, room-music-api.ts, NowPlaying.tsx, music-state.ts, music-api.ts
- src/ui/checkin/CheckinPage.tsx (lines 326-343, 635-644)
- src/ui/copy/music.ts (line 99, `errors`)
