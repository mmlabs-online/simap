# Implementation log — SIM-157

## Attempt 1 (slice 1 only; the playlist edit API is SIM-164)

### Files touched
- `src/lib/music/playback.ts` (new), `playback.test.ts` (new): pure model (advance, reconcile, decide, toMusicState). Required because: plan step 1.
- `src/lib/music/types.ts`: `JukeboxTrackDto`, `MusicStateDto`. Required because: API contract.
- `src/lib/validate/music.ts` (+ test): `validateSkipBody`, `validatePickBody`. Required because: boundary validation (R1).
- `src/server/music/playback-store.ts` (+ test, new): store, per-key queue, `globalThis.__simapPlayback` singleton.
- `src/server/music/playback.ts` (new), `playback.unit.test.ts`, `playback.db.test.ts`: read, controls, stop, drop, sync.
- `src/app/api/rooms/[id]/music/{route.ts,control.ts,play,pause,skip,pick}/route.ts`, `music-routes.test.ts`: API.
- `src/lib/realtime/signal.ts` (+ `signal.test.ts`), `src/lib/validate/room-signal.test.ts`: `music` kind.
- `src/ui/checkin/useRoomEvents.ts` (+ test): explicit emotes branch, optional `onMusic`.
- `src/lib/api/error.ts`, `src/ui/copy/api.ts`: `no_jukebox`, `playlist_empty`.
- `src/server/rooms/disable.ts`, `rooms.ts`, `src/server/layout/save.ts`, `src/server/music/library.ts` (+ their db tests): stop/drop/sync hooks after the commit.

### Tests added
All tests in the plan's table (unit, route, store, db). No migration.

### Checks
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0
- check:layers: exit 0, "1771 files, no violations"
- test: exit 0, Test Files 702 passed | 1 skipped; Tests 7231 passed | 7 skipped
- build: exit 0
- test:db (local Postgres 16): exit 0, Test Files 50 passed; Tests 777 passed
- No `setInterval` or `setTimeout` in `src/server/music/playback*.ts` or `src/lib/music/playback.ts`.

### Out-of-plan files
None.

### Follow-ups
- Slice 2 (SIM-164): playlist edit API, audit, advisory lock.
- `pnpm test:db <path>` ignores the path (runs the whole suite).

### Scope self-check
Only plan files changed; no refactors, no migration, no env, no High path.
