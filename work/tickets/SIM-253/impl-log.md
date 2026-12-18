## Attempt 1 — 2026-12-18

### Files touched
| File | Required because |
|---|---|
| db/migrations/20261218090000_lottery_ticket_entered_order.sql | AC3: digit_set check = sorted digits of number (High path) |
| db/migrations/README.md | migration entry |
| src/server/lottery/buy.ts | AC1/2: store numbers as entered, digit_set canonical |
| src/lib/lottery/picker.ts | AC4: keep picked order, `same` names ticket as entered |
| src/ui/copy/lottery.ts | comment only |
| src/app/dev/siloteri/SiLoteriDemo.tsx | screenshot state (slip 581) |
| src/server/lottery/{buy,schema,settle,state}.db.test.ts | AC1-3 tests |
| src/lib/lottery/picker.test.ts, src/ui/gaming/LotteryBuySheet.test.tsx | AC4 tests |
| scripts/schema-check.mjs | stage 47: two new checks |
| docs/spec-v1.md, work/decisions.md | AC5, D228 |
| work/tickets/SIM-253/screenshots/buy-sheet-same.png | UI PR screenshot |

### Tests added / changed
- buy.db: stored as entered (581/'158', 105/'015', 51 refused); replay returns entered numbers
- schema.db: digit_set sorted-digits check (accept/refuse lists); 581 after 158 -> 23505 digit_set_key
- settle.db: entered 581/'158' wins 3, 105/'015' won_2
- state.db: myResults shows "581"
- picker.test, LotteryBuySheet.test: entered order, "Same as 5 8 1"
- Not added: separate "051 after 105" buy test (covered by 51 refused in the first test).

### Checks (actual output summary)
Local Postgres 16 started from system binaries (docker daemon unavailable), DATABASE_URL=postgres://simap@127.0.0.1:5432/simap.
- typecheck: exit 0
- check:layers: no violations
- format:check: all files correct
- test: 10895 passed | 7 skipped
- test:db: 95 files, 1626 passed
- migrate:smoke: ok
- schema:check: schema check ok

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
