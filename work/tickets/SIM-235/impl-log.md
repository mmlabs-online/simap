## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/lib/lottery/match.ts (new) | canonical digits/number, match count (shared with SIM-236) |
| src/lib/lottery/match.test.ts (new) | AC 4 |
| src/lib/lottery/types.ts | `MatchRule`, `LOTTERY_MAX_TICKETS_ANY_ORDER = 80`, `ticketCapFor` |
| src/lib/lottery/buy-plan.ts | `rule` param: set-based number_taken, cap by rule |
| src/lib/lottery/buy-plan.test.ts | `rule: "exact"` in base; any_order cases |
| src/lib/lottery/dto.ts, dto.test.ts | `cap` option for `myRemaining` |
| src/server/lottery/buy.ts | read `match_rule`, store sorted number + `digit_set`, `conflictKind` maps digit_set key |
| src/server/lottery/buy.test.ts | conflictKind digit_set case |
| src/server/lottery/buy.db.test.ts | any_order describe (refusal, sorted storage, 81st, parallel, exact null digit_set) |
| src/server/lottery/state.ts | select `match_rule`, pass cap |
| src/server/lottery/state.db.test.ts | myRemaining by rule |

### Tests added / changed
- match.test.ts: canonicalDigits, canonicalNumber, matchCount (115/155=2, 111/112=2, 158/581=3).
- buy-plan.test.ts: any_order held 581/158; 581+815 in one request; cap 80 and exact 500.
- dto.test.ts: cap option. buy.test.ts: digit_set key -> number_taken.
- buy.db.test.ts: 6 any_order tests incl. parallel 581/158 (one ok, one number_taken, one ticket row).
- state.db.test.ts: myRemaining 79 (any_order) / 499 (exact).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: ok; check:layers: no violations.
- test: first run 1 failed (my test data collided: held 100.. canonicalizes to 001); fixed, rerun lottery unit tests 146 passed; full run otherwise 10463 passed.
- test:db src/server/lottery: 5 files, 150 passed. schema:check: ok. build: exit 0.

### Out-of-plan files
- src/test/db/lottery.ts — added optional `matchRule` to `insertDraw` and optional `digitSet` to `buyTicket` (unavoidable: the match_rule guard freezes updates and the insert trigger needs digit_set on any_order); both default to previous behaviour.

### Follow-ups (noticed, not done)
- Ticket text says 409 `number_taken`; spec and code use 422 (kept 422). Ticket wording should be fixed.
- `held` query in buy.ts reads `number` (stored canonical on any_order), not `digit_set`; equivalent.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +230 / -25 lines.
