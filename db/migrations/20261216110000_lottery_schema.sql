-- SIM-214 (GAM-01..GAM-07, LAY-07, NTF-01; D210; OQ-257, OQ-261, OQ-262, OQ-267, OQ-268, OQ-270..OQ-273, OQ-277):
-- SiLoteri schema.
-- Expand-only (R2): three new tables (lottery_settings, lottery_draws, lottery_tickets), a widened notification kind
-- check, a redefined map_items_seed plus one backfilled catalog row, a partial unique index on layout_fixtures, widened
-- ledger source/sign checks and a redefined points_ledger_before_insert().
-- Previous image: never reads the three tables, never writes lottery_ticket, lottery_prize or lottery_result, ignores
-- the unknown `kiosk.lottery` catalog row (libraryItem returns null) and can never place it. A kiosk placed by a later
-- image is dropped on read by an older image and deleted by its next save of that room (delete-and-reinsert): the Admin
-- re-places it after a roll-forward.
-- Pre-checks for Ming: take the pre-release DB backup; run the kiosk name-clash query (expected: no rows):
--   select org_id, name from map_items where device_type_key(name) in ('kiosk lottery', 'kiosk lottery (built-in)');
-- A row means that org's backfilled item gets ' (built-in)'; two rows in one org abort the deploy by design.
-- No ticket cap column (OQ-257): the fixed 500 tickets per member per draw is enforced by the buy engine (SIM-217)
-- under the `simap.lottery:<org>` lock; the DB enforces only one ticket per (member, number) per draw.
-- Secrets: lottery_draws.number and salt are stored from opening; never `select *` from lottery_draws, never log
-- either column (GAM-07, R3).
-- Later-widening rule: any later points_ledger_source_check / points_ledger_sign_check widening keeps `checkin`, the
-- four music sources and the two lottery sources; any later notifications_kind_check widening keeps `kudos_received`
-- and `lottery_result`.
-- Guards: lottery_draws is append-only apart from carry_in/seed_added on an open draw and open -> settled
-- (lottery_draws_append_only); a ticket insert must match its own lottery_ticket debit (lottery_tickets_ledger_match).
-- Rollback: forward-only (R2). If withdrawn, a later migration drops the guard triggers/functions, lottery_tickets,
-- lottery_draws, lottery_settings, the partial index, restores the SIM-178 seed body and deletes the kiosk.lottery rows
-- (placed fixtures first: on delete restrict); it narrows the kind check only after deleting lottery_result rows, and
-- the ledger checks must stay wide while lottery rows exist (append-only). Rolling the app back past SIM-215/SIM-217
-- after lottery rows exist makes the older image count them as earned (its NOT_EARNED_SOURCES lacks them); rolling
-- back this release alone is clean.

set local lock_timeout = '5s';

-- 1. Settings: one row per org; no row = off. Orgs live in Identity, so no FK on org_id. updated_by is the actor sub
--    (the D86 super-admin grant has no member row). carried_jackpot is the source of truth for the carry.
create table lottery_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  draw_interval_hours integer not null default 4,
  ticket_price integer not null default 10,
  starting_jackpot integer not null default 1000,
  show_winner_names boolean not null default true,
  carried_jackpot integer not null default 0,
  updated_by uuid null,
  updated_at timestamptz not null default now(),
  constraint lottery_settings_pkey primary key (org_id),
  constraint lottery_settings_interval_check check (draw_interval_hours in (1, 2, 3, 4, 6, 8, 12, 24)),
  constraint lottery_settings_price_check check (ticket_price between 1 and 1000),
  constraint lottery_settings_jackpot_check check (starting_jackpot between 0 and 100000),
  constraint lottery_settings_carried_check check (carried_jackpot between 0 and 99999999)
);

-- 2. Draws. Up to two unsettled draws may coexist (the closing one and the one selling), so there is no
--    one-open-draw index; uniqueness is (org, draw no.) and (org, draw at).
create table lottery_draws (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  draw_no integer not null,
  opened_at timestamptz not null,
  sales_close_at timestamptz not null,
  draw_at timestamptz not null,
  ticket_price integer not null,
  seed_added integer not null default 0,
  carry_in integer not null default 0,
  commitment bytea not null,
  number smallint not null,
  salt bytea not null,
  status text not null default 'open',
  jackpot integer null,
  winning_ticket_count integer null,
  prize_per_ticket integer null,
  remainder_out integer null,
  settled_at timestamptz null,
  constraint lottery_draws_pkey primary key (org_id, id),
  constraint lottery_draws_org_draw_no_key unique (org_id, draw_no),
  constraint lottery_draws_org_draw_at_key unique (org_id, draw_at),
  constraint lottery_draws_draw_no_check check (draw_no >= 1),
  constraint lottery_draws_times_check check (opened_at <= sales_close_at and sales_close_at <= draw_at),
  constraint lottery_draws_price_check check (ticket_price between 1 and 1000),
  constraint lottery_draws_seed_check check (seed_added between 0 and 100000),
  constraint lottery_draws_carry_check check (carry_in between 0 and 99999999 and carry_in + seed_added <= 99999999),
  constraint lottery_draws_number_check check (number between 0 and 999),
  constraint lottery_draws_commitment_check check (octet_length(commitment) = 32),
  constraint lottery_draws_salt_check check (octet_length(salt) between 16 and 64),
  constraint lottery_draws_status_check check (status in ('open', 'settled')),
  constraint lottery_draws_result_check check (
    (status = 'open'
      and jackpot is null and winning_ticket_count is null and prize_per_ticket is null
      and remainder_out is null and settled_at is null)
    or (status = 'settled'
      and jackpot is not null and jackpot between 0 and 99999999
      and winning_ticket_count is not null and winning_ticket_count >= 0
      and prize_per_ticket is not null and prize_per_ticket >= 0
      and remainder_out is not null and remainder_out between 0 and 99999999
      and settled_at is not null
      and prize_per_ticket::bigint * winning_ticket_count + remainder_out <= jackpot))
);
create index lottery_draws_org_open_idx on lottery_draws (org_id, draw_at) where status = 'open';

-- 3. Tickets. id is the ledger row's `ref`; request_id is the D168 replay key.
create table lottery_tickets (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  draw_id uuid not null,
  member_id uuid not null,
  number smallint not null,
  price_paid integer not null,
  request_id uuid not null,
  ledger_id uuid not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  constraint lottery_tickets_pkey primary key (org_id, id),
  constraint lottery_tickets_draw_fkey foreign key (org_id, draw_id) references lottery_draws (org_id, id),
  constraint lottery_tickets_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint lottery_tickets_ledger_fkey foreign key (org_id, ledger_id) references points_ledger (org_id, id),
  constraint lottery_tickets_org_draw_member_number_key unique (org_id, draw_id, member_id, number),
  constraint lottery_tickets_org_member_request_number_key unique (org_id, member_id, request_id, number),
  constraint lottery_tickets_org_ledger_key unique (org_id, ledger_id),
  constraint lottery_tickets_number_check check (number between 0 and 999),
  constraint lottery_tickets_price_check check (price_paid between 1 and 1000),
  constraint lottery_tickets_status_check check (status in ('active', 'won', 'lost'))
);
create index lottery_tickets_org_draw_number_idx on lottery_tickets (org_id, draw_id, number);
create index lottery_tickets_org_member_created_idx on lottery_tickets (org_id, member_id, created_at desc);

-- 4. Guard: tickets are never deleted or truncated; the only update is status active -> won | lost. Nested `if` on
--    purpose (PL/pgSQL does not promise short-circuit; `old` is unset for TRUNCATE). A future org purge must drop or
--    disable it in its own migration.
create function lottery_tickets_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'active' and new.status in ('won', 'lost')
       and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
      return new;
    end if;
  end if;
  raise exception 'lottery_tickets: only status active -> won or lost may change'
    using errcode = '55000', constraint = 'lottery_tickets_append_only';
end $$;
create trigger lottery_tickets_guard_trg before update or delete on lottery_tickets
  for each row execute function lottery_tickets_guard();
create trigger lottery_tickets_no_truncate_trg before truncate on lottery_tickets
  for each statement execute function lottery_tickets_guard();

-- 4b. Guard on draws: the commitment, number and salt are fixed from opening. Allowed updates: (a) a draw that stays
--     open changes only carry_in and seed_added (SIM-215 refills the provisional carry of the selling draw);
--     (b) open -> settled changes only status, jackpot, winning_ticket_count, prize_per_ticket, remainder_out,
--     settled_at and, in the same statement, carry_in and seed_added (settlement fills the provisional carry).
--     Number, salt and commitment stay fixed. A settled draw never changes; no delete or truncate. Same shape as the tickets guard.
create function lottery_draws_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'open' and new.status = 'open'
       and (to_jsonb(new) - 'carry_in' - 'seed_added') = (to_jsonb(old) - 'carry_in' - 'seed_added') then
      return new;
    end if;
    if old.status = 'open' and new.status = 'settled'
       and (to_jsonb(new) - 'status' - 'jackpot' - 'winning_ticket_count' - 'prize_per_ticket' - 'remainder_out'
            - 'settled_at' - 'carry_in' - 'seed_added')
         = (to_jsonb(old) - 'status' - 'jackpot' - 'winning_ticket_count' - 'prize_per_ticket' - 'remainder_out'
            - 'settled_at' - 'carry_in' - 'seed_added') then
      return new;
    end if;
  end if;
  raise exception 'lottery_draws: only carry_in/seed_added on an open draw, or open -> settled, may change'
    using errcode = '55000', constraint = 'lottery_draws_append_only';
end $$;
create trigger lottery_draws_guard_trg before update or delete on lottery_draws
  for each row execute function lottery_draws_guard();
create trigger lottery_draws_no_truncate_trg before truncate on lottery_draws
  for each statement execute function lottery_draws_guard();

-- 4c. Each ticket is tied to its own debit: the ledger row must be this member's lottery_ticket row for exactly the
--     price paid, with ref = the ticket id. Reads points_ledger, so it is a trigger, not a check.
create function lottery_tickets_before_insert() returns trigger language plpgsql as $$
declare l points_ledger%rowtype;
begin
  select * into l from points_ledger where org_id = new.org_id and id = new.ledger_id;
  if not found
     or l.source <> 'lottery_ticket' or l.member_id <> new.member_id
     or l.amount <> -new.price_paid or l.ref <> new.id::text then
    raise exception 'lottery_tickets: ledger row does not match the ticket'
      using errcode = '23514', constraint = 'lottery_tickets_ledger_match';
  end if;
  return new;
end $$;
create trigger lottery_tickets_before_insert_trg before insert on lottery_tickets
  for each row execute function lottery_tickets_before_insert();

-- 5. Notification kind `lottery_result` (entity type `points`, unchanged); the 18 previous kinds are kept.
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention',
  'points_granted', 'points_reversed',
  'mission_claim_approved', 'mission_claim_rejected',
  'kudos_received',
  'lottery_result'));

-- 6. New orgs: the seed function lists all 85 library rows (the SIM-178 body plus `kiosk.lottery` right after `door`).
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
      (p_org, 'door', 'door', 'door', 1, 2),
      (p_org, 'kiosk.lottery', 'kiosk lottery', 'games', 1, 1),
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

-- 7. Orgs seeded before this migration get the row once (re-running adds none). A row already named like the
--    default name (case- and whitespace-insensitive) gets "<name> (built-in)"; a second clash raises 23505 and aborts.
insert into map_items (org_id, builtin_key, name, group_name, w, h)
select c.org_id, v.builtin_key,
       case when exists (select 1 from map_items m
                         where m.org_id = c.org_id and device_type_key(m.name) = device_type_key(v.name))
            then v.name || ' (built-in)' else v.name end,
       v.group_name, v.w, v.h
  from map_item_catalogs c
 cross join (values
        ('kiosk.lottery', 'kiosk lottery', 'games', 1, 1)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;

-- 8. At most one placed kiosk per org (OQ-270). Plain (not concurrent: the runner forbids it); the table is small.
create unique index layout_fixtures_org_kiosk_lottery_key on layout_fixtures (org_id) where sprite_key = 'kiosk.lottery';

-- 9. Ledger, last (ACCESS EXCLUSIVE and a scan, held to commit). Sources: the 13 of SIM-194 plus lottery_ticket (-)
--    and lottery_prize (+); neither is ever reversed (OQ-273).
alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase',
  'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize'));

alter table points_ledger drop constraint points_ledger_sign_check;
alter table points_ledger add constraint points_ledger_sign_check check (
  (source in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket') and amount < 0)
  or (source not in ('purchase', 'reversal', 'music_upload', 'music_queue', 'music_skip', 'lottery_ticket')
      and amount > 0));

-- Same body as 20261211120000_points_music_costs.sql; only the refused source list changes.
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
                       'lottery_ticket', 'lottery_prize')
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
