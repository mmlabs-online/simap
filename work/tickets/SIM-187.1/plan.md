Status: READY

# Plan — SIM-187.1: Lounge panel: Upload MP3 form (slice 2 of SIM-187)

## Scope summary
`docs/spec-v1.md` PRE-15 *Queue panel* (:1964-1968):
> A member checked in there gets "Add track" (…) and "Upload MP3" (file picker, title, artist, licence checkbox, own
> quota used).

PRE-15 *Member upload* (:1947-1958):
> any member of every tier with an active check-in in the lounge room uploads an MP3 file from the queue panel. MP3 only
> (an MP4 is 422 `audio_invalid`), the PRE-13 per-file limits (15 MB, 10 minutes, OQ-179), title and artist rules and
> licence confirmation (OQ-178). The upload adds the track to the org library (…) and puts it at the end of the queue
> as the member's item, in one request (OQ-180). Every check runs before any DB or Drive call, in this order: the add
> refusals above (`not_checked_in`, `not_checked_in_here`, `not_allowed` for the D86 super-admin, `not_a_lounge`,
> `queue_limit`, `queue_full`), then `licence_not_confirmed`, the `audio_*` checks, 409 `library_full`, and the member
> quota: at most 100 MB of the member's own tracks in the org, hidden included, deleted not (409 `member_quota`,
> OQ-179). (…) A network retry may create a second track (an idempotency key is a plan choice).

OQ-178 (:3042-3045): "the same licence checkbox as an Admin upload on every member upload (…) no confirmation, 422
`licence_not_confirmed`". OQ-179 (:3046-3049): "MP3 only (…), at most 100 MB of own tracks per member".

Design fixed in `work/tickets/SIM-187/plan.md` → *Split proposal*, slice 2 (:201-211):
> "Upload MP3" disclosure inside the `v.canAdd` gate, mutually exclusive with Add track and My uploads;
> `loungeApi.upload(roomId, {file, query}, signal)` → `POST /api/rooms/{id}/music/queue/upload` returning
> `LoungeUploadDto` (own reader, not `call()`); `useLoungeUpload` modelled on `useMusicUpload` (AbortController, `seq`);
> MP3-only pick check (`pickFile` option, `accept=".mp3,audio/mpeg"`); gate on file, title and licence (reuse
> `uploadGate`, `uploadQuery`, `copy.upload.blocked`); quota line "Used X of 100 MB" from `useTrackLibrary().memberQuota`
> with a client pre-check against it; every refusal code mapped (…) in the form's own `role=alert`; success applies the
> returned state or refreshes when null, reloads the library, collapses, focuses the queue heading, announces; decide
> abort-on-panel-close behaviour.

The server route (`src/app/api/rooms/[id]/music/queue/upload/route.ts`, SIM-185), `memberQuota` on
`GET /api/music/tracks` and `useTrackLibrary().memberQuota` (`src/ui/music/useTrackLibrary.ts:16,32,49`, SIM-187) are
already on `main`. This ticket is UI only.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | A checked-in member uploads an MP3 and sees it join the queue | `lounge-api.test.ts › upload POSTs the file as audio/mpeg with the query to the encoded room path`; `› 201 with a valid track and state gives the value; a null state is accepted`; `lounge-upload.test.ts › effects: saved reloads the library, refreshes and names the track`; manual: `pnpm dev`, User checked in to a lounge, upload an MP3, it appears at the end of the queue, focus lands on the Queue heading, the polite region says "Uploaded TITLE and added it to the queue." |
| 1b | Refusal codes show readable messages | `lounge-upload.test.ts › message: every member-upload code reads as lounge copy, never the raw code`; `› message: not_allowed, audio_invalid and library_full use the lounge wording`; `› effects: not_checked_in* refresh presence and state; member_quota and library_full reload the library; queue_full/queue_limit/not_a_lounge refresh the state`; `LoungeUploadForm.test.tsx › an error renders in the form's own role=alert and keeps the fields` |
| 2a | The licence checkbox must be ticked before upload | `lounge-upload.test.ts › gate: closed with licence until ticked, open after`; `LoungeUploadForm.test.tsx › submit is aria-disabled and described by the licence hint until ticked` |
| 2b | The member's own quota used is shown | `lounge-upload.test.ts › quotaText: "Used 12.3 MB of 100 MB", 0 bytes, over the limit`; `› gate: a file that does not fit the member quota is closed with full`; `LoungeUploadForm.test.tsx › shows the quota line when known, none when null` |
| 3a | Members not checked in here see no upload control | `LoungePanel.test.tsx › not checked in: no Upload MP3 toggle and no upload form markup`; `› checked in here: Upload MP3 toggle with aria-expanded/aria-controls` |
| 3b | Keyboard-operable, labelled, 390 px | `LoungeUploadForm.test.tsx › every field has a visible label; file input accepts .mp3,audio/mpeg only`; `› uploading: fields disabled, progressbar and status named with the file, Cancel upload present, the close note shown`; manual: `pnpm dev` at 390 px width, Tab through toggle → file → title → artist → licence → Upload, Space/Enter work, a long Vietnamese file name and title wrap, targets at least 44 px, no horizontal scroll |
| 3c | Only one disclosure open | `LoungePanel.test.tsx › Upload, Add track and My uploads: only the open one renders its body` (view), and the toggles in `useLoungePanel` close the other two (reviewer reads the 3 toggle functions) |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/music/music-api.ts` | Extract the transport of `upload` (:69-96) into an exported `sendAudio<T>(fetcher, path, file, contentType, signal, read)` that keeps the abort → `cancelled`, `ApiAccessError` → code, network → `unavailable` and `errorCode` (:11-19) handling; `upload` calls it. Behaviour unchanged | lounge upload reuses the same transport (no copy of the abort/413 logic) | no |
| `src/ui/music/lounge-api.ts` | `upload(roomId, { file, query }, signal): Promise<RoomMusicResult<LoungeUploadDto>>`: non-`.mp3` name → `{ok:false, code:"audio_invalid"}` without a request; else `sendAudio` to `/api/rooms/${encodeURIComponent(roomId)}/music/queue/upload?${query}` with `audio/mpeg`; reader accepts `{ track: {id: string, title: string}, state: validState(state) \| null }`, else `internal` | AC1 | no |
| `src/ui/music/music-state.ts` | `pickFile(form, file, opts?: { mp3Only?: boolean })` (:66-82): with `mp3Only`, any type other than `audio/mpeg` is `badType` | MP3 only (OQ-179) | no |
| `src/ui/music/lounge-upload.ts` (new, pure) | `loungeUploadGate(form, { busy, quota, full })`, `loungeBlockedText(reason)`, `loungeQuotaText(quota)`, `loungeUploadMessage(code)`, `loungeUploadEffects(result)` (see Approach) | AC1, AC2, testable without React | no |
| `src/ui/music/useLoungeUpload.ts` (new) | Form state, `AbortController` aborted on unmount, `seq`, submit through `loungeApi.upload`, hands `loungeUploadEffects` to a callback | AC1, panel-close decision | no |
| `src/ui/music/LoungeUploadForm.tsx` (new) | Pure view of the form (file, title, artist, licence + help, quota line, blocked hint, own `role=alert`, progress/status, Cancel upload, Upload) | AC1-AC3 | no |
| `src/ui/music/LoungePanel.tsx` | `LoungePanelViewProps.upload` (see Approach); "Upload MP3" tonal toggle + body under Add track inside the `v.canAdd` branch (:160-176); `LoungePanel` (:375-423) wires `m.upload` | AC1, AC3 | no |
| `src/ui/music/useLoungePanel.ts` | `uploadOpen`/`toggleUpload` (loads the library for the quota); `toggleAdd`/`toggleMine` (:78-89) also close Upload; every toggle is a no-op while an upload runs; owns `useLoungeUpload` and applies its effects (announce, focus `headingRef`, `library.reload`, `refresh`, `refreshPresence`) | AC1, AC3c | no |
| `src/ui/copy/music.ts` | Under `lounge` (:64-103): `uploadOpen` "Upload MP3", `uploadClose` "Hide upload", `uploadFileLabel` "MP3 file", `quotaUsed(usedMb, limit)` "Used ${usedMb} MB of ${limit}", `uploaded(title)` "Uploaded ${title} and added it to the queue.", `uploadCloseNote` "Closing this panel cancels the upload.", `uploadBlocked` { `noFile` "Choose an MP3 file to upload.", `badType` "Choose an MP3 file.", `full` "This file does not fit in your 100 MB of uploads. Delete one of your uploads first.", `queueFull` = existing `full` }, `uploadErrors` { `audio_invalid` "This is not a valid MP3 file.", `library_full` "The office music library is full. Ask an Admin to free space.", `not_allowed` "Only a member checked in to this room can upload tracks.", `not_checked_in` / `not_checked_in_here` "Check in to this room to upload tracks.", `not_found` "This room is no longer available.", `licence_not_confirmed` "Confirm that you have the right to play this track." } | D36, AC1b | no |
| `src/ui/music/lounge-api.test.ts` | upload cases | R5 | no |
| `src/ui/music/music-state.test.ts` | `pickFile` mp3Only cases | R5 | no |
| `src/ui/music/lounge-upload.test.ts` (new) | pure helper cases | R5 | no |
| `src/ui/music/LoungeUploadForm.test.tsx` (new) | view cases (`renderToStaticMarkup`, as `LoungePanel.test.tsx`) | R5 | no |
| `src/ui/music/LoungePanel.test.tsx` | `props()` fixture (:53) gains `upload`; gating and exclusivity cases | R5 | no |

No file matches a High path. `music-api.test.ts` upload cases (:42-95) must stay green unchanged (guards the refactor).

## Data model / migration
None.

## API contract
None changed. Consumed as is: `POST /api/rooms/{id}/music/queue/upload?title=…[&artist=…]&licence=confirmed`, body =
the raw file, `content-type: audio/mpeg`; 201 `{ track: MusicLibraryTrackDto, state: MusicStateDto }` (the route
replaces a null state with `readMusic`, route :58-64, so `state` is non-null in practice; the client still tolerates
null per `LoungeUploadDto`, `types.ts:62`). Refusals: 404 `not_found`, 400 `invalid_request`, 409 `not_checked_in` /
`not_a_lounge` / `queue_limit` / `queue_full` / `library_full` / `member_quota`, 422 `not_checked_in_here` /
`not_allowed` / `licence_not_confirmed` / `invalid_option` / `audio_invalid` / `audio_too_large` / `audio_too_long`,
502 `drive_error`, 503 `unavailable`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/music/lounge-api.test.ts › upload POSTs the file as audio/mpeg with the query to the encoded room path` | AC1, URL encoding of the room id |
| `src/ui/music/lounge-api.test.ts › upload of a non-.mp3 name is audio_invalid without a request` | MP3 only |
| `src/ui/music/lounge-api.test.ts › 201 with a valid track and state gives the value; a null state is accepted; a bad body is internal` | reader |
| `src/ui/music/lounge-api.test.ts › an aborted upload is cancelled; an error body passes its code; an unreadable 413 is audio_too_large` | transport via `sendAudio` |
| `src/ui/music/music-state.test.ts › pickFile mp3Only: .mp3 ok, .m4a/.mp4/no extension badType, upper-case .MP3 ok; default still accepts .m4a` | MP3 only, no regression |
| `src/ui/music/lounge-upload.test.ts › gate: noFile, badType, tooLarge, title (empty, 101 chars), licence; open when all set` | AC2a, empty fields |
| `src/ui/music/lounge-upload.test.ts › gate: closed with licence until ticked, open after` | AC2a |
| `src/ui/music/lounge-upload.test.ts › gate: a file that does not fit the member quota is closed with full; a null quota skips the pre-check` | AC2b, null field |
| `src/ui/music/lounge-upload.test.ts › gate: a full queue is closed with queueFull; busy wins` | queue_full pre-check |
| `src/ui/music/lounge-upload.test.ts › blockedText: lounge wording for noFile/badType/full/queueFull, the shared wording for title/licence/tooLarge` | copy |
| `src/ui/music/lounge-upload.test.ts › quotaText: "Used 12.3 MB of 100 MB", 0 bytes reads "Used 0.0 MB of 100 MB", over the limit is shown as is` | AC2b |
| `src/ui/music/lounge-upload.test.ts › message: every member-upload code reads as lounge copy, never the raw code` | AC1b; codes: `not_found`, `invalid_request`, `not_checked_in`, `not_checked_in_here`, `not_allowed`, `not_a_lounge`, `queue_limit`, `queue_full`, `licence_not_confirmed`, `invalid_option`, `audio_invalid`, `audio_too_large`, `audio_too_long`, `library_full`, `member_quota`, `drive_error`, `unavailable`, `internal`, an unknown code |
| `src/ui/music/lounge-upload.test.ts › message: not_allowed, audio_invalid and library_full use the lounge wording` | Admin-page wording (`musicCopy.errors`, :212-214) not leaked |
| `src/ui/music/lounge-upload.test.ts › effects: saved reloads the library, refreshes and names the track` | AC1a; Vietnamese title kept (e.g. "Bài ca không quên") |
| `src/ui/music/lounge-upload.test.ts › effects: cancelled, unavailable, internal and drive_error reload the library and refresh` | the server may have committed |
| `src/ui/music/lounge-upload.test.ts › effects: not_checked_in* refresh presence and state; member_quota and library_full reload the library; queue_full/queue_limit/not_a_lounge refresh the state` | AC1b |
| `src/ui/music/LoungeUploadForm.test.tsx › every field has a visible label; file input accepts .mp3,audio/mpeg only` | AC3b |
| `src/ui/music/LoungeUploadForm.test.tsx › submit is aria-disabled and described by the licence hint until ticked` | AC2a, `aria-describedby` id from `useId` |
| `src/ui/music/LoungeUploadForm.test.tsx › shows the quota line when known, none when null` | AC2b |
| `src/ui/music/LoungeUploadForm.test.tsx › an error renders in the form's own role=alert and keeps the fields` | AC1b |
| `src/ui/music/LoungeUploadForm.test.tsx › uploading: fields disabled, progressbar and status named with the file, Cancel upload present, the close note shown` | AC3b, panel-close decision visible |
| `src/ui/music/LoungeUploadForm.test.tsx › cancelled shows a role=status note` | cancel |
| `src/ui/music/LoungePanel.test.tsx › not checked in: no Upload MP3 toggle and no upload form markup` | AC3a |
| `src/ui/music/LoungePanel.test.tsx › checked in here: Upload MP3 toggle with aria-expanded/aria-controls` | AC3a, AC3b |
| `src/ui/music/LoungePanel.test.tsx › Upload, Add track and My uploads: only the open one renders its body` | AC3c |

## Approach
1. **Transport** (`music-api.ts`): move the body of `upload` (:73-95, after the content type) into exported
   `sendAudio`; `upload` keeps its content type check and calls it with `readTrack`-like reader. Run the existing
   `music-api.test.ts` before going on.
2. **API** (`lounge-api.ts`): add `upload` next to `add`/`remove` (:26-30). Not via `call()` (it expects a bare state,
   :20-23). Check `file.name` with `contentTypeFor(...) === "audio/mpeg"`; the server stays the authority (it sniffs the
   audio, route :47-49).
3. **Pure module** (`lounge-upload.ts`), imports only `@/lib/**`, `../copy/*`, `./music-state`:
   - `loungeUploadGate(form, { busy, quota, full })`: `busy` first, then `queueFull` when `full`, then
     `uploadGate(form, { busy: false, usedBytes: quota?.usedBytes ?? 0, limitBytes: quota?.limitBytes ??
     Number.POSITIVE_INFINITY })`. Reason type = `GateReason | "queueFull"`.
   - `loungeBlockedText(reason)`: `copy.lounge.uploadBlocked[reason] ?? musicCopy.upload.blocked[reason]`.
   - `loungeQuotaText({usedBytes, limitBytes})` via `formatUsage` (`src/lib/music/format.ts:42`) →
     `copy.lounge.quotaUsed(usedMb, limit)` ("Used 12.3 MB of 100 MB").
   - `loungeUploadMessage(code)`: `lounge.uploadErrors` → `musicCopy.errors` → `apiErrorMessage` (`member_quota`,
     `queue_limit`, `queue_full`, `not_a_lounge`, `unavailable` already read well in `src/ui/copy/api.ts:100-102,139`).
   - `loungeUploadEffects(result)` → `{ saved: {title} | null, cancelled, error: string | null, reloadLibrary, refresh,
     refreshPresence }` with the mapping in the tests above. Every outcome except pure input refusals
     (`licence_not_confirmed`, `invalid_option`, `invalid_request`, `audio_*`) refreshes the state.
4. **Hook** (`useLoungeUpload.ts`), modelled on `useMusicUpload.ts`: `form` (starts `emptyUploadForm()`), `error`,
   `uploading`, `cancelled`, `seq`, `controller`; `useEffect(() => () => controller.current?.abort(), [])` (abort on
   unmount); `pick` uses `pickFile(f, file, { mp3Only: true })`; `submit(ctx)` re-checks `loungeUploadGate`, calls
   `api.upload(roomId, { file, query: uploadQuery(form) }, signal)`, computes effects, calls `o.after(effects)` (always,
   also after unmount: `refresh` targets the still-mounted check-in page and `useTrackLibrary` ignores late results),
   then, only if `id === seq.current`: saved → reset the form; cancelled → `cancelled` note; error → `error` (form and
   file kept). `reset()` (collapse) clears form and notes; `cancel()` aborts.
5. **Panel glue** (`useLoungePanel.ts`): `uploadOpen`; `toggleUpload` opens Upload, closes Add/My uploads, clears
   `confirmId`, `library.load()` (memberQuota). `toggleAdd`/`toggleMine` also `setUploadOpen(false)`. All three return
   early while `upload.uploading`. `after(e)`: `e.reloadLibrary && library.reload()`, `e.refreshPresence &&
   refreshPresence()`, `e.refresh && refresh()`; on `saved`: `setUploadOpen(false)`, `upload.reset()`,
   `setUi(u => ({...u, error: null, announce: copy.uploaded(title)}))`, `headingRef.current?.focus()` after the
   collapse (in an effect keyed on a `focusHeading` flag, like the existing focus effects :56-76). The returned state is
   not applied locally: the panel keeps no copy of the queue and reads the shared snapshot (`lounge-actions.ts:27-29`,
   `Refresh` takes no state, `music-panel-actions.ts:16`), so `refresh()` is the existing, single path (the slice 2
   text allows "or refreshes").
6. **View** (`LoungeUploadForm.tsx`, pure): a `<form>` (`onSubmit` preventDefault → `onSubmit` unless the gate is
   closed), single column, `flex flex-col gap-3`:
   file `<label>` with `copy.uploadFileLabel` and `<input type="file" accept=".mp3,audio/mpeg">`, a status line with
   the file name (`break-all`) or `musicCopy.upload.noFile`; `DialogField` title/artist (`EntityFormDialog.tsx:154`,
   `maxLength` from `MUSIC_LIMITS`); `DialogCheckbox` licence (`:215`, reuses `musicCopy.upload.licence`) plus
   `licenceHelp`; quota line `<p>` when `quota` is not null; error `<div role="alert">`; while uploading: indeterminate
   `role="progressbar"` + `role="status"` "Uploading NAME" (as `UploadDialog.tsx:104-117`), `uploadCloseNote`, a
   tonal "Cancel upload" button; otherwise the blocked hint `<p id={hintId}>` and a filled `type="submit"` "Upload"
   button with `aria-disabled` + `aria-describedby={hintId}` when the gate is closed (focusable, so the reason is read).
   Fields `disabled` while uploading. Not a nested dialog (consult ux 1). No colour-only state.
7. **Panel** (`LoungePanel.tsx`): new prop `upload: { open; onToggle; uploading; form; error; cancelled; quota; onPick;
   onTitle; onArtist; onLicence; onSubmit; onCancel }`. In the `v.canAdd` branch, after the Add section, a second
   `<section>` with a tonal toggle (`icon="upload"` if the icon set has it, else none) `aria-expanded`/`aria-controls`
   and `<div id hidden>` holding `LoungeUploadForm` when open, `full={v.full}`. Nothing in the `!v.canAdd` branch
   (AC3a). `LoungePanel` passes `m.upload` and `m.library.memberQuota`.
8. **Copy** in `src/ui/copy/music.ts` (D36). Run `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
   `pnpm build`.

Rules: R1 (all files in `src/ui/**`; imports `@/lib/**`, `../`, `./`; no server import), R3 (no config), R4 (no server
or DTO change), R5 (tests above), R7 (no route change). R2/R6 not touched.

Size estimate: about 330 production lines (form view ~120, hook ~80, pure module ~60, API + transport ~40, panel glue
~30, copy ~25) and about 250 test lines. One cycle.

## Specialist input used
From `work/tickets/SIM-187/` (no consults for this ticket):
- frontend-developer 5 (`loungeApi.upload`, `useLoungeUpload` like `useMusicUpload`, licence gates submit, refusal
  copy, 44 px, wraps at 390 px): adopted.
- frontend-developer risk "upload `state` can be null": tolerated in the reader; always `refresh()` instead of applying
  it (Approach 5).
- ux 1 placement (second disclosure under Add track inside `v.canAdd`, no nested modal, one disclosure open at a time,
  field order file/title/artist/licence/quota/submit): adopted. Order puts the quota line after the licence help.
- ux 1 "extract shared `UploadFields` from `UploadDialog`": rejected; composing `DialogField`/`DialogCheckbox` keeps
  `UploadDialog` (Admin, MP4 allowed) untouched and the diff in one cycle. MP3-only stays a `pickFile` option plus
  `accept`, not a copy of the dialog.
- ux 1 quota source "check that `usedBytes` is the member's own": resolved by SIM-187's `memberQuota`; the org-wide
  `usedBytes` is not used.
- ux 1 blocked reason via `aria-describedby`, `role=status` progress, visible Cancel upload, refusals in the form's own
  `role=alert`, success focus to the queue heading + polite announce: adopted.
- ux risk "a closed panel mid-upload aborts silently; decide": decided, see Assumptions (abort, with a visible note).
- ux risk "retry may create a duplicate": the client reloads the library and refreshes after `cancelled`,
  `unavailable`, `internal`, `drive_error`; no idempotency key (server change, out of scope).
- ux 4 native controls, `useId`, polite vs alert, `min-h-11`: adopted (`Button` is already 44 px, `min-h-control`).
- ux 4 `<progress>`/meter for quota: not added (plain text line is enough for the AC; "only if cheap").

## Assumptions
- **In-flight upload when the panel closes (the ticket's open question): closing aborts it.** The lounge body mounts only
  while the panel is open (`LoungePanel.tsx:374`, `MusicPanel.tsx:79`), and `useLoungeUpload` aborts its request on
  unmount, as `useMusicUpload.ts:32` does on the Music page. Closing is never blocked (no focus trap in a modal) and
  there is no extra confirm; instead the form shows "Closing this panel cancels the upload." next to the progress, and
  "Cancel upload" stays available. If the server had already finished (the abort came after its commit), the track is
  in the library and the queue: the hook still runs `refresh()` after the cancelled result, so the map and the next
  panel open show it. Keeping the upload alive in the background would need state lifted into `CheckinPage.tsx`
  (outside this ticket's files) and a place to show its outcome; follow-up only if Ming asks. Not a Ming question: it
  follows the existing Music page behaviour.
- While an upload runs, the Add track / My uploads / Upload toggles do nothing (the form stays visible until it ends or
  is cancelled), so its result and errors always have a visible place. Queue Remove and Add buttons are not blocked
  by an upload (separate requests; the server orders them).
- "Applies the returned state (or refreshes)": the panel refreshes (Approach 5); the returned `state` is validated but
  not pushed into the snapshot, matching how add/remove already work.
- The quota pre-check uses `memberQuota` from the library read; when it is not loaded yet or failed (null), there is no
  pre-check and no quota line; the server's `member_quota` stays the authority. After every upload the library reload
  updates the line.
- The queue-full pre-check uses `v.full` (`lounge-view.ts:26`); `queue_limit` (10 per member) is not pre-checked (the
  client has no reliable per-member count) and shows the server copy.
- `not_allowed` on this route only means the D86 super-admin without a member row (`lounge.ts:229-230`); the copy says
  only a member checked in here can upload.
- Copy for `licence_not_confirmed` is overridden for the lounge because the shared `api.ts:134` text talks about "art".
- Hotspots: no other ticket in `IN_PROGRESS`, `REVIEW` or `DONE` edits these files (SIM-180 is in progress on the shell
  banner; SIM-181 is planning Announcements).

## Blocking questions
None.

## Split proposal
None. (This is slice 2 of SIM-187; about 330 production lines, within one cycle.)
