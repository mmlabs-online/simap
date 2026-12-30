-- SIM-309 (PRE-08 *Vote to mute*, D275): votes to mute a member in room chat for 15 minutes, their agreements and the
-- running mutes. Expand-only (R2): three new tables; no existing table changes.
-- Previous image (after a rollback): it ignores the tables, so mutes are not enforced and nothing breaks.
-- Rollback: forward-only (R2); a later migration may drop the tables.

set local lock_timeout = '5s';

create table chat_mute_vote (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  target_id uuid not null,
  started_by uuid not null,
  created_at timestamptz not null,
  ends_at timestamptz not null,
  outcome text null,                     -- null = open, or lapsed and not yet marked
  constraint chat_mute_vote_pkey primary key (org_id, id),
  constraint chat_mute_vote_target_key unique (org_id, id, target_id),
  constraint chat_mute_vote_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_mute_vote_target_fkey foreign key (org_id, target_id) references members (org_id, id),
  constraint chat_mute_vote_starter_fkey foreign key (org_id, started_by) references members (org_id, id),
  constraint chat_mute_vote_not_self_check check (started_by <> target_id),
  constraint chat_mute_vote_length_check check (ends_at - created_at = interval '60 seconds'),
  constraint chat_mute_vote_outcome_check check (outcome in ('muted', 'lapsed', 'cancelled'))
);
create unique index chat_mute_vote_open_key on chat_mute_vote (org_id, room_id, target_id) where outcome is null;
-- The 10-minute pause; its org_id prefix also serves the sweep.
create index chat_mute_vote_recent_idx on chat_mute_vote (org_id, room_id, target_id, ends_at);

create table chat_mute_agree (
  org_id uuid not null,
  vote_id uuid not null,
  target_id uuid not null,               -- repeated so the check below can hold
  member_id uuid not null,
  created_at timestamptz not null,
  constraint chat_mute_agree_pkey primary key (org_id, vote_id, member_id),
  constraint chat_mute_agree_vote_fkey foreign key (org_id, vote_id, target_id)
    references chat_mute_vote (org_id, id, target_id) on delete cascade,
  constraint chat_mute_agree_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_agree_not_self_check check (member_id <> target_id)
);

create table chat_mute (                 -- at most one row per member
  org_id uuid not null,
  member_id uuid not null,
  room_id uuid not null,                 -- where the vote was; no FK, so deleting the room does not lift the mute
  vote_id uuid not null,                 -- no FK, votes are swept
  started_at timestamptz not null,
  ends_at timestamptz not null,
  constraint chat_mute_pkey primary key (org_id, member_id),
  constraint chat_mute_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_length_check check (ends_at - started_at = interval '15 minutes')
);
