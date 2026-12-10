## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/lib/music/track-delete.ts` (+test) | Pure delete decision (plan step 1, Q1 default) |
| `src/server/music/library.ts` | `deleteTrack`, `removeTrackFile`, `not_allowed` refusal; `deleted_at is null` in `listTracks`, `lockRow`, `lockTrackForPlaylistAdd` |
| `src/server/music/tracks.ts` | `libraryBytesUsed` and `trackById` exclude tombstones |
| `src/server/music/lounge.ts` | `factsOf` and the add select exclude tombstones |
| `src/server/music/playback.ts` | `loadJukeboxRoom` join excludes tombstones |
| `src/app/api/music/tracks/[id]/route.ts` | `DELETE` handler (200 `{ id }`, no-store) |
| test files (routes, library/tracks/lounge/playback/playlist `.db.test.ts`) | Tests listed in the plan |

### Tests added / changed
- `track-delete.test.ts`: null row, Admin, uploader, non-owner, exact sub comparison.
- `music-routes.test.ts` › DELETE track: non-canonical id, Admin, User (422/404 passthrough), no pool, no token.
- `library.db.test.ts` › deleteTrack: Admin shown/hidden + Drive after commit, own delete without check-in, 422, other org/unknown/non-canonical 404, entries removed and renumbered, quota freed, Drive failure log, tombstone 404 everywhere (also never cleared), repeat 200, non-owner repeat 404, audit meta (diacritics), jukebox lock.
- `tracks.db.test.ts`, `playlist.db.test.ts`, `lounge.db.test.ts` (own delete drops all items, one signal; add 404; stale item dropped), `playback.db.test.ts` (playing track moves on, one signal; tombstoned entry skipped).
- Not done: "delete frees member quota" (SIM-185 not in tree; it must use `deleted_at is null`).

### Checks (actual output summary)
- typecheck: exit 0. check:layers: no violations.
- format:check: all matched files correct.
- test: 774 files passed, 7881 tests passed.
- build: exit 0.
- test:db (throwaway local Postgres 16, removed afterwards): 62 files, 972 tests passed. schema:check ok.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- "No update path clears a tombstone" is an app rule only (every update filters `deleted_at is null`; tested). A DB trigger refusing `deleted_at` to go back to null would harden it (needs a migration; separate ticket).
- SIM-185 must add the member-quota "deleted not counted" test.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +190 product / +470 test lines.
