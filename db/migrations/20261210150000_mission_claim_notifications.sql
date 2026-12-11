-- SIM-188 (PTS-06, NTF-01, OQ-142/D167): bell notifications for a mission claim decision. Entity = the claim
-- (entity type `points`, entity_id = mission_claims.id); payload {mission, amount (approve only), excerpt (note, optional)}.
-- Expand-only: the kind check accepts a superset of the previous values, and the previous image never writes the new
-- kinds (it shows an unknown kind as a text-only row, see notifications-state.ts notificationText/notificationHref defaults).
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention',
  'points_granted', 'points_reversed',
  'mission_claim_approved', 'mission_claim_rejected'));
