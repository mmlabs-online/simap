-- SIM-280 (GAM-13, GAM-15, GAM-17, LAY-07): the xì dách schema: settings, rounds, hands and the one-round-per-member
-- slots, the ledger sources `xidach_hold` (-) and `xidach_return` (+), and the `table.xidach` catalog item (3 x 2).
-- Expand-only (R2): new tables, functions, triggers and indexes, one replaced seed body and one replaced ledger trigger
-- body (same signatures), one inserted catalog row per seeded org, two wider ledger checks. No existing row is updated
-- or deleted.
-- Previous image: ignores the new tables and the unknown catalog key (libraryItem returns null) and never writes the new
-- sources. A table placed by this image is dropped on read by an older one and deleted at its next save of that room.
-- Rolling back below this file after round rows exist makes an older image count returns as earned, so roll forward
-- only. This must be in production one release before the game can be switched on (SIM-288).
-- Secret (GAM-17): `deck` and `cards` (and `banker_cards` until shown). Never `select *` them into an answer and never
-- log them. A failed check puts the row in the Postgres error DETAIL, so the app logs only the SQLSTATE and the id.
-- Postgres also writes that "Failing row contains (...)" line, deck included, to its own server log, which the app
-- cannot control, and the deck stays in play after the rollback. SIM-284 validates cards and state before each write.
-- Later seed and ledger changes keep these entries.
-- Pre-check before deploy (production): no org may have two rows that clash with the new default name, because a second
-- clash in one org raises 23505 and aborts the migration (a single clash gets the "(built-in)" suffix):
--   select org_id, count(*) from map_items
--    where device_type_key(name) in ('table xidach', 'table xidach (built-in)')
--    group by org_id having count(*) > 1;
-- Rollback: forward-only (R2). A later migration drops the triggers, functions and four tables, restores the
-- then-current seed body without `table.xidach` and deletes the `table.xidach` rows (placed fixtures first:
-- layout_fixtures references map_items on delete restrict). The ledger checks stay wide while xì dách rows exist.
-- The ledger checks are widened last (ACCESS EXCLUSIVE and a scan, held to commit).

set local lock_timeout = '5s';

-- 1. Settings: no row = off (GAM-13). Not used for authorization.
create table xidach_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint xidach_settings_pkey primary key (org_id)
);

-- 2. Rounds. `id` is the banker's ledger ref. `room_id` has no FK, so a deleted room keeps the record.
--    `deck` is all 52 cards in dealt order, set at the deal and never changed; the next card is
--    deck[1 + cards already dealt]. `bet_total` is written only by the xidach_hands trigger (the guard refuses the rest).

-- A banker's or player's cards: one-dimensional, starting at index 1 and no card twice. A function because a check
-- cannot hold a subquery.
create function xidach_cards_shape(cards text[]) returns boolean language sql immutable strict as $$
  select coalesce(array_ndims(cards), 1) = 1 and coalesce(array_lower(cards, 1), 1) = 1
     and cardinality(cards) = (select count(distinct card) from unnest(cards) as card)
$$;

create table xidach_rounds (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  banker_id uuid not null,
  min_bet integer not null,
  max_bet integer not null,
  bank integer not null,
  bet_total integer not null default 0,
  status text not null default 'betting',
  deck text[] null,
  banker_cards text[] not null default '{}',
  deadline_at timestamptz null,
  request_id uuid not null,
  opened_at timestamptz not null default now(),
  dealt_at timestamptz null,
  ended_at timestamptz null,
  constraint xidach_rounds_pkey primary key (org_id, id),
  constraint xidach_rounds_banker_fkey foreign key (org_id, banker_id) references members (org_id, id),
  constraint xidach_rounds_request_key unique (org_id, banker_id, request_id),
  constraint xidach_rounds_range_check check (min_bet >= 1 and max_bet >= min_bet),
  -- Division, not 2 * x: no int4 overflow.
  constraint xidach_rounds_bank_check check (bank <= 1000000000 and max_bet <= bank / 2),
  constraint xidach_rounds_bet_total_check check (bet_total between 0 and bank / 2),
  -- 52 cards that contain all 52 = a permutation.
  constraint xidach_rounds_deck_check check (deck is null or (
    array_ndims(deck) = 1 and array_lower(deck, 1) = 1 and cardinality(deck) = 52
    and deck @> '{AS,2S,3S,4S,5S,6S,7S,8S,9S,10S,JS,QS,KS,AH,2H,3H,4H,5H,6H,7H,8H,9H,10H,JH,QH,KH,AD,2D,3D,4D,5D,6D,7D,8D,9D,10D,JD,QD,KD,AC,2C,3C,4C,5C,6C,7C,8C,9C,10C,JC,QC,KC}'::text[])),
  constraint xidach_rounds_banker_cards_check check (xidach_cards_shape(banker_cards)),
  -- Also the list of allowed statuses.
  constraint xidach_rounds_state_check check (
    (status in ('betting', 'cancelled')
      and deck is null and dealt_at is null and cardinality(banker_cards) = 0
      and (status = 'betting' or bet_total = 0))
    or (status in ('players', 'banker', 'finished')
      and deck is not null and dealt_at is not null and bet_total > 0
      and cardinality(banker_cards) between 2 and 5 and banker_cards <@ deck)),
  constraint xidach_rounds_live_check check (
    case when status in ('betting', 'players', 'banker')
      then ended_at is null and deadline_at is not null
      else ended_at is not null and deadline_at is null end)
);
-- One open or running round per room; also serves the org's overdue scan.
create unique index xidach_rounds_org_room_live_key on xidach_rounds (org_id, room_id)
  where status in ('betting', 'players', 'banker');
-- The opening limit (GAM-15 `too_many_rounds`).
create index xidach_rounds_org_banker_opened_idx on xidach_rounds (org_id, banker_id, opened_at);
-- The 10 s reveal: a room's latest finished round.
create index xidach_rounds_org_room_finished_idx on xidach_rounds (org_id, room_id, ended_at)
  where status = 'finished';

-- 3. Hands. `id` is the player's ledger ref. `amount` is from the player's side.
create table xidach_hands (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  round_id uuid not null,
  member_id uuid not null,
  seat smallint not null,
  bet integer not null,
  cards text[] not null default '{}',
  ended boolean not null default false,
  result text null,
  amount integer null,
  request_id uuid not null,
  constraint xidach_hands_pkey primary key (org_id, id),
  constraint xidach_hands_round_fkey foreign key (org_id, round_id) references xidach_rounds (org_id, id),
  constraint xidach_hands_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint xidach_hands_round_seat_key unique (org_id, round_id, seat),
  constraint xidach_hands_round_member_key unique (org_id, round_id, member_id),
  constraint xidach_hands_request_key unique (org_id, member_id, request_id),
  constraint xidach_hands_seat_check check (seat between 1 and 6),
  constraint xidach_hands_bet_check check (bet between 1 and 500000000),
  constraint xidach_hands_cards_check check (
    cardinality(cards) in (0, 2, 3, 4, 5) and xidach_cards_shape(cards)
    and cards <@ '{AS,2S,3S,4S,5S,6S,7S,8S,9S,10S,JS,QS,KS,AH,2H,3H,4H,5H,6H,7H,8H,9H,10H,JH,QH,KH,AD,2D,3D,4D,5D,6D,7D,8D,9D,10D,JD,QD,KD,AC,2C,3C,4C,5C,6C,7C,8C,9C,10C,JC,QC,KC}'::text[]),
  constraint xidach_hands_result_check check (
    case when result is null then amount is null
         when result = 'win' then amount is not null and amount in (bet, 2 * bet)
         when result = 'lose' then amount is not null and amount in (-bet, -2 * bet)
         when result = 'tie' then amount is not null and amount = 0
         else false end)
);

-- 4. Who is in a live round. The primary key holds a member to one open or running round, as banker or player.
--    Filled only by the triggers. No `on conflict do nothing`: the 23505 is the guarantee.
create table xidach_participants (
  org_id uuid not null,
  member_id uuid not null,
  round_id uuid not null,
  constraint xidach_participants_pkey primary key (org_id, member_id),
  constraint xidach_participants_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint xidach_participants_round_fkey foreign key (org_id, round_id) references xidach_rounds (org_id, id)
);
create index xidach_participants_round_idx on xidach_participants (org_id, round_id);

create function xidach_rounds_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status in ('finished', 'cancelled')
       or (new.org_id, new.id, new.room_id, new.banker_id, new.min_bet, new.max_bet, new.bank, new.request_id)
          is distinct from
          (old.org_id, old.id, old.room_id, old.banker_id, old.min_bet, old.max_bet, old.bank, old.request_id)
       or (old.deck is not null and new.deck is distinct from old.deck)
       or (new.banker_cards)[1:cardinality(old.banker_cards)] is distinct from old.banker_cards then
      raise exception 'xidach_rounds: ended rounds, terms, the deck and dealt cards never change'
        using errcode = '55000', constraint = 'xidach_rounds_fixed';
    end if;
  end if;
  -- Depth 1 is a direct statement; the xidach_hands trigger's update of `bet_total` runs this guard at depth 2.
  if pg_trigger_depth() < 2
     and new.bet_total is distinct from (case when tg_op = 'INSERT' then 0 else old.bet_total end) then
    raise exception 'xidach_rounds: only a bet changes bet_total'
      using errcode = '55000', constraint = 'xidach_rounds_fixed';
  end if;
  if new.status in ('finished', 'cancelled') then
    delete from xidach_participants where org_id = new.org_id and round_id = new.id;
  elsif tg_op = 'INSERT' then
    insert into xidach_participants (org_id, member_id, round_id) values (new.org_id, new.banker_id, new.id);
  end if;
  return null;
end $$;
create trigger xidach_rounds_guard_trg after insert or update on xidach_rounds
  for each row execute function xidach_rounds_guard();

-- The update takes the round's row lock: a late bet finds no 'betting' row, and parallel bets cannot pass the bank.
create function xidach_hands_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    update xidach_rounds set bet_total = bet_total + new.bet
     where org_id = new.org_id and id = new.round_id and status = 'betting'
       and new.bet between min_bet and max_bet;
    if not found or cardinality(new.cards) > 0 or new.ended or new.result is not null then
      raise exception 'xidach_hands: a bet needs an open round, a bet in its range and no cards'
        using errcode = '55000', constraint = 'xidach_hands_round_open';
    end if;
    insert into xidach_participants (org_id, member_id, round_id) values (new.org_id, new.member_id, new.round_id);
  elsif old.result is not null
     or (new.org_id, new.id, new.round_id, new.member_id, new.seat, new.bet, new.request_id)
        is distinct from
        (old.org_id, old.id, old.round_id, old.member_id, old.seat, old.bet, old.request_id)
     or (new.cards)[1:cardinality(old.cards)] is distinct from old.cards
     or (old.ended and (not new.ended or new.cards is distinct from old.cards)) then
    raise exception 'xidach_hands: bets, dealt cards, ended hands and results never change'
      using errcode = '55000', constraint = 'xidach_hands_fixed';
  end if;
  return null;
end $$;
create trigger xidach_hands_guard_trg after insert or update on xidach_hands
  for each row execute function xidach_hands_guard();

-- 5. New orgs: the seed function now lists all 102 library rows, in LIBRARY_ITEMS order (the SIM-255.1 body plus
--    `table.xidach`). The members insert trigger and the layout save call it by name, so they pick up this body.
create or replace function map_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  insert into map_item_catalogs (org_id) values (p_org) on conflict (org_id) do nothing;
  if found then
    insert into map_items (org_id, builtin_key, name, group_name, w, h) values
      (p_org, 'desk.single', 'desk single', 'desk', 2, 1),
      (p_org, 'bin.trash', 'bin trash', 'bin', 1, 1),
      (p_org, 'cabinet.filing', 'cabinet filing', 'cabinet', 1, 1),
      (p_org, 'chart.flip', 'chart flip', 'chart', 1, 1),
      (p_org, 'elevator', 'elevator', 'circulation', 2, 2),
      (p_org, 'stairs', 'stairs', 'circulation', 2, 2),
      (p_org, 'clock.wall', 'clock wall', 'clock', 1, 1),
      (p_org, 'cooler.water', 'cooler water', 'cooler', 1, 1),
      (p_org, 'counter.coffee', 'counter coffee', 'counter', 1, 1),
      (p_org, 'decor.tet.banhchung', 'decor tet banhchung', 'decor', 1, 1),
      (p_org, 'decor.tet.caudoi', 'decor tet caudoi', 'decor', 1, 1),
      (p_org, 'decor.tet.dao', 'decor tet dao', 'decor', 2, 2),
      (p_org, 'decor.tet.goat', 'decor tet goat', 'decor', 1, 1),
      (p_org, 'decor.tet.lantern', 'decor tet lantern', 'decor', 1, 1),
      (p_org, 'decor.tet.mai', 'decor tet mai', 'decor', 2, 2),
      (p_org, 'decor.tet.mam', 'decor tet mam', 'decor', 1, 1),
      (p_org, 'decor.tet.phao', 'decor tet phao', 'decor', 1, 1),
      (p_org, 'decor.tet.quat', 'decor tet quat', 'decor', 1, 1),
      (p_org, 'decor.xmas.santa', 'decor xmas santa', 'decor', 1, 1),
      (p_org, 'decor.xmas.snowman', 'decor xmas snowman', 'decor', 1, 1),
      (p_org, 'decor.xmas.snowqueen', 'decor xmas snowqueen', 'decor', 1, 1),
      (p_org, 'decor.xmas.tree', 'decor xmas tree', 'decor', 2, 2),
      (p_org, 'door', 'door', 'door', 1, 2),
      (p_org, 'arena.pet', 'arena pet', 'games', 3, 2),
      (p_org, 'kiosk.lottery', 'kiosk lottery', 'games', 2, 1),
      (p_org, 'table.xidach', 'table xidach', 'games', 3, 2),
      (p_org, 'label.sign', 'label sign', 'label', 1, 1),
      (p_org, 'lamp.desk', 'lamp desk', 'lamp', 1, 1),
      (p_org, 'lamp.floor', 'lamp floor', 'lamp', 1, 1),
      (p_org, 'marker.blocked', 'marker blocked', 'marker', 1, 1),
      (p_org, 'jukebox', 'jukebox', 'music', 1, 1),
      (p_org, 'partition.glass', 'partition glass', 'partition', 1, 1),
      (p_org, 'picture.wall', 'picture wall', 'picture', 1, 1),
      (p_org, 'plant.cactus', 'plant cactus', 'plant', 1, 1),
      (p_org, 'plant.large', 'plant large', 'plant', 1, 1),
      (p_org, 'plant.small', 'plant small', 'plant', 1, 1),
      (p_org, 'plant.tall', 'plant tall', 'plant', 1, 1),
      (p_org, 'prop.keyboard', 'prop keyboard', 'prop', 1, 1),
      (p_org, 'prop.mouse', 'prop mouse', 'prop', 1, 1),
      (p_org, 'prop.mug', 'prop mug', 'prop', 1, 1),
      (p_org, 'prop.papers', 'prop papers', 'prop', 1, 1),
      (p_org, 'rack.server', 'rack server', 'rack', 1, 1),
      (p_org, 'rug', 'rug', 'rug', 2, 1),
      (p_org, 'screen.projector', 'screen projector', 'screen', 2, 1),
      (p_org, 'chair.public', 'chair public', 'seating', 1, 1),
      (p_org, 'shelf.books', 'shelf books', 'shelf', 2, 1),
      (p_org, 'sofa', 'sofa', 'sofa', 2, 1),
      (p_org, 'table.coffee', 'table coffee', 'table', 2, 1),
      (p_org, 'table.meeting', 'table meeting', 'table', 3, 2),
      (p_org, 'wall.base', 'wall base', 'wall', 1, 1),
      (p_org, 'wall.corner.ne', 'wall corner ne', 'wall', 1, 1),
      (p_org, 'wall.corner.ne.face', 'wall corner ne face', 'wall', 1, 1),
      (p_org, 'wall.corner.nw', 'wall corner nw', 'wall', 1, 1),
      (p_org, 'wall.corner.nw.face', 'wall corner nw face', 'wall', 1, 1),
      (p_org, 'wall.corner.se', 'wall corner se', 'wall', 1, 1),
      (p_org, 'wall.corner.sw', 'wall corner sw', 'wall', 1, 1),
      (p_org, 'wall.face', 'wall face', 'wall', 1, 1),
      (p_org, 'wall.face.shade', 'wall face shade', 'wall', 1, 1),
      (p_org, 'wall.front', 'wall front', 'wall', 1, 1),
      (p_org, 'wall.front.end.e', 'wall front end e', 'wall', 1, 1),
      (p_org, 'wall.front.end.w', 'wall front end w', 'wall', 1, 1),
      (p_org, 'wall.inner.h.end.w', 'wall inner h end w', 'wall', 1, 1),
      (p_org, 'wall.inner.h.end.w.face', 'wall inner h end w face', 'wall', 1, 1),
      (p_org, 'wall.inner.v', 'wall inner v', 'wall', 1, 1),
      (p_org, 'wall.inner.v.end', 'wall inner v end', 'wall', 1, 1),
      (p_org, 'wall.side.e', 'wall side e', 'wall', 1, 1),
      (p_org, 'wall.side.w', 'wall side w', 'wall', 1, 1),
      (p_org, 'wall.side.w.end', 'wall side w end', 'wall', 1, 1),
      (p_org, 'wall.side.w.start', 'wall side w start', 'wall', 1, 1),
      (p_org, 'wall.t.e', 'wall t e', 'wall', 1, 1),
      (p_org, 'wall.t.s', 'wall t s', 'wall', 1, 1),
      (p_org, 'wall.t.s.face', 'wall t s face', 'wall', 1, 1),
      (p_org, 'wall.top', 'wall top', 'wall', 1, 1),
      (p_org, 'whiteboard', 'whiteboard', 'whiteboard', 2, 1),
      (p_org, 'window.double', 'window double', 'window', 2, 1),
      (p_org, 'window.single', 'window single', 'window', 1, 1),
      (p_org, 'window.single.top', 'window single top', 'window', 1, 1),
      (p_org, 'floor.carpet', 'floor carpet', 'floor', 1, 1),
      (p_org, 'floor.carpet.alt', 'floor carpet alt', 'floor', 1, 1),
      (p_org, 'floor.grey', 'floor grey', 'floor', 1, 1),
      (p_org, 'floor.lavender', 'floor lavender', 'floor', 1, 1),
      (p_org, 'floor.mint', 'floor mint', 'floor', 1, 1),
      (p_org, 'floor.newyear.confetti', 'floor newyear confetti', 'floor', 1, 1),
      (p_org, 'floor.newyear.frost2027', 'floor newyear frost2027', 'floor', 1, 1),
      (p_org, 'floor.newyear.gold2027', 'floor newyear gold2027', 'floor', 1, 1),
      (p_org, 'floor.newyear.night', 'floor newyear night', 'floor', 1, 1),
      (p_org, 'floor.peach', 'floor peach', 'floor', 1, 1),
      (p_org, 'floor.sand', 'floor sand', 'floor', 1, 1),
      (p_org, 'floor.sky', 'floor sky', 'floor', 1, 1),
      (p_org, 'floor.tet.blossom', 'floor tet blossom', 'floor', 1, 1),
      (p_org, 'floor.tet.red', 'floor tet red', 'floor', 1, 1),
      (p_org, 'floor.winter.frost', 'floor winter frost', 'floor', 1, 1),
      (p_org, 'floor.wood', 'floor wood', 'floor', 1, 1),
      (p_org, 'floor.xmas.candycane', 'floor xmas candycane', 'floor', 1, 1),
      (p_org, 'floor.xmas.gingerbread', 'floor xmas gingerbread', 'floor', 1, 1),
      (p_org, 'floor.xmas.gingerbread.house', 'floor xmas gingerbread house', 'floor', 1, 1),
      (p_org, 'floor.xmas.holly', 'floor xmas holly', 'floor', 1, 1),
      (p_org, 'floor.xmas.holly.sparse', 'floor xmas holly sparse', 'floor', 1, 1),
      (p_org, 'floor.xmas.pine', 'floor xmas pine', 'floor', 1, 1),
      (p_org, 'floor.xmas.plaid', 'floor xmas plaid', 'floor', 1, 1),
      (p_org, 'floor.xmas.snow', 'floor xmas snow', 'floor', 1, 1),
      (p_org, 'chair.office', 'chair office', 'chair', 1, 1)
    on conflict do nothing;
  end if;
end $$;

-- 6. Orgs seeded before this migration get the row once (re-running adds none). A row already named like the new
--    default name (case- and whitespace-insensitive) gets "<name> (built-in)". The conflict target is the primary
--    key only, so a second name clash raises 23505 and aborts the migration (no silent skip).
insert into map_items (org_id, builtin_key, name, group_name, w, h)
select c.org_id, v.builtin_key,
       case when exists (select 1 from map_items m
                         where m.org_id = c.org_id and device_type_key(m.name) = device_type_key(v.name))
            then v.name || ' (built-in)' else v.name end,
       v.group_name, v.w, v.h
  from map_item_catalogs c
 cross join (values
        ('table.xidach', 'table xidach', 'games', 3, 2)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;

-- 7. Ledger, last. Sources: the 22 of SIM-269 plus xidach_hold (-) and xidach_return (+), both with ref = round id for
--    the banker and hand id for a player, so points_ledger_org_member_source_ref_key allows one of each per member and
--    reference. Neither is ever earned or reversed (PTS-03).
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize',
  'gift_sent', 'gift_received', 'battle_stake', 'battle_payout', 'battle_refund', 'event_hold', 'event_return',
  'xidach_hold', 'xidach_return'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold', 'xidach_hold')
   and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold', 'xidach_hold')
      and amount > 0));

-- Same body as 20261223150000_points_event_hold.sql; only the refused source list gains the two xì dách sources.
create or replace function points_ledger_before_insert() returns trigger language plpgsql as $$
declare r points_ledger%rowtype;
begin
  if new.source = 'reversal' and new.reverses is not null then
    select * into r from points_ledger where org_id = new.org_id and id = new.reverses;
    if not found then
      raise exception 'reversed row not found' using errcode = '23503', constraint = 'points_ledger_reverses_fkey';
    end if;
    if r.member_id <> new.member_id
       or r.source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'music_refund',
                       'lottery_ticket', 'lottery_prize', 'gift_sent',
                       'battle_stake', 'battle_payout', 'battle_refund',
                       'event_hold', 'event_return',
                       'xidach_hold', 'xidach_return')
       or new.amount <> -r.amount then
      raise exception 'a reversal reverses one whole earned row of the same member'
        using errcode = '23514', constraint = 'points_ledger_reversal_rule';
    end if;
    new.earn_month := r.earn_month;
  else   -- a reversal without `reverses` falls through; points_ledger_reversal_check refuses it
    new.earn_month := date_trunc('month', new.created_at at time zone 'Asia/Ho_Chi_Minh')::date;
  end if;
  return new;
end $$;
