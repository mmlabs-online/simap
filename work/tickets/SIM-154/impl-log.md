## Attempt 1 — 2026-12-08 (slice 1: ACs 1, 2, 3, 5; audio GET moved to SIM-162)

### Files touched
| File | Required because |
|---|---|
| `src/lib/music/types.ts` | `MUSIC_LIMITS` file/duration/library limits, `MusicLibraryDto` |
| `src/lib/music/audio.ts` (+ test) | pure MP3/MP4 sniff and server-read duration (frame scan only; Xing/VBRI never trusted; ID3 not stripped) |
| `src/lib/validate/music.ts` (+ test) | upload query, PATCH and hidden body validators, `UPLOAD_CONTENT_TYPES` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `audio_invalid`, `audio_too_large`, `audio_too_long`, `library_full`, `track_hidden` and their copy |
| `src/server/drive/client.ts` (+ test) | `createFile` optional `maxBytes` (clamped to new `DRIVE_LARGE_MAX_BYTES` 10 MiB) and `timeoutMs`; defaults unchanged |
| `src/server/drive/drive.ts` (+ test) | `uploadOrgFile` forwards the two options (also on the folder-forget retry) |
| `src/server/music/tracks.ts` (+ test) | `toTrackDto` |
| `src/server/music/library.ts` | `listTracks`, `uploadTrack`, `renameTrack`, `setTrackHidden`, `lockTrackForPlaylistAdd`, `musicDriveFailure` |
| `src/app/api/music/tracks/route.ts`, `[id]/route.ts`, `[id]/hidden/route.ts` | GET list, POST upload, PATCH rename, PUT hide/show |

### Tests added / changed
- `src/lib/music/audio.test.ts` (MP3 and MP4 cases from the plan, adversarial MP4 bounds, random-bytes robustness)
- `src/lib/validate/music.test.ts` (upload query, patch, hidden)
- `src/server/music/tracks.test.ts › toTrackDto`
- `src/server/music/library.test.ts` (fake db/drive: pre-check, Drive args, failure mapping, tx refusal, orphan handling)
- `src/server/music/library.db.test.ts` (9 tests: upload row + audit + etag, 1 GiB boundary, concurrent uploads, list, rename, hide/renumber, R6 isolation, repeat hide/show, lockTrackForPlaylistAdd)
- `src/app/api/music/music-routes.test.ts` (8 tests: not_allowed before body/getPool/service, happy path, refusal table, GET, DTO-only, id/validators, 503)
- `src/server/drive/client.test.ts` (cap raise/clamp/default, timeoutMs), `drive.test.ts` (option forwarding)

### Checks (actual output summary)
- typecheck: exit 0 (`next typegen && tsc --noEmit`)
- format:check: exit 0, "All matched files use the correct format."
- check:layers: "1738 files, no violations" (run before the last test-only edit; no imports changed since)
- test: 692 files passed | 1 skipped; 7091 tests passed | 7 skipped
- build: exit 0
- test:db: ran against the local Postgres 16 cluster (started with `pg_ctlcluster 16 main start`, `simap` role from the scratchpad password): 49 files, 764 tests passed, including the 9 new `library.db.test.ts` tests.
- `grep -n "apiError(40[13]" src/app/api/music src/server/music`: empty (AC 5).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- AC 4 (audio GET, ETag, 404 cross-org) is SIM-162 (slice 2). Manual `pnpm dev` upload of a real MP3 / M4A against real Drive was not done here (no Drive credentials in the sandbox).
- `uploadTrack` unit test does not assert the etag value; the DB test does (sha256 of the bytes).
- Reverse-proxy body limit for 10 MB uploads: see plan "Ming verification after merge".

### Scope self-check
- Could the diff be smaller? No: every file is in the plan list; no refactors.
- Diff size: +1985 / -8 lines across 3 commits (21 files), roughly 700 product and the rest tests.
