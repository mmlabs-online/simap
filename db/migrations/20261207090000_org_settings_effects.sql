-- SIM-141 (SHL-06, D153/OQ-127): the org's seasonal effect switches, stored with the season. Expand-only: one new
-- column with a constant default (no table rewrite on PG 11+), no backfill (existing orgs have no effects, OQ-128).
-- The previous image never selects or writes the column: its `insert (org_id)` gets the default and its
-- `update … set season` leaves it. Keys are checked against the season list in code at the API (src/lib/season.ts);
-- the check here is format only (each element like org_settings.season, at most 8), so a season that
-- reuses an effect kind needs no migration. The check reads the array's text form ({a,b}); keys of [a-z0-9-] are never
-- quoted there, so "", NULL (printed unquoted in upper case), upper case, spaces, commas and nested arrays are refused (pinned in schema-check §28).
set local lock_timeout = '5s';

alter table org_settings
  add column effects text[] not null default '{}';

alter table org_settings
  add constraint org_settings_effects_check check (
    cardinality(effects) <= 8
    and effects::text ~ '^\{([a-z][a-z0-9-]{0,31}(,[a-z][a-z0-9-]{0,31})*)?\}$'
  );
