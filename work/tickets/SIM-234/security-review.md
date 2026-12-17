# SIM-234 security review — security-ai-generated-code-auditor

## Attempt 1

**Verdict: no blockers and no should-fix findings.** The security properties you asked about hold in the migration as written. Everything below is a 🟢 note or a follow-up. Most of them are older gaps that this change carries forward. None is a new hole.

**Checks not run:** I had only Read, Grep and Glob, so I could not run `git diff`, `pnpm test:db` or `pnpm schema:check`. This verdict comes from reading the code against the SIM-214 migration and the previous image's SQL. It does not replace green checks (R5).

Files reviewed:
- `/home/user/simap/db/migrations/20261217160000_lottery_any_order.sql`
- `/home/user/simap/db/migrations/20261216110000_lottery_schema.sql` (the SIM-214 baseline)
- `/home/user/simap/src/server/lottery/settle.ts`, `buy.ts`, `schema.db.test.ts`
- `/home/user/simap/scripts/schema-check.mjs`

### What I verified (all OK)

1. **Org scoping (R6)**
   - The new lookup is scoped by org: `select match_rule into r from lottery_draws where org_id = new.org_id and id = new.draw_id` (migration :105).
   - The FK `lottery_tickets_draw_fkey (org_id, draw_id)` also spans both columns (SIM-214 :110), so a ticket can never point at another org's draw.
   - If the draw is not found, the trigger lets the insert continue and the FK refuses it with 23503 (:106). Nothing leaks.
   - The new columns sit on tables that already have `org_id`.

2. **`match_rule` and `two_digit_prize` stay frozen**
   - In `lottery_draws_guard()`, open → open still removes only `carry_in` and `seed_added` from the `to_jsonb` comparison (:59-60).
   - Open → settled also removes `two_digit_ticket_count` and `two_digit_total_paid`, but never `match_rule` or `two_digit_prize` (:63-67).
   - Any settled row still raises 55000. DELETE and TRUNCATE still fall through to the raise (:75-76).
   - Because the comparison covers the whole `to_jsonb` row, any column added later is frozen automatically.

3. **No 2-digit prize on `exact` draws**
   - `lottery_draws_two_digit_check` (:45-51) requires `two_digit_prize = 0` and a count of 0 or null on `exact` draws.
   - It requires `total = count::bigint * prize`, and both values must be null while the draw is open.

4. **Ticket guard**
   - `digits_matched` can change only together with status `active` → `won` / `won_2` / `lost` (:83-84).
   - `lottery_tickets_digits_matched_check` (:126-133) refuses `won_2` without a digit set and refuses `digits_matched` on `exact` tickets.

5. **The previous image cannot corrupt `any_order` draws**
   - **Open:** it never names `match_rule`, so its draws get the default `exact` (`settle.ts:242-245`; migration :37).
   - **Buy:** it sends a null `digit_set`, so `lottery_tickets_match_rule` refuses it with 23514 (:106-108). `buy.ts` runs in `withTx` (:102), so the ledger debit at :241 rolls back with it. No points are lost.
   - **Settle:** the draw update at `settle.ts:136` is the first write for each draw. The guard raises 23514 `lottery_draws_any_order_settled` (:68-70), so the whole `withTx` rolls back. No prize ledger row and no ticket status are written.
   - **Second layer:** the old ticket settle (`settle.ts:170`) leaves `digits_matched` null and is refused by `lottery_tickets_digits_matched_check`.
   - **Carry refill:** the old image's open → open carry refill (`settle.ts:206`) still works on `any_order` draws and is harmless.
   - The outcome is a fail-closed stall, as Q1 in the plan says.

6. **Number and salt are not exposed before draw time (GAM-07)**
   - All three new `raise` messages are fixed strings with no row data (:69, :88, :107).
   - The `any_order` settle refusal comes from a BEFORE trigger, so it fires before the CHECK and carries no "Failing row contains" detail.
   - The app logs only the SQLSTATE (`settle.ts:296-305`), and `src/server` never reads `err.detail`.
   - The tests and schema-check never `select *` from `lottery_draws`. The only read there is an explicit column list (`schema-check.mjs:7130`). Test data uses zero or fixed buffers.

7. **Trigger functions: SECURITY DEFINER and search_path**
   - All three redefined functions are SECURITY INVOKER with no `SET search_path`, the same as the SIM-214 originals.
   - `create or replace` keeps the owner and grants and does not add SECURITY DEFINER, so there is no privilege-escalation surface and nothing regresses.

### Notes (🟢)

- **🟢 New draw CHECKs can expose number and salt in the Postgres server log at draw opening (CWE-532; an older pattern, plan A3).**
  - Where: migration :41-51.
  - Risk: `lottery_draws_match_rule_check`, `lottery_draws_two_digit_prize_check` and `lottery_draws_two_digit_check` also run on INSERT. If an engine bug in SIM-236 opens a draw with bad values (for example an `exact` draw with a non-zero prize, or a 2-digit count on an open draw), Postgres writes the failing row, including `number` and `salt`, to the error DETAIL in the server log while the draw is still open.
  - The app does not log it, and the SIM-214 checks already have the same exposure. The difference is that these checks are new ways for an INSERT at opening to fail.
  - Fix (follow-up for SIM-236): validate `match_rule` and `two_digit_prize` in the open path before the INSERT, and test that a refused open never surfaces `detail`. Optionally, Ming could check `log_error_verbosity` on the shared server.

- **🟢 A ticket can be inserted already settled (older gap, now also covers `won_2`).**
  - Where: `lottery_tickets_before_insert()` (:94-111).
  - Risk: the insert trigger does not require `status = 'active'`, so an INSERT with `status = 'won_2'`, `digits_matched = 2` and a valid digit set passes every check. Payouts are computed from `active` tickets and written as ledger rows, so this does not create points by itself. It does break the "`won_2` only from `active`" invariant at the DB level.
  - Optional hardening in a later migration: raise 23514 when `new.status <> 'active' or new.digits_matched is not null`.

- **🟢 The DB does not tie 2-digit prizes to tickets or the ledger (by design, the same as the jackpot).**
  - Where: :45-51.
  - Risk: `two_digit_ticket_count` is not checked against the number of `won_2` tickets, and `two_digit_total_paid` is not checked against the `lottery_prize` ledger rows. A wrong engine could pay out more than it records and the DB would not notice. Nothing is bypassable today, because no code writes these columns yet.
  - Follow-up for SIM-236: DB tests asserting that count equals the number of `won_2` tickets and that the prize rows sum to the jackpot payout plus the total.

- **🟢 A draw's `two_digit_prize` is not tied to the settings at insert.**
  - Risk: any value from 0 to 10,000 is accepted when a draw opens. GAM-07 ("settings changes never touch an open draw's 2-digit prize") depends on SIM-236 copying the value from `lottery_settings` inside the lock. The freeze after opening is enforced by the DB.

- **🟢 A draw can be inserted already settled (older gap).**
  - Risk: INSERT is not guarded on `lottery_draws`. The new check line `match_rule = 'exact' or status = 'open' or two_digit_ticket_count is not null` (:51) still applies to such inserts, so an `any_order` draw cannot be inserted as settled without its 2-digit result.

### Follow-ups (out of scope for SIM-234)
1. SIM-236: check the open-draw values before the INSERT, and test that a refused open never surfaces `detail`.
2. SIM-236: reconciliation tests for count, total, `won_2` tickets and `lottery_prize` ledger rows.
3. Later migration (optional): force `status = 'active'` and `digits_matched is null` on ticket insert.
4. Reviewer: confirm `pnpm test:db` and `pnpm schema:check` are green, because I could not run them.
