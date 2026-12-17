-- SIM-230 (1/2): lobby contract, step one (R2). Adds the NOT VALID check presence_room_not_null_check (room_id is not
-- null). Adding it does not scan the table, so no scan runs under ACCESS EXCLUSIVE. The next file validates it, sets
-- the column not null and drops it again (it is a separate file so each file is one short transaction).
set local lock_timeout = '5s';

alter table presence add constraint presence_room_not_null_check check (room_id is not null) not valid;
