# Review — SIM-157

## Attempt 1 — 2026-12-08
Verdict: PASS

Scope: slice 1 of plan.md (playback state, music read, Admin controls, `music` signal, stops, hide moves on). The
playlist edit API is SIM-164 (plan.md `## Split proposal`, ticket.md Scope bullet struck through) and was not reviewed
as missing.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 ("All matched files use the correct format").
- `pnpm typecheck && pnpm check:layers`: both exit 0; "check-layers: 1771 files, no violations".
- `pnpm test`: exit 0; Test Files 702 passed | 1 skipped (703); Tests 7231 passed | 7 skipped (7238).
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres 16): exit 0; Test Files 50 passed (50); Tests 777 passed (777).
- The reviewer's results match impl-log.md attempt 1 exactly.
- Grep for `setInterval|setTimeout` in `src/server/music/playback*.ts` and `src/lib/music/playback.ts`: the only hit
  is `playback-store.test.ts:43`, a microtask flush inside a test. Production code has no timer.

### Acceptance criteria
- [x] AC1: an Admin plays, pauses, skips and picks. A Manager or User gets 422 `not_allowed`. A room with no jukebox
  gets 409 `no_jukebox`. An empty playlist gets 409 `playlist_empty`. Another org's room is 404.
  Evidence:
  - `music-routes.test.ts`: "User and Manager get 422 not_allowed with no service call", "a non-uuid id is 404; no
    pool is 503", "the D86 super-admin reaches the service", "service refusals pass through".
  - `playback.db.test.ts`: "another org's room is 404 …", "no jukebox fixture: controls give 409 no_jukebox …",
    "play with no entries is 409 playlist_empty; play on a disabled room is 422 room_disabled", and the happy path
    "play, pause, skip and pick …". All pass.
  - Check order: `control.ts:17` (Admin check before params, DB or memory); `playback.ts:126-128`
    (404 → `room_disabled` → `no_jukebox`).
- [x] AC2: play while playing, pause while paused, and a stale skip or pick return 200 and change nothing.
  Evidence:
  - `src/lib/music/playback.test.ts` › decide play, pause, skip and pick no-op cases.
  - `playback.db.test.ts` › "idempotent repeats leave the store and signals unchanged": `toEqual(before)` and zero
    signals.
  - `playback.unit.test.ts` › "one music signal per changing control, none for a no-op".
- [x] AC3: the playlist plays in order and loops, and a read after a track's duration shows the next track with no
  timer. Evidence:
  - `playback.test.ts` › advance: next track, wrap, single-track loop, 30-day idle with modulo, clamped backward
    clock.
  - `playback.db.test.ts` › "a read after a track's duration shows the next track; after the last, the first".
  - The timer grep above.
- [x] AC4: every change sends one `music` signal with no data, and the read returns the server's current time.
  Evidence:
  - `playback.unit.test.ts`: `toHaveBeenCalledWith(ORG, ROOM, "music")` and exact call counts.
  - `signal.test.ts` › "accepts music: exactly {org, room, kind}".
  - `playback.db.test.ts`: `serverTimeMs` equals the injected clock.
  - `useRoomEvents.test.ts` › "calls only onMusic" and "calls no handler when onMusic is absent". This closes the
    old `else h.onEmotes()` misrouting.
- [x] AC5: disabling or deleting the room, or saving a layout without the jukebox, clears the state. The playlist is
  kept except on delete. Evidence:
  - `disable.db.test.ts` › "disable while playing leaves the store stopped with the resume track and keeps the
    playlist; a second disable stays stopped".
  - `rooms.db.test.ts` › "delete of a playing room removes the store key; its entries are gone (cascade)".
  - `layout.db.test.ts` › "a save without the jukebox stops playback and keeps the entries" and "moving the jukebox
    keeps it playing; a refused save changes nothing".
  - Every hook runs after the commit and only on `ok`: `disable.ts:212`, `rooms.ts:317`, `save.ts:272`.
  - Restart: the state lives only in memory, on `globalThis.__simapPlayback` (`playback-store.ts:56-62`).
- [x] Plan item 6 (PRE-13 hide moves on): `library.db.test.ts` › "hiding the playing track moves to the next entry,
  starting now; hiding another keeps the current one". `library.ts:280` syncs after the commit.
- Ming verification after merge: none (plan.md). The plan's manual `pnpm dev` walk-through was not run by the
  reviewer: there is no Identity sign-in in this sandbox. Automated route and DB tests cover each step.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean. `src/server/music/playback.ts` and `playback-store.ts` start with
  `import "server-only"`. `src/lib/music/playback.ts` is pure. `control.ts` is api-layer and imports only server and
  lib.
- R6: both queries in `loadJukeboxRoom` go through `orgQuery` with `org_id = $1` (`playback.ts:44-62`). The unit
  test "every db.query has the org id as $1" asserts this. Store and queue keys start with the org
  (`playback-store.ts:10`, `playback.ts:80`). Roles come from `ctx.tier` only.
- R7: the only 401 and 403 codes come from `withAuth`. Domain refusals are 422, 409 or 404. The Admin check comes
  before any DB or memory access (`control.ts:17`).
- R2 / R3: no migration and no env.
- R4: every code file is in the plan's file table.
- R5: the checks are green and the new logic has tests.
- PRE-13: controls write no audit row. The only log line is `{"event":"jukebox_sync_failed"}` (`playback.ts:201`),
  which has no ids and no state.

### Blockers from review agents
None. security-review.md attempt 1: no 🔴 or 🟡; three 🟢 notes (N1 per-room queue depth, N2 stopped markers kept, N3 a rejected hook could turn a committed disable/delete into a 500).

### Nits (do not block)
- `src/server/layout/save.ts:9`: `import { JUKEBOX_KEY } from "@/lib/sprites/jukebox"` sits between the `@/server/*`
  imports. It belongs with the `@/lib/*` group at lines 5-7. This is cosmetic; oxfmt accepts it.
- Assumption 3 (pick while paused starts playing, skip while paused stays paused) is a plan choice the spec does not
  state. SIM-159's panel should label the controls to match.
- `work/backlog.md` and the SIM-155 and SIM-162 state rows change on this ticket branch. CLAUDE.md says the board
  changes only on `main`. These are orchestrator bookkeeping files, not implementer scope; the orchestrator should
  check that this does not conflict with `fa967224` on main at merge.
- ticket.md `Attempts` still reads 0 (orchestrator field).

### Follow-ups (out of scope)
- SIM-164: playlist edit API, audit and the per-org advisory lock (already on the board).
- `pnpm test:db <path>` ignores the path argument and runs the whole suite (from impl-log).
- Single-instance memory state (§8): a second replica would split playback state. The spec accepts this; revisit if
  simap ever scales out.
