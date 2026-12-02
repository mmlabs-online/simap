-- SIM-102.1 (PRE-08, D105/D106): Web Push subscriptions, one row per member browser.
-- Expand-only: the previous image never reads this table, so it keeps working after the migration.
-- The endpoint key is global on purpose (exception to the org-leading key convention): a push endpoint is a
-- capability URL that belongs to exactly one browser profile. When a shared browser switches member or org, the
-- row moves to the new owner in one upsert, so the previous owner stops receiving pushes on that browser.
-- No cascade from members (members are never deleted); cleanup is service code (deactivation, sync leave).
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text null,
  created_at timestamptz not null default now(),
  last_success_at timestamptz null,
  constraint push_subscriptions_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint push_subscriptions_endpoint_key unique (endpoint),
  constraint push_subscriptions_endpoint_check check (endpoint like 'https://%' and char_length(endpoint) <= 2048),
  constraint push_subscriptions_keys_check check (
    char_length(p256dh) between 1 and 128 and char_length(auth) between 1 and 64),
  constraint push_subscriptions_user_agent_check check (user_agent is null or char_length(user_agent) <= 120)
);
create index push_subscriptions_member_idx on push_subscriptions (org_id, member_id);
