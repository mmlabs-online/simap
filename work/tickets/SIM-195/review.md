## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2091 files, no violations"
- `pnpm test` — exit 0, "Test Files 819 passed | 1 skipped (820); Tests 8372 passed | 7 skipped (8379)"
- `pnpm build` — exit 0
- `pnpm test:db` (local Postgres 16, `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`) — exit 0,
  "Test Files 66 passed (66); Tests 1082 passed (1082)"
- These match the impl-log numbers exactly.

### Acceptance criteria
- [x] Points on: an add writes one `music_queue` row of −queue price and queues the item; a refused add writes
  nothing. Evidence: `lounge.db.test.ts › add: charge (PTS-12) › points on: one music_queue row of -price …` (row
  ref = requestId, actor = sub, reason = title, item `paid: 1`); `› every refusal with points on writes no ledger row …`
  (already_queued, track_hidden, not_checked_in, queue_limit, queue_full); `› short balance: 422 …`. All green.
- [x] Points on: an upload writes −upload and −queue with the track; a short balance is 422 before any Drive write.
  Evidence: `lounge-upload.db.test.ts › upload: charge (PTS-12) › points on: music_upload and music_queue rows with one
  ref …` and `› short balance: 422 not_enough_points, Drive never called …` (`uploadOrgFile` not called). Preflight at
  `src/server/music/library.ts:164-174` runs after `library_full` / `member_quota` and before the Drive call (the spec
  order the plan flagged and Ming approved, Q5).
- [x] A re-send with the same request id charges once and returns the first result; parallel adds cannot overspend.
  Evidence: `lounge.db.test.ts › re-send with the same requestId: 200, one row, one item (also after checkout)`,
  `› two parallel adds … balance 1: one ok, one not_enough_points`, `› two parallel adds with enough balance both pass
  (no deadlock)`; `lounge-upload.db.test.ts › re-send with the same requestId …` and `› two parallel re-sends: one
  track, the loser's Drive file deleted, charged once`; route tests `upload-route.test.ts › a requestId replay answers
  200 … before the reservation; the body is never read`, `› an in-transaction replay answers the same 200 …`.
  The balance is read in the transaction after the member row lock (`src/server/points/music-charge.ts:46-55`, called
  from `chargeMusic` after `checkInLocked(..., "no key update")` / `lockMemberForCharge`).
- [x] A price of 0 writes no row; points off writes no row and behaves as today. Evidence:
  `src/lib/points/music-charge.test.ts` (points off, price 0); `lounge.db.test.ts › price 0 and points off …`;
  `lounge-upload.db.test.ts › upload price 0 writes only music_queue; points off writes nothing …`. Existing lounge
  DB, unit and route tests green with only call-site edits.
- [x] Stale `expectedPrice` → 409 `price_changed` with nothing written; auth codes only from the wrapper (R7).
  Evidence: `lounge.db.test.ts › stale expectedPrice: 409 price_changed, no row, queue unchanged …`;
  `lounge-upload.db.test.ts › stale expectedPrice: 409 before Drive`; route tests pass `price_changed` 409 and
  `not_enough_points` 422 through. `git diff origin/main...HEAD -- src | grep` for 401/403 and the four auth codes:
  only a doc comment. The post-write path in the upload route calls `readMusic`, which can only return 404
  (`src/server/music/playback.ts:106-125`).
- [x] (ticket scope, AC6) Upload rollback removes the Drive file; a failed append after commit refunds the queue
  price. Evidence: `lounge-upload.db.test.ts › balance drops between preflight and commit: 422, Drive file deleted …`
  and `› room unmarked during the upload: … music_refund (ref = item id, actor system), state null`.

Ming verification after merge (not verified here; carry into the PR):
- Release SIM-195 only on or after the SIM-194 migration release, and not to an org with points on before SIM-198
  (Q7 default).
- In an org with points on: add a library track from the lounge panel → one "Track queued" row of −1; upload an MP3 →
  −1 "Track upload" and −1 "Track queued".

### Review notes (focus points)
- **Commit-then-append (OQ-194 a)**: `src/server/music/lounge.ts:390-415`: after `await withTx(...)` there is no
  await before `lounge.set`; the post-commit re-plan at `now2` can only be more permissive (store written only inside
  the room task, reservations only shrink). The defensive refund branch is reachable only on an impossible refusal.
  `normalizeLocked` was moved before the charge transaction as planned (SIM-196 refunds must not sit in it).
- **Lock order**: add = track `for share` → member `for no key update` (taken first, never upgraded) → room
  `for share`; upload store = `simap.music` advisory → member `for no key update` → insert. I checked every module
  that locks `members` (`presence`, `chat`, `push`, `members/*`, `groups`, `identity/sync`, `points`): none touches
  `music_tracks` or the `simap.music` lock, so no member-then-advisory path exists. The preflight's `for share` tx
  ends before Drive.
- **Idempotency**: add replay looks up `(member, music_queue, requestId)` under the member row lock, after room 404 and
  `not_a_lounge` (Q4); upload replay by deterministic id both before the reservation (route) and under the advisory
  lock (in tx), tombstones included → 404. `uploadOrgFile` creates a new file each time and `discardFile` deletes by
  file id, so a replay never deletes the stored file.
- **R6**: every new query goes through `orgQuery`; the charged member id comes from the verified sub (add) or the
  reservation (upload); `findUploadReplay` also filters `uploaded_by = sub` and `source = 'lounge'`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new server files start with `import "server-only"`, `check:layers` clean. R2: no schema
change. R3: no env; logs carry event names only. R4: every changed file is in the plan's file list; no High path
touched. R5: new logic has unit and DB tests. R6, R7: see above.

### Blockers from review agents
None at the time of writing (the orchestrator copies any 🔴 from `security-review.md`).

### Nits (do not block)
- `src/server/music/lounge.ts:18-19`: two separate import lines from `@/server/points/music-charge`; merge them.
- A client that reuses one `requestId` for an add and then an upload hits `chargeMusic`'s "ledger insert conflict"
  throw (500, Drive file discarded); conversely an add after an upload with the same id replays. Outside the D168
  contract (one id per action), so harmless; a comment in `chargeMusic` would help.
- `lounge.db.test.ts:497`: the test name says "in two lounges" but uses one room with two queues/stores (impl-log
  explains it; the member row lock is what is under test). Renaming it to "two instances" would read better.
- Every lounge upload now takes the member row lock under the advisory lock even with points off; cheap, but a short
  comment saying it is intentional would help.

### Follow-ups (out of scope)
- `pnpm test:db` ignores extra args (from impl-log).
- SIM-197 may switch `readMusicPrices` to `readPointsSettings` (plan A3).
