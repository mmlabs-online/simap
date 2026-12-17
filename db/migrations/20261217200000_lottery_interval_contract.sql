-- SIM-247.1 (GAM-02 Migration, D222, OQ-322, R2): contract step of SIM-243 (20261217170000_lottery_interval_minutes).
-- Runs only after the SIM-247 image is live. That image never reads or writes draw_interval_hours and reads a NULL
-- draw_interval_minutes as 240 (coalesce(draw_interval_minutes, 240)).
-- 1. Backfills NULL minutes with 240, the value the live image already serves for them. Such rows come only from the
--    settle insert for an org without a settings row; their hours is the default 4, so this equals hours x 60.
-- 2. draw_interval_minutes gets default 240 and NOT NULL. The scan is one row per org, under lock_timeout.
-- 3. Drops lottery_settings_interval_check explicitly (fails loudly if the name is wrong), then draw_interval_hours.
-- lottery_settings_interval_minutes_check (1..1440) stays.
-- Rollback note: never roll the app back below the SIM-247 image after this. SIM-245 and older images name
-- draw_interval_hours and fail with 42703. Forward-only: the undo is a new migration that re-adds
-- draw_interval_hours integer not null default 4, backfills it from minutes and restores the check.
set local lock_timeout = '5s';

update lottery_settings set draw_interval_minutes = 240 where draw_interval_minutes is null;
alter table lottery_settings alter column draw_interval_minutes set default 240;
alter table lottery_settings alter column draw_interval_minutes set not null;
alter table lottery_settings drop constraint lottery_settings_interval_check;
alter table lottery_settings drop column draw_interval_hours;
