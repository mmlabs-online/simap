-- SIM-234 (GAM-01..GAM-03; D219; OQ-296, OQ-297, OQ-298, OQ-302, OQ-303): SiLoteri any-order schema.
-- Expand-only (R2): new columns, checks and one unique key on lottery_settings, lottery_draws and lottery_tickets, and
-- redefined lottery_draws_guard(), lottery_tickets_guard() and lottery_tickets_before_insert() (same triggers, names
-- and errcodes). No ledger migration: the 2-digit prize rides on `lottery_prize` (OQ-297).
-- Previous image: never names the new columns. Their defaults keep every draw it opens `exact` (the default stays
-- `exact` permanently, OQ-298; a later image writes `any_order` explicitly) and every ticket it buys digit-set-free.
-- Its open, buy and exact settle work unchanged. It reads `won_2` as "not won"; harmless, `won_2` only exists after
-- the SIM-236 engine.
-- Backstops: an `any_order` draw cannot be settled by an image that does not know the rule (the guard raises
-- 23514 lottery_draws_any_order_settled unless the 2-digit result is written; the settle transaction rolls back, the
-- draw stays open), the previous image's ticket settle on an `any_order` ticket leaves digits_matched null and is refused
-- by lottery_tickets_digits_matched_check, and an `any_order` draw takes only tickets that carry a digit set (and an
-- `exact` draw none): lottery_tickets_match_rule.
-- Rollback: forward-only (R2). Once an `any_order` draw exists, rolling the app back to an image before SIM-235/SIM-236
-- stalls that org's lottery: buys and settles fail with 23514, nothing is paid wrongly, a roll-forward recovers it.
-- Settled rows are never backfilled: settled `exact` draws keep null 2-digit count/total (the API reads null as 0);
-- digits_matched stays null on `exact` tickets.
-- The 80 tickets per member cap on `any_order` draws is an engine constant like the 500 cap (OQ-302): no column.
-- Later-widening rule: any later lottery_tickets_status_check keeps `won_2`, and any later guard redefinition keeps
-- the `any_order` settle backstop.
-- Secrets: the new trigger errors use fixed messages and never include row data. Never `select *` from
-- lottery_draws (GAM-07, R3).
-- Withdrawing this migration later: first restore the SIM-214 bodies of the three functions (the new bodies reference
-- new.match_rule / new.two_digit_ticket_count), then drop the constraints and columns; never while `won_2` rows or
-- `any_order` draws exist.

set local lock_timeout = '5s';

-- 1. Settings: the fixed 2-digit prize (OQ-296); 0 = no 2-digit prize. Existing orgs read 100.
alter table lottery_settings add column two_digit_prize integer not null default 100;
alter table lottery_settings add constraint lottery_settings_two_digit_prize_check
  check (two_digit_prize between 0 and 10000);

-- 2. Draws. match_rule is set when the draw opens and never changes (the guard's open -> open list stays carry_in and
--    seed_added). The count and total are null until settled under D219 (null is what the backstop relies on); the
--    total is bigint because members x 80 x 10,000 can pass 2^31.
alter table lottery_draws add column match_rule text not null default 'exact';
alter table lottery_draws add column two_digit_prize integer not null default 0;
alter table lottery_draws add column two_digit_ticket_count integer null;
alter table lottery_draws add column two_digit_total_paid bigint null;
alter table lottery_draws add constraint lottery_draws_match_rule_check
  check (match_rule in ('exact', 'any_order'));
alter table lottery_draws add constraint lottery_draws_two_digit_prize_check
  check (two_digit_prize between 0 and 10000);
alter table lottery_draws add constraint lottery_draws_two_digit_check check (
  (two_digit_ticket_count is null) = (two_digit_total_paid is null)
  and (two_digit_ticket_count is null
       or (status = 'settled' and two_digit_ticket_count >= 0
           and two_digit_total_paid = two_digit_ticket_count::bigint * two_digit_prize))
  and (match_rule = 'any_order' or (two_digit_prize = 0 and coalesce(two_digit_ticket_count, 0) = 0))
  and (match_rule = 'exact' or status = 'open' or two_digit_ticket_count is not null));

-- 3. Draw guard: same as SIM-214 plus (a) open -> settled may also write the two 2-digit result columns, never
--    match_rule or two_digit_prize, and (b) an `any_order` draw cannot settle without its 2-digit result. A BEFORE
--    trigger fires before the CHECK, so the error carries no row detail.
create or replace function lottery_draws_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'open' and new.status = 'open'
       and (to_jsonb(new) - 'carry_in' - 'seed_added') = (to_jsonb(old) - 'carry_in' - 'seed_added') then
      return new;
    end if;
    if old.status = 'open' and new.status = 'settled'
       and (to_jsonb(new) - 'status' - 'jackpot' - 'winning_ticket_count' - 'prize_per_ticket' - 'remainder_out'
            - 'settled_at' - 'carry_in' - 'seed_added' - 'two_digit_ticket_count' - 'two_digit_total_paid')
         = (to_jsonb(old) - 'status' - 'jackpot' - 'winning_ticket_count' - 'prize_per_ticket' - 'remainder_out'
            - 'settled_at' - 'carry_in' - 'seed_added' - 'two_digit_ticket_count' - 'two_digit_total_paid') then
      if new.match_rule = 'any_order' and new.two_digit_ticket_count is null then
        raise exception 'lottery_draws: an any_order draw must be settled with its 2-digit result'
          using errcode = '23514', constraint = 'lottery_draws_any_order_settled';
      end if;
      return new;
    end if;
  end if;
  raise exception 'lottery_draws: only carry_in/seed_added on an open draw, or open -> settled, may change'
    using errcode = '55000', constraint = 'lottery_draws_append_only';
end $$;

-- 4. Ticket guard: the only update is status active -> won | won_2 | lost, together with digits_matched.
create or replace function lottery_tickets_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'active' and new.status in ('won', 'won_2', 'lost')
       and (to_jsonb(new) - 'status' - 'digits_matched') = (to_jsonb(old) - 'status' - 'digits_matched') then
      return new;
    end if;
  end if;
  raise exception 'lottery_tickets: only status active -> won, won_2 or lost (with digits_matched) may change'
    using errcode = '55000', constraint = 'lottery_tickets_append_only';
end $$;

-- 5. Ticket insert: the ledger match block is unchanged; then the digit set must agree with the draw's match rule.
--    A draw that is not found falls through to the FK (23503 lottery_tickets_draw_fkey). Scoped by org (R6).
create or replace function lottery_tickets_before_insert() returns trigger language plpgsql as $$
declare l points_ledger%rowtype;
        r text;
begin
  select * into l from points_ledger where org_id = new.org_id and id = new.ledger_id;
  if not found
     or l.source <> 'lottery_ticket' or l.member_id <> new.member_id
     or l.amount <> -new.price_paid or l.ref <> new.id::text then
    raise exception 'lottery_tickets: ledger row does not match the ticket'
      using errcode = '23514', constraint = 'lottery_tickets_ledger_match';
  end if;
  select match_rule into r from lottery_draws where org_id = new.org_id and id = new.draw_id;
  if found and ((r = 'any_order') <> (new.digit_set is not null)) then
    raise exception 'lottery_tickets: digit set does not match the draw''s match rule'
      using errcode = '23514', constraint = 'lottery_tickets_match_rule';
  end if;
  return new;
end $$;

-- 6. Tickets, last (ACCESS EXCLUSIVE steps kept adjacent). digit_set = the three digits of `number` sorted (number is
--    stored sorted on `any_order` draws, OQ-303); null on `exact` draws, so the unique key never collides there.
--    digits_matched is set at settlement on `any_order` tickets only; `lost` with 2 is a prize of 0 (OQ-296).
alter table lottery_tickets add column digit_set text null;
alter table lottery_tickets add column digits_matched smallint null;
alter table lottery_tickets drop constraint lottery_tickets_status_check;
alter table lottery_tickets add constraint lottery_tickets_status_check
  check (status in ('active', 'won', 'won_2', 'lost'));
alter table lottery_tickets add constraint lottery_tickets_digit_set_check check (digit_set is null or (
  digit_set ~ '^[0-9]{3}$'
  and substr(digit_set, 1, 1) collate "C" <= substr(digit_set, 2, 1) collate "C"
  and substr(digit_set, 2, 1) collate "C" <= substr(digit_set, 3, 1) collate "C"
  and digit_set = lpad(number::text, 3, '0')));
alter table lottery_tickets add constraint lottery_tickets_digits_matched_check check (
  (status = 'active' and digits_matched is null)
  or (digit_set is null and status in ('won', 'lost') and digits_matched is null)
  or (digit_set is not null and digits_matched is not null and (
        (status = 'won' and digits_matched = 3)
        or (status = 'won_2' and digits_matched = 2)
        or (status = 'lost' and digits_matched between 0 and 2)))
  or status not in ('active', 'won', 'won_2', 'lost'));  -- unknown status: lottery_tickets_status_check reports it
-- Plain (not concurrent: the runner forbids it); the table is small. The old number key is kept.
alter table lottery_tickets add constraint lottery_tickets_org_draw_member_digit_set_key
  unique (org_id, draw_id, member_id, digit_set);
