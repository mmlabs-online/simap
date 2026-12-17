
## Attempt 1

### Files touched
- `src/lib/presence/rules.ts` (+test): `decideMoveRoom`, `decideProviderTarget`; `decideProviderCheckIn` takes `hasTarget`. Required by plan step 1.
- `src/lib/validate/presence.ts` (+test): `validateMoveRoom`. Required by plan step 2.
- `src/server/presence/presence.ts`: `moveRoom()`; provider lobby branch and fallback in `applyProviderCheckIn`. Core of the ticket.
- `src/app/api/me/presence/room/route.ts` (+`route.test.ts`): new `PUT`.
- `src/server/lottery/near.ts`: spawn-tile fallback for a seatless active row (AC5).
- `src/ui/copy/audit.ts`: `presence.move_room` label.
- `src/server/presence/move-room.db.test.ts` (M1-M12), `provider-lobby.db.test.ts` (P1-P7), `lobby-read.db.test.ts` (L9 trimmed, K1 added).

### Checks
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` (2522 files, no violations): green.
- `pnpm test`: Test Files 995 passed | 1 skipped; Tests 10474 passed | 7 skipped.
- `pnpm build`: ok.
- `pnpm test:db` (local Postgres 16, temporary superuser role, dropped afterwards): Test Files 95 passed; Tests 1511 passed.

### Notes
- Index on `seats(org_id, occupant_id)` exists (`seats_org_occupant_idx`, init migration); no migration needed.
- Test fixtures set `disabled_by` with `disabled_at` (pair check) and use a seatless disabled room for the seat-room `room_disabled` case, because a room with occupants cannot be disabled.

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
Only plan files changed; no refactors; no migration; no config.
