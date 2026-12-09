-- SIM-168 (PTS-06, PTS-10; D163, D165, D167; OQ-150): missions and mission claims.
-- Expand-only: two new tables, the previous image never reads them.
-- `due_date` is a calendar day in UTC+7 (D35), inclusive: a claim is refused once the UTC+7 date is after it.
-- Creator-cannot-claim, max claimants, closed / past-due refusals, claim status transitions and "never deleted"
-- are enforced by the API (SIM-169), not by the database.
-- Rollback: none (forward-only). If the feature is withdrawn, a later migration drops `mission_claims`, then `missions`.
set local lock_timeout = '5s';

create table missions (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  title text not null,
  description text not null default '',
  link text null,
  reward_points integer not null,
  max_claimants integer null,               -- null = no limit
  due_date date null,
  status text not null default 'open',
  created_by uuid not null,                 -- members.id
  created_at timestamptz not null default now(),
  closed_at timestamptz null,
  constraint missions_pkey primary key (id),
  constraint missions_org_id_key unique (org_id, id),
  constraint missions_created_by_fkey foreign key (org_id, created_by) references members (org_id, id),
  constraint missions_title_check check (btrim(title) = title and char_length(title) between 1 and 100),
  constraint missions_description_check check (char_length(description) <= 1000),
  constraint missions_link_check check (link is null or (link ~ '^https://[^[:space:]]+$' and char_length(link) <= 2048)),
  constraint missions_reward_check check (reward_points between 1 and 1000),
  constraint missions_max_claimants_check check (max_claimants is null or max_claimants >= 1),
  constraint missions_status_check check (status in ('open', 'closed')),
  constraint missions_closed_check check ((status = 'closed') = (closed_at is not null))
);

create table mission_claims (
  id uuid not null default gen_random_uuid(),   -- the ledger `ref` on approval
  org_id uuid not null,
  mission_id uuid not null,
  member_id uuid not null,
  status text not null default 'pending',
  note text null,
  decided_by uuid null,                     -- members.id; null for a memberless D86 super-admin decider
  decided_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint mission_claims_pkey primary key (id),
  constraint mission_claims_org_id_key unique (org_id, id),
  constraint mission_claims_org_mission_member_key unique (org_id, mission_id, member_id),   -- OQ-150; withdrawn rows keep the key
  constraint mission_claims_mission_fkey foreign key (org_id, mission_id) references missions (org_id, id),
  constraint mission_claims_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint mission_claims_decided_by_fkey foreign key (org_id, decided_by) references members (org_id, id),
  constraint mission_claims_status_check check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  constraint mission_claims_note_check check (note is null or (btrim(note) = note and char_length(note) between 1 and 200)),
  constraint mission_claims_decided_check check ((status in ('approved', 'rejected')) = (decided_at is not null)
    and (decided_by is null or decided_at is not null))
);

-- Open list, newest first (keyset).
create index missions_org_open_idx on missions (org_id, created_at desc, id desc) where status = 'open';
-- The creator's waiting count joins claims to the creator's missions.
create index missions_org_created_by_idx on missions (org_id, created_by);
-- A member's own claims (keyset) and the caller's claim per mission in the open list.
create index mission_claims_org_member_idx on mission_claims (org_id, member_id, created_at desc, id desc);
-- Pending claims per mission and the waiting count.
create index mission_claims_org_mission_pending_idx on mission_claims (org_id, mission_id, created_at, id)
  where status = 'pending';
-- The unique key's (org_id, mission_id) prefix serves the taken count (pending + approved) toward max_claimants.
-- No index on decided_by: it is never queried from that side.
