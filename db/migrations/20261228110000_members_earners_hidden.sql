-- SIM-278 (PTS-05, PTS-08, D253): members.earners_hidden, an Admin's mark that leaves the member out of Top Hoa Hậu.
-- Expand-only (R2): one new column with a constant default (no table rewrite, no backfill, no check, no index). The
-- previous image never reads it, and its inserts and updates name only their own columns, so a stored value survives.
-- Rollback: rolling the app back needs nothing (marked members are listed again). Forward-only (R2): a later migration
-- may drop the column.
set local lock_timeout = '5s';

alter table members add column earners_hidden boolean not null default false;
