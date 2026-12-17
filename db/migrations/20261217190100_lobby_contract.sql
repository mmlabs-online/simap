-- SIM-230 (2/2): lobby contract of SIM-226 (PRE-16, D216, OQ-290, R2). Runs only after an image with SIM-228 is live
-- (the previous image is 0.5.4 or later): it writes room_id on every presence insert, reopen and room move.
-- 1. Refuses to run (55000) while a presence row has a null room_id; the transaction rolls back.
-- 2. Validates presence_room_not_null_check (SHARE UPDATE EXCLUSIVE), then SET NOT NULL skips its own scan.
-- 3. Drops the temporary check, presence_seat_room_check, the trigger presence_fill_room_trg and the function
--    presence_fill_room() (no CASCADE). Both FKs and both indexes stay; seat_id stays nullable.
-- moveSeat moves only within one room (decideMove refuses another room), so presence_seat_room_fkey holds without the
-- trigger. Rollback note: never roll the app back below 0.5.4 after this (older images omit room_id and fail with
-- 23502). Forward-only: the undo is a new migration that recreates the function and trigger (see the lobby expand
-- file) and drops the not null.
set local lock_timeout = '5s';

do $$ begin
  if exists (select 1 from presence where room_id is null) then
    raise exception 'SIM-230: presence rows with null room_id' using errcode = '55000';
  end if;
end $$;

alter table presence validate constraint presence_room_not_null_check;
alter table presence alter column room_id set not null;
alter table presence drop constraint presence_room_not_null_check;
alter table presence drop constraint presence_seat_room_check;
drop trigger presence_fill_room_trg on presence;
drop function presence_fill_room();
