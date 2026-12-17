-- SIM-243 (GAM-01, GAM-02; D222; OQ-322): SiLoteri draw interval in minutes and a schedule anchor.
-- Expand-only (R2): two nullable columns and one check on lottery_settings, plus a backfill. The contract step (drop
-- draw_interval_hours and lottery_settings_interval_check together) is SIM-247, after the new image is live.
-- Previous image: never names the new columns. Its inserts leave draw_interval_minutes NULL, which the new image reads
-- as "derive from hours" (coalesce(draw_interval_minutes, draw_interval_hours * 60)). schedule_anchor_at stays NULL
-- for every existing row; how the new image treats a NULL anchor is SIM-244.
-- Accepted rollout drift (OQ-322): no trigger keeps minutes in sync with hours, so an old image that changes the
-- interval on a backfilled row leaves minutes stale until an Admin saves again in the new UI. It lasts minutes.
-- Rollback: forward-only (R2). Withdrawing means a later migration that drops the constraint and both columns; the
-- previous image is unaffected.
-- Cost: add column without a default is metadata-only; the plain check scans a tiny table (one row per org); the
-- backfill touches one row per org.

set local lock_timeout = '5s';

alter table lottery_settings add column draw_interval_minutes integer null;
alter table lottery_settings add column schedule_anchor_at timestamptz null;
alter table lottery_settings add constraint lottery_settings_interval_minutes_check
  check (draw_interval_minutes between 1 and 1440);

update lottery_settings set draw_interval_minutes = draw_interval_hours * 60
 where draw_interval_minutes is null;
