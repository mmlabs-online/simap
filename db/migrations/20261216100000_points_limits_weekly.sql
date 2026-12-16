-- SIM-213 (D209; amends PTS-02/03/07, OQ-136, OQ-137): the cookie limit settings lose their fixed maximums.
-- Expand-only: checks are only loosened; no column is added, renamed or dropped. manager_monthly_budget keeps its
-- name and now stores the Manager's WEEKLY budget (the app maps it to managerWeeklyBudget). The previous image names
-- the same columns and its validator is stricter than these checks, so it keeps working.
-- Rollback: none (forward-only). Re-tightening needs a later migration that first clamps stored values.
set local lock_timeout = '5s';

alter table points_settings drop constraint points_settings_points_check;
alter table points_settings add constraint points_settings_points_check check (
  checkin_early_points between 1 and 1000 and device_return_on_time_points between 1 and 1000
  and profile_complete_points between 1 and 1000 and kudos_points between 1 and 1000);
alter table points_settings add constraint points_settings_caps_check check (
  manager_grant_cap >= 1 and admin_grant_cap >= 1);

alter table points_settings drop constraint points_settings_kudos_check;
alter table points_settings add constraint points_settings_kudos_check check (
  kudos_weekly_budget >= 0 and kudos_pair_limit >= 1);

alter table points_settings drop constraint points_settings_manager_budget_check;
alter table points_settings add constraint points_settings_manager_budget_check check (manager_monthly_budget >= 0);

comment on column points_settings.manager_monthly_budget is
  'Manager budget per UTC+7 ISO week since SIM-213 (D209); name kept for the previous image';
