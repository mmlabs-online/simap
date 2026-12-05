-- SIM-111 (LAY-07 phase 2 per-set art, D107 (2)): one row per seat set, role and direction that has (or had) a custom
-- image. Expand-only: a new table; no existing table, column or constraint changes. The previous image never reads it.
-- A removal keeps the row (drive_file_id null, version bumped) so an ETag is never reused for different bytes.
set local lock_timeout = '5s';

create table seat_set_art (
  org_id uuid not null,
  seat_set_id uuid not null,
  role text not null,
  dir text not null,
  drive_file_id text null,
  image_version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seat_set_art_pkey primary key (org_id, seat_set_id, role, dir),
  constraint seat_set_art_role_check check (role in ('desk', 'chair')),
  constraint seat_set_art_dir_check check (dir in ('n', 'e', 's', 'w')),
  constraint seat_set_art_image_check check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  constraint seat_set_art_image_version_check check (image_version >= 0),
  constraint seat_set_art_set_fkey foreign key (org_id, seat_set_id)
    references seat_sets (org_id, id) on delete restrict
);
