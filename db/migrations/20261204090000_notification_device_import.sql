-- SIM-126.1 (DEV-13, D128, NTF-01): notification kind for devices assigned by a CSV import. Expand-only: the check
-- accepts a superset of the previous kinds, and the previous image never writes the new one.
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned'));
