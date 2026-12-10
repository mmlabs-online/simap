-- SIM-171 (PTS-07, NTF-01; D166, D167, D168; OQ-137, OQ-145, OQ-147): kudos (Thanks) and the `kudos_received` kind.
-- Expand-only: a new table, its function and triggers, and a kind check that accepts a superset of the previous
-- values. The previous image never reads `kudos` and never writes the new kind.
-- `id` is the browser request id (D168) and is also the kudos ledger row's `ref`, so the key is (org_id, id): an id
-- reused in another org cannot collide. `week` is the Monday of the UTC+7 ISO week of `created_at`
-- (`Asia/Ho_Chi_Minh` = fixed UTC+7, D35; never write 'UTC+7', because POSIX reads it as UTC-7); the server writes both
-- from one clock and `kudos_week_check` keeps them consistent. Budget and pair limits are counted from these rows,
-- so the table is append-only: a delete must never free budget.
-- Append-only limits: the table owner (`simap`, which runs migrations) can disable the trigger, and
-- `session_replication_role = replica` skips it, as for `points_ledger`. A future org purge must drop or disable the
-- trigger in its own migration.
-- Rollback: none (forward-only). The previous image ignores the table. If the feature is withdrawn, a later
-- migration drops the triggers, the function and the table (take a backup first) and narrows the kind check after
-- deleting the `kudos_received` rows.
set local lock_timeout = '5s';

create table kudos (
  id uuid not null,
  org_id uuid not null,
  from_member_id uuid not null,
  to_member_id uuid not null,
  reason text not null,
  points integer not null,                  -- snapshot of points_settings.kudos_points at send time
  week date not null,
  created_at timestamptz not null default now(),
  constraint kudos_pkey primary key (org_id, id),
  constraint kudos_from_member_fkey foreign key (org_id, from_member_id) references members (org_id, id),
  constraint kudos_to_member_fkey foreign key (org_id, to_member_id) references members (org_id, id),
  constraint kudos_not_self_check check (from_member_id <> to_member_id),
  constraint kudos_reason_check check (btrim(reason) = reason and char_length(reason) between 1 and 200),
  constraint kudos_points_check check (points between 1 and 1000),
  constraint kudos_week_check check (week = date_trunc('week', created_at at time zone 'Asia/Ho_Chi_Minh')::date)
);

-- Budget count (sender, week).
create index kudos_org_from_week_idx on kudos (org_id, from_member_id, week);
-- Pair count, both directions together (the query repeats these expressions).
create index kudos_org_pair_created_idx on kudos (org_id, least(from_member_id, to_member_id),
  greatest(from_member_id, to_member_id), created_at);
-- The sender's own list, keyset newest first.
create index kudos_org_from_created_idx on kudos (org_id, from_member_id, created_at desc, id desc);

create function kudos_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'kudos is append-only' using errcode = '55000', constraint = 'kudos_append_only';
end $$;
create trigger kudos_no_change_trg before update or delete on kudos
  for each row execute function kudos_append_only();
create trigger kudos_no_truncate_trg before truncate on kudos
  for each statement execute function kudos_append_only();

alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention',
  'points_granted', 'points_reversed',
  'mission_claim_approved', 'mission_claim_rejected',
  'kudos_received'));
