# SIM-234 consult — software-architect (2026-12-17)

Sources read: `work/tickets/SIM-234/ticket.md`; spec §4 rows LotterySettings, LotteryDraw and LotteryTicket (lines 172–174); GAM-02 and GAM-03 (3360–3440); `db/migrations/20261216110000_lottery_schema.sql`, `20261217100000_lottery_kiosk_wide.sql`; `src/server/lottery/{settle,buy,state}.ts`; `src/server/http/with-auth.ts`; `scripts/schema-check.mjs` stage 45.

## Findings

1. **How the current code touches these tables.**
   - Draws are opened only in `settleLocked` (`settle.ts:242`), which inserts a fixed column list.
   - Settlement is `update lottery_draws set status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at, carry_in, seed_added` (`settle.ts:136`). Tickets are settled with `set status = case when number = $3 then 'won' else 'lost'` (`:170`).
   - Buying inserts a fixed column list (`buy.ts:252`). It calls `settleLocked` first, in the same transaction (`buy.ts:136`).
   - No server code uses `select *` or `returning *` on the lottery tables. So any new column with a default is never seen by the current image.
2. **The existing guards already tolerate new columns.** Both guards compare `to_jsonb(new) - <list>` with `to_jsonb(old) - <list>`. A column the old image never writes keeps the same value in old and new, so the comparison still passes. That means no code change is needed for the current image to keep working, and the guards did not need redefining for that. The redefinition is needed only by the new image:
   - SIM-236 writes the 2-digit count and total at open → settled.
   - SIM-236 writes `digits_matched` and `won_2` at ticket settlement.
   - A side effect worth keeping: any column not in a guard's list is automatically fixed. So if `match_rule` and the draw's 2-digit prize are never added to a list, they can never change after opening. Nothing more is needed for that rule.
3. **What the previous image does with the new data.**
   - It treats `won_2` as "not won": `state.ts:148,189,191` test `status = 'won'`. It does not crash, its "my results" view simply leaves out the 2-digit amount, and 2-digit winners are never named. This is acceptable during a rollback.
   - Its 23505 mapping (`buy.ts:41–47`) only knows the two existing key names.
4. **Errors are logged safely today.** Both `with-auth` and `logSettleFailure` log only the SQLSTATE. However, a CHECK violation on `lottery_draws` puts "Failing row contains (… number, salt …)" in the pg error detail and in the Postgres server log. The backstop below only fires at or after `draw_at`, when the number is no longer secret (GAM-07), but raising from a trigger with a fixed message is still the cleaner way to do it.
5. **`pnpm schema:check` will fail without a change to the script.** Stage 45 in `scripts/schema-check.mjs:6040–6090` asserts the exact lists of constraint and index names on `lottery_draws` and `lottery_tickets`. Any new constraint or index breaks it. `scripts/schema-check.mjs` and probably `src/test/db/lottery.ts` (to pass `match_rule`) must be added to the ticket's file list.
6. **An integer total can overflow and stall settlement.** The 2-digit total of a draw is at most members × 80 × 10,000, which passes 2^31 above about 2,684 members. If it is an `integer`, an overflow makes settlement throw on every attempt, and that org's lottery stalls permanently.

## Recommendations

**A. This ticket (SIM-234): migration, tests and schema-check only. No app code.**
- `lottery_settings.two_digit_prize`: `integer not null default 100`, check 0–10000 (OQ-296). Existing orgs get 100, which is the accepted default.
- New columns on `lottery_draws`:
  - `match_rule text not null default 'exact'`, check `in ('exact','any_order')`. Keep the default as `exact` permanently. Any draw the old image opens (during a mixed deploy or a rollback) is then correctly `exact`. SIM-236 writes `any_order` explicitly.
  - `two_digit_prize integer not null default 0`, check 0–10000, plus `match_rule = 'any_order' or two_digit_prize = 0`.
  - `two_digit_ticket_count integer null` and `two_digit_total bigint null`. Leave them **nullable with no default**. Then `null` can mean "not settled under the D219 rule", which is what the backstop relies on. A default of 0 would make the backstop impossible.
- Check `lottery_draws_two_digit_check`:
  - `status='open'` ⇒ both null.
  - `status='settled' and match_rule='any_order'` ⇒ both not null, `count >= 0` and `total = count::bigint * two_digit_prize`.
  - `exact` ⇒ both null or 0.
  - This is the AC5 backstop: if the previous image settles an `any_order` draw, its update leaves both null and is refused. If you want a fixed error message, express the same rule as a branch in the redefined `lottery_draws_guard` (errcode 23514/55000, own constraint name) instead of a CHECK.
- Redefine `lottery_draws_guard`: the open → settled branch also subtracts `two_digit_ticket_count` and `two_digit_total`. Never subtract `match_rule` or `two_digit_prize`. Keep the constraint name `lottery_draws_append_only` and the errcode so the existing tests still hold.
- New columns on `lottery_tickets`:
  - `digit_set` (spec: the sorted digits as text, e.g. `'158'`), null on exact draws.
  - `digits_matched smallint null`, check 0–3.
  - Widen `lottery_tickets_status_check` to `active/won/won_2/lost` (drop and re-add, same name).
- Ticket checks that only use the ticket row:
  - `digit_set is null or (digit_set = lpad(number::text,3,'0') and the digits are ascending)`. This ties it to OQ-303's sorted `number`.
  - `status='active'` ⇒ `digits_matched is null`.
  - `status='won_2'` ⇒ `digit_set is not null and digits_matched = 2`.
  - `digit_set is not null and status='won'` ⇒ `digits_matched = 3`.
  - `digit_set is not null and status='lost'` ⇒ `digits_matched <= 2` (2 is allowed because a prize of 0 makes a 2-digit ticket `lost`).
  - `digit_set is not null and status <> 'active'` ⇒ `digits_matched is not null`.
- Redefine `lottery_tickets_guard`: allow `active → won|won_2|lost`, with only `status` and `digits_matched` changing.
- Insert backstop: extend `lottery_tickets_before_insert` (same function and trigger) with one PK lookup of the draw. Rule: `(draw.match_rule = 'any_order') = (new.digit_set is not null)`; otherwise raise 23514 with constraint `lottery_tickets_match_rule`. Without this, a previous image that is still running or rolled back could sell 581 and 158 to one member on an `any_order` draw (null digit sets never collide) with the 500 cap. `match_rule` never changes, so no lock is needed.
- Unique index `lottery_tickets_org_draw_member_digit_set_key` on `(org_id, draw_id, member_id, digit_set)`, as the spec requires.
  - With `number` stored sorted it is redundant with the existing number key. It costs one small index; keep it unless Ming agrees to drop it (spec wins, per the ticket).
  - Create it plainly, not concurrently: the tables are small and the runner forbids `CONCURRENTLY`.
- Keep `set local lock_timeout = '5s'`. All `add column` statements with constant defaults are metadata-only. Validating the new checks scans small tables.
- Migration header must cover:
  - what the previous image sees;
  - the rollback behaviour (section C);
  - that it is forward-only;
  - that settled rows are never backfilled. The guard forbids it, so old settled draws keep null 2-digit columns and the API reads them as 0 (coalesce).
- Tests in `schema.db.test.ts`:
  - defaults on seeded rows;
  - two tickets with the same digit set refused, and the same number still refused on exact draws;
  - guard transitions: `match_rule` and prize frozen on an open draw; `won_2` only from `active`; `won_2` refused on an exact ticket;
  - an old-style settle update on an `any_order` draw refused;
  - an old-style insert (no digit set) on an `any_order` draw refused, and a digit set on an exact draw refused.
- **R2 proof for AC2:** run the existing `settle.db.test.ts`, `buy.db.test.ts` and `state.db.test.ts` unchanged and green on the new schema. Those tests are the previous image's SQL.
- Add a schema-check stage for SIM-234 and update the stage-45 exact name lists.

**B. What belongs in the later tickets.**
- **SIM-235 (buy):**
  - On `any_order` draws: sort `number`, set `digit_set`, use the 80 cap (500 on `exact`), and make Random retry.
  - Map 23505 from both the number key and the digit-set key to `number_taken`. Which index reports first is not guaranteed.
  - Treat `lottery_tickets_match_rule` as an internal error; it is unreachable when the code is correct.
- **SIM-236 (settle and open):**
  - Open draws with `match_rule='any_order'` and snapshot `two_digit_prize`.
  - Branch on `d.match_rule` for each due draw in the `winners` subquery, the prize-row query, ticket statuses and notifications.
  - `winning_ticket_count` stays the **jackpot** count, so the seed-after-win logic (`settle.ts:224`) is unchanged.
  - Compute the total as `count::bigint * prize`.
  - Write one combined `lottery_prize` row per member.
  - On exact draws write 0 for the 2-digit count and total.
  - Put the pure match function in `src/lib/lottery`.
- **Release order:** no image may open `any_order` draws (SIM-236) unless it also contains the `any_order` buy path (SIM-235). Ship them together, or SIM-235 first. SIM-235 alone is harmless because no `any_order` draw exists until SIM-236 ships.

**C. Rollout, overlap and rollback.**
- **Migration alone, current image:** safe. Defaults keep every row the old image writes `exact`. The guards still allow everything they allowed before. The backstops fire only when an `any_order` draw exists, and none can exist before SIM-236 ships.
- **Mixed deploy, old and new image both running:** both images use the same `simap.lottery:<org>` advisory lock, so settlement is serialised. If the old image happens to open the next draw, that draw is `exact` for its whole life, is settled under the exact rule by either image, and is labelled "exact order". This is correct.
- **An `exact` draw closing while an `any_order` draw sells:** `settleLocked` settles due draws in `draw_no` order in one pass. The rule is read per row, so the exact draw settles with no 2-digit prize. Its carry flows into the `any_order` draw through `settleChain` exactly as today, and the 2-digit prize never touches the carry. SIM-236 DB tests must cover one exact draw and one `any_order` draw settling in the same pass.
- **Rolling the app back after an `any_order` draw has opened:**
  - Buys on that draw fail with 23514 → 500 `internal` (logs carry only the code).
  - At the draw's `draw_at`, every lazy settle fails. The buy path settles first, so all buys fail.
  - The old image may still open the next `exact` draw before that `draw_at`, but it cannot settle anything after it, because the pass is ordered and atomic.
  - Result: that org's lottery stalls. No cookies are lost or wrongly paid, and nothing is written. A roll-forward settles everything in order.
  - The migration header and `work/ming-todo.md` should say this.
  - An "escape hatch" (flipping a ticketless `any_order` draw back to `exact`) would need a migration that bypasses the guard. Not recommended.

## Risks
- **(High path)** The rollback stall described in C. It is a deliberate fail-closed choice; the alternative is silently paying the exact rule on an `any_order` draw.
- `schema:check` and the stage-45 exact lists break if the script is not updated. The ticket's file list does not mention the script.
- An `integer` 2-digit total can overflow and stall settlement permanently. Use `bigint`.
- A redundant unique key (number plus digit set) means two constraint names can report one conflict. SIM-235 must map both.
- Spec conflict: the spec says the 2-digit count and total are "0 on `exact` draws", but settled draws cannot be backfilled (immutable, and the old image leaves null). Treat it as stored null or 0, read as 0. Flag this to Ming.
- Economics: existing orgs get a prize of 100 automatically, about 12.4 cookies minted per 10-cookie ticket on average. Ming accepted this (D219/OQ-296); noted only.

## Open questions
1. Is `digit_set` text (as in the spec, `'158'`) plus its unique index, or only a sorted `number` with the existing key (the architect's earlier suggestion)? The spec wins unless Ming agrees otherwise.
2. On exact tickets, is `digits_matched` null (recommended: the exact rule does not count digits) or computed as 0–3?
3. Are null 2-digit count and total on exact or old settled draws acceptable, with the API reading 0 (recommended)? The alternative is checking for exactly 0, which old-image settles cannot meet.
4. Does Ming accept the rollback stall (C) as the documented behaviour, rather than letting a rolled-back image settle `any_order` draws under the exact rule?
