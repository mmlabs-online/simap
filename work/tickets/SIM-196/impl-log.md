
## Attempt 1 (SIM-196 part 1: member skip, shared refund writer, Admin-remove refunds)

Scope: the plan's first slice only. The drop-path and day-end refunds (SIM-196.1) are not implemented (ticket AC3 other paths, AC4).

### Files touched
- `src/lib/points/music-charge.ts`: `planSkip`, `EXPECTED_PRICE_MAX_SKIP` (required: pure skip rule, AC1/AC2/AC4).
- `src/lib/points/music-charge.test.ts`: `planSkip` cases (R5).
- `src/lib/music/lounge.ts`: `dropRefund` (required: Admin remove refund amount).
- `src/lib/music/lounge.test.ts`: `dropRefund` case.
- `src/lib/validate/music.ts`: `validateLoungeSkipBody` (required: API contract).
- `src/lib/validate/music.test.ts`: validator case.
- `src/server/points/music-charge.ts`: `readMusicPrices` also returns `skip`; new `writeMusicRefunds` (shared set-based refund writer).
- `src/server/music/lounge.ts`: `skipLoungeItem`; `removeFromLounge` refunds after the memory change with a try/catch logging `{ event: "lounge_refund_failed" }`; lock-order comment.
- `src/app/api/rooms/[id]/music/queue/[itemId]/skip/route.ts` (new): the skip route.
- `src/app/api/rooms/[id]/music/queue/queue-routes.test.ts`: `POST skip` cases.
- `src/server/music/lounge.unit.test.ts`: `removeFromLounge` refund insert and failing write.
- `src/server/music/lounge-skip.db.test.ts` (new): DB tests for skip, refusals, anonymity, org scope, Admin remove, `writeMusicRefunds`, balance.

### Tests added
All plan tests listed (unit: planSkip, dropRefund, validator, route, removeFromLounge; DB: lounge-skip.db.test.ts, including an extra "deactivated member's item gets nothing" case on Admin remove).

### Differences from the plan assumptions (merged SIM-194/195 code)
- `checkInLocked`, `normalizeLocked`, `LoungeItem.paid`, `price_changed` / `not_enough_points` in `LoungeRefusal`, `music_skip_price` and `music_skip` / `music_refund` sources all exist as assumed; no adaptation needed.
- `readMusicPrices` had no `skip` field; added it (no-settings default `skip: 0`).
- `refundQueueCharge` left as is (A2).
- One test adaptation: `deleted_by` must be set with `deleted_at` (tombstone check) in the writer test.

### Check results
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 2093 files, no violations.
- `pnpm test`: Test Files 819 passed | 1 skipped; Tests 8385 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres 16): Test Files 67 passed (67); Tests 1097 passed (1097). One earlier run showed a one-off failure in `layout.db.test.ts` (an unordered audit-row assertion, `setSwitched`), unrelated to this ticket; it passed on re-run.

### Out-of-plan files
None.

### Follow-ups
- SIM-196.1: refunds on track hide/delete, room disable/unmark/delete, day end (`normalizeLocked`, `syncLounges`, `clearLoungeLocked`).
- `layout.db.test.ts` "seat.set_change" test depends on unordered audit rows (flaky ordering).
- `refundQueueCharge` could fold into `writeMusicRefunds`.
- Spec PRE-15 *Member skip* refusals lack `price_changed` (only in OQ-200).

### Scope self-check
Only plan files touched; no migration; no 401/403 outside `withAuth`; logs carry event names only; skip response and history carry no skipper.
