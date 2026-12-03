-- SIM-093 (NTF-01, D118, D125): in-app notifications, one row per event per recipient. Expand-only: the previous image
-- never reads this table. Kept 30 days by service code: each write deletes its recipients' expired rows (bounded) and
-- reads skip them; no cron.
-- member_id has no FK on purpose: the FK check would take KEY SHARE on the recipient's members row while the writer
-- already holds room/seat/request locks, and deactivateMember holds that row FOR UPDATE before it waits for the same
-- room/seat/request locks (deadlock). Members are never deleted and the writer resolves every recipient through
-- members of the same org, so the value stays valid. entity_id is a plain value too (the entity may be gone).
create table notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  kind text not null,
  entity_type text not null,
  entity_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint notifications_kind_check check (kind in (
    'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
    'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
    'work_seat_request', 'work_device_return', 'work_device_extension')),
  constraint notifications_entity_type_check check (
    entity_type in ('seat', 'seat_request', 'device', 'device_handoff')),
  constraint notifications_payload_check check (
    jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 1024)
);
create index notifications_member_created_idx on notifications (org_id, member_id, created_at desc, id desc);
create index notifications_member_unread_idx on notifications (org_id, member_id, created_at) where read_at is null;
