# Impl log — SIM-234

## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261217160000_lottery_any_order.sql` | New expand-only migration: settings/draws/tickets columns, checks, digit-set unique key, redefined guards and insert trigger (all scope bullets, R2). High path. |
| `src/server/lottery/schema.db.test.ts` | New `describe("SIM-234 any-order schema (db)")` (14 tests); `draw()` / `ticket()` helpers take optional `matchRule`, `twoDigitPrize`, `digitSet`, `digitsMatched` and send those columns only when set. |
| `scripts/schema-check.mjs` | Stage 11 (before the migration, previous-image SQL), `laterOnly` entry + "1 later run applies lottery_any_order", stage-45 constraint lists, new section 47. |

Deviation from plan text: `lottery_tickets_digits_matched_check` has an extra `or status not in ('active','won','won_2','lost')` branch, so an unknown status is reported by `lottery_tickets_status_check` (checks fire in name order and the unchanged existing test expects `status_check` for 'void'). No other behaviour change.

### Tests added / changed
- schema.db.test.ts › SIM-234 › settings two_digit_prize default and bounds
- › previous image: open, buy and exact settle (verbatim SQL) still work
- › draws: match_rule / prize bounds / exact-with-prize / open-with-count refused
- › draw guard: match_rule / two_digit_prize frozen
- › any_order settle accepted / wrong total / later change
- › previous image settle SQL on an any_order draw -> 23514 lottery_draws_any_order_settled (tx aborts, draw open, tickets active)
- › previous image ticket settle on an any_order ticket -> 23514 digits_matched_check
- › exact settle null/null and 0/0 accepted, 1/0 refused
- › bigint total (3000000000 read back as string)
- › tickets on any_order: digit_set check
- › same member + digit set twice -> 23505 (either key name)
- › exact: same number twice still number key; null digit sets never collide
- › match-rule insert backstop (23514 / 23503 other org)
- › ticket guard: won_2 / won / lost from active; later changes refused
- › status / digits_matched consistency
- schema-check: stage 11, "1 later run applies lottery_any_order", stage-45 lists, section 47 (7 checks).
- Existing settle/buy/state/admin-settings db tests unchanged.

### Checks (actual output summary)
- format:check: exit 0.
- typecheck + check:layers: exit 0; "check-layers: 2513 files, no violations".
- test: Test Files 993 passed | 1 skipped; Tests 10448 passed | 7 skipped.
- build: exit 0.
- test:db (full, earlier run, before the last test fix): 1486 passed, 1 failed (my status_check test, fixed). After fixes: `pnpm test:db src/server/lottery` Test Files 5 passed, Tests 142 passed; schema.db.test.ts 58 passed.
- schema:check: "schema check ok" (all 47 checks and stage-45 lists pass).
- pnpm migrate on a fresh local DB applies `20261217160000_lottery_any_order`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-235 maps both 23505 key names (`..._digit_set_key`, `..._number_key`) to `number_taken`.
- SIM-236 writes 0/0 on exact draws it settles and computes the total as bigint; adds the Ming step for the rollback stall (Q1).
- `src/test/db/lottery.ts` left untouched on purpose (previous image's SQL).

### Scope self-check
- Could the diff be smaller? No: migration, tests and schema-check are each required by the plan.
- Diff size: migration ~125 lines, schema.db.test.ts ~+470, schema-check.mjs ~+300.
