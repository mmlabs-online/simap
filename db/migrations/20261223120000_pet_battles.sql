-- SIM-260 (GAM-08, GAM-12, LAY-07): the pet battle schema: settings, matches, rounds and the fighter slots, the ledger
-- sources `battle_stake` (-), `battle_payout` (+) and `battle_refund` (+), and the `arena.pet` catalog item (3 x 2).
-- Expand-only (R2): new tables and a new trigger, one inserted catalog row per seeded org, two wider ledger checks and
-- two replaced function bodies (same signatures). No existing row is updated or deleted.
-- Previous image: ignores the new tables and the unknown catalog row (libraryItem returns null) and never writes the new
-- sources. An arena placed by this image is dropped on read by an older one and deleted at its next save of that room
-- (as the SiLoteri kiosk). Rolling back after battle rows exist makes an older image count payouts as earned, so this
-- must be in production one release before the battle service (SIM-264). Later widenings keep the three sources.
-- Pre-check before deploy (production): no org may have two rows that clash with the new default name, because a second
-- clash in one org raises 23505 and aborts the migration (a single clash gets the "(built-in)" suffix):
--   select org_id, count(*) from map_items
--    where device_type_key(name) in ('arena pet', 'arena pet (built-in)')
--    group by org_id having count(*) > 1;
-- Rollback: forward-only (R2). A later migration drops the trigger, function and four tables, restores the then-current
-- seed body without `arena.pet` and deletes the `arena.pet` rows (placed fixtures first: layout_fixtures references
-- map_items on delete restrict). The ledger checks stay wide while battle rows exist.
-- The ledger checks are widened last (ACCESS EXCLUSIVE and a scan, held to commit).

set local lock_timeout = '5s';

-- 1. Settings: no row = pet battles off (GAM-08).
create table pet_battle_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  max_stake integer not null default 20,
  daily_stake_cap integer not null default 50,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint pet_battle_settings_pkey primary key (org_id),
  constraint pet_battle_settings_stake_check check (max_stake between 1 and 1000),
  constraint pet_battle_settings_cap_check check (daily_stake_cap between 1 and 10000 and daily_stake_cap >= max_stake)
);

-- 2. One row per challenge and the match it becomes. `id` is the ledger `ref`. `room_id` is a plain value with no FK, so
--    a deleted room keeps the record.
create table pet_battles (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  challenger_id uuid not null,
  opponent_id uuid null,
  challenger_pet_id uuid not null,
  opponent_pet_id uuid null,
  stake integer not null,
  open_request_id uuid not null,
  accept_request_id uuid null,
  status text not null default 'open',
  outcome text null,
  winner_id uuid null,
  opened_at timestamptz not null default now(),
  started_at timestamptz null,
  ended_at timestamptz null,
  constraint pet_battles_pkey primary key (org_id, id),
  constraint pet_battles_challenger_fkey foreign key (org_id, challenger_id) references members (org_id, id),
  constraint pet_battles_opponent_fkey foreign key (org_id, opponent_id) references members (org_id, id),
  constraint pet_battles_challenger_pet_fkey foreign key (org_id, challenger_pet_id)
    references wardrobe_items (org_id, id),
  constraint pet_battles_opponent_pet_fkey foreign key (org_id, opponent_pet_id)
    references wardrobe_items (org_id, id),
  constraint pet_battles_open_request_key unique (org_id, challenger_id, open_request_id),
  constraint pet_battles_accept_request_key unique (org_id, opponent_id, accept_request_id),
  constraint pet_battles_not_self_check check (challenger_id <> opponent_id),
  constraint pet_battles_stake_check check (stake between 1 and 1000),
  constraint pet_battles_status_check check (status in ('open', 'cancelled', 'expired', 'running', 'finished')),
  constraint pet_battles_state_check check (
    (status in ('open', 'cancelled', 'expired')
      and opponent_id is null and opponent_pet_id is null and accept_request_id is null and started_at is null)
    or (status in ('running', 'finished')
      and opponent_id is not null and opponent_pet_id is not null and accept_request_id is not null
      and started_at is not null)),
  constraint pet_battles_ended_check check ((status in ('open', 'running')) = (ended_at is null)),
  constraint pet_battles_outcome_check check (
    case when status = 'finished'
      then outcome is not null and outcome in ('win', 'forfeit', 'draw', 'void')
           and (winner_id is not null) = (outcome in ('win', 'forfeit'))
      else outcome is null and winner_id is null end),
  constraint pet_battles_winner_check check (winner_id is null or winner_id = challenger_id or winner_id = opponent_id)
);

-- At most one open or running match per room.
create unique index pet_battles_org_room_live_key on pet_battles (org_id, room_id)
  where status in ('open', 'running');
-- The daily stake cap reads one member's started matches.
create index pet_battles_org_challenger_started_idx on pet_battles (org_id, challenger_id, started_at)
  where started_at is not null;
create index pet_battles_org_opponent_started_idx on pet_battles (org_id, opponent_id, started_at)
  where started_at is not null;

-- 3. Rounds. The moves of an unresolved round are secret (GAM-12): never `select *` into an answer, never log them.
--    Damage is the damage taken. HP and misses are derived from these rows.
create table pet_battle_rounds (
  org_id uuid not null,
  match_id uuid not null,
  round_no smallint not null,
  deadline_at timestamptz not null,
  challenger_move text null,
  opponent_move text null,
  challenger_damage smallint null,
  opponent_damage smallint null,
  resolved_at timestamptz null,
  constraint pet_battle_rounds_pkey primary key (org_id, match_id, round_no),
  constraint pet_battle_rounds_match_fkey foreign key (org_id, match_id) references pet_battles (org_id, id),
  constraint pet_battle_rounds_no_check check (round_no between 1 and 10),
  constraint pet_battle_rounds_challenger_move_check check (challenger_move in ('attack', 'guard', 'special')),
  constraint pet_battle_rounds_opponent_move_check check (opponent_move in ('attack', 'guard', 'special')),
  constraint pet_battle_rounds_damage_check check (
    challenger_damage between 0 and 2 and opponent_damage between 0 and 2),
  constraint pet_battle_rounds_resolved_check check (
    (resolved_at is null) = (challenger_damage is null) and (resolved_at is null) = (opponent_damage is null))
);

-- 4. Who is in a live match. The primary key holds a member to one open or running match in either role (two partial
--    indexes on pet_battles would miss "challenger in one, opponent in another"). Filled only by the trigger.
create table pet_battle_fighters (
  org_id uuid not null,
  member_id uuid not null,
  match_id uuid not null,
  constraint pet_battle_fighters_pkey primary key (org_id, member_id),
  constraint pet_battle_fighters_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint pet_battle_fighters_match_fkey foreign key (org_id, match_id) references pet_battles (org_id, id)
);
create index pet_battle_fighters_match_idx on pet_battle_fighters (org_id, match_id);

-- No `on conflict do nothing`: the 23505 is the guarantee.
create function pet_battles_sync_fighters() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status not in ('open', 'running')
       or new.org_id <> old.org_id or new.id <> old.id or new.challenger_id <> old.challenger_id
       or (old.opponent_id is not null and new.opponent_id is distinct from old.opponent_id) then
      raise exception 'pet_battles: ended rows and fighters never change'
        using errcode = '55000', constraint = 'pet_battles_fighters_fixed';
    end if;
  end if;
  if new.status not in ('open', 'running') then
    delete from pet_battle_fighters where org_id = new.org_id and match_id = new.id;
  elsif tg_op = 'INSERT' then
    insert into pet_battle_fighters (org_id, member_id, match_id)
    select new.org_id, m, new.id from unnest(array[new.challenger_id, new.opponent_id]) m where m is not null;
  elsif old.opponent_id is null and new.opponent_id is not null then
    insert into pet_battle_fighters (org_id, member_id, match_id) values (new.org_id, new.opponent_id, new.id);
  end if;
  return null;
end $$;
create trigger pet_battles_sync_fighters_trg after insert or update on pet_battles
  for each row execute function pet_battles_sync_fighters();

-- 5. New orgs: the seed function now lists all 96 library rows, in LIBRARY_ITEMS order (the SIM-255 body plus
--    `arena.pet`). The members insert trigger and the layout save call it by name, so they pick up this body.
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
      (p_org, 'decor.tet.dao', 'decor tet dao', 'decor', 2, 2),
      (p_org, 'decor.tet.goat', 'decor tet goat', 'decor', 1, 1),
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
        ('arena.pet', 'arena pet', 'games', 3, 2)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;

-- 7. Ledger, last. Sources: the 17 of SIM-258 plus battle_stake (-), battle_payout (+) and battle_refund (+), all with
--    ref = match id, so points_ledger_org_member_source_ref_key allows one of each per member and match. None of the
--    three is ever reversed (PTS-03).
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize',
  'gift_sent', 'gift_received', 'battle_stake', 'battle_payout', 'battle_refund'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake')
   and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake')
      and amount > 0));

-- Same body as 20261221100000_cookie_gifts.sql; only the refused source list gains the three battle sources.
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
                       'battle_stake', 'battle_payout', 'battle_refund')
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
