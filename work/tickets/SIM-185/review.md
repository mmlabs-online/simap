## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 (2087 files checked)
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1981 files, no violations"
- `pnpm test`: exit 0; Test Files 775 passed | 1 skipped (776), Tests 7913 passed | 7 skipped (7920)
- `pnpm build`: exit 0
- `pnpm test:db` (throwaway Postgres 16.15, UTF8 / C.UTF-8, port 55485, stopped and deleted afterwards): exit 0; Test Files 63 passed (63), Tests 982 passed (982)

These match impl-log attempt 1.

### Acceptance criteria
- [x] A checked-in member uploads an MP3; it shows in the library with uploader and time, and is last in the queue as their item. Evidence: `lounge-upload.db.test.ts` › "a User uploads: lounge row with uploader and time, audit row, last queue item, one signal"; `upload-route.test.ts` › "201 returns { track, state } with no-store ..."; `lounge.unit.test.ts` › "append: releases the reservation, appends last with the member id, one signal, returns the DTO". All green.
- [x] All 12 refusals write nothing to Drive or the DB. Evidence: `upload-route.test.ts` › "refusals: each code ..." (licence, invalid_option, MP4 bytes, `video/mp4`, garbage, empty, declared and streamed too large: `uploadToLounge` never called, reservation released); "preflight refusals come from the service; the body is never read" (7 preflight codes); "audio_too_long ..."; `library.test.ts` › "library_full is checked before member_quota; no Drive call", "member sum plus size over 100 MB is 409 member_quota with no Drive call; exactly 100 MB passes"; `lounge-upload.db.test.ts` › "preflight refusals write nothing and never call Drive", "queue_limit and queue_full count open reservations; nothing is written". All checks run before the first Drive call (`library.ts` `storeTrack` pre-check) and before the first DB write.
- [x] The upload is audited with the member and the licence confirmation. Evidence: `library.test.ts` › "insert sets uploaded_by = licence_confirmed_by = sub and source 'lounge'; audit meta ..."; the DB happy path reads the `audit_log` row.
- [x] A failed DB write after the Drive upload removes the Drive file. Evidence: `library.test.ts` › "a throw before the insert deletes the Drive file", "a throw after the insert: row absent deletes the file ...", "the in-transaction member_quota re-check deletes the Drive file and is 409"; `lounge-upload.db.test.ts` › "two concurrent uploads at the quota edge ... its Drive file is deleted".
- [x] Org-scoped by the token (R6); auth codes come only from the wrapper (R7). Evidence: `memberBytesUsed` and every new query go through `orgQuery` with `org_id = $1` (`tracks.ts`, `lounge.ts`); reservations are keyed `org:room`; `lounge-upload.db.test.ts` › "another org's tracks and rooms are not seen"; `upload-route.test.ts` › "no auth is 401 from the wrapper ...", "super-admin token: ... 422 not_allowed, never 403".
- [x] (Plan AC 7, Ming 2026-12-10) `source` is stored as 'lounge' or 'admin', exposed on the DTO, and `member_quota` counts only live lounge uploads. Evidence: `library.test.ts` › "Admin upload inserts source 'admin' and never runs the member sum", "member sum SQL ..."; `lounge-upload.db.test.ts` › "member_quota ignores the member's Admin-route uploads under the same sub", "member_quota counts hidden lounge tracks and not tombstoned ones; delete frees quota"; `library.db.test.ts` › "returns source for admin and lounge rows"; `sql-sync.test.ts` checks against SIM-183's migration (`20261210120000_music_track_tombstone.sql`, whose index already covers `source`).

Ming verification after merge (carry into the PR):
- On the deployed app, as a User checked in to a lounge, upload a real MP3 of about 5 to 15 MB. Check that it lands in Drive, plays for every listener and shows the uploader in the library. This depends on SIM-182's reverse-proxy body-limit note. Use devtools or `curl` until SIM-187 ships.
- Watch the logs for `music_drive_orphan` after the first real member uploads.

### Issues
None.

Scope: every changed file is in the plan's file table. The impl-log records the signature differences (the reservation object is passed, and `uploadToLounge` takes the room id). No High path is touched: no migration, nothing under `src/server/http/**`, no config.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` is clean, and the new server module starts with `import "server-only"`. R6 and R7 are as above. R3: no config, and no log carries ids except the existing `music_drive_orphan` trackId. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `src/app/api/rooms/[id]/music/queue/upload/route.ts:61`: in the race where the room becomes invisible or disabled during the upload, `readMusic` with the member's tier can answer 404 even though the track was already stored (`lounge.ts:416` returns `not_found`, and so `state` is null). The response then hides a successful library insert. This is a race only, and the plan accepted the `readMusic` fallback.
- The check-in refusal order follows `addToLounge`'s existing order (room, `not_a_lounge`, `not_allowed`, `not_checked_in`, `not_checked_in_here`). That differs from the order in which the spec lists these codes. The plan documented this, and Ming approved the plan.

### Follow-ups (out of scope)
- The reservation is held while the request body streams in (`route.ts:44`), and the body read has no time limit of its own. A slow client could hold queue slots for a long time: up to 10 per member, so 5 members could block `queue_full`. Consider an idle or total timeout on the member body read.
- From impl-log: `MEMBER_UPLOAD_CONTENT_TYPES` accepts `application/octet-stream`, as the Admin route does. The MP3 check comes from `inspectAudio`.
