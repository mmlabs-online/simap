Status: BLOCKED

# Plan — SIM-186: Music page: Delete, uploader column and member-upload filter

## Scope summary
- `docs/spec-v1.md` lines 1818-1825, PRE-13 *Org music library*: "An Admin ... has a **Music** page under
  Configurations (D147; clean UI kit, D52): upload, list (title, artist, duration, size, uploaded by and when), rename,
  hide and show again, and delete tracks (D177) ... Every track, Admin or member upload, shows its uploader and upload
  time (D177, Ming 2026-12-09; a deactivated uploader is still named, marked deactivated, OQ-184); member uploads are
  marked and can be filtered (OQ-181). Hidden tracks are listed only on this page, under a "Hidden" filter; deleted
  tracks are not listed."
- Lines 1849-1851, *Delete*: "an Admin (including the D86 grant) deletes any track, shown or hidden, after a confirm
  dialog that says it cannot be undone". The delete itself (tombstone, 422/404/200 codes) is SIM-184.
- OQ-181 (line 3054): "the Music page marks member uploads and filters by them". OQ-183 (line 3068): "keep hide
  (reversible, keeps the file and quota) beside delete (permanent, frees quota)". OQ-184 (line 3071): "they stay in the
  library ..., still named as the uploader (marked deactivated)".
- Ticket: Ming 2026-12-09 accepted every default of OQ-178 to OQ-185 (D177). CLAUDE.md: R1 (ui imports lib only), R5,
  UI copy in `src/ui/copy/music.ts` (D36).

## What exists already (checked)
- The page body is not `src/app/(app)/configurations/music/page.tsx` (it only renders `<MusicPage />` from `@/ui`);
  the work is in `src/ui/music/` (the ticket's file list is too narrow; widened below, R4 recorded here).
- Uploader and upload time are already shown on every row: `TrackCard.tsx:63-65` (`copy.uploadedBy(uploaderLabel(
  track.uploadedByName), formatUploadedAt(track.uploadedAt))`, unknown uploader = "a former member"). The DTO has
  `uploadedBy` (sub), `uploadedAt`, and, on the library list, `uploadedByName` (`src/lib/music/types.ts:23-37`,
  `library.ts:61-77`, a left join on `members`).
- **No field tells a deactivated uploader or a member upload.** `music_tracks` has no source column
  (`db/migrations/20261208170000_music.sql:15-42`). `uploadedByName` is null both for a deactivated member and for a
  row with no member row, so the UI cannot tell them apart (a deactivated member keeps `members.status = 'deactivated'`,
  `db/migrations/20261120150000_init.sql:51`; the left join in `listTracks` can also return it).
- SIM-185 (ticket only, no plan yet) gives nothing to the list: the audit meta source "lounge" is in the audit row, not
  on the DTO, and `members.tier` is a role snapshot never read for authorization (D127) and says nothing about who
  uploaded (an Admin can be demoted, a member promoted), so it must not be used as the marker.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin deletes a track after confirming; the list updates and used size drops. | `music-api.test.ts` › "remove sends DELETE /api/music/tracks/<encoded id> and resolves ok with the id; 404/422 map to codes". `music-rows.test.ts` › "delete: ok reloads, status 'Track deleted.', focus moves to the next row; not_found reloads with the refreshed message; not_allowed changes nothing and keeps the dialog". `DeleteDialog.test.tsx` › "names the track, says it is permanent and cannot be undone, Cancel and Esc close without a call, Delete submits once, disabled while running". `MusicView.test.tsx` › "used size line reflects the reloaded library" (props-level). Local run: delete, the row leaves and "x MB of 1024 MB used" drops. |
| 2 | Every track shows uploader and upload time; a deactivated uploader is marked deactivated. | `MusicView.test.tsx` › "every row shows 'Uploaded by <name> on <date>'; a deactivated uploader shows the name and a 'Deactivated' mark (text, not colour only); a missing member row shows 'a former member' with no mark". `library.db.test.ts` › "listTracks returns uploadedByDeactivated true for a deactivated member's track and false for an active one or no member row". |
| 3 | Member uploads are marked and a filter shows only them; Hide/Show still work beside Delete. | `music-state.test.ts` › "visibleTracks with memberOnly keeps only source 'lounge' within the tab; tabCounts follow the filter". `MusicView.test.tsx` › "member upload row shows a 'Member upload' badge, an Admin upload does not", "the 'Member uploads only' checkbox is labelled and filters both tabs", "empty state text when the filter matches nothing", "each row has Rename, Hide/Show and Delete with the track title in the accessible names". `music-rows.test.ts` › "hide and show still run through the same row lock as delete (one action at a time)". |
| 4 | Controls are keyboard-operable, screen-reader labelled and work at 390 px. | `MusicView.test.tsx` › "Delete is a real button with aria-label 'Delete <title>'; the filter is a native checkbox with a label; badges are text". `DeleteDialog.test.tsx` › "uses the shared dialog (focus trap, Esc, labelled title)". Layout at 390 px is verified in a local `pnpm dev` run (rows use `flex-wrap`, badges wrap, dialog is the shared `EntityFormDialog`); recorded in impl-log with a note, see Ming verification. |

Standard checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
for the `listTracks` change.

## Ming verification after merge
- On the deployed app with a real Admin account and a phone (or 390 px emulation): delete a track, check that the
  confirm dialog is usable with a screen reader and keyboard, and that the used size drops. Member-upload marking can
  only be seen on the deployed app after SIM-185 has produced a lounge upload.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/types.ts` | `MusicTrackDto` gains `source: "admin" \| "lounge"` (see Blocking question 1); `MusicLibraryTrackDto` gains `uploadedByDeactivated: boolean`. | AC 2, 3 | No |
| `src/server/music/library.ts` | `listTracks` selects `m.status = 'deactivated' as uploaded_by_deactivated` from the existing `members` join (line 66-68) and maps it; no new join. (Reads `t.source` per Q1; the column and `toTrackDto` mapping come with the owner of Q1.) | AC 2 | No |
| `src/ui/copy/music.ts` | New strings: `list.deactivatedMark`, `list.memberUploadBadge`, `list.memberFilterLabel`, `list.emptyMembers`, `rows.delete`, `rows.deleteLabel(title)`, `rows.deleted`, `delete.{title,body,submit,submitting,permanent}`; `errors.not_allowed` stays. All English. | D36, AC 1-4 | No |
| `src/ui/music/music-api.ts` | `remove(id)`: `DELETE trackPath(id)` through `apiCall`, reader accepts `{ id: string }`. | AC 1 | No |
| `src/ui/music/music-state.ts` | `visibleTracks(tracks, filter, memberOnly)` and `tabCounts(tracks, memberOnly)`; `focusTargetAfterLeave(tracks, filter, id, memberOnly)`; `isMemberUpload(track)`. Pure. | AC 3 | No |
| `src/ui/music/useMusicRows.ts` | `deleting` state, `openDelete`, `closeDelete`, `submitDelete` using `run` (same lock, same reload, same focus rules as hide). | AC 1, 3 | No |
| `src/ui/music/DeleteDialog.tsx` | New. Confirm dialog on `EntityFormDialog` (pattern of `src/ui/devices/BulkDialogs.tsx:110-142`): title, body "permanent, cannot be undone", Delete and Cancel. | AC 1, 4 | No |
| `src/ui/music/TrackCard.tsx` | Delete button (`data-track-action` stays on Rename), "Member upload" badge, "Deactivated" mark next to the uploader. | AC 1-4 | No |
| `src/ui/music/MusicView.tsx` | `memberOnly` + `onMemberOnly` + `onDelete` props; the checkbox filter under the tabs; pass to `TrackCard`. | AC 3 | No |
| `src/ui/music/MusicPage.tsx` | Hold `memberOnly` state, wire `rows.openDelete`, mount `DeleteDialog`; add the new props to the forbidden branch's no-ops. | AC 1, 3 | No |
| `src/ui/music/music-api.test.ts`, `music-rows.test.ts`, `music-state.test.ts`, `MusicView.test.tsx`, `DeleteDialog.test.tsx` (new) | Tests below. | R5 | No |
| `src/server/music/library.db.test.ts` | `listTracks` deactivated-flag case. | AC 2 | No |
| Test fixtures that build `MusicLibraryTrackDto` / `MusicTrackDto` (`LoungePanel.test.tsx`, `MusicPanel.test.tsx`, `RenameDialog.test.tsx`, `library.test.ts`, `library.db.test.ts`, and any file `pnpm typecheck` flags) | Add the two new fields. | Type-check | No |

`src/app/(app)/configurations/music/page.tsx` needs no change. No file matches a High path **if** Q1's default is
taken (the migration is then in SIM-185, not here).

## Data model / migration
None in this ticket under the Q1 default (SIM-185 adds `music_tracks.source`). `uploadedByDeactivated` comes from the
existing `members.status`; no schema change.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET (changed) | `/api/music/tracks` | none | each track gains `source` (`"admin"` or `"lounge"`) and `uploadedByDeactivated` (boolean); other fields unchanged | unchanged | unchanged (any member reads; Admin sees hidden) |
| DELETE (consumed, SIM-184) | `/api/music/tracks/[id]` | none | `200 { id }` | 404 `not_found`, 422 `not_allowed` | as in SIM-184 |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/music/music-state.test.ts` › "visibleTracks: tab and memberOnly combine; Hidden tab + memberOnly" | AC 3 |
| `music-state.test.ts` › "tabCounts follow memberOnly" and "focusTargetAfterLeave uses the filtered list (next, else previous, else list)" | AC 1, 3 |
| `music-state.test.ts` › "isMemberUpload is true only for source 'lounge'" | AC 3 |
| `src/ui/music/music-api.test.ts` › "remove: DELETE with the encoded id, ok on 200 { id }, codes for 404, 422, network failure" | AC 1 |
| `src/ui/music/music-rows.test.ts` › "delete ok: reloads once, message 'Track deleted.', focus next row", "not_found reloads", "not_allowed keeps the list and reports the refusal", "second action while one runs returns null" | AC 1, 3 |
| `src/ui/music/DeleteDialog.test.tsx` › "text names the track and says it cannot be undone", "Cancel/Esc do not call", "Delete calls once; disabled and 'Deleting' while running; error shown" | AC 1, 4 |
| `src/ui/music/MusicView.test.tsx` › "uploader, date, 'Deactivated' mark, 'Member upload' badge, filter checkbox, empty filtered state, three row actions with labelled names" | AC 2-4 |
| `src/server/music/library.db.test.ts` › "listTracks: uploadedByDeactivated for a deactivated member's track (name still returned), false for active, false with no member row" | AC 2 |

Domain focus: Vietnamese diacritics in the uploader name and title inside the delete dialog and aria labels (use
"Nguyễn Văn Ánh" / "Sóng gió" as in the existing fixture); null artist and null `uploadedByName`; the upload time is
shown with the existing `formatUploadedAt` (UTC+7, `src/lib/music/format`), not reformatted here; the list is unpaged.

## Approach
1. Types and server mapping (`types.ts`, `listTracks`); update fixtures until `pnpm typecheck` is green.
2. Pure state in `music-state.ts` with tests first (filter, counts, focus).
3. `music-api.remove` and `useMusicRows` delete flow reusing `run` / `runRowAction`: the single row lock keeps Hide,
   Show, Rename and Delete mutually exclusive; after `ok` the list is reloaded (so `usedBytes` drops, which relies on
   SIM-184's `libraryBytesUsed` excluding tombstones); after `not_found` reload and refreshed message
   (`errors.not_found`); `not_allowed` keeps the dialog open with the message.
4. `DeleteDialog` on `EntityFormDialog`; copy: title "Delete track", body "Delete <title>? This is permanent and cannot be undone. The file is removed and its space is freed.", submit "Delete".
5. `TrackCard` and `MusicView`: Delete button after Hide/Show (`variant="tonal"`, the app has no danger button
   variant; the danger tone is in the dialog text), "Member upload" badge beside the format badge, "Deactivated" mark
   as text next to the uploader line, a native labelled checkbox "Member uploads only" under the tabs; `flex-wrap`
   everywhere so 390 px does not scroll sideways.
6. Run checks; walk the page in `pnpm dev` at 390 px with keyboard only; record in impl-log.
Rules: R1 (ui imports `@/lib` only, no server code), R3 none, R5 tests above, R6/R7 untouched (no new route), R4:
the extra files above are the only ones beyond the ticket's list.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- **Builds on the SIM-184 plan (BLOCKED only on its Q1 and Q2 defaults, plan copy in the scratchpad):** the route
  `DELETE /api/music/tracks/[id]` with `withAuth` tier `user` (Admin and D86 grant via `ctx.tier === "admin"`), the
  response `200 { id }` with `Cache-Control: no-store` (the UI reads `id` only), `404 not_found` and `422 not_allowed`
  mapped through `rowErrorMessage`, and `libraryBytesUsed` / `listTracks` excluding tombstones (so the reload shows
  the smaller `usedBytes` and no deleted row). If SIM-184 lands with `204` instead of `200 { id }` (its Q2
  alternative), the reader in `music-api.remove` accepts any 2xx; the plan says so to avoid a rework: the reader must
  not require a body. Not built on: the SIM-184 server internals, audit and Drive removal.
- Only Admins see this page (`canManageMusic`, `MusicPage.tsx:21`), so the "uploader deletes own upload" path is not
  used here; the lounge's "Delete my upload" is SIM-187.
- **Marker names**: copy "Member upload" and "Deactivated"; the filter is a checkbox "Member uploads only" combined
  with the Shown/Hidden tabs (not a third tab, so a hidden member upload stays reachable); tab counts follow the
  filter. Ming can rename these in review.
- **Deactivated** is read from the live `members.status`, so an uploader reactivated later loses the mark. A row
  with no member row is "a former member" without the mark (the spec's "deactivated" needs a member row).
- Delete has no undo, so the dialog has no "do not ask again" and the Delete button is disabled while any row action
  runs (as Hide).
- **Hotspots** (batch 2026-12-10-1, all PLANNING or later): SIM-184 edits `src/server/music/library.ts` and
  `music-routes.test.ts` (no overlap beyond `library.ts`/`library.db.test.ts`: expect a rebase around `listTracks`
  lines 61-80 and the `insertTrack` helper); SIM-185 edits `library.ts`, `types.ts` (`source`, see Q1) and
  `library.db.test.ts`; SIM-187 edits `src/ui/music/LoungePanel.tsx`, `TrackPicker.tsx` and shared `music.ts` copy
  (same file as this ticket: append new keys, no renames) and probably consumes the same `source` and
  `uploadedByDeactivated` fields; SIM-182 (15 MB) may change `MUSIC_LIMITS` in `types.ts`.
- The ticket's `Depends on` lists only SIM-184. Under the Q1 default it also needs SIM-185 (or its `source` column)
  merged first; the orchestrator should order the batch SIM-184, SIM-185, SIM-186.

## Blocking questions
1. **How does the Music page know a track is a member upload?** No field exists: `MusicTrackDto` has uploader sub,
   upload time and (library list) uploader name; `music_tracks` has no source column; the SIM-185 audit meta source
   "lounge" is in the audit table only. `members.tier` is not reliable (D127; a demoted Admin or promoted member), and
   joining audit rows per list would be fragile and slow. This needs a new persisted field. **Default: add
   `music_tracks.source text not null default 'admin' check (source in ('admin','lounge'))` as a forward-only
   expand migration owned by SIM-185 (it creates member uploads, its plan is not written yet and already reads
   High: security), set to `'lounge'` by its insert and exposed as `MusicTrackDto.source`; SIM-186 only reads it.** The
   batch then runs SIM-185 before SIM-186. Alternative: SIM-186 owns the migration and the DTO field and SIM-185 only
   writes `'lounge'` (makes SIM-186 a High-path ticket with the approval gate, and SIM-185 must come after it).
   Alternative 2: no marker field, member uploads inferred as "uploader's current tier is not admin" (wrong after a
   role change; not recommended).

With the default accepted, the status becomes `READY` with no plan change.

## Split proposal
None. Estimate: about 220 lines of product code (state ~30, delete flow ~50, dialog ~50, card/view/page ~70, copy ~25,
types and server ~10) plus about 250 lines of tests; one implement/review cycle.
