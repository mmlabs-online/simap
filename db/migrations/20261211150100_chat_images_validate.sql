-- SIM-202 step 2 of 2 (see 20261211150000_chat_images.sql for why there are two files): validate the new checks and
-- swap the body check. Still expand-only for the previous image: for every row with has_image = false the new body
-- check is exactly the old one, and the old check is dropped only after the new one is validated.
-- If this file fails (for example on lock_timeout), the schema stays usable by the previous image; a re-run of the
-- migrator applies it.
set local lock_timeout = '5s';

-- VALIDATE takes SHARE UPDATE EXCLUSIVE: chat reads and writes continue during the scan.
alter table chat_message validate constraint chat_message_body_v2_check;
alter table chat_message validate constraint chat_message_request_check;

-- Brief ACCESS EXCLUSIVE from here to commit (no scan). The v2 check keeps the old name.
alter table chat_message drop constraint chat_message_body_check;
alter table chat_message rename constraint chat_message_body_v2_check to chat_message_body_check;
