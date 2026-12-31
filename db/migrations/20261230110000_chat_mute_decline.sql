-- SIM-311 (PRE-08 *Vote to mute*, D277): who declined a vote. Three declines end it without a mute. Expand-only (R2):
-- one new table; no existing table or constraint changes.
-- A separate table, not a column of `chat_mute_agree`: the previous image counts every row there as an agreement.
-- Previous image (during a rollout or after a rollback): it ignores the table and shows only agreements; a vote that
-- declines ended has outcome 'lapsed', so it stays closed and its pause holds.
-- Rollback: forward-only (R2); a later migration may drop the table.

set local lock_timeout = '5s';

create table chat_mute_decline (
  org_id uuid not null,
  vote_id uuid not null,
  target_id uuid not null,               -- repeated so the check below can hold
  member_id uuid not null,
  created_at timestamptz not null,
  constraint chat_mute_decline_pkey primary key (org_id, vote_id, member_id),
  constraint chat_mute_decline_vote_fkey foreign key (org_id, vote_id, target_id)
    references chat_mute_vote (org_id, id, target_id) on delete cascade,
  constraint chat_mute_decline_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_mute_decline_not_self_check check (member_id <> target_id)
);
