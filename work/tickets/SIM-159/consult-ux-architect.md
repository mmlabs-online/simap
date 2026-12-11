# Consult — ux-architect — SIM-159

## Findings

**Ticket / spec.** SIM-159 (BACKLOG, M, ui/ux, no gate) is UI-only: `src/ui/music/MusicPanel.tsx` plus `src/ui/copy/music.ts`. Spec PRE-14 *Where, Controls, Order, Idempotent* is at spec-v1.md lines 1776-1787. D173 and D174 are the decision records. All backend pieces already exist.

**Hook point.**
- `src/ui/checkin/CheckinPage.tsx:421` has `const openMusicPanel = () => {};`. The comment at line 440 says "SIM-159 fills the open hook".
- It is passed as `presenceView.jukebox.onOpen` to `JukeboxOverlay` (`src/ui/roomlayout/JukeboxOverlay.tsx`). That is a native button with `aria-haspopup="dialog"`, so Enter and Space already work.
- Opening needs `useState<boolean>` in CheckinPage and a mounted `<MusicPanel>`.
- Focus must return to the `[data-map-jukebox]` button on close.

**State source.**
- `useRoomMusic(roomMusicApi, roomId, {live})` (`src/ui/music/useRoomMusic.ts`) already gives `music.snapshot.state: MusicStateDto` in CheckinPage. That DTO carries `status`, `track`, `playlist: JukeboxTrackDto[]` (shown tracks only, in order), `hasJukebox` and `source`.
- `music.refresh` is wired to the `music` signal at CheckinPage lines 239 and 189. The panel therefore updates without a reload by rendering from `music.snapshot`. It needs no new subscription.
- `queue` is for the lounge only (SIM-161, out of scope). The panel should show the jukebox playlist only when `state.source === "jukebox"`.

**Role.**
- `const tier = useSession()?.tier` already exists at CheckinPage:221. Use it with `atLeast(tier, "admin")` from `@/lib/auth/tier`. Check this is lib code, not server code (R1). The panel gets `isAdmin` as a prop.
- The D86 super-admin grant gives Admin tier, so the same check covers it.

**API (all exist, Admin only).**
All routes are under `/api/rooms/{id}/music`.

| Action | Route | Body |
|---|---|---|
| read | `GET /` | none |
| play | `POST play` | none |
| pause | `POST pause` | none |
| skip | `POST skip` | `{trackId}` (the current track) |
| pick | `POST pick` | `{currentTrackId, trackId}` (see `validatePickBody` in `src/lib/validate/music`) |
| add | `POST playlist` | `{trackId}` |
| remove | `DELETE playlist/{trackId}` | none |
| reorder | `PUT playlist/order` | `{trackIds}` (the full list) |

- Library for the add picker: `GET /api/music/tracks` through `createMusicApi.load()` in `music-api.ts`. It returns `MusicLibraryDto`, which includes hidden tracks, so the picker must filter `!hidden`. Check whether that route is Admin-only; the Music page says "Only an Admin can manage the library". If so, the picker only ever shows for Admins, which fits.
- The client has no wrappers for the control or playlist routes. `room-music-api.ts` has only `read` and `audio`. `createRoomMusicApi` returns `MapItemsResult` through `apiCall`, and every method resolves and never throws. Add `play`, `pause`, `skip`, `pick`, `addTrack`, `removeTrack` and `reorder` there, or in a new `playlist-api.ts`, with tests in the style of `room-music-api.test.ts`.
- The control and edit routes return `r.value` JSON. I did not read the shape. The planner should read `controlJukebox` and `editPlaylist` return values. The probable shape is a `MusicStateDto`, which could be applied directly or followed by `music.refresh()`.

**Refusal codes.**

| Code | Source | Status |
|---|---|---|
| `not_allowed` | route wrapper | 422 |
| `playlist_empty` | play | 409 |
| `no_jukebox` | control and edit | 409 |
| `room_disabled` | control | 422 |
| `playlist_full` | add at the 100 cap | 409 |
| `track_hidden` | add | 422 |
| `playlist_changed` | reorder when the list no longer matches | refusal from `planEdit` (status not checked) |
| `not_found` | track or room | 404 |
| `invalid_request` | bad body | 400 |

- A duplicate add is a 200 no-op by design (`planEdit` returns noop; R7 idempotence). The AC "duplicate" message is therefore a UI-side matter: disable "Add" for tracks already in the playlist, and show a neutral "already in the playlist" note if one is added anyway. No server refusal exists for it.
- Skip and pick are a 200 no-op when the track is no longer current. The UI should refresh and show nothing alarming.
- `musicCopy.errors` currently has library codes only. Add the playlist and control codes to it, or to a new `musicCopy.panel.errors`. Unknown codes need a generic fallback. There is a `ui/copy/api.ts` with jukebox mentions that is worth a look for shared fallbacks such as `unauthenticated` and `unavailable`.

**Pure logic (tests).**
- Reorder should be a pure `moveEntry(ids, from, to)` helper in `src/lib/music/` (for example in `playlist.ts`), with unit tests. Keyboard reorder should use "Move up" and "Move down" buttons per row, `aria-label` with the title, and a polite live-region announcement ("Moved X to position 3 of 10"). Drag and drop is not needed. Sending a full `trackIds` array on every move suits this.
- Avoid concurrent edits clobbering each other: serialise calls with a `busy` flag. This also matches what `mover.busy` does in CheckinPage.

**Dialog pattern.** Existing dialogs to copy for focus trap, Escape and focus return: `src/ui/EntityFormDialog.tsx`, `src/ui/seats/SeatDetailPanel.tsx`, `src/ui/checkin/EmojiPicker.tsx`. At 390 px the panel should be a full-width bottom sheet or a full-screen dialog, with a scrollable playlist (up to 100 rows). The panel should be a `role="dialog"` with `aria-labelledby`.

## Recommendations
1. AC1: build `MusicPanel` with props `{state: MusicStateDto | null, isAdmin, api, onClose, onChanged}`. Show the title, the artist (`noArtist` fallback), and "Playing" or "Paused" or "Stopped". Show the ordered playlist with the current row marked (`aria-current="true"`). Show empty-state copy. If `!hasJukebox`, show "no jukebox".
2. AC2: render the controls only when `isAdmin`. Put the Admin-only code in a separate `MusicAdminControls` subcomponent so Managers and Users do not render it at all. Cover this with tests.
3. AC3: map error codes through `musicCopy`, show the message in `role="alert"` inside the panel, and refresh state after any failure so the view is not stale.
4. AC4: use `music.snapshot` as the single source. Pass `music.refresh` as `onChanged` for after-write refreshes. Add a test that a new snapshot re-renders the panel.
5. AC5: add tests with React Testing Library in the existing style (`JukeboxOverlay.test.tsx`, `UploadDialog.test.tsx`): keyboard reorder, labels, focus return. Verify 390 px in `pnpm dev` by hand.
6. Keep the library fetch lazy: load it only when an Admin opens "Add from library". Show the empty-library state and the full-playlist state ("100 of 100") with Add disabled.
7. All copy goes in `src/ui/copy/music.ts` (D36). R1: the UI imports only `lib` and `ui`. The CheckinPage mount lives in `pages`. Run `pnpm check:layers`.
8. Test plan note: the ticket's "route handler tests for every refusal code" are already covered by the existing `music-routes.test.ts` and `playlist-routes.test.ts`. Confirm that coverage and do not duplicate it. This ticket's new tests should be UI and pure-function tests, and the client API wrappers.

## Risks
- The `playlist_changed` refusal on reorder can happen when a second Admin edits at once, or when a track is hidden meanwhile. The UI must refresh and tell the Admin the list changed, not retry blindly.
- Skip and pick use the track the Admin saw as current, so the panel must send `state.track.id` from the snapshot at click time. A stale snapshot after a track end gives a harmless no-op, but an Admin could think skip did nothing. Refresh immediately after the call.
- `apiFetch` re-sends once on 401/403 (R7). The server routes are idempotent, so this is safe, but the UI must not show a double-failure.
- The `Admin tier` check in the client is only for display. The server still enforces it (422 `not_allowed`), so no security risk. Managers who somehow reach a control get `not_allowed`.
- The playlist is capped at 100 rows. Render every row without virtualisation; this is fine at that size, but keep rows light for 390 px.
- The panel is a modal dialog above a map with the keyboard-steering character (`move` handle). Make sure key handling (arrows) inside the panel does not move the character. Check how `ChatComposer` and `EmojiPicker` guard against this.
- `useRoomMusic` returns `null` snapshot until the first read and for other rooms, so handle the `null` state (loading).

## Open questions
1. What do the control and playlist routes return, and does the client apply it directly or only refresh? (I did not read `controlJukebox` and `editPlaylist` return values; the planner should read `src/server/music/playback.ts` and `playlist.ts`.)
2. Is `GET /api/music/tracks` Admin-only? The Music page says so. If a Manager could call it, the picker still only shows for Admins, so this does not change the design.
3. Duplicate message: confirm that disabling "Add" for tracks already listed, plus a neutral "already in the playlist" note, satisfies the AC wording "duplicate", since the server returns 200 for it.
4. Reorder UX: confirm Move up and Move down buttons are enough for "keyboard-operable (reorder too)", with no drag and drop in this ticket. Is "Move to top" worth adding? I recommend leaving it out.
5. Should the panel show a Stopped state, and should the Play button be disabled when the playlist is empty? Spec says `playlist_empty` is the server refusal. I recommend leaving Play enabled and showing the message (AC3 expects the message to be reachable), or disabling it with an explanation. This is a planner call.
6. Does the panel also show for a lounge room (source `lounge`, `hasJukebox` false)? PRE-15 and SIM-161 own the lounge panel. I recommend showing the panel only when the jukebox is placed, and leaving the lounge branch to SIM-161.

Key files:
- work/tickets/SIM-159/ticket.md
- src/ui/checkin/CheckinPage.tsx (lines 221, 239, 340-343, 421, 441-446)
- src/ui/roomlayout/JukeboxOverlay.tsx
- src/ui/music/useRoomMusic.ts
- src/ui/music/room-music-api.ts
- src/ui/music/music-api.ts
- src/ui/copy/music.ts
- src/lib/music/types.ts
- src/lib/music/playlist.ts
- src/app/api/rooms/[id]/music/control.ts
- src/app/api/rooms/[id]/music/playlist/edit.ts
