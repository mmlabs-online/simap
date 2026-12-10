Status: READY

# Plan — SIM-187: Lounge panel: uploader and time, Delete my upload (slice 1 of 2; Upload MP3 is slice 2, see Split proposal)

## Scope summary
`docs/spec-v1.md` PRE-15 *Queue panel* (:1964-1968):
> On a lounge's check-in view every member sees now playing (title, artist, added by, uploaded by and when) and the
> queue in order with who added each item. A member checked in there gets "Add track" (the library list without
> hidden or deleted tracks, searchable by title and artist, each row with uploader and upload date, D177) and "Upload
> MP3" (file picker, title, artist, licence checkbox, own quota used). An Admin gets remove on every item; the
> uploader gets "Delete my upload" on their own tracks in the list (OQ-181).

OQ-181 (:3054-3057, answered D177): "The uploader (any tier) deletes their own upload at any time while an active
member, without a check-in, from the lounge panel; they cannot rename, hide or show it, and deleting another member's
track is 422 `not_allowed`."

PRE-13 *Delete* (:1849-1854): "any other member deletes only their own upload, no check-in needed … its pending queue
items leave every lounge queue and a source playing it moves on". PRE-13 *Org music library* (:1820-1821): "Every
track, Admin or member upload, shows its uploader and upload time (D177 …; a deactivated uploader is still named,
marked deactivated, OQ-184)". OQ-185 (:3075-3078): every upload and delete scoped by the token's `org`; auth codes only
from the auth wrapper.

PRE-15 *Member upload* (:1954-1955) defines the quota this slice exposes: "at most 100 MB of the member's own tracks in
the org, hidden included, deleted not (409 `member_quota`, OQ-179)".

### The three gaps from the consults, decided from the spec
1. **Own quota used: in scope (server read).** PRE-15 *Queue panel* lists "own quota used" as panel content. The only
   correct source is the server (`memberBytesUsed`, `src/server/music/tracks.ts:50-58`): it counts hidden own tracks,
   which a non-Admin's library list does not contain (`library.ts:75`). An additive `memberQuota` on
   `GET /api/music/tracks` is part of this ticket. The field ships in slice 1 (all server changes in one review); its UI
   is slice 2.
2. **Uploader and upload time on queue items: in scope (server DTO).** PRE-15 requires "now playing (… added by,
   uploaded by and when)". `LoungeItemDto` (`src/lib/music/types.ts:68-73`) has neither, and a client-side join to the
   lazily loaded library would miss the data until Add is opened (`useLoungePanel.ts:64-67`). Additive fields on every
   queue item, resolved in `factsOf` (`src/server/music/lounge.ts:74-103`).
3. **"Mine" for Delete my upload: in scope (server DTO).** `uploadedBy` is the JWT sub (`library.ts:74`); the client
   holds no sub. The server computes `mine` per library row from the verified token's sub. The server remains the
   authority (`trackDeleteDecision`, `src/lib/music/track-delete.ts:8-15`); `mine` is a display gate only.

All three are additive reads of existing columns: no migration, no new endpoint, no auth change. None needs Ming.

## Acceptance criteria → verification
Slice 1 covers AC3, AC4 and the AC5 parts for the controls added here. AC1, AC2 and the "no upload control" part of
AC5 move to slice 2 (SIM-187.1).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 3a | Queue items and now playing show who added them and who uploaded the track and when (deactivated uploader named and marked; unknown uploader reads "a former member") | `lounge.unit.test.ts › queue items carry the uploader name, deactivated mark and upload time`; `› an uploader with no member row reads name null`; `› the appended upload item carries the member as uploader and the track's uploadedAt`; `LoungePanel.test.tsx › now playing and every queue item show Added by and Uploaded by NAME on DATE` |
| 3b | Library tracks in the panel (Add track rows) show their uploader and upload date | `TrackPicker.test.tsx › meta renders a caption line and describes the button`; `LoungePanel.test.tsx › Add track rows show the uploader and upload date` |
| 4a | A member deletes their own upload after confirming | `lounge-actions.test.ts › deleteOwn: success announces, reloads the library and refreshes the state`; `LoungePanel.test.tsx › Delete my upload opens an inline confirm; Delete calls onDeleteOwn with the track id`; manual: `pnpm dev`, User account, own track deleted from My uploads leaves the queue |
| 4b | No delete on others' tracks | `LoungePanel.test.tsx › My uploads lists only mine; no Delete markup for others' tracks`; `lounge-view.test.ts › ownTracks keeps only mine === true`; server: `library.test.ts › listTracks sets mine from t.uploaded_by = $3 with the caller's sub` |
| 4c | Refusals read naturally (`not_allowed`, `not_found`) | `lounge-actions.test.ts › deleteOwn: not_allowed shows the own-upload copy; not_found reloads and shows the gone copy` |
| 5 | New controls keyboard-operable, labelled, 390 px | `LoungePanel.test.tsx › My uploads toggle has aria-expanded/aria-controls`; `› confirm is a labelled group, Keep returns focus to the row's Delete button, Escape cancels with preventDefault`; manual: `pnpm dev` at 390 px width, long Vietnamese title and name wrap/clip, targets at least 44 px |
| Q | `memberQuota` is the caller's own live lounge bytes (hidden in, deleted and Admin-route out) | `library.test.ts › listTracks returns memberQuota from memberBytesUsed with the caller's sub`; `library.db.test.ts › listTracks mine and memberQuota` (CI, `pnpm test:db`); `music-routes.test.ts › GET list passes {includeHidden, sub}` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/types.ts` | `MusicLibraryTrackDto.mine?: boolean`; `MusicLibraryDto.memberQuota?: { usedBytes: number; limitBytes: number }`; `LoungeItemDto.uploadedBy?: { name: string \| null; deactivated: boolean }`, `LoungeItemDto.uploadedAt?: string` (ISO). Optional so existing fixtures and an old/new client mix keep working (expand) | gaps 1-3 | no |
| `src/server/music/library.ts` | `listTracks(db, scope, { includeHidden, sub })` (:61-88): select `coalesce(t.uploaded_by = $3, false) as mine`, map to `mine`; add `memberQuota: { usedBytes: await memberBytesUsed(db, scope, sub), limitBytes: MUSIC_LIMITS.memberBytes }` | gaps 1, 3 | no |
| `src/app/api/music/tracks/route.ts` | GET (:16-24) passes `sub: ctx.sub` | gaps 1, 3 | no |
| `src/server/music/lounge.ts` | `Facts` gains `uploads: Map<trackId, { name: string \| null; deactivated: boolean; at: string }>`; `factsOf` (:74-103) selects from `music_tracks t left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by`, keeping `t.org_id = $1`, adding `t.uploaded_at`, `m.display_name`, `coalesce(m.status = 'deactivated', false)`; `dtoOf` (:50-72) adds `uploadedBy`/`uploadedAt` when the fact exists; `addToLounge` (:249-260) adds the same join and columns to its track select with `for share of t`, then sets the upload fact (:289); `appendUploadedTrack` (:340-389) takes `uploadedAt` with the track and sets the fact to the reservation member (`deactivated: false`) | gap 2 | no |
| `src/server/music/lounge-upload.ts` | pass `uploadedAt: dto.uploadedAt` to `appendUploadedTrack` (:32-40); `track.mine: true` in the response (:45-49) | gaps 2, 3 | no |
| `src/ui/music/useTrackLibrary.ts` | also return `memberQuota` (from `r.value.memberQuota ?? null`) for slice 2; 3 lines | gap 1 (consumer in slice 2) | no |
| `src/ui/music/music-state.ts` | pure `uploadedByText(name, deactivated, iso)` → `"Uploaded by NAME on DATE"` plus `" · Deactivated"` when marked, using `uploaderLabel` (:27) and `formatUploadedAt` (`src/lib/music/format.ts:70`) | AC3, text not colour (D98) | no |
| `src/lib/music/lounge-view.ts` | pure `ownTracks(tracks)` → tracks with `mine === true` | AC4 | no |
| `src/ui/music/TrackPicker.tsx` | generic over the track type; optional `meta?: (t) => string \| null` renders a third `text-caption` line inside the button and is linked with `aria-describedby` (unique ids via the existing `useId`) | AC3 (library rows) | no |
| `src/ui/music/LoungePanel.tsx` | now playing (:64-71) and queue items (:107-113) add the uploader line; picker gets `meta`; new "My uploads" disclosure section with the own-track list, "Delete my upload" and an inline confirm; new view props `mine` (see Approach) | AC3, AC4, AC5 | no |
| `src/ui/music/useLoungePanel.ts` | `mineOpen`/`toggleMine` (loads the library), `confirmId` state, focus after delete | AC4, AC5 | no |
| `src/ui/music/lounge-actions.ts` | `deleteOwn(track)` through an injected `removeTrack` (`musicApi.remove`, `music-api.ts:47-51`); `run` generalised to any `{ok}`/`{ok:false, code}` result; on success reload the library and refresh; `focus` variant for own-track delete | AC4 | no |
| `src/ui/copy/music.ts` | under `lounge`: `mineOpen` "My uploads", `mineClose` "Hide my uploads", `mineEmpty` "You have not uploaded any tracks.", `deleteOwn` "Delete my upload", `deleteOwnLabel(title)` "Delete my upload TITLE", `deleteConfirm(title)` (reuse `musicCopy.delete.body`), `deleteQueueNote` "It also leaves the queue and every playlist.", `deleteKeep` "Keep", `deleted(title)` "Deleted TITLE.", `deleteNotAllowed` "You can delete only your own uploads.", `errors.not_found` already fits | AC4, D36 | no |
| `src/server/music/library.test.ts` | listTracks unit cases | R5 | no |
| `src/server/music/library.db.test.ts` | mine + memberQuota against a real DB (CI) | R5, R6 | no |
| `src/app/api/music/music-routes.test.ts` | GET list assertion (:226-238) now `{ includeHidden, sub }` | existing test changes | no |
| `src/server/music/lounge.unit.test.ts` | mock regex `/from music_tracks where/` (:41) becomes `/from music_tracks/`; mock rows gain `uploaded_at`, `uploaded_by_name`, `uploaded_by_deactivated`; new cases | R5 | no |
| `src/server/music/lounge-upload.db.test.ts` | assert `track.mine === true` and the queued item's `uploadedBy.name`/`uploadedAt` | R5 | no |
| `src/ui/music/music-state.test.ts`, `src/lib/music/lounge-view.test.ts`, `src/ui/music/lounge-actions.test.ts`, `src/ui/music/TrackPicker.test.tsx`, `src/ui/music/LoungePanel.test.tsx` | cases below | R5 | no |

No file matches a High path.

## Data model / migration
None. `music_tracks.uploaded_by`, `uploaded_at`, `source`, `size_bytes`, `deleted_at` and `members.sub`, `display_name`,
`status` already exist.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/music/tracks` | — | unchanged plus `tracks[].mine: boolean` (row's `uploaded_by` = token sub) and `memberQuota: { usedBytes, limitBytes }` (caller's live lounge uploads incl. hidden; `limitBytes` = `MUSIC_LIMITS.memberBytes`) | unchanged (200, 503; 401/403 from wrapper only) | any member (`tier: "user"`), org-scoped |
| GET | `/api/rooms/{id}/music` and every lounge state response (`POST …/music/queue`, `DELETE …/music/queue/{itemId}`, `POST …/music/queue/upload` `state`) | — | `queue[].uploadedBy: { name: string \| null; deactivated: boolean }`, `queue[].uploadedAt: string` (ISO) added | unchanged | unchanged |
| POST | `/api/rooms/{id}/music/queue/upload` | unchanged | `track.mine: true` added | unchanged | unchanged |
| DELETE | `/api/music/tracks/{id}` | unchanged (reused) | unchanged | 200, 404 `not_found`, 422 `not_allowed`, 502/503 | owner or Admin (server) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/music/library.test.ts › listTracks sets mine from t.uploaded_by = $3 with the caller's sub` | gap 3, R6 (`t.org_id = $1` kept, `values` = `[org, includeHidden, sub]`) |
| `src/server/music/library.test.ts › listTracks returns memberQuota from memberBytesUsed with the caller's sub` | gap 1 |
| `src/server/music/library.db.test.ts › listTracks mine and memberQuota` | mine true only for the caller's rows; usedBytes counts own hidden lounge uploads, not deleted, not Admin-route uploads, not another member's or another org's |
| `src/app/api/music/music-routes.test.ts › GET list passes {includeHidden, sub}` | route wiring |
| `src/server/music/lounge.unit.test.ts › queue items carry the uploader name, deactivated mark and upload time` | gap 2, Vietnamese name kept (e.g. "Nguyễn Văn Ánh") |
| `src/server/music/lounge.unit.test.ts › an uploader with no member row reads name null` | empty/null field |
| `src/server/music/lounge.unit.test.ts › the appended upload item carries the member as uploader and the track's uploadedAt` | append path |
| `src/server/music/lounge-upload.db.test.ts › upload response track is mine and the queued item names the uploader` | upload path end to end (CI) |
| `src/ui/music/music-state.test.ts › uploadedByText: name, null name, deactivated mark, UTC+7 date` | UTC vs UTC+7 (e.g. `2026-03-05T17:30:00Z` → `06 Mar 2026, 00:30`) |
| `src/lib/music/lounge-view.test.ts › ownTracks keeps only mine === true` | missing `mine` counts as not mine |
| `src/ui/music/lounge-actions.test.ts › deleteOwn: success announces, reloads the library and refreshes the state` | AC4 |
| `src/ui/music/lounge-actions.test.ts › deleteOwn: not_allowed shows the own-upload copy; not_found reloads and shows the gone copy` | refusal copy |
| `src/ui/music/lounge-actions.test.ts › deleteOwn while busy does nothing` | one call at a time |
| `src/ui/music/TrackPicker.test.tsx › meta renders a caption line and describes the button` | AC3, a11y |
| `src/ui/music/LoungePanel.test.tsx › now playing and every queue item show Added by and Uploaded by NAME on DATE` | AC3 |
| `src/ui/music/LoungePanel.test.tsx › an item without uploader fields renders no uploader line` | tolerant of the optional fields |
| `src/ui/music/LoungePanel.test.tsx › Add track rows show the uploader and upload date` | AC3 |
| `src/ui/music/LoungePanel.test.tsx › My uploads shows for a viewer not checked in, and its toggle has aria-expanded/aria-controls` | OQ-181 "without a check-in", AC5 |
| `src/ui/music/LoungePanel.test.tsx › My uploads lists only mine; no Delete markup for others' tracks` | AC4 |
| `src/ui/music/LoungePanel.test.tsx › Delete my upload opens an inline confirm; Delete calls onDeleteOwn with the track id` | AC4 |
| `src/ui/music/LoungePanel.test.tsx › confirm is a labelled group, Keep returns focus to the row's Delete button, Escape cancels with preventDefault` | AC5, the panel dialog stays open |

## Approach
1. **Types** (`types.ts`): add the optional fields with doc comments (who computes them, display gate only for `mine`).
2. **Library read** (`library.ts`, route): add `sub` to the options; one more select column (`$3`) and one
   `memberBytesUsed` call. R6: the query keeps `t.org_id = $1` through `orgQuery`; `sub` comes from the verified token
   (`ctx.sub`), never the request. No new log lines.
3. **Queue uploader** (`lounge.ts`, `lounge-upload.ts`): extend `Facts` with `uploads`; fill it in `factsOf` from the
   joined select; set it in `addToLounge` (select with the join and `for share of t`, so the members row is not locked
   and the lock order comment at :39-44 still holds) and in `appendUploadedTrack` (from the reservation member and the
   stored track's `uploadedAt`). `dtoOf` adds the two fields when the fact exists. `state.track` and `queue[].track`
   stay `JukeboxTrackDto` (the player and `validState` are unchanged). Convert `uploaded_at` with
   `new Date(v).toISOString()`. Nothing new is logged (PRE-15 *Queue storage*: no member id plus track pair).
4. **Pure helpers**: `uploadedByText` (music-state.ts), `ownTracks` (lounge-view.ts), with tests.
5. **Uploader in the panel**: in `LoungePanelView` add an uploader caption under "Added by" for now playing and each
   queue item (wrap allowed: `break-words`, not `CLIP`, so the 390 px row stays readable; title keeps `CLIP`). Passing
   `meta={(t) => uploadedByText(...)}` to `TrackPicker` in `AddSection`.
6. **My uploads + Delete my upload** (view stays pure; state in `useLoungePanel`):
   - A second disclosure under the Add section, shown to every viewer of the lounge panel (OQ-181: no check-in
     needed): tonal button "My uploads" with `aria-expanded`/`aria-controls`; opening loads the library
     (`library.load()`); loading/error/retry reuse the `AddSection` pattern. Opening it closes Add track and vice versa.
   - The list (`ownTracks(library.tracks)`) shows title, artist, `uploadedByText`, and a `Button variant="text"`
     "Delete my upload" (`aria-label` `deleteOwnLabel(title)`, `data-own-track-id`, `min-h-11`).
   - Activating it replaces that row's button with an inline confirm: a `role="group"` labelled by the question
     (`musicCopy.delete.body(title)` plus `deleteQueueNote`), buttons "Delete" (danger) and "Keep". Focus moves to
     "Keep". `onKeyDown` Escape: `preventDefault()` + `stopPropagation()` + cancel, so the panel `<dialog>` does not
     close. Keep/cancel returns focus to that row's Delete button. No nested modal (avoids the nested `<dialog>`
     Esc/focus issues both consults raised).
   - Confirm runs `actions.deleteOwn(track)` → `musicApi.remove(id)`; busy guards every button (`aria-disabled`, as
     the existing Remove). Success: announce `deleted(title)` in the existing polite region, `reloadLibrary()`,
     `refresh()` (the track leaves the queue server-side, PRE-13 *Delete*), focus the next own row's Delete button via
     `focusAfterRemove` (`src/lib/music/panel.ts`) or the My uploads toggle when none is left. Refusal: text in the
     existing `role=alert` slot; `not_allowed` → `deleteNotAllowed`; `not_found` → reload + `errors.not_found`.
   - Admins see the section too but only their own tracks (`mine`); deleting others stays on the Music page (SIM-186).
7. **Copy** in `src/ui/copy/music.ts` (D36). Run `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
   `pnpm build`.

Rules: R1 (UI imports only `@/lib/**` and `../`; the server change stays in `src/server/**` and the route), R6 (above),
R7 (no route change to auth; DELETE refusals stay 422/404), R2 (no schema change), R3 (no config), R5 (tests above).

## Specialist input used
- frontend-developer 1 (server read for own quota): adopted as `memberQuota` on `GET /api/music/tracks`.
- frontend-developer 2 / ux 2 (uploader on queue items via DTO, not a library join): adopted.
- frontend-developer 3 (`mine` from the server): adopted; resolves ux open question 3.
- frontend-developer 4 / ux 3 (reuse `DeleteDialog`): rejected in favour of an inline confirm inside the panel, because
  `EntityFormDialog` calls `showModal()` inside the already modal panel and React propagates the child's `cancel` to the
  panel's `onCancel` (`MusicPanel.tsx:94-97`), the risk ux flagged. `musicCopy.delete.body` is reused.
- ux 2 (`TrackPicker` `meta` prop, caption line, described button): adopted.
- ux 3 (delete button placement inside picker rows next to the add button): changed to a "My uploads" list, because the
  picker exists only when checked in and OQ-181 allows own delete without a check-in.
- ux 1, frontend-developer 5 (upload form, `useLoungeUpload`, `loungeApi.upload`, MP3-only `accept`, quota line,
  panel-close abort): deferred to slice 2 (SIM-187.1), kept as its plan input.
- ux 4 (native controls, `useId`, polite vs alert regions, `min-h-11`, 390 px): adopted for slice 1 controls.
- frontend-developer risk "deleting a queued track": verified, `deleteTrack` calls `syncLounges` after the commit
  (`library.ts:436`), so the UI only refreshes.

## Assumptions
- AC3 "who added them and when": "when" is the track's **upload** time, per the ticket scope line ("Uploader and upload
  time on queue items") and PRE-15 ("added by, uploaded by and when"). No added-at time is introduced.
- Time format: absolute UTC+7 via the existing `formatUploadedAt` (same as the Music page), no relative time.
- "Delete my upload … in the list" is placed in a "My uploads" list in the lounge panel, reachable with or without a
  check-in (OQ-181), not inside the Add-track rows. A UI placement choice within the spec, not a scope change.
- A member's own **hidden** track is not in a non-Admin's library list (`library.ts:75`, PRE-13 "Hidden tracks are
  listed only on this page"), so it cannot be deleted from the panel; it still counts in `memberQuota`. Follow-up
  candidate only if Ming wants it.
- New DTO fields are optional in the TS types (expand, consult risk note); the server always sets them. One instance
  serves UI and API, so no mixed versions beyond an open tab, which ignores unknown fields.
- `memberQuota` is returned to every caller (Admins too, since an Admin checked in to a lounge is also limited by
  `member_quota` on the lounge route, `library.ts:243-250`).
- Areas say ui, ux, but the plan touches `src/server/music/**` and a route: the security review trigger will run;
  expected.
- Hotspots: no other ticket in `IN_PROGRESS`, `REVIEW` or `DONE` touches these files (only SIM-175, wardrobe).

## Blocking questions
None.

## Split proposal
The full ticket is about 600 production lines plus about 400 test lines (server and DTO, uploader display, own delete,
and a new upload form with its hook, API method, MP3-only file check and quota line), over one implement/review cycle.

- **Slice 1 (this plan, SIM-187):** all server and DTO additions (`memberQuota`, `mine`, queue-item uploader and time),
  uploader and time in the panel (AC3), My uploads with Delete my upload (AC4), a11y for these controls (AC5 part).
- **Slice 2 (new ticket SIM-187.1 "Lounge panel: Upload MP3 form", Depends on SIM-187, Areas ui, ux, Size S/M):**
  "Upload MP3" disclosure inside the `v.canAdd` gate (`LoungePanel.tsx:133-152`), mutually exclusive with Add track and
  My uploads; `loungeApi.upload(roomId, {file, query}, signal)` → `POST /api/rooms/{id}/music/queue/upload` returning
  `LoungeUploadDto` (own reader, not `call()`); `useLoungeUpload` modelled on `useMusicUpload` (AbortController, `seq`);
  MP3-only pick check (`pickFile` option, `accept=".mp3,audio/mpeg"`); gate on file, title and licence (reuse
  `uploadGate`, `uploadQuery`, `copy.upload.blocked`); quota line "Used X of 100 MB" from `useTrackLibrary().memberQuota`
  with a client pre-check against it; every refusal code mapped (`licence_not_confirmed`, `audio_*`, `library_full`,
  `member_quota`, `queue_limit`, `queue_full`, `not_checked_in*`, `not_a_lounge`, `not_allowed`) in the form's own
  `role=alert`; success applies the returned state or refreshes when null, reloads the library, collapses, focuses the
  queue heading, announces; decide abort-on-panel-close behaviour. ACs: ticket AC1, AC2, AC5 ("not checked in here see
  no upload control", keyboard, labels, 390 px).
