# SIM-236 security review — security-ai-generated-code-auditor

## Attempt 1

**Verdict: no blockers and no should-fix findings. Security PASS.** I only did a static read. I did not run any check or `git diff`, because this agent has no shell. I took the green check results from `impl-log.md`.

### Findings

**R6 org scoping: no problems found**
- Every new or changed query goes through `orgQuery` and filters on `org_id = $1`:
  - count queries: `/home/user/simap/src/server/lottery/settle.ts:134-152`
  - draw UPDATE: `settle.ts:176-182`
  - any-order ticket UPDATE: `settle.ts:210-221`. Both the outer `k.org_id = $1` and the inner `k2.org_id = $1` are present.
  - ledger insert and holders: `settle.ts:224-243`
  - unsettled, settled and myResults selects: `/home/user/simap/src/server/lottery/state.ts:79-86, 144-151, 210-225`
- No query reads or sums points across orgs.

**No double payment or over-minting: no problems found**
- **Idempotency.**
  - The draw UPDATE keeps the `status = 'open' returning id` guard and skips everything after it on 0 rows (`settle.ts:182,195`).
  - The ledger has `unique (org_id, member_id, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`), and the insert uses `on conflict do nothing` (`settle.ts:233`).
  - Result: one `lottery_prize` row per member per draw, even if the code runs again.
- **Ledger and notifications agree.** Both the ledger amount and the notification `amount` come from the same `PRIZE_SQL` fragment (`settle.ts:72-73, 228, 239`), computed from the settled ticket statuses. The 2-digit factor `$4 = twoPrize` matches the `$5` gate in the ticket UPDATE (`settle.ts:175, 214, 220, 234`).
- **Draw counter.** `two_digit_total_paid = $10::int::bigint * two_digit_prize` uses the draw's frozen column (`settle.ts:181`). The DB check `lottery_draws_two_digit_check` enforces it.
- **Jackpot.** Only the jackpot count goes into `settleChain` (`settle.ts:168`), so 2-digit prizes cannot raise the jackpot, the carry or the seed.
- **Integer overflow.** Sums are done in bigint, then cast with `::int`. An out-of-range value raises 22003 and rolls back; nothing is clamped. Realistic worst case: 99,999,999 + 80 (the any-order cap) × 10,000 = 100,799,999, which fits in a 32-bit int.

**Drawn number and salt stay server-side until the draw: no problems found**
- `due` names its columns and is the only settle query that reads `number`. No query selects `salt` or uses `select *` (`settle.ts:118-124`).
- The unsettled-draw select has no `number` or `salt`, only `match_rule` and `two_digit_prize` (`state.ts:79-86`).
- The DTOs copy fields from explicit key lists (`/home/user/simap/src/lib/lottery/dto.ts:13-35`).
- `checkOpenValues` (`/home/user/simap/src/lib/lottery/open-values.ts:7-17`):
  - It throws a fixed message with no value in it.
  - It runs before `newDrawSecret` (`settle.ts:310-311`), so no secret exists yet when it fails.
  - The DB test checks for the fixed message and that the error has no `detail` (`settle.db.test.ts:811-815`).
- Every path that can surface a settle error logs only the error code:
  - `logSettleFailure` (`settle.ts:371-379`)
  - the `withAuth` catch-all (`src/server/http/with-auth.ts:115-118`), which also covers errors from the buy path's `settleLocked` (`buy.ts:146, 121`)
- Notifications and the `results` / `myResults` lists include the number only for settled draws.

**2-digit winners never named (OQ-300), members see only their own tickets: no problems found**
- The winner-names query still filters on `k.status = 'won'` (`state.ts:158-162`).
- `twoDigitTicketCount` is only a count (`dto.ts:53`).
- `myResults` and `myTickets` filter on `k.member_id = $2` (`state.ts:94-95, 222`).
- Each `lottery_result` notification goes to its own holder (`settle.ts:236-253`).

**No SQL injection in the new `unnest` / array joins: no problems found**
- The `$3::text[]` and `$4::int[]` arrays are bind parameters built from fixed digit loops in `digitSetMatches` (`/home/user/simap/src/lib/lottery/match.ts:35-48`). No user input reaches them.
- The format matches the DB checks:
  - `digit_set` must be sorted and equal to `lpad(number,3,'0')` (migration `20261217160000_lottery_any_order.sql:121-125`).
  - The generated sets are unique, so the scalar subquery at `settle.ts:215-216` cannot return more than one row.
  - A set missing from the table gives null. That fails `lottery_tickets_digits_matched_check`, which blocks settlement rather than paying anything.
- The pieces glued into the SQL text are all fixed code constants: `${PRIZE_SQL}`, `${LOTTERY_RESULTS_LIMIT}`, and the optional-column fragments in `/home/user/simap/src/test/db/lottery.ts:36-43, 91-94`. All values are bound as parameters.

**Low-risk notes (🟢)**
1. 🟢 `settle.ts:144-152, 209-220`: the digit-set table is built from the drawn number, so the bind parameters reveal the number to anyone who can read `pg_stat_activity`, or the Postgres logs if `log_statement=all` is on. This adds no new risk, because the exact-rule path already passed `d.number` as `$3`. It matters only if DB operators are outside the trust boundary.
2. 🟢 `settle.ts:310`: `checkOpenValues` validates only the copied 2-digit prize. Other copied values (`ticket_price`, `carry_in`, `seed_added`) still rely on DB CHECKs, whose error detail would contain `number` and `salt`. This does not leak today because every log path records only the code. It is the remaining part of SIM-234 follow-up 1.
3. 🟢 `settle.ts:155` vs `214`: the draw's `two_digit_ticket_count` and the actual number of `won_2` tickets come from two separate statements. No DB constraint cross-checks them. They match today because both run under the same lock and transaction, and the reconciliation DB test covers it. An in-transaction check that the updated row counts equal `twoCounts[i]` would make this structural.

### Follow-ups (out of scope)
- Extend `checkOpenValues`, or add a second validator, to every value copied into a new draw (note 2).
- Optionally, after the ticket UPDATE, assert that the `won_2` row count equals the draw's `two_digit_ticket_count` and throw a fixed error if not (note 3).
- From `impl-log.md`, already recorded: `toNotificationDto` (in `src/lib/notifications/build.ts`) drops `twoDigitCount` / `twoDigitAmount` when notifications are read back; SIM-238 must add them.
