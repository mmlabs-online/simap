-- SIM-270 (GAM-09, GAM-11, D244): two indexes on pet_battles, for the opening limit and a room's latest result.
-- Expand-only (R2): two new indexes; no table, column, constraint or row changes. The previous image ignores them (and
-- does not enforce the limit).
-- `create index` blocks writes to pet_battles, not reads, while it builds. If the lock is not free in 5 s the file rolls
-- back whole and can be run again (the migrator runs each file in a transaction, so `concurrently` is not possible).
-- Rollback: rolling the app back needs nothing. Forward-only (R2): a later migration may drop both indexes.
set local lock_timeout = '5s';

-- The opening limit (GAM-09) reads one member's newest challenges, whatever their status.
create index pet_battles_org_challenger_opened_idx on pet_battles (org_id, challenger_id, opened_at);
-- A room with no live match reads its latest finished one (GAM-11).
create index pet_battles_org_room_finished_idx on pet_battles (org_id, room_id, ended_at)
  where status = 'finished';
