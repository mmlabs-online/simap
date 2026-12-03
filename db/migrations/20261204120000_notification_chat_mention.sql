-- SIM-130 (NTF-01, PRE-08, D132): bell notification for a chat mention. Entity = the room (chat_message ids are
-- bigint, entity_id is uuid); the message id travels in the payload. Expand-only: both checks accept a superset of the
-- previous values, and the previous image never writes the new kind or entity type.
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention'));
alter table notifications drop constraint notifications_entity_type_check;
alter table notifications add constraint notifications_entity_type_check check (
  entity_type in ('seat', 'seat_request', 'device', 'device_handoff', 'room'));
