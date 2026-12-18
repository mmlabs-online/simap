-- SIM-253 (GAM-03; D228; OQ-303): an any_order ticket keeps the number as entered.
-- Supersedes the "number stored sorted" rule (OQ-303 -> D228, SIM-253). lottery_tickets_digit_set_check keeps its name
-- but its last clause changes from "digit_set = number" to "digit_set = the sorted digits of number" (least / middle /
-- greatest of the three digits). The shape and ascending clauses stay as cheap guards that keep digit_set canonical.
-- No backfill: for a sorted number the sorted digits equal lpad(number), so every existing row validates.
-- Previous image (R2): it writes sorted numbers with a matching set, which passes both the old and the new check. Its
-- dedupe re-canonicalises held rows (planPurchase), and the digit-set unique key backs it up.
-- Later-widening rule: any later redefinition must keep the sorted-digits relation.
-- Rollback: forward-only. Rolling the app back needs nothing; the older image only shows new tickets in the entered
-- order. To undo, write a new migration that restores digit_set = lpad(number::text, 3, '0'); that needs unsorted rows
-- rewritten first, which is out of scope here.
-- Lock: the drop takes ACCESS EXCLUSIVE on lottery_tickets until commit; the re-add scans the small table.
-- Deploy order: this migration runs before the new image.

set local lock_timeout = '5s';

alter table lottery_tickets drop constraint lottery_tickets_digit_set_check;
alter table lottery_tickets add constraint lottery_tickets_digit_set_check check (digit_set is null or (
  digit_set ~ '^[0-9]{3}$'
  and substr(digit_set, 1, 1) collate "C" <= substr(digit_set, 2, 1) collate "C"
  and substr(digit_set, 2, 1) collate "C" <= substr(digit_set, 3, 1) collate "C"
  and digit_set =
        least(number::int / 100, number::int / 10 % 10, number::int % 10)::text
     || (number::int / 100 + number::int / 10 % 10 + number::int % 10
         - least(number::int / 100, number::int / 10 % 10, number::int % 10)
         - greatest(number::int / 100, number::int / 10 % 10, number::int % 10))::text
     || greatest(number::int / 100, number::int / 10 % 10, number::int % 10)::text));
