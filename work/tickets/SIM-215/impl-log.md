## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| `src/lib/lottery/{types,schedule,commit,jackpot,dto}.ts` | New pure lib (constants, slots, commitment, jackpot math, DTO mappers). |
| `src/lib/lottery/{schedule,commit,jackpot,dto}.test.ts` | R5, plan test list. |
| `src/lib/realtime/signal.ts` (+ test) | `lottery` room signal kind. |
| `src/ui/checkin/useRoomEvents.ts` (+ test) | `onLottery` handler; explicit dispatch so `lottery` no longer reaches the music handler. |
| `src/lib/notifications/{types,build}.ts`, `notifications.test.ts` | `lottery_result` kind, `lotteryResult` builder, `drawNo`/`number` payload whitelist; SIM-214 exemption removed. |
| `src/ui/copy/notifications.ts`, `cookie-copy.test.ts` | Copy for `lottery_result` (forced by `satisfies Record<NotificationKind, …>`). |
| `src/ui/notifications/notifications-state.ts` (+ test) | Link to My Portal Cookies tab. |
| `src/server/lottery/{secret,kiosk,settle,state}.ts` | Engine: commit-reveal secret, kiosk lookup, lazy settlement under the per-org lock, state read. |
| `src/server/lottery/{secret,settle}.test.ts`, `settle.db.test.ts`, `state.db.test.ts` | Unit and DB tests. |
| `src/test/db/lottery.ts` | Shared DB fixtures (SIM-216/217 reuse). |
| `src/app/api/lottery/route.ts` (+ test) | `GET /api/lottery`. |
| `src/app/api/points/me/route.ts`, `points-routes.test.ts` | Detached `settleDueQuietly` before `readOwnBalance`. |

### Tests added / changed
- lib: schedule, commit, jackpot (incl. settleChain), dto; signal accepts lottery; useRoomEvents lottery dispatch; notifications builder + whitelist + exemption removed; cookie-copy; notifications-state link.
- server: secret, settle (log only {event, code}), route (3), points-routes (2).
- DB: `settle.db.test.ts` (24 tests: opening, sales close, settlement, catch-up, off, interval, deactivated winner, notifications, signal, concurrency, idempotency, R6); `state.db.test.ts` (10).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0. check:layers: 2391 files, no violations.
- test: Test Files 942 passed | 1 skipped; Tests 9776 passed | 7 skipped (one earlier run, made while a second check loop ran in parallel, exited 1 once; the rerun was green).
- build: exit 0.
- test:db: Test Files 85 passed; Tests 1350 passed.

### Differences from the plan / SIM-214 migration
- Merged migration matches plan A1 (no `ticket_cap`; guards as described). No column-list adaptation needed.
- Settlement notification amount comes from "holder has the winning ticket" x `prize_per_ticket` rather than the prize insert's `returning` (so a pre-existing prize row does not turn a winner into "no win"). The prize insert is skipped when `prize_per_ticket` is 0 (the ledger forbids a 0 amount).
- Inserts in `settle.ts` use `insert … select … from (select $1::uuid as org_id) o where o.org_id = $1::uuid` so `orgQuery`'s `org_id = $1` guard accepts them.
- DTO timestamps are `Date#toISOString` (ms) instead of `to_char` microseconds.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `lotterySettings` fixture overwrites `carried_jackpot` (default 0) on conflict; SIM-216/217 tests should pass `carried` explicitly.

### Scope self-check
- Could the diff be smaller? No; about 60% is tests and fixtures.
