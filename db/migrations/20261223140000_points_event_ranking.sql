-- SIM-268 (PTS-02, PTS-08, D241): points_settings.event_ranking_on, the per-org Admin switch of the event cookie boards.
-- Expand-only (R2): one new column with a constant default (no table rewrite, no backfill, no check, no index). The
-- previous image never reads it, and its insert and update name only their own columns, so a stored value survives.
-- Rollback: rolling the app back needs nothing (it shows the normal boards). Forward-only (R2): a later migration may
-- drop the column.
set local lock_timeout = '5s';

alter table points_settings add column event_ranking_on boolean not null default false;
