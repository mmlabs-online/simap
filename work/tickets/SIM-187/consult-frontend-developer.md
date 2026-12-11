# Consult — frontend-developer — SIM-187

## Findings

**Panel and data flow**
- `LoungePanelView` and `LoungePanel` are in `src/ui/music/LoungePanel.tsx`. The view is at :52 and the wrapper at :213. `src/ui/checkin/CheckinPage.tsx:814-823` mounts `LoungePanel` as the `lounge` slot of `MusicPanel` (:804). It passes `checkedInHere={steer}`, `isAdmin`, `loungeApi`, `musicApi`, `refresh` and `refreshPresence`.
- State flows from `useLoungePanel.ts:17-70`. It holds `ui`, `query`, `addOpen`, and the lazy `useTrackLibrary(o.musicApi)` library. It also builds the actions through `createLoungeActions` (`lounge-actions.ts:23`).
- Queue state comes from `music.snapshot?.state` (`MusicStateDto`) in `CheckinPage.tsx:816`, refreshed through `refresh`.
- `loungeView` (`src/lib/music/lounge-view.ts`) supplies `canAdd`, `canRemove`, `full`, `queuedTrackIds` and the head item.
- The Add section is a toggle button plus a `TrackPicker` (`LoungePanel.tsx:133-152`, `AddSection` :166). Members who aren't checked in see only the `copy.checkInToListen` text (:151). The upload control belongs in the `v.canAdd` branch.

**Uploader and time: what the client has today**
- Queue items (`LoungeItemDto`, `src/lib/music/types.ts:69-73`) carry `addedBy: {memberId, name}` and a `JukeboxTrackDto` (`id`, `title`, `artist`, `durationMs`). They carry no upload time and no `source`.
- `LoungePanel.tsx:107-113` already renders "added by name · duration · position". Added-at time is not available on queue items, and the `LoungeItemDto` has no field for it. Showing "uploaded at" on queue items needs one of two things. One is adding a field to the DTO, which touches the server. The other is joining to the library track client-side by `track.id` (`MusicLibraryTrackDto.uploadedAt`). The join only works once the library is loaded, and it is loaded lazily only when Add is opened (`useLoungePanel.ts:64-67`).
- Library tracks (`MusicLibraryTrackDto`, `types.ts:45-49`, from `GET /api/music/tracks`, `listTracks` in `src/server/music/library.ts:61-88`) have `uploadedBy` (a sub), `uploadedByName` (nullable), `uploadedByDeactivated`, `uploadedAt` and `source`. `TrackPicker` and `LoungePanelView` don't show them yet.
- For non-admins the library GET returns shown tracks only (`src/app/api/music/tracks/route.ts:20`).

**Own-upload detection (needed for "Delete my upload")**
- `track.uploadedBy` is the JWT sub (joined as `m.sub = t.uploaded_by`, `library.ts:74`). `addedBy.memberId` on queue items is a member id. The client knows its own `memberId` from `api.me()` (`src/ui/checkin/useChatPanel.ts:40,108`, `ChatMe`). I found no client-side value of the sub in `src/ui/music`. So the client can't match "mine" from `uploadedBy` directly.
- The server decides ownership in `DELETE /api/music/tracks/[id]` (`src/app/api/music/tracks/[id]/route.ts:32-49`, `deleteTrack` with `{sub, isAdmin}`). A non-owner gets 422 `not_allowed`.
- `source` is on the DTO, so "own lounge upload" can be shown only for `source === "lounge"`.

**Quota used**
- No endpoint exposes the member's own quota used. `memberBytesUsed` (`src/server/music/tracks.ts:50`) is called only inside `storeTrack` (`library.ts:128`) to refuse with `member_quota`. `MUSIC_LIMITS.memberBytes` (100 MB) is in `src/lib/music/types.ts:26`.
- `GET /api/music/tracks` returns only org-wide `usedBytes` and `limitBytes` (`MusicLibraryDto`, `types.ts:51-55`), which is the library total.
- The 201 upload response `{track, state}` (`LoungeUploadDto`, `types.ts:58`) has no quota field.
- Without a server change, the client can only estimate the member's own usage. It would sum `sizeBytes` of library tracks where `source === "lounge"` and the uploader is the member. That has two flaws. Matching on `uploadedBy` has the sub-versus-memberId problem above. And a non-admin's library excludes hidden tracks, although the server quota counts hidden ones (`tracks.ts:49`).

**Reusable pieces**
- Delete: `src/ui/music/DeleteDialog.tsx` is a pure view taking `track`, `error`, `deleting`, `onClose`, `onSubmit`. It is built on `EntityFormDialog`, and its copy is `musicCopy.delete`. `createMusicApi().remove(id)` (`src/ui/music/music-api.ts:47`) is already wired into the panel as `musicApi`, so no new API is needed.
- Upload form: `UploadDialog.tsx` and `useMusicUpload.ts` post to `/api/music/tracks` (the Admin route, `music-api.ts:69-96`). They use `uploadGate(form, {usedBytes, limitBytes})` (`music-state.ts:101-107`), which checks the org-wide limit. Reuse `emptyUploadForm`, `uploadQuery` and `uploadOutcome` where they fit. The member upload needs a new `loungeApi.upload(roomId, …)` hitting `POST /api/rooms/{id}/music/queue/upload`. `src/ui/music/lounge-api.ts` has no such method yet. The route's query keys are `title`, `artist` and `licence` (`src/lib/validate/music.ts:23`, `MEMBER_UPLOAD_CONTENT_TYPES` :32). The body is the raw file with an audio content type, MP3 only, and the response is `{track, state}` rather than the state alone, so the existing `call()` helper in `lounge-api.ts` (which expects state) can't be reused as is.
- `src/ui/copy/api.ts:139` already has a message for `member_quota`. Add copy for the new strings under `musicCopy.lounge` in `src/ui/copy/music.ts`.

## Recommendations
1. AC "own quota used": add a small server read, for example `memberUsedBytes` and `memberLimitBytes` on `GET /api/music/tracks` (additive, for non-admins) or a field on the upload and library responses. The server already has `memberBytesUsed`. Without it the number shown would be wrong for hidden tracks. This is a server change inside the ticket's AC, so confirm that it is in scope (R4).
2. AC "queue items show who and when": add `addedAt` to `LoungeItemDto` and to the queue read, or join to the library by `track.id`. Prefer the DTO field, since the queue works without the lazy library load. Library tracks already have `uploadedByName` and `uploadedAt`, so show them in `TrackPicker`.
3. AC "delete only mine": expose the own flag from the server (for example `mine: boolean` on library tracks and queue items). That avoids the sub-versus-memberId mismatch and handles Admin cleanly. If the DTO stays unchanged, ownership would need the sub on the client.
4. Reuse `DeleteDialog` and `musicApi.remove`. After a delete, run `reloadLibrary` and `refresh` (the actions at `lounge-actions.ts:23` already take both).
5. Add `loungeApi.upload`, a `useLoungeUpload` hook modeled on `useMusicUpload`, and an upload form inside the `canAdd` section. The licence checkbox must gate the submit. Map refusal codes through the existing `api.ts` copy. Keep targets at least 44 px and make the form wrap at 390 px, as the `LoungeQueueButton` does.

## Risks
- A client-only quota estimate would be wrong for members with hidden tracks, and wrong whenever the sub cannot be matched.
- Adding fields to `MusicStateDto` and `LoungeItemDto` touches the validators (`validState` in `room-music-api.ts`) and the existing tests. Make the new fields optional-tolerant (expand then contract).
- The upload response's `state` can be null in some cases (`LoungeUploadDto`; the route falls back to `readMusic`). After upload, call `refresh` in addition to using the returned state.
- The member DELETE refusal is 422 `not_allowed`, not 403 (R7). Copy for `not_allowed` must read naturally in this context.
- Deleting a track that is in the queue: check what the server does to a pending queue item. I did not verify this.

## Open questions
- Is a server change to expose the member's own quota (and the mine flag) in scope for SIM-187? The ticket's "Risks: None" doesn't foresee it, and the depends-on tickets don't provide it.
- Should queue items show an absolute time or a relative one ("5 min ago")? Does copy for either exist yet in `src/ui/copy/music.ts`?
- Should an Admin see "Delete" on every lounge track in this panel? Admins have the Music page (SIM-186), and the ticket says "delete my upload" only.

Key files: `src/ui/music/LoungePanel.tsx`, `src/ui/music/useLoungePanel.ts`, `src/ui/music/lounge-api.ts`, `src/ui/music/DeleteDialog.tsx`, `src/lib/music/types.ts`, `src/server/music/tracks.ts`, `src/server/music/library.ts`, `src/app/api/rooms/[id]/music/queue/upload/route.ts`.
