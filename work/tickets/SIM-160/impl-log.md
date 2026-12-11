# Impl log — SIM-160

## Attempt 1 — 2026-12-08

Slice 1 only (the Admin room-edit toggle is SIM-166). Plan Assumptions 2-9 implemented as written.

### Files touched
| File | Required because |
|---|---|
| `src/lib/music/lounge.ts` (new) | Pure FIFO model: settle, planAdd, removeItem, trim |
| `src/lib/music/lounge.test.ts` (new) | Unit tests of the model |
| `src/lib/music/types.ts` | `loungeQueueMax`/`loungePerMember`, `LoungeItemDto`, `source` widened, `queue` on `MusicStateDto` |
| `src/lib/music/playback.ts`, `playback.test.ts` | `toMusicState` returns `queue: []` (DTO shape) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | Codes `not_a_lounge`, `queue_limit`, `queue_full`, `already_queued` and their copy |
| `src/server/music/playback-store.ts` | `keyOf` moved here (no import cycle) |
| `src/server/music/lounge-store.ts` (new), `lounge-store.test.ts` (new) | In-memory queue store on its own global |
| `src/server/music/lounge.ts` (new) | add, remove, read, clear, sync, DTO |
| `src/server/music/lounge.unit.test.ts` (new), `lounge.db.test.ts` (new) | Tests |
| `src/server/music/playback.ts` | `lounge` flag in `loadJukeboxRoom`, `has_jukebox` false in a lounge, `readMusic` branch, `dropJukebox` clears the queue, `stopRoomMusic` |
| `src/server/music/playlist.ts` | `has_jukebox` false in a lounge (409 `no_jukebox`) |
| `src/server/music/library.ts` | `syncLounges` after a hide commits; lock-order comment |
| `src/server/rooms/disable.ts` | `stopRoomMusic` instead of `stopJukebox` |
| `src/app/api/rooms/[id]/music/queue/route.ts` (new) | POST add |
| `src/app/api/rooms/[id]/music/queue/[itemId]/route.ts` (new) | DELETE remove |
| `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts` (new) | Route tests |

### Tests added / changed
- `lounge.test.ts`: settle (same, exact chaining, all ended, earlier work date, midnight cut), planAdd (empty, append, already_queued first, 11th per member, 51st), removeItem, trim.
- `lounge-store.test.ts`: set/get/delete, undefined deletes, roomsOfOrg.
- `lounge.unit.test.ts`: lounge read DTO, plain track end no signal, hidden/inactive trim with one signal, later work date, disabled, stale entry on a non-lounge, removeFromLounge cases, clears, dropJukebox, syncLounges org scoping and never throws.
- `lounge.db.test.ts`: add refusal order (every code), happy path for User/Manager/Admin with FIFO and checked-out leaver, add then hide sweep, disable empties, deactivated adder trimmed on read, Admin removal of the playing item, jukebox silent in a lounge (GET, play 409, playlist add 409, rows kept).
- `queue-routes.test.ts`: POST and DELETE auth, validation, pass-through, ordering (DELETE 422 before pool).
- `playback.test.ts`: expected DTO gets `queue: []`.
- Not covered by a test: the true concurrent add/hide race (lock order is by construction: track, member, room `for share`).

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 1791 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 708 passed | 1 skipped; Tests 7294 passed | 12 skipped. (`src/server/realtime/stream.test.ts › closes at 60 min` timed out once; it also fails on a clean checkout of the branch and passed on the full run: a pre-existing flake.)
- test:db (local Postgres): Test Files 52 passed; Tests 799 passed.
- build: exit 0.

### Out-of-plan files
None.

Deviations from the plan text (no scope change):
- `lounge.ts` (server) imports `@/server/presence/sql` lazily (`await import`) inside `addToLounge`. A static import created a cycle (presence/sql -> requests -> ... -> playback -> lounge -> presence/sql) that left `ACTIVE_COLUMNS` as `undefined` in `notify.db.test.ts`.
- `syncLounges(scope, trackId, deps?, lounge?)` takes no `db` (it only trims by track id).
- `removeFromLounge` returns `value: null` for a room that is not (or no longer) a lounge or is disabled; the DELETE route then answers with `readMusic` (the service cannot import `playback.ts`).
- `setTrackHidden` calls `syncLounges` whenever the hide succeeds (also when the track was in no jukebox playlist).

### Follow-ups (noticed, not done)
- SIM-161 should re-read at `min(track end, next UTC+7 midnight)` (Assumption 4).
- A true concurrent add/hide integration test (needs `waitForLockWait`) was not written.

### Scope self-check
- Could the diff be smaller? No; the server module and tests are the plan's file list.
- Diff size: see `git diff --stat` of the commit.
