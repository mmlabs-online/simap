-- SIM-226: lobby expand migration (spec §4 Room and Presence rows, PRE-16, D216, OQ-290). Expand-only (R2).
-- 1. rooms.lobby (default false): a lobby has no seats; nothing reads the column yet (SIM-227/228).
-- 2. presence.room_id: backfilled from each row's seat's room; room FK (org, room) on delete cascade.
-- 3. seats unique (org_id, id, room_id) is the target of the composite FK presence (org_id, seat_id, room_id), which
--    replaces presence_seat_fkey (cascade kept), so a seat and its room can never disagree. MATCH SIMPLE lets a row
--    with a null seat_id or room_id skip that FK, so presence_seat_room_check refuses a seat with a null room_id.
-- 4. presence.seat_id becomes nullable (a lobby check-in has no seat).
-- 5. Index presence (org_id, room_id, work_date); presence_org_seat_date_idx stays (the previous image uses it).
--
-- Trigger contract (OQ-290; the first trigger in the repo): presence_fill_room_trg runs before insert or update of
-- seat_id and only FILLS room_id from the seat's room, in the row's org. It never overwrites: an explicit room_id on
-- insert, or an explicit room change together with a seat change on update, is left as given, so a mismatch reaches the
-- composite FK (23503). An unknown or other-org seat leaves room_id null and presence_seat_room_check refuses it
-- (23514). With no seat it does nothing. SIM-230 (contract) drops the trigger and function, makes room_id not null and
-- drops presence_seat_room_check.
--
-- Previous image: its inserts, reopens and moves never give room_id, so the trigger fills it; it never writes a
-- seatless row, never reads rooms.lobby or presence.room_id, and nothing updates seats.room_id. Forward-only.
set local lock_timeout = '5s';

alter table rooms add column lobby boolean not null default false;

alter table seats add constraint seats_org_id_room_key unique (org_id, id, room_id);

alter table presence add column room_id uuid null;

create function presence_fill_room() returns trigger language plpgsql as $$
begin
  if new.seat_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.room_id is null then
      select s.room_id into new.room_id from seats s where s.org_id = new.org_id and s.id = new.seat_id;
    end if;
  elsif new.seat_id is distinct from old.seat_id and new.room_id is not distinct from old.room_id then
    select s.room_id into new.room_id from seats s where s.org_id = new.org_id and s.id = new.seat_id;
  end if;
  return new;
end $$;

create trigger presence_fill_room_trg before insert or update of seat_id on presence
  for each row execute function presence_fill_room();

update presence p set room_id = s.room_id
  from seats s
  where s.org_id = p.org_id and s.id = p.seat_id and p.room_id is null;

alter table presence add constraint presence_room_fkey
  foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade;

alter table presence drop constraint presence_seat_fkey;
alter table presence add constraint presence_seat_room_fkey
  foreign key (org_id, seat_id, room_id) references seats (org_id, id, room_id) on delete cascade;

alter table presence add constraint presence_seat_room_check check (seat_id is null or room_id is not null);

alter table presence alter column seat_id drop not null;

create index presence_org_room_date_idx on presence (org_id, room_id, work_date);
