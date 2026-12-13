-- SIM-119.6 (LAY-08 phase 2, D200, D192 precedent): storage for one reference image per room. One file: a new empty
-- table gets its checks inline, so there is no NOT VALID / VALIDATE split.
-- Expand-only: a new table and nothing else. Nothing is dropped, renamed, retyped, updated or deleted, so the previous
-- image keeps working: it never reads the table, and its room delete still works (the cascade is done by the database).
-- Locking: the inline foreign key takes SHARE ROW EXCLUSIVE on rooms until commit (no scan, the table is empty);
-- lock_timeout bounds the wait.
-- uploaded_by is the verified Identity sub (the same value as audit_log.actor_sub) with no foreign key: a D86
-- super-admin has no member row.
-- Rollback: forward-only (R2). Roll the app back by deploying the previous image, which ignores the table. To withdraw
-- the feature a later migration drops room_plan_image.
set local lock_timeout = '5s';

create table room_plan_image (
  org_id uuid not null,
  room_id uuid not null,
  mime text not null,
  width integer not null,
  height integer not null,
  size_bytes integer not null,
  sha256 bytea not null,
  bytes bytea not null,
  opacity smallint not null default 40,
  version integer not null default 1,
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  constraint room_plan_image_pkey primary key (org_id, room_id),
  constraint room_plan_image_room_fkey foreign key (org_id, room_id)
    references rooms (org_id, id) on delete cascade,
  constraint room_plan_image_mime_check check (mime in ('image/png', 'image/jpeg')),
  constraint room_plan_image_dims_check check (width between 1 and 2048 and height between 1 and 2048),
  constraint room_plan_image_size_check check (size_bytes between 1 and 2097152 and size_bytes = octet_length(bytes)),
  constraint room_plan_image_sha256_check check (octet_length(sha256) = 32),
  constraint room_plan_image_opacity_check check (opacity between 0 and 100 and opacity % 10 = 0),
  constraint room_plan_image_version_check check (version >= 1)
);
alter table room_plan_image alter column bytes set storage external;
