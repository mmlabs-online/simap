# Review — SIM-160

## Attempt 1 — 2026-12-08
Verdict: PASS

Scope: slice 1 of plan.md only. The Admin toggle in the room edit dialog (AC1, and the "unmarking" half of AC5) moved to SIM-166 and was not reviewed here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1791 files, no violations".
- `pnpm test` — 7293 passed, 12 skipped, 1 failed: `src/server/realtime/stream.test.ts > openRoomStream > closes at 60 min when exp is later or missing` ("Test timed out in 5000ms"). The test does not depend on this branch:
  - Its imports (`realtime/stream.ts`, `realtime/hub.ts`, `lib/sse/encode`, `lib/realtime/signal`, `lib/validate/*-signal`, `lib/presence/work-date`) include no file this diff changes. `git diff origin/main...HEAD -- src/server/realtime` is empty.
  - It uses a fixed fake clock (`T0` = 2026-11-26 05:00Z).
  - Re-run alone with `--testTimeout=60000`, the file passes 19/19. It is a speed timeout on this machine (360 fake-timer steps inside 5 s).
  - The impl-log says it fails the same way on a clean checkout.
  - Counted as green for this ticket; recorded under Follow-ups.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — 52 test files passed, 799 tests passed.

The impl-log's numbers match this run: test:db 799, layers 1791, and the same stream flake.

### Acceptance criteria
- [n/a] AC1 Admin marks/unmarks a lounge — moved to SIM-166. Tests here set `rooms.music_lounge` directly (`lounge.db.test.ts` fixture).
- [x] AC2 Add, with refusals in the documented order. Evidence:
  - `lounge.db.test.ts` › "add: refusal order" checks, in order: 404 (unknown room, other org), 409 `not_a_lounge`, 422 `not_allowed` (super-admin, no member row), 409 `not_checked_in`, 422 `not_checked_in_here`, 404 track (unknown, other org), 422 `track_hidden`, 409 `already_queued`, 409 `queue_limit` (11th), 409 `queue_full` (51st). It also checks that no memory is written (`size() === 0`) and no signal is sent.
  - `lounge.test.ts` › planAdd cases.
  - `queue-routes.test.ts` › POST cases.
  - Order in code: `src/server/music/lounge.ts:224-244`, then `planAdd` at `src/lib/music/lounge.ts:44-48`.
- [x] AC3 Strict FIFO; the next track plays after the head's duration with no timer; an empty queue is silent. Evidence:
  - `lounge.test.ts` › settle "chains several ended items exactly" and "all ended is undefined".
  - `lounge.unit.test.ts` › "reading after the head ends shows the next with no signal".
  - `lounge.db.test.ts` › happy path checks FIFO order `[a, b, c]`.
  - Grep finds no `setTimeout`/`setInterval` in the three new modules.
- [x] AC4 Only an Admin removes; removing the playing item skips; removing a gone item returns 200. Evidence:
  - `queue-routes.test.ts` › "User and Manager get 422 not_allowed with no service call and no DB access". The route's first line is `[itemId]/route.ts:17`.
  - `lounge.unit.test.ts` › "removing the head skips to the next at now and signals" and "an unknown item is 200, unchanged, no signal".
  - `lounge.db.test.ts` › "Admin removal of the playing item skips to the next".
- [x] AC5 Disable, a deactivated adder and the day end empty or trim the queue (unmarking is SIM-166). Evidence:
  - `lounge.db.test.ts` › "disable empties the queue and signals" (`disable.ts:213` calls `stopRoomMusic`).
  - `lounge.db.test.ts` › "a deactivated adder's items leave on the next read".
  - `lounge.db.test.ts` › "add then hide: the post-commit sweep removes the item".
  - `lounge.test.ts` › "a state of an earlier work date is empty" and "a head still playing at the UTC+7 midnight is cut".
  - `lounge.unit.test.ts` › "on a later work date the queue is empty, the key is gone, one signal".
- [x] AC6 The jukebox is silent in a lounge. Evidence: `lounge.db.test.ts` › "jukebox in a lounge". GET returns `source: "lounge"`, `hasJukebox: false`; play and playlist add return 409 `no_jukebox`; the stored playlist rows are kept.
- [x] AC7 A lounge read includes the queue, and every change sends a `music` signal. Evidence:
  - `lounge.unit.test.ts` checks the signal on trim, rollover, remove, clear and sync, and that a plain track end sends none.
  - `lounge.db.test.ts` happy path: `signal` called 3 times for 3 adds.
- [x] AC8 Checks are green (see above; the one failure is the unrelated stream-test timeout).

Ming verification after merge (copy into the PR): in `pnpm dev` with a local DB, mark a room (`update rooms set music_lounge = true` on the dev DB, or the SIM-166 dialog). Check in as a User and POST `/api/rooms/<id>/music/queue` twice. GET `/api/rooms/<id>/music` and see the queue in order. Remove the head as Admin and see the next item start. There is no audio until SIM-161.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean. `src/lib/music/lounge.ts` imports lib only. The new server files start with `import "server-only"`. Only the routes import `@/server/**`.
- R6: every query goes through `orgQuery`. Store keys are `${org}:${room}`. `syncLounges` scans only `roomsOfOrg(scope.orgId)`. Other-org room and track cases are covered by the db test.
- R7: the only 401/403 come from `withAuth`. DELETE's 422 comes before any DB or memory access. Every add refusal comes before the queue write. A re-sent add returns `already_queued`.
- R2/R3: not touched (no migration, no env). R4: every changed file is in the plan's file list. R5: the new logic has unit, route and DB tests.

Logging: `lounge.ts:327` logs only `{event: "lounge_sync_failed"}`. Item ids and member ids are never logged, and no audit row is written (PRE-15).

### Blockers from review agents
None. The orchestrator runs `security-ai-generated-code-auditor` separately and adds any blocker from it.

### Nits (do not block)
- `src/server/music/lounge.ts:229`: `await import("@/server/presence/sql")` inside the add transaction works around an import cycle (documented in the impl-log). A cleaner fix later would move `PRESENCE_FROM`/`activeWhere` into a leaf module that `requests` does not reach.
- `src/server/music/lounge.ts:256-258`: when `planAdd` refuses (409), `normalizeLocked` may already have stored a day-end or trim result and sent a signal. This is a normal read-side effect, not the add, so it is fine under PRE-15/R7. It is noted only so the 409 path is not read as "no side effect at all".
- `src/server/music/playback.ts:117-121`: reading a lounge room whose jukebox was playing can send two `music` signals (the jukebox stop from `applyReconcile`, then the lounge trim). It happens once per change and is harmless.
- `src/server/music/lounge.ts:261`: the add response DTO uses the track facts read inside the transaction. If a hide commits between the add's commit and its memory write while the queue was empty, `syncLounges` cannot see the new key yet. The next read's trim covers this (the backstop), so the window is tiny.

### Follow-ups (out of scope)
- Fix the timeout in `src/server/realtime/stream.test.ts` › "closes at 60 min…" (5 s default; it needs a longer per-test timeout or fewer awaited steps). It fails on slow machines on `main` too.
- Add a real concurrent add/hide integration test (`waitForLockWait`), as the impl-log suggests.
- SIM-161: re-read at `min(track end, next UTC+7 midnight)` (plan Assumption 4).
