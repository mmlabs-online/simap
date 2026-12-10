## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — typecheck exit 0; "check-layers: 1977 files, no violations".
- `pnpm test` — exit 0, Test Files 774 passed | 1 skipped; Tests 7881 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (throwaway Postgres 16 on 127.0.0.1:55484, data dir under /var/lib/postgresql, stopped and deleted afterwards; SIM-183 migration on origin/main) — exit 0, Test Files 62 passed; Tests 972 passed.
- Matches impl-log.md (774 / 7881 unit, 62 / 972 db).

### Acceptance criteria
- [x] An Admin deletes any track; the uploader deletes their own (no check-in needed); anyone else gets 422 `not_allowed`; another org's track is 404. — evidence: `src/lib/music/track-delete.ts:8-15` + `track-delete.test.ts` (5 cases); `library.db.test.ts` › deleteTrack "Admin deletes another member's shown and hidden track…", "the uploader as a non-Admin with no check-in deletes their own…", "another member's live track is 422 not_allowed…", "another org's id is 404 for Admin and for the uploader's sub…"; `music-routes.test.ts` › "DELETE track" (5 cases). All green.
- [x] After delete the track is gone from jukebox playlists and lounge queues; a source playing it moves on and a `music` signal is sent. — evidence: `library.db.test.ts` › "removes the track's entries in every room of the org, renumbers densely…"; `playback.db.test.ts` › "deleting the playing track moves to the next entry with one music signal…"; `lounge.db.test.ts` › "own delete by a User removes every queue item of the track (another member's too), the head moves on, one signal". Post-commit sequence at `src/server/music/library.ts:360-363`.
- [x] Size no longer counts toward the org 1 GB; Drive file removed after the commit. — evidence: `tracks.ts:43` filter; `tracks.db.test.ts` › "excludes tombstoned tracks (hidden still counted)"; `library.db.test.ts` › "frees quota: usedBytes drops… library_full now succeeds", Admin test asserts the row is tombstoned when the Drive mock runs, "a Drive delete failure still returns 200… log line is only event + driveFileId". Member quota half: no per-member sum exists in the tree (SIM-185, still PLANNING); deferral is recorded in the approved plan's Assumptions and the impl-log follow-ups. Carry it on the PR.
- [x] Every read of a deleted track (list, audio GET, add to playlist or queue) is 404 `not_found`. — evidence: `library.db.test.ts` › "a tombstoned track is 404 everywhere: not listed, audio (also with If-None-Match, no Drive call), rename, hide, show, playlist add"; `tracks.db.test.ts` › "trackById tombstone"; `playlist.db.test.ts` › "adding a deleted track is 404 not_found"; `lounge.db.test.ts` › "adding a deleted track is 404 not_found; … dropped on the next read"; `playback.db.test.ts` › "a tombstoned track's entry … is not in the room's tracks". Grep of `music_tracks` in `src/server`: every read carries `deleted_at is null` except the delete's own lock select (`library.ts:314`, intended) and the rename/hide updates (`library.ts:197`, `:250`), which are guarded by the live-only `lockRow` (`library.ts:217`).
- [x] A repeated delete returns 200 and changes nothing; auth refusals only from the auth wrapper (R7). — evidence: `library.db.test.ts` › "a repeat delete by Admin or the uploader is 200 { id }: deleted_at unchanged, one audit row, no second Drive call", "a repeat delete by a non-Admin non-owner is 404" (Q1 default); route `src/app/api/music/tracks/[id]/route.ts:31-49` does only the UUID check and pool lookup before the service; all refusals in `deleteTrack` return before the first write (`library.ts:322-326`); `music-routes.test.ts` › "missing token is 401 from the wrapper and the service is never called".
- [x] The delete is audited (`music.delete`) with track id and title. — evidence: `library.ts:342-354` inside the transaction; `library.db.test.ts` › "writes one music.delete audit row…" asserts entity, entity_id, actor and meta `{ title: "Sóng gió", sizeBytes, entriesRemoved, rooms, own }`.

Ming verification after merge (from plan.md, not verified here):
- On the deployed app, delete a track whose Drive file exists and confirm the `music-<id>.*` file is gone from the org's Drive folder.
- Manual walk-through in `pnpm dev` with an Admin and a User account (User own delete once SIM-185 exists, or via a seeded row).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: route imports server/lib only, `src/lib/music/track-delete.ts` imports nothing (check:layers clean). R6: every query via `orgQuery(scope)` with `org_id = $1`; Admin from `ctx.tier`, owner from token `sub` (canonical UUID enforced in `verify.ts:143`), `members.tier` not read. R7: as above. R2: no schema change. R3: no config; log line holds only the Drive file id. R4: all changed files are in the plan's file list. R5: checks green, new logic tested.

### Blockers from review agents
None.

### Nits (do not block)
- `work/tickets/SIM-184/plan.md:1` still says `Status: BLOCKED`; the plan itself says it becomes `READY` once both defaults are accepted, which Ming did (ticket Notes, 2026-12-10). The orchestrator may update the status line.
- `library.ts:325`: the `not_allowed` refusal is built inline; a `NOT_ALLOWED` constant next to `NOT_FOUND` would match the file's style.

### Follow-ups (out of scope)
- SIM-185 must use `deleted_at is null` in the member quota sum and own the "delete frees member quota" test (AC 3, second half).
- Optional DB trigger refusing `deleted_at` going back to null (impl-log follow-up; needs a migration).
