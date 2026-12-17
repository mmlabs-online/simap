# SIM-234 consult — database-optimizer (2026-12-17)

## Findings

Sources: SIM-234 ticket, spec §4 rows (spec-v1.md lines 172-174), `db/migrations/20261216110000_lottery_schema.sql` (the only lottery DDL; `20261217100000_lottery_kiosk_wide.sql` touches only map items), `src/server/lottery/{settle,buy}.ts`, `scripts/schema-check.mjs`.

1. **Guards to redefine (both `create or replace`, same trigger names).**
   - `lottery_draws_guard()` allows two updates. The first is open→open with only `carry_in` and `seed_added` changed. The second is open→settled with only status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at, carry_in and seed_added changed. Both compare `to_jsonb(new) - cols` with `to_jsonb(old) - cols`. Any new column is therefore frozen by default. Today a settle that writes `two_digit_*` would be refused.
   - `lottery_tickets_guard()` allows only `active` → `won` or `lost`, with everything but `status` equal. `won_2` and `digits_matched` need an update to it.
   - `lottery_tickets_before_insert()` only checks that the ledger row matches the ticket.
   - Existing `lottery_draws_result_check` is a status-vs-result-columns check. It does not mention the new columns, so it can stay.

2. **How the previous image writes (these are the compatibility facts).**
   - Draw insert, `settle.ts:242`, lists columns explicitly. It never names `match_rule`, so the default `exact` applies.
   - Draw settle, `settle.ts:136`, sets status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at, carry_in and seed_added. It does not set the 2-digit columns.
   - Ticket settle, `settle.ts:170`, sets only `status = won|lost`, by `number = drawn`. It runs after the draw update, in the same transaction. A refusal on the draw update therefore aborts before any ticket changes, and the draw stays open.
   - Buy, `buy.ts:252`, inserts columns explicitly, so `digit_set` stays null.

3. **`schema-check.mjs` is outside the ticket's file list but will break.** It pins exact constraint names and column sets for the three tables (`"45 lottery_settings constraint names are exact"`, around line 6028 and after). It also inserts draws and tickets with explicit column lists (lines 5940 and 5998). Add it to the plan's files and update it. The acceptance criterion "`pnpm schema:check` passes" depends on this.

4. **Spec wording conflict to flag.**
   - The spec's `LotteryTicket` row stores both a sorted `number` and a `digit_set`. Sorting `number` and reusing `lottery_tickets_org_draw_member_number_key` would need no new column and no new index.
   - But the previous image can buy into an open `any_order` draw. It inserts an unsorted `number` and a null `digit_set`. With reuse of the old key, 581 and 158 would both be accepted. The new image must be the only writer that sorts. With a separate `digit_set` column the same hole exists, because nulls never collide.
   - Either way a DB guard is needed (see Recommendation 6). The spec says to keep the digit-set column and ticket AC3 says "unique index on digit set", so the spec wins. Keep the sorted `number` too, as the spec row says (OQ-303).
   - The old unique key on `number` stays harmless: sorted numbers are a subset of what it allows.

## Recommendations

Single migration, for example `20261217xxxxxx_lottery_any_order.sql`. It starts with `set local lock_timeout = '5s';` like the others.

1. **Settings.**
   `alter table lottery_settings add column two_digit_prize integer not null default 100;`
   `add constraint lottery_settings_two_digit_prize_check check (two_digit_prize between 0 and 10000);`
   Adding a column with a constant default is metadata-only on PG 11 and later. The check on the new column validates trivially against the default.

2. **Draws.**
   - `match_rule text not null default 'exact'`, with check `match_rule in ('exact','any_order')`.
   - `two_digit_prize integer not null default 0`, check 0 to 10000.
   - `two_digit_ticket_count integer null`, check `>= 0`.
   - `two_digit_total_paid bigint null`, check `>= 0`.
   - Consistency check: `two_digit_total_paid is null or two_digit_total_paid = two_digit_ticket_count::bigint * two_digit_prize`. It stops drift.
   - Consistency check: `(two_digit_ticket_count is null) = (two_digit_total_paid is null)`.
   - Consistency check: `match_rule = 'any_order' or (two_digit_prize = 0 and two_digit_ticket_count is null)` (see Open questions 1 for the exact-draw 0 vs null point).
   - Backstop for the previous image (lines below).
   - Add every new check as `NOT VALID`, then `validate constraint`. This keeps the scan under the weaker lock. Tables are tiny, so plain `add` is also acceptable.

3. **Backstop against the previous image.**
   `constraint lottery_draws_any_order_settled_check check (match_rule = 'exact' or status = 'open' or two_digit_ticket_count is not null)`.
   - The previous image's settle never writes the count, so for an `any_order` draw the `update` fails with `23514` and the whole settle transaction rolls back. The draw stays open and no ticket is touched, because the draw update comes first.
   - The failure is loud and retried on every tick until the new image is back. The draw is not paid wrongly.
   - Also keep the guard whitelist authoritative: the new guard must accept `two_digit_*` only on open→settled.
   - Do not rely on the guard alone for this. The new image legitimately writes the same columns.
   - Second layer, as a check on tickets: `digit_set is null or status = 'active' or digits_matched is not null`. A ticket update by the old image on an `any_order` draw is then refused too, even if the order of statements ever changes.
   - DB test: insert an `any_order` open draw, run the previous image's exact settle SQL (copied from `settle.ts:136`), and expect `23514 lottery_draws_any_order_settled_check` with the draw still open.

4. **Tickets.**
   - `digit_set text null`, check `digit_set ~ '^[0-9]{3}$' and digit_set = <sorted digits>`. A sorted-digit check cannot use a subquery in a check. Use `substr(digit_set,1,1) <= substr(digit_set,2,1) and substr(digit_set,2,1) <= substr(digit_set,3,1)`.
   - `digits_matched smallint null`, check 0 to 3.
   - Status check widened to `active / won / won_2 / lost`, via drop and add in the same transaction.
   - Status/digits consistency, for any-order tickets only:
     `digit_set is null or status = 'active' or (digits_matched is not null and ((status = 'won' and digits_matched = 3) or (status = 'won_2' and digits_matched = 2) or (status = 'lost' and digits_matched < 2)))`.
   - Unique index: `create unique index lottery_tickets_org_draw_member_digit_set_key on lottery_tickets (org_id, draw_id, member_id, digit_set);`. It is a plain, non-concurrent index, because the runner forbids concurrent ones. Nulls never collide, so `exact` rows are unaffected.
   - Name it per the repo's existing `_key` convention. A partial `where digit_set is not null` would also work. The full index is fine and simpler for `ON CONFLICT`.
   - Make `digit_set` and `number` agree. Extend `lottery_tickets_before_insert()` (redefine, keep the ledger match) to read the draw. It should raise `23514 constraint = 'lottery_tickets_digit_set'` when the draw is `any_order` and `digit_set` is null or differs from the sorted digits of `number`. It should also raise when the draw is `exact` and `digit_set` is not null.
   - This closes the previous-image buy hole from Finding 4, because the previous image sends a null `digit_set`. Buys from the previous image into an open `any_order` draw then fail loudly, instead of silently creating tickets that the unique index does not cover.
   - Decide with the architect whether that is acceptable. It is the "old image cannot corrupt" stance.

5. **Guards.**
   - Draw guard: keep open→open unchanged (the whitelist stays `carry_in` and `seed_added`). Extend the open→settled exclusion list with `two_digit_ticket_count` and `two_digit_total_paid` only. `match_rule` and `two_digit_prize` stay frozen from opening, because they are in neither list.
   - Ticket guard: allow `active` → `won | won_2 | lost` when `(to_jsonb(new) - 'status' - 'digits_matched') = (to_jsonb(old) - 'status' - 'digits_matched')` and `old.digits_matched is null`. Keep delete and truncate refused, and keep the nested `if` structure.
   - Use `create or replace function`, so the existing triggers stay bound.

6. **Lock levels.**
   - `add column` with a constant default takes ACCESS EXCLUSIVE briefly, with no rewrite.
   - Drop and add of `lottery_tickets_status_check` takes ACCESS EXCLUSIVE until commit.
   - The unique index build takes SHARE, which blocks writes.
   - `create or replace function` takes no table lock.
   - `NOT VALID` plus `validate` uses SHARE UPDATE EXCLUSIVE for the scan.
   - Tables are small, the migration is one transaction, and `lock_timeout = 5s` is already the repo pattern.
   - Order the statements so the two ACCESS EXCLUSIVE steps on each table are adjacent and short. Do the tickets table last, as the ticket guards matter most.

7. **R2 compatibility with the previous image.**
   - Existing rows read `exact`, with null digit set and null counts.
   - Previous-image open, buy and exact settle all still work (Finding 2). Add a DB test that runs those three statements verbatim.
   - Two caveats: the any-order hardening above refuses buys and settles on an `any_order` draw, and an old image would not understand `won_2`.
   - Document in the migration header that a roll-forward from a new-image `any_order` draw to the previous image stops its settle and buy. Rolling back past SIM-235 and later is not clean.

8. **Overflow of the 2-digit total paid.**
   - `two_digit_total_paid` must be `bigint`, with a check `>= 0`. The bound is not 2^31. With 80 tickets per member, many members, and a prize up to 10,000, the sum can pass 2,147,483,647.
   - The per-row ledger amount (`lottery_prize`, 100 by default, at most 10,000) stays inside the 32-bit ledger `integer`.
   - The engine (SIM-235) should compute the sum as `sum(...)::bigint`, and read it with the `pg` driver's string result for `bigint`, converting with `Number()` after checking `Number.isSafeInteger`. Otherwise the string is returned.
   - `two_digit_ticket_count` can stay `integer`, and `ticket count * prize` is checked as bigint, as in Recommendation 2.

9. **Tests.** Add describes to `src/server/lottery/schema.db.test.ts`, following the existing helpers (`draw`, `upd`, `expectRefused`, `settle`). Cover:
   - defaults;
   - range checks (0 and 10000 accepted, -1 and 10001 refused);
   - frozen `match_rule` and `two_digit_prize`;
   - settle writing `two_digit_*`;
   - the unique digit set, with nulls not colliding;
   - `won_2` only from `active`;
   - the previous-image settle refused on `any_order`;
   - the previous image's open, buy and exact settle still accepted.
   - The existing test at line 647 ("won and lost accepted") needs `won_2` added.
   - Update `scripts/schema-check.mjs` (constraint-name lists and column checks). Use the lines at 6024 and after as the pattern.

## Risks

- High path (migration). Plan approval is the gate.
- `schema-check.mjs` has exact constraint-name assertions and will fail until updated (Finding 3).
- Rolling the image back after any `any_order` draw exists: settle and buy by the previous image stop, loudly. The ticket should record this as an operations note. A roll-forward is the fix.
- Spec drift: the spec describes the digit set column, and the ticket's technical notes let the planner choose. Choose the spec's shape, as in Finding 4, and state it in the plan.
- A draw check that references `two_digit_ticket_count` for `any_order` settled draws means the new engine must always write it, even when 0.
- If someone later narrows `lottery_tickets_status_check`, `won_2` rows must stay allowed. Add a later-widening rule to the migration header, like the one in the SIM-214 header.
- Unbounded sums (Recommendation 8) are a risk only if the engine casts to a 32-bit integer. Test it with a large sum.

## Open questions

1. For `exact` draws the spec says the 2-digit count and total are 0. The previous image's settle leaves them null (nullable, so the backstop works). Options: read them with `coalesce(..., 0)`, or make the draw guard fill in 0 on settlement for `exact`. Recommended: `coalesce` in reads, with nothing written for old rows. The check from Recommendation 2 is written for that.
2. Should the previous image's buy into an open `any_order` draw be refused at the DB (Recommendation 4, a trigger on tickets), or only be caught later? Recommended: refuse. That draws a hard line, and the cost is that an old-image buy fails during a rollback.
3. Is `digit_set` stored as `text`, or `char(3)`? Recommended: `text` with the regex check.
4. Should the ticket cap of 80 per member per `any_order` draw (OQ-302) be only an engine rule, as the 500 cap is today? Recommended: yes, engine under the `simap.lottery:<org>` lock, and no DB column, consistent with the header of the SIM-214 migration.
