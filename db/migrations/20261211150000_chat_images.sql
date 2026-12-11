-- SIM-202 (PRE-08 Images, OQ-221, OQ-222, OQ-223, D192, D168 precedent): storage for room chat images. Step 1 of 2 (the
-- expand step); 20261211150100_chat_images_validate.sql validates the new checks and swaps the body check.
-- Expand-only: two columns that are metadata-only on PG 11+ (constant default / nullable, no rewrite), two new check
-- constraints added NOT VALID (no table scan here), one partial unique index, and a new table. Nothing is dropped,
-- renamed, retyped, updated or deleted, so the previous image keeps working: its inserts omit the new columns (they get
-- has_image = false, request_id = null) and satisfy both body checks, and it never uses select * on chat_message.
-- Why two files: the migrator runs each file in one transaction, and ADD CONSTRAINT takes ACCESS EXCLUSIVE until commit.
-- Validating in the same file would scan chat_message with chat writes blocked, which makes NOT VALID pointless. In
-- the second file VALIDATE runs under SHARE UPDATE EXCLUSIVE, so chat writes continue.
-- The indexes are plain CREATE INDEX (a file runs in a transaction, so CONCURRENTLY is not possible). chat_message is
-- small (hard delete after 7 days), the partial unique index build takes SHARE for one scan, and lock_timeout bounds the wait.
-- has_image stays true after unsend (SYS-03 audit: "whether the message had an image"); unsend only sets body = ''
-- and the deleted_* columns, and SIM-203 deletes the chat_image row in the same transaction.
-- Rollback: forward-only (R2). Roll the app back by deploying the previous image, which ignores the table and
-- columns (it shows an image message with an empty body, and its unsend leaves the chat_image row until the 7-day
-- sweep cascades it). To withdraw the feature a later migration drops chat_image, the request index, the request
-- check and the two columns, and narrows the body check back (only after the image rows are deleted).
set local lock_timeout = '5s';

-- 1. Columns.
alter table chat_message
  add column has_image boolean not null default false,
  add column request_id uuid null;

-- 2. New checks, NOT VALID; validated in 20261211150100. v2 is the old body check plus: a live image message has body ''.
alter table chat_message
  add constraint chat_message_body_v2_check check (
    (deleted_at is null and (
       (not has_image and char_length(body) between 1 and 500)
       or (has_image and body = '')))
    or (deleted_at is not null and body = '')) not valid,
  add constraint chat_message_request_check check (request_id is null or has_image) not valid;

-- 3. Replay key for image posts (org-leading, R6; text rows have no index entry).
create unique index chat_message_org_author_request_key
  on chat_message (org_id, author_id, request_id) where request_id is not null;

-- 4. Image bytes, at most one row per message; deleted with the message (and so with the room) by the cascade.
create table chat_image (
  org_id uuid not null,
  message_id bigint not null,
  mime text not null,
  width integer not null,
  height integer not null,
  size_bytes integer not null,
  sha256 bytea not null,
  bytes bytea not null,
  created_at timestamptz not null default now(),
  constraint chat_image_pkey primary key (org_id, message_id),
  constraint chat_image_message_fkey foreign key (org_id, message_id)
    references chat_message (org_id, id) on delete cascade,
  constraint chat_image_mime_check check (mime in ('image/png', 'image/jpeg')),
  constraint chat_image_dims_check check (width between 1 and 2048 and height between 1 and 2048),
  constraint chat_image_size_check check (size_bytes between 1 and 1048576 and size_bytes = octet_length(bytes)),
  constraint chat_image_sha256_check check (octet_length(sha256) = 32)
);
-- PNG and JPEG are already compressed: skip the pglz attempt.
alter table chat_image alter column bytes set storage external;

-- 5. Org cap sum (index-only) and the org-wide expiry sweep.
create index chat_image_org_created_idx on chat_image (org_id, created_at) include (size_bytes);
