## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/app/api/rooms/[id]/music/queue/upload/route.ts` (new) | The upload route (scope item 1) |
| `src/server/music/lounge-upload.ts` (new) | `uploadToLounge`: library store then queue append, in a module that avoids a library/lounge import cycle |
| `src/server/music/lounge.ts` | `checkInLocked` extracted from `addToLounge` (shared checks); `reserveLoungeUpload`, `appendUploadedTrack`; lock-order comment |
| `src/server/music/lounge-store.ts` | Upload reservations (Q3) |
| `src/server/music/library.ts` | `source` in `COLS`; shared `storeTrack`; `uploadMemberTrack` (`source = 'lounge'`, member quota); `member_quota` refusal; post-insert failure rule |
| `src/server/music/tracks.ts` | `source` mapping and DTO; `memberBytesUsed` (live lounge uploads of the sub) |
| `src/lib/music/types.ts`, `src/lib/music/lounge.ts` | `MUSIC_TRACK_SOURCES`, DTO `source`, `memberBytes`, `LoungeUploadDto`; pure `queueLimit` and `planAdd` reservations |
| `src/lib/validate/music.ts` | Split into `parseUploadQuery` / `uploadLicence` / `uploadFields`; `MEMBER_UPLOAD_CONTENT_TYPES` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `member_quota` code and copy |
| Test fixtures (`music-routes.test.ts`, 5 files under `src/ui/music/`) | `source: "admin"` on DTO fixtures so typecheck passes |

### Tests added / changed
- `src/lib/music/lounge.test.ts` › queueLimit with reservations; planAdd on empty state with 50 reservations
- `src/lib/validate/music.test.ts` › parseUploadQuery, uploadLicence, uploadFields, validateUploadQuery order
- `src/server/music/tracks.test.ts` › source mapping; ten DTO keys
- `src/server/music/sql-sync.test.ts` › tombstone migration's source check equals `MUSIC_TRACK_SOURCES`
- `src/server/music/lounge-store.test.ts` › reservations
- `src/server/music/lounge.unit.test.ts` › reserve refusals and limits, append, UTC+7 day end, room no longer a lounge
- `src/server/music/library.test.ts` › `uploadMemberTrack` (order, boundary, SQL scope, in-tx re-check, insert and audit); Admin inserts 'admin' and never runs the member sum; post-insert failure rule
- `src/server/music/library.db.test.ts` › listTracks returns source
- `src/server/music/lounge.db.test.ts` › add counts open upload reservations
- `src/server/music/lounge-upload.db.test.ts` (new) › happy path with `source = 'lounge'` and audit; preflight refusals write nothing; limits with reservations; hidden counts / tombstone and own delete free member quota ("delete frees member quota"); Admin-route rows ignored; other org; concurrent quota edge; Drive failure
- `src/app/api/rooms/[id]/music/queue/upload/upload-route.test.ts` (new) › 401, 404/400, 201, null state, refusal table, order, super-admin, throw releases reservation, 503

### Checks (actual output summary)
- typecheck: clean; `check:layers`: 1981 files, no violations
- format:check: All matched files use the correct format
- test: 775 files passed | 1 skipped; 7913 tests passed | 7 skipped
- test:db (throwaway Postgres 16, UTF8): 63 files passed, 982 tests passed; `schema:check`: schema check ok
- build: exit 0

### Out-of-plan files
None. Differences from the plan text: `appendUploadedTrack` and `uploadToLounge` take the reservation object (member and release) instead of a separate id and member; `uploadToLounge` also takes the room id. The member sum's index (SIM-183) covers `source`.

### Follow-ups (noticed, not done)
- The Drive-name check and `MEMBER_UPLOAD_CONTENT_TYPES` accept `application/octet-stream`, as the Admin route does.

### Scope self-check
- Could the diff be smaller? No; each file is in the plan.
- Diff size: about +1900 / -150 lines including tests.
