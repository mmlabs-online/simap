-- SIM-136 (SHL-04, D146): one row per org with the org's seasonal colour theme. Expand-only: a new table; no existing
-- table, column or constraint changes. The previous image never reads it. No row or season null = no season; the key
-- is checked against the season list in code at the API (src/lib/season.ts), the check here is format only, so a new
-- season needs no migration. No seed, no backfill, no trigger.
set local lock_timeout = '5s';

create table org_settings (
  org_id uuid not null,
  season text null,
  updated_at timestamptz not null default now(),
  updated_by uuid null,
  constraint org_settings_pkey primary key (org_id),
  constraint org_settings_season_check check (season is null or season ~ '^[a-z][a-z0-9-]{0,31}$')
);
