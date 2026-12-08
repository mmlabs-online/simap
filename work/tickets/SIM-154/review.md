## Attempt 1 — 2026-12-08
Verdict: PASS

Scope: slice 1 only (ACs 1, 2, 3, 5). AC 4 (audio GET) moved to SIM-162 per plan.md `## Split proposal`. Diff
reviewed: `git diff f13a90e..HEAD -- . ':!work'` (commits 4645860..700c139, 20 files, +1941 / -8).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1738 files, no violations"
- `pnpm test` — exit 0; "Test Files 692 passed | 1 skipped (693)", "Tests 7091 passed | 7 skipped (7098)"
- `pnpm build` — exit 0
- `pnpm test:db` (local Postgres 16, `simap` role) — exit 0; "Test Files 49 passed (49)", "Tests 764 passed (764)";
  49 = every `src/**/*.db.test.ts` file, so `src/server/music/library.db.test.ts` (9 tests) ran.
- `grep -rn "apiError(40[13]" src/app/api/music src/server/music` — no match (exit 1).
- Extra scripted check (reviewer): `inspectAudio` run on real ffmpeg output (sine 7.5 s): CBR MP3 with ID3v2.3 tag →
  mp3 7549 ms; VBR mono MP3 → mp3 7549 ms (encoder delay frames); AAC `.m4a` (moov at end) → mp4 7500 ms; AAC
  `.m4a` faststart → mp4 7500 ms; MP4 with mpeg4 video + AAC → mp4 7500 ms; fragmented AAC (`empty_moov`, mvhd
  duration 0) → `audio_invalid` (as planned).

All results match impl-log.md attempt 1.

### Acceptance criteria
- [x] AC 1 Admin uploads a valid MP3/MP4 with licence; listed with title, artist, server-read duration and size;
  Manager/User 422 `not_allowed` — evidence: `music-routes.test.ts` › "Manager and User get 422 not_allowed on POST,
  PATCH and PUT hidden before the body, getPool or the service" (stream `cancel` not called, `notCalled()`), › "POST
  Admin happy path: 201 …", › "GET list passes isAdmin …"; `library.db.test.ts` › "inserts the row with
  licence_confirmed_by = sub and an audit row music.upload", › "Admin sees hidden, a member does not …"; route order
  at `src/app/api/music/tracks/route.ts:29-43`; reviewer's real-file probe above. Manual Drive upload is under Ming
  verification.
- [x] AC 2 Refusals 422 before any DB/Drive call; 1 GB → 409 `library_full` — evidence: `music-routes.test.ts` ›
  "POST refusals return 422 before getPool and uploadTrack are called" (bad header, wrong type, empty, declared length
  over cap, streamed over cap, too long, zero duration, licence missing / `yes`, bad title, unknown key);
  `audio.test.ts` (14 sniff/duration cases incl. adversarial MP4 boxes); `library.test.ts` › "pre-check over the limit
  returns 409 library_full with no Drive call", › "the transaction refuses at the re-check: Drive file deleted";
  `library.db.test.ts` › "… exactly 1 GiB is ok, one byte more is library_full …", › "two concurrent uploads … exactly
  one 201, one library_full, its Drive file deleted". Unreadable duration → `audio_invalid` (plan assumption 5).
- [x] AC 3 Hide removes the track from every playlist of the org in the same transaction, keeps row and Drive file;
  repeat hide/show 200 without change; hidden add → 422 `track_hidden` — evidence: `src/server/music/library.ts:210-262`
  (row lock, update, delete, single renumber UPDATE, audit in one `withTx`); `library.db.test.ts` › "hide deletes the
  track's entries in every room, renumbers densely, keeps the row and drive_file_id …", › "leaves another org's
  playlist entries alone …", › "repeat hide and repeat show return 200 with no second audit row; show does not restore
  entries", › "hidden is 422 track_hidden; another org or unknown is 404; shown is ok" (`lockTrackForPlaylistAdd`;
  the playlist add route itself is SIM-157); `music-routes.test.ts` › "… repeat PUT is 200".
- [ ] AC 4 — moved to SIM-162, not verified here (by design).
- [x] AC 5 Auth refusals only from the wrapper; validators in `src/lib/validate/` with unit tests — evidence: grep
  above is empty; all four handlers are `withAuth(…, { tier: "user" })` and pass `routes-guarded.test.ts`;
  `src/lib/validate/music.ts` + `src/lib/validate/music.test.ts` (5 tests, incl. decomposed Vietnamese, emoji, control
  chars, 100/101 code points); `check:layers` clean.

Ming verification after merge (not verified by reviewer, carry into the PR):
- Upload a real MP3 (ID3v2) and a real `.m4a` from an Admin account against the real Drive folder; check the
  `music-<uuid>.mp3` / `.m4a` names in the org subfolder and that the listed duration matches a player.
- Production reverse proxy: body limit and read timeout allow a 10 MB upload (nginx default is 1 MB).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: routes import `@/server/music/library`; `src/lib/music/audio.ts` and `src/lib/validate/music.ts` import lib only;
  `library.ts` starts with `import "server-only"`; `check:layers` clean.
- R2: no schema change.
- R3: no new env; logs carry event/op/code/trackId only (`library.ts:36`, `:74`, `:152`), never the Drive id or title.
- R4: every changed file is in plan.md's file list; no out-of-plan files; no High path touched (checked against
  `.github/risk-tiers.yml`).
- R5: checks green; new logic has unit and DB tests.
- R6: every query via `orgQuery` with `org_id = $1` from `ctx.scope`; advisory-lock key from `scope.orgId`; tier from
  `ctx.tier`.
- R7: handlers emit 400/404/409/422/502/503 only; Admin check is 422 before body read and any side effect.

### Blockers from review agents
None (security-review.md attempt 1: no 🔴; its 🟡 1 follows the spec, see Follow-ups).

### Nits (do not block)
- `src/lib/music/audio.ts:93-112`: the MP3 frame scan stops at the first non-frame byte, so a file with 3+ valid
  frames followed by junk and then more audio is measured short (same class as security 🟡 1 for MP4). Admin-only and
  10 MB capped; see Follow-ups.
- `src/lib/music/audio.ts:155-157`: the top-level MP4 walk is strict, so a file with fewer than 8 trailing padding
  bytes after the last box is refused `audio_invalid`. Fine for ffmpeg/iTunes output; revisit if Ming's real files
  trip it.
- `src/server/music/library.ts:50-66`: `listTracks` reads the rows and `usedBytes` in two queries without a shared
  snapshot; a concurrent upload can make them disagree by one track. Harmless for display.
- `library.test.ts` does not assert the etag value (the DB test does), as impl-log already notes.

### Follow-ups (out of scope)
- Duration trust (security 🟡 1 + nit 1): PRE-13 says MP4 duration comes from `mvhd`, which the uploader controls; an
  Admin can store a long low-bitrate AAC with a short `mvhd`, and SIM-157/160 timing would rely on it. Ask Ming
  whether to cross-check with `mdhd` + `stts` (MP4) and to require the MP3 scan to cover most of the body; needs a
  spec note first.
- Fragmented MP4 (`empty_moov`, mvhd duration 0) is refused `audio_invalid`; some tools emit that form. Mention in the
  SIM-155 upload error copy or support it later from `mehd`/`trun`.
- SIM-162: keep `nosniff`, `Content-Security-Policy: sandbox`, server-set `Content-Type` and
  `Content-Length = size_bytes` (security finding 2).
- Optional hardening: `createFile` should ignore a non-finite `maxBytes` (security finding 3).
