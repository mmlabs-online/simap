# Consult — frontend-developer — SIM-159

## Findings

**Ticket and spec.** SIM-159 is a UI-only ticket. It builds `src/ui/music/MusicPanel.tsx` and adds strings to `src/ui/copy/music.ts`. The spec (PRE-14 Where, Controls, Order, Idempotent) is consistent with the ticket. Its Admin-only rule includes the D86 super-admin grant, which the server handles through the tier.

**Hook already in place (SIM-156).**
- `src/ui/checkin/CheckinPage.tsx:421` has `const openMusicPanel = () => {};`, and line 440 carries the comment "SIM-159 fills the open hook".
- It is passed as `jukebox.onOpen` into the RoomMap props, which feed `src/ui/roomlayout/JukeboxOverlay.tsx`. That overlay is a button with `aria-haspopup="dialog"`.
- The same page already has `music = useRoomMusic(roomMusicApi, roomId, {live})` (line 342). `music.snapshot.state` is a `MusicStateDto` holding `track`, `status`, `playlist: JukeboxTrackDto[]`, `source`, `hasJukebox` and `queue`.
- The `music` signal already calls `music.refresh()` (line 239). The panel can be a pure view of `music.snapshot`, which satisfies the "updates after a `music` signal" criterion with no new subscription.
- `tier = useSession()?.tier` is already at line 221. Gate the controls on `tier === "admin"`.

**Server contract (all merged).** The full list of endpoints and bodies:
- `POST /api/rooms/:id/music/play` and `/pause`: no body.
- `POST .../skip`: `{trackId}`, the track the Admin saw as current.
- `POST .../pick`: `{currentTrackId: uuid|null, trackId}`.
- `POST .../playlist`: add, `{trackId}`.
- `DELETE .../playlist/:trackId`: remove.
- `PUT .../playlist/order`: `{trackIds}`, which must name exactly the current entries.
- Success responses return a `MusicStateDto` with `Cache-Control: no-store`.
- Non-Admins get 422 `not_allowed`, checked before any DB access.
- Admin check: `src/app/api/rooms/[id]/music/control.ts` and `playlist/edit.ts`.
- Every refusal and error code:

| Code | Status | Raised by |
|---|---|---|
| `no_jukebox` | 409 | control and edit |
| `playlist_empty` | 409 | play |
| `room_disabled` | 422 | control |
| `playlist_full` | 409 | add |
| `playlist_changed` | 409 | reorder |
| `track_hidden` | 422 | add |
| `not_found` | 404 | all |
| `invalid_request` | 400 | all |
| `unavailable` | 503 | all |

- Idempotency: a duplicate add, an absent remove and a same-order reorder are 200 no-ops (`src/lib/music/playlist.ts` `planEdit`). Skip and pick are 200 no-ops when the current track has changed.

**Gap against the acceptance criteria.** The ticket says server refusals include "duplicate", but a duplicate add is a silent 200 no-op and there is no duplicate error code. The UI should hide or disable "add" for tracks already in the playlist. That also covers the "shown tracks only" scope, since the Admin library list includes hidden tracks.

**Client API gap.** There is no client for the control and playlist routes.
- `src/ui/music/room-music-api.ts` only has `read` and `audio`.
- `src/ui/music/music-api.ts` covers the library only, with `load`, `rename`, `setHidden` and `upload`.
- Both use `apiCall` from `../mapItems/map-items-api`, which resolves to `{ok:true,value}` or `{ok:false,code}` and never throws.
- The planner needs to add `play`, `pause`, `skip`, `pick`, `addToPlaylist`, `removeFromPlaylist` and `reorderPlaylist` with the same pattern. The `validState` guard in `room-music-api.ts` should be reused to parse the returned state.
- Add tests next to it in the style of `room-music-api.test.ts`.

**Error copy.**
- `src/ui/copy/api.ts` already has `no_jukebox`, `playlist_empty`, `playlist_full`, `playlist_changed`, `room_disabled` and `track_hidden`.
- `not_allowed` there reads "This action is not allowed." The shared `apiErrorMessage` in `src/ui/copy/api.ts` is reusable, and `musicCopy.errors` is a per-feature override map.
- UI strings for the panel (headings, button labels, aria labels, empty states) must go in `src/ui/copy/music.ts` (D36). Today `musicCopy` has `jukebox`, `listen` and library strings, but nothing for the panel.

**Library list for "add".** `GET /api/music/tracks` is readable by any member and returns hidden tracks only for Admins (`src/app/api/music/tracks/route.ts:15-20`). It is already exposed as `createMusicApi(fetcher).load()` and the existing `useMusicRows.ts` consumes it. For "add from library (shown tracks only)", filter `tracks` to `!hidden` and exclude ids already in `state.playlist`.

**Dialog pattern to copy.** `src/ui/seats/SeatDetailPanel.tsx` uses a native `<dialog>` (focus trap, Esc, inert background) and has a close-focus-return helper. `src/ui/EntityFormDialog.tsx` is another model. Other pieces of the existing UI are `Button` and `IconButton` (`src/ui/Button`), `Icon`, and `CLIP` for text truncation. The jukebox button has `aria-haspopup="dialog"`, so the panel should be a real dialog and return focus to that opener (`data-map-jukebox`).

**Reorder.**
- A pure helper to move an entry up or down and produce the `trackIds` array belongs in `src/lib/music/` (for example next to `playlist.ts`) with unit tests.
- Keyboard reorder should use explicit "Move up" and "Move down" buttons per row, with aria labels naming the track and position, and an `aria-live` announcement. Avoid drag-only interaction.
- PUT `order` must send exactly the current ids, so send the array derived from the latest `state.playlist`. A 409 `playlist_changed` should trigger a refresh.

## Recommendations
1. **MusicPanel (AC1, AC4, AC5).**
   - Props: `{state, tier, api, onClose, onChanged}`.
   - Render a native `<dialog>` with the title, artist and a text "Playing" or "Paused" status. Do not rely on colour or icon alone.
   - Show a "Nothing playing" state, and an empty-playlist state.
   - Highlight the current entry with `aria-current="true"`.
   - Render the playlist as an `<ol>` in order.
   - Do not rely on the panel holding its own state copy. Read `music.snapshot.state` from the page so a `music` signal refreshes it.
   - Close on `state.hasJukebox === false` or `source !== "jukebox"`, or show the no-jukebox message.
   - Make it usable at 390 px: full-width sheet, wrapping rows, 44 px touch targets, no horizontal scroll.
2. **Admin controls (AC2).**
   - Show controls only when `tier === "admin"`. Do not render controls to Manager or User at all, and do not merely disable them.
   - Controls are a Play/Pause toggle (state-driven), Skip (uses `state.track.id`), a per-row "Play now" (pick with `currentTrackId = state.track?.id ?? null`), per-row Remove, per-row Move up and Move down, and an "Add track" picker.
   - Skip is only enabled while playing or paused with a track.
   - After a successful call, push the returned `MusicStateDto` into the page state (or call `music.refresh()`) instead of waiting for the signal. Do not rely on `music.refresh` alone for an echo of your own action.
   - Disable the control while a call is in flight to avoid double sends.
3. **Errors (AC3).**
   - Map codes through `apiErrorMessage` plus `musicCopy.errors` overrides, shown in a `role="alert"` region inside the dialog.
   - On `playlist_changed`, `not_found` and `no_jukebox`, also refresh the state.
   - Because duplicate is a no-op rather than an error, prevent it in the picker and mention that in the plan.
   - A 100-entry state should disable Add and show the playlist-full copy.
4. **Wiring in CheckinPage.**
   - Replace the `openMusicPanel` stub with state (`musicPanelOpen`) and render the panel.
   - The panel should only mount for the jukebox source.
   - Do not touch `NowPlaying`, `useMusicListening` or the lounge. SIM-161 owns the lounge queue panel.
   - Keep imports within R1: `src/ui/**` may import `src/lib/**` only, and imports use the `@/` alias.
5. **Tests.**
   - Add unit tests for the reorder helper, the new API client methods (request path, method and body, and code passthrough), and the panel (render as User vs Admin, refusal messages, keyboard reorder).
   - The ticket's "route handler tests for every refusal code" are already covered by the SIM-157 and SIM-164 route tests (`music-routes.test.ts`, `playlist-routes.test.ts`). The planner should say so rather than duplicate them.
   - Follow the style of `NowPlaying.test.tsx` and `JukeboxOverlay.test.tsx`.
   - Run `pnpm typecheck`, `pnpm check:layers`, `pnpm test` and `pnpm format:check`.
6. **Manual check.** Walk the acceptance criteria with an Admin and a User under `pnpm dev`, and also at a 390 px viewport with keyboard-only navigation.

## Risks
- **Reorder races.** A concurrent edit by another Admin makes `playlist_changed` (409). The UI must refresh and not retry silently.
- **Skip and pick staleness.** If the current track changes between the Admin's view and the click, the server no-ops with 200 and the UI looks unresponsive. Refresh from the returned state so the user sees what actually plays.
- **Re-send on 401/403.** `apiFetch` re-sends once on 401/403. All server calls are idempotent by design, so this is safe.
- **Hidden-track edge.** A track hidden after the library list was loaded gives 422 `track_hidden` on add. The picker list can be stale, so refresh it on that error.
- **Focus management.** When the dialog is open and the state updates on a signal, make sure focus is not stolen from the control the user is on (see the `focusSignal` approach in `SeatDetailPanel`). Removing an entry or the playing entry can leave focus on a removed node, so move focus to a sensible neighbour or to the list heading.
- **Out of scope.** The lounge queue panel (SIM-161) and the music mute button (D174, `MuteButton`) are out of scope. Do not bleed into the lounge while wiring `source`.

## Open questions
1. Where should the Admin pick-and-add library list load? In `MusicPanel` through `createMusicApi.load()` on open (an extra request per open, but only for Admins), or from a shared hook? Suggest: Admin only, on demand when the add picker opens.
2. Should the panel stay open when `state.hasJukebox` turns false (jukebox removed from layout), or close itself with a message? Suggest closing with a short notice.
3. The ticket lists "duplicate" among server refusals, but the server never refuses a duplicate add (200 no-op). Confirm the plan should hide or disable already-added tracks and not show a duplicate message.
4. Is a remove confirmation needed? Spec and ticket say none. Suggest none, since remove is cheap to undo by re-adding, though it loses the order position.

Key files: work/tickets/SIM-159/ticket.md, src/ui/checkin/CheckinPage.tsx (lines 221, 239, 341-343, 421, 440-446), src/ui/music/room-music-api.ts, src/ui/music/music-api.ts, src/ui/copy/music.ts, src/ui/copy/api.ts, src/ui/roomlayout/JukeboxOverlay.tsx, src/ui/seats/SeatDetailPanel.tsx, src/lib/music/types.ts, src/lib/music/playlist.ts, src/app/api/rooms/[id]/music/control.ts.
