# Implementation log — SIM-217

## Attempt 1 (2026-12-16)

### Files touched
- `src/lib/lottery/near.ts` (+test): pure Chebyshev reach and `memberTile`; required by plan (OQ-275).
- `src/lib/lottery/buy-plan.ts` (+test): `planPurchase`; takes numbers as integers (the service converts "007" with `Number`, prints with SIM-215's `formatNumber`; no `toNumber`/`formatTicket` duplicates).
- `src/lib/lottery/types.ts`: appended `BuyTicketsInput`, `BuyTicketsResponse`, `NextDrawDto`.
- `src/lib/validate/lottery-buy.ts` (+test): strict body validator.
- `src/lib/api/error.ts`, `src/ui/copy/api.ts`: six codes, `next` field, copy (typecheck forces copy).
- `src/server/lottery/near.ts`: `checkKioskReach`.
- `src/server/lottery/buy.ts` (+`buy.test.ts`, `buy.db.test.ts`): `buyTickets`, `conflictKind`.
- `src/app/api/lottery/tickets/route.ts` (+`route.test.ts`): POST route.

### Adaptations to the real code (plan names vs code)
- Tables are `lottery_tickets` / `lottery_draws` as in the plan; `findKiosk`, `lockLottery`, `settleLocked`, `formatNumber` exist as planned.
- `orgQuery` requires `org_id = $1` in the text, so the two inserts use `(select $1::uuid as org_id) o where o.org_id = $1::uuid` (as `notifyRoom`).
- Draw open/closed is decided in SQL with `clock_timestamp()` (no JS `t`), so a purchase at `sales_close_at <= clock_timestamp()` is refused with microsecond precision.
- Returned tickets (first buy and replay) are sorted by number so a replay equals the first result.
- Logging: no `console.*` anywhere in the new code.
- `readJson` default cap is 16 KiB; a 500-number body is about 3.3 KB. Accepted (route test sends 500 numbers). No follow-up needed.
- DB test fixture notes: a room with occupants cannot be disabled, so the "kiosk room disabled" test uses an empty kiosk room.

### Tests added
near, buy-plan, lottery-buy, buy (unit), route (unit), buy.db (28 DB tests: purchase, where, refusals, sales close, replay, concurrency, settle and lock order, signal, R6).

### Checks
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- `pnpm test`: Test Files 950 passed | 1 skipped; Tests 9832 passed | 7 skipped
- `pnpm build` exit 0
- `pnpm test:db`: Test Files 951 passed | 1 skipped; Tests 9852 passed | 7 skipped

### Out-of-plan files
None.

### Follow-ups
- None.

### Scope self-check
Only plan files changed; no `src/server/http/**`, `src/server/request/**`, SIM-215 files or migrations touched.

## Rework 1 (2026-12-16)

### Changes
- impl-log Attempt 1 recorded a wrong `pnpm test:db` result (951 files / 9852 tests were not db-suite numbers). Real result below.
- `src/server/lottery/buy.db.test.ts`: added the planned test "replay after the draw's sales closed -> 200 with the first result, nothing written" (draw with `salesCloseInMs: 1500`, buy, wait 1.7 s, same requestId again; `lottery_draws` is immutable so the close cannot be forced by an update).
- `src/server/lottery/buy.ts`: dropped the redundant `=== true` after `?? false`.

### Out-of-plan files
- `src/server/lottery/state.db.test.ts` (test-only): the assertion `JSON.stringify(s)` not containing "999" failed when a random org UUID contained "999". It now checks `selling.myTickets` and that the `number` key is absent. Reason: keeps CI deterministic.

### Checks
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- `pnpm test`: Test Files 950 passed | 1 skipped (951); Tests 9832 passed | 7 skipped (9839)
- `pnpm build` exit 0 (run before the last test-only edit; non-test code unchanged since)
- `pnpm test:db`: Test Files 86 passed (86); Tests 1386 passed (1386)
- `pnpm test:db src/server/lottery/buy.db.test.ts`: Tests 29 passed (29)

### Follow-ups
- Security S1 (rate limit on the buy route) is deferred to a follow-up ticket.
