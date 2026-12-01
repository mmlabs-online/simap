-- SIM-087 (ROO-03, D96): an Admin can disable a room. Expand-only. The migrator runs the file in one transaction.
set local lock_timeout = '5s';

alter table rooms add column disabled_at timestamptz null, add column disabled_by text null;
alter table rooms add constraint rooms_disabled_pair_check check ((disabled_at is null) = (disabled_by is null));

-- A disabled room never has an occupant or a placed device (ROO-03, D96). Immediate triggers: they raise at the
-- offending statement, so the services map the error to 422 room_disabled. Matched by constraint name only.
create function seats_occupant_room_enabled_check() returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from rooms r where r.org_id = new.org_id and r.id = new.room_id and r.disabled_at is not null
  ) then
    raise exception 'a disabled room cannot have an occupant'
      using errcode = '23514', constraint = 'seats_occupant_room_enabled';
  end if;
  return null;
end
$$;

create constraint trigger seats_occupant_room_enabled_trg
  after insert or update of occupant_id, room_id on seats
  for each row when (new.occupant_id is not null)
  execute function seats_occupant_room_enabled_check();

create function devices_seat_room_enabled_check() returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from seats s join rooms r on r.org_id = s.org_id and r.id = s.room_id
    where s.org_id = new.org_id and s.id = new.seat_id and r.disabled_at is not null
  ) then
    raise exception 'a disabled room cannot have a placed device'
      using errcode = '23514', constraint = 'devices_seat_room_enabled';
  end if;
  return null;
end
$$;

create constraint trigger devices_seat_room_enabled_trg
  after insert or update of seat_id on devices
  for each row when (new.seat_id is not null)
  execute function devices_seat_room_enabled_check();

-- The other direction: a room can be marked disabled only when it is empty.
create function rooms_disabled_empty_check() returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from seats s where s.org_id = new.org_id and s.room_id = new.id and s.occupant_id is not null
  ) or exists (
    select 1 from devices d join seats s on s.org_id = d.org_id and s.id = d.seat_id
    where d.org_id = new.org_id and s.room_id = new.id
  ) then
    raise exception 'a room with occupants or placed devices cannot be disabled'
      using errcode = '23514', constraint = 'rooms_disabled_empty';
  end if;
  return null;
end
$$;

create constraint trigger rooms_disabled_empty_trg
  after update of disabled_at on rooms
  for each row when (new.disabled_at is not null and old.disabled_at is null)
  execute function rooms_disabled_empty_check();
