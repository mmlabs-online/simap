# Consult — database-optimizer (SIM-253)

**Findings**
- The current check `lottery_tickets_digit_set_check` (db/migrations/20261217160000_lottery_any_order.sql:121-125) has three clauses: shape `^[0-9]{3}$`, sorted (non-decreasing under collate "C"), and `digit_set = lpad(number::text,3,'0')`. Only the last clause forces `number` to be sorted. It is the only one to change.
- `number` is a smallint, so `/` and `%` are integer operations. The digits are a=number/100, b=(number/10)%10, c=number%10.
- A subquery-free, immutable replacement for the last clause: `digit_set = least(a,b,c)::text || (a+b+c-least(a,b,c)-greatest(a,b,c))::text || greatest(a,b,c)::text`, with a, b and c written out as the expressions above. The `digit_set is null or (...)` wrapper stays, so exact draws (null set) still pass. A `number` outside 0..999 is already refused by lottery_tickets_number_check.
- Existing sorted rows still pass. For a sorted number, the sorted digits equal lpad(number). Nothing needs backfilling.
- The previous image keeps working. It writes sorted numbers with matching sets, which satisfy both the old and new check. If it buys 158 while 581 is held, the digit-set unique key raises 23505. `conflictKind` (buy.ts:53-57) already maps that to number_taken.
- The triggers `lottery_tickets_before_insert()` and the ticket guard only test whether `digit_set` is null, or compare everything except status and digits_matched. Neither needs changes.
- Unique keys: `lottery_tickets_org_draw_member_digit_set_key` stays and enforces "581 equals 158". `..._member_number_key` is now harmless, because 581 and 158 are distinct numbers.
- Settlement is unaffected. settle.ts:153 and :219 join on `k.digit_set` only. The exact branch uses `number`, but only on exact draws.
- Lock and cost: the runner wraps each migration in one transaction. Drop plus re-add takes ACCESS EXCLUSIVE on lottery_tickets until commit. The scan covers a small table, so this is acceptable. `NOT VALID` plus `VALIDATE` gains little here, because the drop already holds the exclusive lock until commit. Keep `set local lock_timeout='5s'`.

**Recommendations**
1. Create `db/migrations/<ts>_lottery_ticket_entered_order.sql`, forward-only (R2).
   - Contents: `set local lock_timeout`, drop `lottery_tickets_digit_set_check`, re-add it under the same name with the shape and sorted clauses kept and the last clause replaced as above.
   - Reusing the name keeps scripts/schema-check.mjs (lines 6301 and 7376) and the DB tests valid.
   - The header comment should say it supersedes the "number stored sorted" assumption (OQ-303, D228), that old rows stay valid with no backfill, and that the previous image is compatible.
   - Add a later-widening note that any later redefinition must keep the sorted-digits relation.
   - Add a rollback note: an older image still works on new rows, its dedupe is covered by the digit-set key, and its display of the entered order is only cosmetic.
2. Update schema.db.test.ts:1235-1252.
   - Accept [581,'158'], [185,'158'] and [15,'015'].
   - Refuse [581,'581'], [581,'159'], [158,'185'], [15,'15'] and [15,'abc'], all with 23514 on lottery_tickets_digit_set_check.
   - [581,'158'] currently expects a refusal and must flip.
   - In the duplicate test at line 1254, add 581 then 158 for one member. It should expect 23505 on the digit-set key.
3. Update buy.db.test.ts.
   - Line 653 expects 581 stored as {158,'158'}. Change it to {581,'158'}.
   - Leading zeros: 105 stores {105,'015'}. 051 stores {51,'015'}. The two are duplicates of each other.
   - Check the `order by number` at line 631.
   - Add cases for 581 held then 158 bought, and for 581 and 158 in one request. Both should return 422 number_taken.
   - Line 704 (exact draw) is unchanged.
4. Add a smoke case to scripts/schema-check.mjs near the stage 11 / line 7419 inserts. Insert 581 with set '158' and expect it to pass. Insert 581 with set '581' and expect 23514.
5. Add a settle DB test showing that an unsorted-number ticket (581) still scores 3 digits against draw 158, because settle joins on `digit_set`.
6. Check code that may assume a sorted `number`: `matchedDigitMask`, the buy response, My tickets, results, and the fixture at src/test/db/lottery.ts:135.

**Risks**
- A wrong SQL expression would make ordinary buys fail with 23514. Cover it with a test of the SQL result against the JS sort over a sample that includes leading-zero numbers (or all 1000).
- Rolling back to the previous image after unsorted rows exist is DB-safe. Display or mask logic in that image may show or match the entered order. Payouts are unaffected, because settlement uses `digit_set`.
- The ACCESS EXCLUSIVE window is negligible but bounded by lock_timeout. A retry is possible if a long buy transaction holds locks.

**Open questions**
- Use `NOT VALID` plus `VALIDATE`? The recommendation is no, because it adds nothing inside the same transaction as the drop.
- Keep the now-redundant sorted-shape clause? The recommendation is yes. It is cheap and keeps the stored `digit_set` canonical.
