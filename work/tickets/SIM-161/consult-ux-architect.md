# Consult — ux-architect — SIM-161

## SIM-161 consult (read-only, ticket + spec PRE-15 + SIM-160 plan and merged code + SIM-158 client)

### Findings

1. **Server side is done (SIM-160).** `src/server/music/lounge.ts` is merged and sets `source: "lounge"`. The slice-1 contract is:
   - `POST /api/rooms/[id]/music/queue {trackId}` and `DELETE .../queue/[itemId]` both return 200 with a `MusicStateDto` that includes `queue: LoungeItemDto[]`.
   - `LoungeItemDto = { id, track, addedBy: {memberId, name} }`. `queue[0]` is the playing item and equals `track`.
   - `GET /api/rooms/[id]/music` for a lounge returns `source: "lounge"`, `hasJukebox: false`, `status: "playing" | "stopped"`, `playlist: []`, and `queue` head first.
   - Refusal codes: 409 `not_a_lounge`, 422 `not_allowed`, 409 `not_checked_in`, 422 `not_checked_in_here`, 404 `not_found`, 422 `track_hidden`, 409 `already_queued`, 409 `queue_limit`, 409 `queue_full`. DELETE is 422 `not_allowed` for non-Admins and 200 when the item is already gone.
   - The four new codes (`not_a_lounge`, `queue_limit`, `queue_full`, `already_queued`) already have messages in `src/ui/copy/api.ts`. The panel can reuse them or give lounge-specific wording in `src/ui/copy/music.ts`.

2. **Nothing client-side knows about the lounge yet.**
   - `src/lib/music/sync.ts:22` `playbackPlan` returns `silent` for any `source !== "jukebox"`. This is the SIM-158 placeholder that SIM-161 must replace. It currently casts `dto.source as string`.
   - `src/ui/music/room-music-api.ts` `validState` does not check `queue`, and the comment says "source may be any string".
   - `src/ui/music/player.ts` is source-agnostic: it plays `plan.track` and takes an anchor. It needs no change for the room-wide, no-falloff behaviour. The jukebox distance falloff / 30% volume described in PRE-14 is not in `player.ts` yet. That is SIM-159/SIM-165 territory, so a lounge plays at one fixed volume by default.
   - There is no lounge UI. A grep for "lounge" in `src/ui` finds only copy and unrelated files.

3. **Who hears is a client-side decision.**
   - Server reads are not gated by check-in (every member can GET the room's music).
   - `CheckinPage.tsx:326-327` already has `my = myPresence.data?.presence` and `canSteer({myRoomId: my?.roomId, shownRoomId: roomId})`. That is exactly "active check-in in the shown room".
   - `CheckinPage.tsx:342-343` wires `useRoomMusic` and `useMusicListening(api, roomId, music.snapshot, music.refresh)`. The `music` signal already triggers `music.refresh()` (line 239).
   - So the simplest correct gate is to pass a derived plan or snapshot into the player. Feed `setState` a silent plan when `state.source === "lounge" && !checkedInHere`.
   - Gate it inside `useMusicListening`, by adding a param such as `hear: boolean`, or in the `playbackPlan` call site. Do not gate it in `player.ts`.
   - Because `apply()` calls `release()` on silent, checking out or moving rooms stops audio at once, and checking in starts it. The check-in state must be reactive. Verify that `myPresence` updates promptly on check-in, check-out and move, not only on the next poll. This is the AC "checking in starts the audio".
   - The D86 super-admin has no member row and no presence, so they hear nothing. That follows from `my === null`.

4. **A lounge can't be created from the UI yet.**
   - `RoomDto` has no `musicLounge`, and the room toggle is "slice 2". A grep for `musicLounge|music_lounge` outside tests finds only `src/server/music/{playback,playlist,lounge}.ts`.
   - The panel must therefore be driven by `state.source === "lounge"` from the music read, not by room data.
   - Manual verification needs `update rooms set music_lounge = true` on the local dev DB, as the SIM-160 plan notes.

5. **Library for "Add track".**
   - `GET /api/music/tracks` (tier `user`) returns the library for every member. For Admins it includes hidden tracks, so the client must filter hidden ones out. `visibleTracks(tracks, "shown")` in `music-state.ts` does this. Defensively filter again.
   - There is no title/artist search helper yet; `music-state.ts` only has the shown/hidden filter. A pure `searchTracks(tracks, query)` in `src/lib/music` or `music-state.ts` (case-insensitive, matches title or artist, trims) is needed and unit-testable. The ticket says "unit: pure functions in `src/lib`".
   - Reuse `createMusicApi(...).load()` (`music-api.ts`) for the list. Add `addToQueue(roomId, trackId)` and `removeFromQueue(roomId, itemId)` to `room-music-api.ts`, with the same never-throws `apiCall` pattern, and extend `validState` for a lounge `queue` array.
   - `rowErrorMessage` in `music-state.ts` is library-specific. Add a small `queueErrorMessage(code)` mapping.

6. **Adding after the `music` signal.**
   - The AC says the queue updates after the signal. The POST/DELETE response already contains the new state, but the shared `useRoomMusic` snapshot is the single source of truth. After a successful POST/DELETE, call `music.refresh()`. Do not locally merge the response, because the refresh also re-anchors the playback clock.
   - Consider also feeding the response in, but one read path is simpler.

7. **Player and anchor with a queue.**
   - When the head ends, the server starts the next one at `prev start + duration`. `useRoomMusic.schedule` re-reads at the track end, so the next head arrives with a new anchor. The `lounge` DTO's `track` and `startedAtMs` track the head, so the existing sync code works unchanged.
   - Plan note from SIM-160 (Assumption 4): the server treats the queue as empty at the UTC+7 midnight. The client should re-read at `min(track end, next UTC+7 midnight)`. Today `trackEndDelayMs` only knows the track end. This is optional but listed in the SIM-160 plan as "SIM-161 should". It is cheap to add in `createRoomMusicSync.schedule`, using `workDateUtc7` / a next-midnight helper in `src/lib`. The alternative is to accept up to one track (at most 10 min) of play past midnight and record that as a follow-up.

8. **Placement and overlap with SIM-159.**
   - `CheckinPage.tsx` is a big file. The `topRight` slot holds `MuteButton` and `NowPlaying` (lines 635-644). SIM-159's `MusicPanel.tsx` is opened from the jukebox. A lounge has no usable jukebox, so SIM-161's `LoungePanel.tsx` needs its own always-available entry. The simplest is a panel or card on the check-in view, shown only when `state.source === "lounge"`.
   - Both tickets touch `CheckinPage.tsx`, `src/ui/copy/music.ts`, and probably `src/ui/music/room-music-api.ts`. Expect merge conflicts. Keep SIM-161's CheckinPage change to a few lines (render `<LoungePanel .../>`), put the logic in `LoungePanel.tsx` or a hook (`useLoungeQueue.ts`), and add copy under a separate `musicCopy.lounge` key.
   - SIM-159 and SIM-161 should agree on the shared bits. SIM-159's "add from the library (shown tracks only)" with search is the same picker as the lounge's. Ask the planner to build one shared `TrackPicker` (or search helper) in whichever ticket lands first and import it from the other. If SIM-159 is in the same batch, put the picker in a neutral file (`src/ui/music/TrackPicker.tsx`) and name it in both plans.
   - `NowPlaying.tsx` and its `nowPlaying(title, artist, status)` copy don't show "added by". The lounge panel needs its own now-playing line with the adder from `queue[0].addedBy.name`.

9. **UI detail needed by ACs.**
   - Visibility rules:
     - Panel: any viewer when `source === "lounge"` and the state is loaded.
     - "Add track": `checkedInHere`.
     - Remove: `tier === "admin"` (via the `canManageMusic(tier)` helper, `music-state.ts:9`). This includes the D86 super-admin only if the tier reads "admin" for them. Confirm how the UI tier is derived for the super-admin grant.
   - 390 px usability: the panel should be a bottom sheet, dialog or collapsible card. Touch targets are at least `min-h-11`, as `MuteButton` does. Label every control (adder name and track in the remove button's accessible name, e.g. "Remove <title> added by <name>"). Use `role="status"` / `aria-live="polite"` for the refusal and success messages, and keep focus management after remove, as `focusTargetAfterLeave` does for the library. Reuse the project's `Dialog` pattern from `RenameDialog` / `UploadDialog` if the picker is a dialog.
   - Refusal messages for `queue_limit` (10), `already_queued`, `queue_full` plus `not_checked_in(_here)`, `track_hidden` and `not_a_lounge`. For stale-state codes (`not_a_lounge`, `track_hidden`, `not_found`) also refresh music and the list.
   - Disable "Add" per track while that POST is in flight (the lock pattern is `runRowAction` in `useMusicRows.ts`). A re-send is harmless server-side (`already_queued`), but the user should not see a spurious error. Treat a double-click's `already_queued` after a success as benign, or prevent it with the lock.
   - Showing pending status: the picker can mark tracks already in the queue (from `queue[].track.id`) and disable them, giving a clear client-side hint before the server's `already_queued`.

10. **Tests.** The ticket's "route handler tests for every refusal code" is already covered by SIM-160 (`queue-routes.test.ts`, `lounge.db.test.ts`). SIM-161 is UI only. Its tests should cover:
    - A pure gate/plan function, e.g. `lib/music/sync.ts::loungeHears` or `playbackPlan(dto, {hear})`, with table tests for jukebox vs lounge, checked in here / elsewhere / none, stopped, null track.
    - The picker search, filter and disabled-state functions.
    - `queueErrorMessage` mapping, and the `room-music-api` add/remove/validState tests (same style as `room-music-api.test.ts`).
    - Component tests (`LoungePanel.test.tsx`) for visibility per role (viewer, checked-in member, Admin), as in `MuteButton.test.tsx` / `NowPlaying.test.tsx`.
    - A player or `useMusicListening` test that a silent plan stops audio on check-out.

### Recommendations (each tied to an acceptance criterion)

- **AC1, panel for every viewer:**
  - Add `src/ui/music/LoungePanel.tsx` with props `{state: MusicStateDto | null, checkedInHere: boolean, isAdmin: boolean, ...}`.
  - Render it from `CheckinPage` only when `state?.source === "lounge"`. Keep the CheckinPage diff small.
  - Show now playing with "added by", and the queue in order as an ordered list, with adder names. Mark the head as "Now playing".
- **AC2, add:**
  - Add a searchable shown-tracks picker. Fetch the library lazily on open, not on every page load.
  - On POST success call `music.refresh()` and show a status message. On refusal show the mapped copy, without closing the picker on a domain refusal.
- **AC3, remove:**
  - Show remove only for `isAdmin`. Per item `DELETE`, then refresh. Treat 200-on-gone as success.
  - Add `queueRemove` copy with an accessible name including title and adder.
- **AC4, hearing:**
  - Replace `playbackPlan` so the lounge plays only when the viewer is checked in there, e.g. `playbackPlan(dto, {inLounge: boolean})`. It treats the jukebox as before and the lounge as playable only if `inLounge`.
  - Make `useMusicListening` take `checkedInHere` (= `canSteer`-style `my?.roomId === roomId`) and re-run `setState` when it changes. The player needs no change.
  - Keep the volume at full (no falloff) for the lounge.
  - Show a note when the viewer can see but not hear the lounge ("Check in to this room to listen").
- **AC5, a11y and 390 px:**
  - Use native buttons and list semantics, labelled controls, `aria-live` for messages, and a dialog or sheet for the picker. Reuse the existing dialog primitives.
- **Copy and layers:**
  - All strings go in `src/ui/copy/music.ts` (D36), under a `lounge` key.
  - `src/ui` may import only `@/lib`, never server code (R1).
  - Run `pnpm check:layers`, `typecheck`, `test`, `format:check`.
- **Scope:**
  - Do not touch `src/server/**`. SIM-160 already covers the API.
  - Do not build the room toggle (slice 2).
  - Voting, reordering and member skip stay out (§10).

### Risks

- **R-conflict with SIM-159:** shared files are `CheckinPage.tsx`, `copy/music.ts`, `room-music-api.ts`, `music-state.ts` and the track picker. The plans must say which ticket creates the shared picker and search helper, and must not both add one. Check the final SIM-159 plan before finalising this one.
- **R-gate correctness:** if the "checked in here" signal lags (the `myPresence` poll), audio may start or stop late on check-in or out. Verify that check-in/out invalidates `myPresence` immediately. If not, drive the gate from the same source that drives `steer`.
- **R-autoplay:** a member who checks in later must still pass the browser gesture rule. The existing `needs-gesture` / mute-button flow covers this, but check that the `waiting` branch triggers when audio starts after a check-in rather than after a click. Listening is off by default (PRE-13), so most members will hear nothing until they press Music. State that in the copy, e.g. "Turn on Music to listen".
- **R-midnight / stale:** the client may play up to one track past the UTC+7 midnight unless the optional re-read at midnight is added.
- **R-tier detail:** hidden tracks are returned to Admins by the library API. If the picker forgets to filter, an Admin gets 422 `track_hidden`. Test it.
- **R-large state:** `queue` can hold up to 50 items, each with a track DTO. Fine for a list, but render it plainly (no virtualisation) and don't re-fetch the library on each queue change.
- **R-untestable by UI:** with no room toggle in the UI, manual testing needs a SQL update on a local DB. Say so in the ticket's verification section. Ming must not expect to mark a lounge from the UI until slice 2 exists.

### Open questions for the planner / Ming

1. **Placement:** is the lounge panel a permanent card on the check-in view (my default) or a button next to `MuteButton` that opens a sheet? The spec says "On a lounge's check-in view every member sees now playing and the queue", which favours something always visible.
2. **Midnight re-read:** include the `min(track end, next UTC+7 midnight)` re-read now, or log a follow-up? (Recommend include; it is small and pure.)
3. **Shared picker:** which ticket (SIM-159 or SIM-161) creates the shared track picker and search helper? (Recommend whichever lands first, with the other importing it.)
4. **Super-admin tier in the UI:** does the UI's `tier` read `"admin"` for the D86 super-admin so that remove shows for them? The server allows it. Confirm in the planner's read of the tier helper.
5. **Slice 2 status:** the room toggle is a separate ticket. Is it scheduled before manual verification of SIM-161? If not, state the SQL workaround in the ticket.

Key files:
- work/tickets/SIM-161/ticket.md
- work/tickets/SIM-160/plan.md
- src/lib/music/sync.ts (line 21-29 `playbackPlan`)
- src/lib/music/types.ts
- src/server/music/lounge.ts
- src/ui/music/player.ts
- src/ui/music/useMusicListening.ts
- src/ui/music/useRoomMusic.ts
- src/ui/music/room-music-api.ts
- src/ui/music/music-api.ts
- src/ui/music/music-state.ts
- src/ui/music/NowPlaying.tsx
- src/ui/music/MuteButton.tsx
- src/ui/checkin/CheckinPage.tsx (lines 326-327, 342-343, 635-644)
- src/ui/copy/music.ts and src/ui/copy/api.ts
- work/tickets/SIM-159/ticket.md
