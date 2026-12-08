# Impl log — GAME-031

## Attempt 1

### Files touched
- `src/lib/realtime/signal.ts`: `positions` added to `ROOM_SIGNAL_KINDS` (ticket scope; validator follows the constant).
- `src/server/realtime/hub.ts`: `deliverLocal(org, room, kind)` next to `deliver`, reuses `queue` (250 ms coalescing).
- `src/server/realtime/index.ts`: `signalRoomLocal`, no-op without a hub, never creates one.
- `src/server/positions/positions.ts`: signal after `store.set`; `clearAndSignal` helper for reset/own-seat, signals only if an entry existed.
- Tests: `signal.test.ts`, `room-signal.test.ts`, `hub.test.ts`, `positions.unit.test.ts`.

### Differences from plan (GAME-030 real names)
- Names matched (`callerStreams`, `getPositions`, `setOwnPosition`, `positions.unit.test.ts`). The service takes `deps: Positions` last, so the signal is a module import (`signalRoomLocal`) mocked in the unit test, not an injected parameter.
- `store.clear` returns void, so "removed an entry" is detected with `store.get` before `clear` (synchronous, same tick).
- Skipped optional `index.test.ts` and `positions.db.test.ts` additions (no existing index test; DB harness not a trivial add).

### Checks
- format:check ok; typecheck ok; check:layers "1643 files, no violations"; test exit 0; build exit 0.
- `pnpm test:db`: Test Files 47 passed, Tests 716 passed.

### Out-of-plan files
None.

### Follow-ups
- Ghost after the server-side 60 s expiry sends no signal (plan question 1 default).

### Scope self-check
Only plan files touched; `callerStreams`/`closed` untouched.
