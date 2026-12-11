-- SIM-146 (PTS-03, NTF-01, OQ-142): bell notifications for a manual points grant and reversal. Entity = the ledger
-- row (entity type `points`, entity_id = points_ledger.id); payload {amount}. Expand-only: both checks accept a
-- superset of the previous values, and the previous image never writes the new kind or entity type (it shows an
-- unknown kind as a text-only row, see notifications-state.ts notificationText/notificationHref defaults).
-- Mission and kudos kinds are added by their own tickets.
-- Also the Manager monthly budget index deferred by SIM-145: sum(amount) of the actor's grant and mission rows in one
-- earn month (PTS-03). points_ledger is new and has no writer in the previous image, so the short SHARE lock is safe.
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention',
  'points_granted', 'points_reversed'));
alter table notifications drop constraint notifications_entity_type_check;
alter table notifications add constraint notifications_entity_type_check check (
  entity_type in ('seat', 'seat_request', 'device', 'device_handoff', 'room', 'points'));
create index points_ledger_org_actor_month_idx on points_ledger (org_id, actor, earn_month)
  include (amount) where source in ('grant', 'mission');
