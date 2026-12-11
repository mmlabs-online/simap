-- SIM-191 (PTS-04; D180, D181; OQ-190, OQ-191, OQ-192, OQ-193): the first check-in rule (`checkin` ledger source) and
-- its on/off and points settings.
-- Expand-only: the source check accepts a superset of the previous values, and the two new settings columns have
-- constant defaults (off, 2 points; OQ-190). No back-fill (OQ-192). No column stores a check-in time: a `checkin` row
-- carries the work date as `ref`, and the server sets its `created_at` to the start of that work date (OQ-193).
-- The previous image never writes `checkin`, never reads the two columns, and its settings update leaves them untouched.
-- Rollback: none (forward-only). If the rule is withdrawn, a later migration drops the two columns and the range
-- check. The source check must stay wide while `checkin` rows exist (the append-only trigger blocks deleting them), so
-- any later migration that widens `points_ledger_source_check` must keep `checkin`.
set local lock_timeout = '5s';

alter table points_ledger drop constraint points_ledger_source_check;
alter table points_ledger add constraint points_ledger_source_check check (source in ('checkin', 'checkin_early',
  'device_return_on_time', 'profile_complete', 'mission', 'kudos', 'grant', 'reversal', 'purchase'));

alter table points_settings add column checkin_on boolean not null default false;
alter table points_settings add column checkin_points integer not null default 2;
alter table points_settings add constraint points_settings_checkin_points_check
  check (checkin_points between 1 and 1000);
