# Implementation log — SIM-226

## Attempt 1
### Files touched
- `db/migrations/20261217120000_lobby_expand.sql` (new): the expand migration, steps 1-11 of the plan. Required because it is the ticket.
- `db/migrations/README.md`: entry after SIM-224. Required by the repo convention.
- `scripts/schema-check.mjs`: stage 9 (rows before the migration), `stage9Lines` in `laterOnly`, new section 14a cases, cross-org seat case now expects 23514 `presence_seat_room_check`. Required for AC2 and the ticket scope.
- `src/server/presence/presence-schema.db.test.ts` (new): DB tests for AC3-AC6.

### Tests added
- schema-check: stage 9 backfill, later run applies lobby_expand, lobby/room_id/seat_id columns, constraints, trigger, indexes, no mismatched rows.
- `presence-schema.db.test.ts`: 11 cases from the plan. The checkIn/moveSeat case checks out between check-ins (a second check-in while active is not a reopen) and moves inside R2 (moveSeat stays in one room); the cross-room seat change is covered by the raw-SQL trigger case. The mismatched update uses a third seatless room, because an unchanged `room_id` with a changed seat is filled by the trigger by design.

### Check results (local Postgres 16 started from the system cluster; docker is not available here)
- `pnpm migrate:smoke`: migrate smoke ok
- `pnpm schema:check`: schema check ok
- `pnpm test:db`: Test Files 89 passed (89), Tests 1445 passed (1445)
- `pnpm test`: exit 0
- `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`: exit 0

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
No file under `src/` besides the new test; no applied migration edited; no app read/write of `room_id` or `lobby`.
