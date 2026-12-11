# Consult — ux-architect — SIM-187

## Findings
- The queue panel is `MusicPanel.tsx` (a modal `<dialog>`, `max-w-md`, `px-6`, scrolling body, lines 91-116). It hosts `LoungePanelView` through the `lounge` slot (`MusicPanel.tsx:118`, `LoungePanel.tsx:52`).
- The panel already follows an expand/collapse pattern for "Add track": a tonal button with `aria-expanded` and `aria-controls` (`LoungePanel.tsx:133-149`).
  - `v.canAdd` gates the section, with a "check in" note otherwise (`:150-152`).
  - The panel has its own `role=alert` error slot and an sr-only `aria-live` slot (`:154-161`).
- Queue items show `addedBy.name`, duration and position (`LoungePanel.tsx:107-113`). They carry no uploader or time.
  - `LoungeItemDto` is `{id, track: JukeboxTrackDto, addedBy}` (`src/lib/music/types.ts:61-73`) and has no `uploadedAt` or `uploadedByName`.
  - The spec requires "now playing (added by, uploaded by and when)" (`docs/spec-v1.md` PRE-15 *Queue panel*, ~:1964). SIM-187 therefore needs a DTO/server change. Is that in scope? See Open questions.
- `TrackPicker` rows show only title and artist (`TrackPicker.tsx:69-75`). The library DTO already has `uploadedByName`, `uploadedAt` and `uploadedByDeactivated` (`types.ts:45-49`).
- SIM-186 reusables:
  - `UploadDialog.tsx` has the file picker, title, artist, licence checkbox and `licenceHelp`. It also has an indeterminate pulse `progressbar` plus `role=status`, a cancel-upload flow and a blocked-reason hint tied to the submit button (`aria-describedby`).
  - `useMusicUpload.ts` has the `AbortController`, `uploadGate` and `uploadOutcome`.
  - `UploadDialog` accepts `.mp4` and `.m4a` (`:63`). Lounge uploads are MP3 only (an MP4 is 422 `audio_invalid`), so it must not be copied as is.
  - `MusicLibraryDto.usedBytes` and `limitBytes` (`types.ts:51-55`) supply the quota.
- `LoungeUploadDto` already exists (`types.ts:58`): the response carries the new track and the lounge state. `state` can be null, "see the route".
- `DeleteDialog.tsx` is a pure view over `EntityFormDialog`, using `copy.delete.*` (body, permanent, submit). `useMusicRows.ts:154-185` holds open/close/submit with a `seq` guard, error on refusal and a focus-after-leave request.
- `EntityFormDialog` calls `showModal()` (`EntityFormDialog.tsx:70`). The queue panel is already a modal `<dialog>`, so a nested modal dialog is valid in browsers (top layer). Escape closes only the top dialog, but the panel's `onCancel` also runs `p.onClose` (`MusicPanel.tsx:94-97`). Verify that Esc inside the child does not also close the panel.

## Recommendations
1. **Upload form placement (AC1, AC2, 390 px).**
   - Add a second disclosure in `LoungePanelView`, directly under "Add track" and inside the same `v.canAdd` gate. Use a tonal button "Upload MP3" with `aria-expanded` and `aria-controls`, like `:133-149`.
   - Do not nest a third modal. Content width is about 390 - 2*space-5 - 2*24 px. A single column with full-width fields fits, and the body already scrolls.
   - Opening one disclosure should close the other, so the panel stays short.
   - Extract the form fields from `UploadDialog` into a shared presentational `UploadFields` (file, title, artist, licence, hint, progress). Both `UploadDialog` and the panel use it. Pass `accept=".mp3,audio/mpeg"` for the lounge. Keep the MP3-only difference as a prop, not a copy.
   - Order the fields: file, title, artist, licence checkbox plus help, quota line, submit.
   - Quota: show "Used X of 100 MB" as plain text in the form. Add a `<progress>` or `meter` with a label only if cheap. Source it from the library read (`usedBytes`, `limitBytes`). Add a copy string in `src/ui/copy/music.ts`.
     - Check that `usedBytes` is the member's own bytes here, not the org total. The Admin page shows the org total (`MusicLibraryDto`). PRE-15 wants per-member quota (100 MB own, `member_quota`). Confirm which field the server returns for a member.
   - Submit button: `aria-disabled` or `disabled` until the file is picked and the licence is ticked, with the reason text linked through `aria-describedby`. Reuse `uploadGate` and `copy.upload.blocked`.
   - Busy state: disable the fields and keep "Cancel upload" as a visible, focusable button. Show `role=status` text "Uploading <file>" plus the pulse bar. Keep `p.busy` guarding the queue Remove and Add buttons, as the panel does now.
   - On success: collapse the form, clear it, move focus to the queue heading (`headingRef`, `LoungePanel.tsx:80`) and announce "Uploaded and added to the queue" through the existing `announce` live region. Apply the returned `state` (or refresh when it is null).
   - Refusals (`licence_not_confirmed`, `audio_*`, `library_full`, `member_quota`, `queue_limit`, `queue_full`, `not_checked_in*`, `not_a_lounge`): show readable copy in the form's own `role=alert` area, not only at the panel bottom, so it is visible at 390 px. Keep the file and fields. Map every code in `copy`.
2. **Uploader and time (AC3).**
   - Queue items: change the caption line (`LoungePanel.tsx:107-113`) to wrap. Add "Uploaded by NAME on DATE" via the existing `copy.uploadedBy` and `formatUploadedAt` from `TrackCard`. Use the same text and sr-only pattern as `TrackCard.tsx:70-77`, including the deactivated mark.
   - Reuse "Added by" for the adder and add the uploader line only when it differs, or always, as the spec lists both.
   - Library rows in `TrackPicker`: add an optional `meta?: (t) => string` render prop. Add one more `text-caption` line under the artist, and fold it into the button's `aria-label` or `aria-describedby`.
   - Hidden tracks are excluded in the picker (the spec says no hidden or deleted).
3. **Delete my upload (AC4).**
   - Show a text button "Delete my upload" in the picker row only when `track.uploadedBy === own memberId`. This is a display gate; the server enforces it (422 `not_allowed`). Do not show it on others' tracks.
   - A button inside a `<li>` next to the add button is better than nesting it in the add button (no interactive-in-interactive). Give it an accessible name like `Delete my upload <title>`.
   - Confirm with the existing `DeleteDialog` (same copy, `permanent` warning). Add a lounge-specific line: the track also leaves the queue (spec PRE-13/OQ-181: deleted tracks leave the queue and playlists).
   - Keep `seq` and the in-flight lock, as in `useMusicRows.ts:154-185`. Block the dialog's dismiss while deleting.
   - Focus: on cancel, return to that row's Delete button. On success, move to the next row's button, or to the picker search or Upload button if the list is empty, as `focusTargetAfterLeave` does. Announce "Deleted <title>".
   - Refresh the state and library after deletion, because the track leaves the queue.
4. **Keyboard and screen reader.**
   - Native controls only. The file input needs a visible `<label>` (as `UploadDialog:59-69`).
   - Make the `aria-describedby` hint ids unique with `useId`.
   - Use polite live regions for success and `role=alert` for refusals. Avoid two competing live regions announcing the same text.
   - Disclosure toggles use `aria-expanded` with `aria-controls`.
   - Touch targets must be at least `min-h-11` (the queue button uses it, `LoungePanel.tsx:261`); text buttons in rows need this too.
   - Handle nested-dialog Esc and focus return (see the last finding).
   - Text must wrap or clip with `CLIP`; check at 390 px that long titles, names and "Delete my upload" don't overflow.
   - Members not checked in here (`!v.canAdd`) get no Upload or Delete controls, only the existing check-in note (AC5).
5. **Tests** (R5): the pure helpers (own-upload predicate, quota text, refusal-code mapping), plus view tests for the form gating, hidden controls for non-members, and the delete flow. Follow `MusicView.test.tsx` and `MusicPanel.test.tsx`. Keep copy in `src/ui/copy/music.ts`.

## Risks
- Queue-item uploader and time need server DTO changes (`LoungeItemDto` has neither). Without them AC3 cannot be met. R1 means the UI cannot join the data client-side from a library lookup alone, though it could match `track.id` to the library list as a fallback. That is fragile for deleted or hidden tracks.
- Copying `UploadDialog` verbatim would accept MP4/M4A. The server returns `audio_invalid`, but the picker should not invite it.
- Quota ambiguity: the org `usedBytes` is wrong for a per-member limit (see above).
- Upload is long and indeterminate (a pulse bar, no percent). A closed panel mid-upload aborts via the effect cleanup (`useMusicUpload.ts:32`). If the panel unmounts (`MusicPanel` mounts only while open, `:380-383`), the upload is cancelled silently. Decide whether to disable closing or warn.
- Retry after a network error may create a duplicate track (the spec notes no idempotency key). After an error, reload the library before re-enabling submit, as `useMusicUpload` does for `library_full`.
- Nested modal dialog Esc and focus-restore quirks (see the last finding). `previous` focus restore in `MusicPanel:67-76` could land wrongly after the child closes.
- `LoungeUploadDto.state` can be null: the UI must refresh instead of assuming the queue changed.

## Open questions
1. Is adding `uploadedByName`/`uploadedAt` to `LoungeItemDto` and the now-playing data in scope for SIM-187, or does SIM-185/184 already provide it? Check the server DTO for the lounge state.
2. Does the library read for a lounge member return their own usage (`usedBytes` own, `limitBytes` 100 MB) or the org total?
3. How does the UI know the member's own id for "own upload" (`uploadedBy === memberId`)? Is it available to `LoungePanel` (it currently takes `checkedInHere`, `isAdmin` only)?
4. Should the Admin also get "Delete" in the lounge picker, or stay on the Music page (SIM-186 owns Admin delete)? The spec gives only the uploader "Delete my upload" here; the Admin deletes on the Music page.
5. Should an in-flight upload block closing the panel?

Files: src/ui/music/LoungePanel.tsx, src/ui/music/MusicPanel.tsx, src/ui/music/TrackPicker.tsx, src/ui/music/UploadDialog.tsx, src/ui/music/DeleteDialog.tsx, src/ui/music/useMusicUpload.ts, src/ui/music/useMusicRows.ts, src/lib/music/types.ts, src/ui/copy/music.ts
