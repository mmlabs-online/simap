-- SIM-290 (GAM-18, GAM-20, GAM-22, LAY-07): the tug-of-war schema: settings and plays, the ledger sources `tug_play` (-)
-- and `tug_reward` (+), and the `machine.tug` catalog item (2 x 1).
-- Expand-only (R2): new tables, a function, two triggers and indexes, one replaced seed body and one replaced ledger
-- trigger body (same signatures), one inserted catalog row per seeded org, two wider ledger checks. No existing row is
-- updated or deleted.
-- Previous image: ignores the new tables and the unknown catalog key (libraryItem returns null) and never writes the new
-- sources. A machine placed by this image is dropped on read by an older one and deleted at its next save of that room.
-- Once tug rows exist, an older image counts rewards as earned and fees as negative earnings, so roll forward only.
-- Locks: SHARE ROW EXCLUSIVE on `members` (the new foreign key) and, last, ACCESS EXCLUSIVE with a scan on
-- `points_ledger`; all are held to commit.
-- One player per machine is not enforced here. SIM-293 does it in the start transaction: the own member row
-- `for no key update`; then pg_advisory_xact_lock(hashtextextended('simap.tug_machine:' || org || ':' || room || ':'
-- || x || ':' || y, 0)); then, in a later statement, busy when a play on that org, room and tile has
-- status = 'running' and match_ends_at > now(); then close the own overdue play, insert the play and write the fee.
-- Pre-check before deploy (production): no org may have two rows that clash with the new default name, because a second
-- clash in one org raises 23505 and aborts the migration (a single clash gets the "(built-in)" suffix):
--   select org_id, count(*) from map_items
--    where device_type_key(name) in ('machine tug', 'machine tug (built-in)')
--    group by org_id having count(*) > 1;
-- Rollback: forward-only (R2). A later migration drops the triggers, function and two tables, restores the then-current
-- seed body without `machine.tug` and deletes the `machine.tug` rows (placed fixtures first: layout_fixtures references
-- map_items on delete restrict). The ledger checks stay wide while tug rows exist.
-- Later seed and ledger changes keep these entries.

set local lock_timeout = '5s';

-- 1. Settings: no row = off (GAM-18). Not used for authorization.
create table tug_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint tug_settings_pkey primary key (org_id)
);

-- 2. Plays, one row per paid play. `id` is the ledger ref of both sources. The machine is a room and a tile without
--    FKs: a layout save replaces fixture rows, and a removed machine or room keeps the record.
create table tug_plays (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  tile_x integer not null,
  tile_y integer not null,
  member_id uuid not null,
  opponent smallint not null,                 -- TUG_OPPONENTS.no
  week date not null,                         -- UTC+7 Monday of started_at
  fee integer not null,                       -- amounts used, as positive numbers
  reward integer not null,                    -- the opponent's reward, paid or not
  rules_version smallint not null,
  seed bigint not null,                       -- uint32; pg returns a string
  request_id uuid not null,
  status text not null default 'running',
  reward_paid boolean not null default false,
  hold boolean null,                          -- Hold to play; never shown
  input smallint[] null,                      -- ticks: press, release, press, ...
  started_at timestamptz not null default now(),
  match_ends_at timestamptz not null,         -- the machine and the member are free from here
  result_until timestamptz not null,          -- the last moment a result is accepted
  ended_at timestamptz null,
  constraint tug_plays_pkey primary key (org_id, id),
  constraint tug_plays_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint tug_plays_request_key unique (org_id, member_id, request_id),
  constraint tug_plays_tile_check check (tile_x >= 0 and tile_y >= 0),
  constraint tug_plays_opponent_check check (opponent between 1 and 5),
  constraint tug_plays_week_check check (week = date_trunc('week', started_at at time zone 'Asia/Ho_Chi_Minh')::date),
  constraint tug_plays_amounts_check check (fee > 0 and reward > 0),
  constraint tug_plays_setup_check check (rules_version >= 1 and seed between 0 and 4294967295),
  constraint tug_plays_times_check check (match_ends_at > started_at and result_until >= match_ends_at),
  -- Also the list of allowed statuses. A late result never wins; a play is given up only after its match time.
  constraint tug_plays_state_check check (
    (status = 'running' and ended_at is null)
    or (status in ('won', 'lost') and ended_at is not null and ended_at >= started_at and ended_at <= result_until)
    or (status = 'unfinished' and ended_at is not null and ended_at >= match_ends_at)),
  constraint tug_plays_result_check check (
    case when status in ('won', 'lost') then hold is not null and input is not null
         else hold is null and input is null end),
  constraint tug_plays_paid_check check (not reward_paid or status = 'won'),
  -- 1000 = TUG_MAX_EVENTS. `is true` refuses a null entry. Order and the last tick are left to tugReplay.
  constraint tug_plays_input_check check (input is null or (
    coalesce(array_ndims(input), 1) = 1 and coalesce(array_lower(input, 1), 1) = 1
    and cardinality(input) <= 1000 and (0 <= all (input)) is true))
);
-- One running play per member.
create unique index tug_plays_org_member_live_key on tug_plays (org_id, member_id) where status = 'running';
-- One paid win per member, week and opponent (GAM-20 Reward). Also serves this week's ladder.
create unique index tug_plays_org_member_week_paid_key on tug_plays (org_id, member_id, week, opponent)
  where reward_paid;
-- Who is on a machine or in a room (with match_ends_at > now()). Not unique: the match time decides.
create index tug_plays_org_room_running_idx on tug_plays (org_id, room_id, tile_x, tile_y) where status = 'running';
-- The few-second win line on the map.
create index tug_plays_org_room_won_idx on tug_plays (org_id, room_id, ended_at) where status = 'won';

-- A play starts running and ends once; what it was started with never changes. This table creates cookies.
-- Plays are never deleted or truncated, or a paid win could be paid again. `old` and `new` are unset for TRUNCATE, so
-- that branch comes first. A future org purge must drop or disable the guard in its own migration.
create function tug_plays_guard() returns trigger language plpgsql as $$
begin
  if tg_op in ('DELETE', 'TRUNCATE') then
    raise exception 'tug_plays: plays are never deleted'
      using errcode = '55000', constraint = 'tug_plays_fixed';
  elsif tg_op = 'INSERT' then
    if new.status <> 'running' then
      raise exception 'tug_plays: a play starts running'
        using errcode = '55000', constraint = 'tug_plays_fixed';
    end if;
  elsif old.status <> 'running'
     or (new.org_id, new.id, new.room_id, new.tile_x, new.tile_y, new.member_id, new.opponent, new.week, new.fee,
         new.reward, new.rules_version, new.seed, new.request_id, new.started_at, new.match_ends_at, new.result_until)
        is distinct from
        (old.org_id, old.id, old.room_id, old.tile_x, old.tile_y, old.member_id, old.opponent, old.week, old.fee,
         old.reward, old.rules_version, old.seed, old.request_id, old.started_at, old.match_ends_at, old.result_until) then
    raise exception 'tug_plays: ended plays and the setup never change'
      using errcode = '55000', constraint = 'tug_plays_fixed';
  end if;
  return null;
end $$;
create trigger tug_plays_guard_trg after insert or update or delete on tug_plays
  for each row execute function tug_plays_guard();
create trigger tug_plays_no_truncate_trg before truncate on tug_plays
  for each statement execute function tug_plays_guard();

-- 3. New orgs: the seed function now lists all 103 library rows, in LIBRARY_ITEMS order (the SIM-280 body plus
--    `machine.tug`). The members insert trigger and the layout save call it by name, so they pick up this body.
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
      (p_org, 'machine.tug', 'machine tug', 'games', 2, 1),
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

-- 4. Orgs seeded before this migration get the row once (re-running adds none). A row already named like the new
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
        ('machine.tug', 'machine tug', 'games', 2, 1)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;

-- 5. Ledger, last. Sources: the 24 of SIM-280 plus tug_play (-) and tug_reward (+), both with ref = play id, so
--    points_ledger_org_member_source_ref_key allows one of each per play. Neither is ever earned or reversed (PTS-03).
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize',
  'gift_sent', 'gift_received', 'battle_stake', 'battle_payout', 'battle_refund', 'event_hold', 'event_return',
  'xidach_hold', 'xidach_return', 'tug_play', 'tug_reward'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold', 'xidach_hold', 'tug_play')
   and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket', 'gift_sent', 'battle_stake', 'event_hold', 'xidach_hold', 'tug_play')
      and amount > 0));

-- Same body as 20261229100000_xidach.sql; only the refused source list gains the two tug-of-war sources.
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
                       'xidach_hold', 'xidach_return',
                       'tug_play', 'tug_reward')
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
