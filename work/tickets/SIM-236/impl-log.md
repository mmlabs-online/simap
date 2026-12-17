# Impl log — SIM-236

## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/lottery/match.ts` | `digitSetMatches`: the single lib source of the multiset rule that settlement SQL joins against |
| `src/lib/lottery/match.test.ts` | matching table, `digitSetMatches`, exhaustive odds |
| `src/lib/lottery/types.ts` | `TWO_DIGIT_PRIZE_MAX`, `TicketResult`, optional additive DTO fields |
| `src/lib/lottery/dto.ts`, `dto.test.ts` | copy new keys from explicit lists; null 2-digit count -> 0 |
| `src/lib/lottery/open-values.ts` (+ `.test.ts`) | `checkOpenValues`: validate the copied prize before the INSERT (SIM-234 follow-up 1) |
| `src/lib/notifications/types.ts`, `build.ts`, `notifications.test.ts` | NTF-01 payload scheme `{drawNo, number, amount?, twoDigitCount?, twoDigitAmount?}` |
| `src/server/lottery/settle.ts` | any-order counts, draw/ticket UPDATE, one prize row per member (shared `PRIZE_SQL`), notifications, opening as `any_order` with validated prize |
| `src/server/lottery/state.ts` | DTO fields, `myResults` totals and per-ticket results |
| `src/server/lottery/settle.db.test.ts`, `state.db.test.ts` | AC 1-6 DB tests |
| `src/test/db/lottery.ts` | optional `twoDigitPrize` on `lotterySettings` / `insertDraw` |

### Tests added / changed
- match.test.ts: matchCount table; digitSetMatches (220 sets); exhaustive 1000x1000 odds (5,140 / 124,470).
- open-values.test.ts: accepts 0/100/10000, rejects bad values with fixed message.
- dto.test.ts: new keys, null count -> 0, stray keys dropped. notifications.test.ts: lotteryResult 2-digit keys.
- settle.db.test.ts `any-order settlement (db)`: drawn 158; drawn 115; one member jackpot + three 2-digit + idempotent rerun; only 2-digit winners; ceiling; reconciliation; prize 0; exact N + any_order N+1 overlap; settings change while open; notifications. `opening any_order (db)`: prize copied and frozen; default 100; refused open (client wrapped to return 10001; fixed message, no detail, no draw row).
- state.db.test.ts `any-order results (db)`: unsettled matchRule/twoDigitPrize; won_2-only member not in winners, count only, myResults totals and per-ticket result.
- No existing test needed adjusting (existing settle-opened draws were not bought on after opening).

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0 (next typegen + tsc). check:layers: "2539 files, no violations".
- test: Test Files 1002 passed | 1 skipped; Tests 10563 passed | 7 skipped.
- build: exit 0.
- test:db (full, run after the last code change): Test Files 95 passed; Tests 1550 passed.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `toNotificationDto` (`src/lib/notifications/build.ts`, read path) whitelists payload keys: it drops `twoDigitCount` / `twoDigitAmount` on read. SIM-238 must add them (and `NotificationDto` payload) before the UI shows the 2-digit part.
- Rollback stall (SIM-234 Q1): M-224 already recorded by the orchestrator.
- SIM-238: normalise optional DTO fields in `readState`; winner-moment unchanged (jackpot only).

### Scope self-check
- Could the diff be smaller? No: tests dominate; code is the plan's file list only.
- Diff size: see `git diff --stat` of the commit.
