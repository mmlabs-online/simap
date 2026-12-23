-- SIM-271 (SHL-08, D243): org_settings.maintenance_enabled, the per-org Admin switch of maintenance mode.
-- Expand-only (R2): one new column with a constant default (no table rewrite, no backfill, no check, no index). The
-- previous image never names it: its insert takes the default and its update leaves a stored value alone.
-- Rollback: rolling the app back opens an org that is in maintenance to all its members again. Forward-only (R2): a
-- later migration may drop the column. The member gate reads org_settings on every request, so a later DDL on this
-- table blocks every request while it holds its lock.
set local lock_timeout = '5s';

alter table org_settings add column maintenance_enabled boolean not null default false;
