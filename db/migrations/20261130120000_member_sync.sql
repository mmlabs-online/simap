-- SIM-020: member sync from Identity (D16 (b), D34). Expand-only.
-- left_org_at: set when a complete members read no longer lists the member (no simap org role in the org);
-- cleared when they reappear. Display marker only; never deletes (D34), never releases seats.
alter table members add column left_org_at timestamptz null;

-- One row per org: sync lease (single flight) and last result. Codes and counts only; no emails, no credential.
create table org_member_sync (
  org_id uuid primary key,
  running_until timestamptz null,
  last_attempt_at timestamptz null,
  last_success_at timestamptz null,
  last_result text null,
  last_counts jsonb null,
  updated_at timestamptz not null default now(),
  constraint org_member_sync_result_check check (last_result is null or last_result in
    ('ok', 'identity_unavailable', 'identity_org_unavailable', 'rate_limited'))
);
