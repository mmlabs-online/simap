-- SIM-153 (PRE-13, PRE-14, PRE-15, D173, D174, OQ-154): music schema. Expand-only: new tables, one new column with a
-- constant default, a replaced function body (same signature) and one inserted catalog row per seeded org. No drop,
-- rename, type change, or update or delete of existing rows, so the previous image keeps working: it ignores both
-- tables, rooms.music_lounge (no server code selects * from rooms) and the unknown `jukebox` builtin_key
-- (libraryItem returns null, the row is dropped).
-- Rollback: forward-only (R2). To withdraw the feature a later migration drops the trigger and function, both tables and
-- the column, and restores the GAME-026 seed body. A placed jukebox fixture blocks deleting its map_items row
-- (on delete restrict), so placed fixtures go first.

set local lock_timeout = '5s';

-- Music library: one row per uploaded track. Rows are never deleted (hidden = true instead); the Drive file is kept
--    and still counts toward the org limit. Actor columns are sub claims without a foreign key (like map_items.created_by).
--    No upper bounds on duration or size: they are API rules (OQ-152). Title NFC is an app validator rule.
create table music_tracks (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  title text not null,
  artist text null,
  format text not null,
  duration_ms integer not null,
  size_bytes bigint not null,
  drive_file_id text not null,
  etag text not null,
  licence_confirmed_by uuid not null,
  licence_confirmed_at timestamptz not null,
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  hidden boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint music_tracks_pkey primary key (id),
  constraint music_tracks_org_id_key unique (org_id, id),
  constraint music_tracks_org_drive_file_key unique (org_id, drive_file_id),
  constraint music_tracks_title_check check (btrim(title) = title and char_length(title) between 1 and 100),
  constraint music_tracks_artist_check
    check (artist is null or (btrim(artist) = artist and char_length(artist) between 1 and 100)),
  constraint music_tracks_format_check check (format in ('mp3', 'mp4')),
  constraint music_tracks_duration_check check (duration_ms > 0),
  constraint music_tracks_size_check check (size_bytes > 0),
  constraint music_tracks_drive_file_check check (drive_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  constraint music_tracks_etag_check check (etag ~ '^[0-9a-f]{64}$')
);

create index music_tracks_org_uploaded_idx on music_tracks (org_id, uploaded_at desc, id);

-- Never-deleted guard (OQ-154), modelled on seat_sets_guard_default. A future org purge must drop or disable it.
create function music_tracks_guard_delete() returns trigger language plpgsql as $$
begin
  raise exception 'music tracks are hidden, never deleted'
    using errcode = '55000', constraint = 'music_tracks_never_deleted';
end
$$;

create trigger music_tracks_never_deleted_trg before delete on music_tracks
  for each row execute function music_tracks_guard_delete();

-- Playlists: one ordered jukebox playlist per room: position 0..99 (dense, rewritten by the app) and unique, which caps a room
--    at 100 entries; a track at most once. The position key is deferrable (initially immediate) so a reorder is one
--    UPDATE statement, or several after `set constraints ... deferred`. It cannot be an ON CONFLICT arbiter.
--    Hiding a track deletes its entries in app code (same transaction as hidden = true).
create table jukebox_playlist_entries (
  org_id uuid not null,
  room_id uuid not null,
  track_id uuid not null,
  position integer not null,
  created_at timestamptz not null default now(),
  constraint jukebox_playlist_entries_pkey primary key (org_id, room_id, track_id),
  constraint jukebox_playlist_entries_org_room_position_key unique (org_id, room_id, position)
    deferrable initially immediate,
  constraint jukebox_playlist_entries_position_check check (position between 0 and 99),
  constraint jukebox_playlist_entries_room_fkey foreign key (org_id, room_id)
    references rooms (org_id, id) on delete cascade,
  constraint jukebox_playlist_entries_track_fkey foreign key (org_id, track_id)
    references music_tracks (org_id, id) on delete restrict
);

create index jukebox_playlist_entries_org_track_idx on jukebox_playlist_entries (org_id, track_id);

-- Music lounge mark (PRE-15), unused until phase C. A constant default is metadata-only (no rewrite).
alter table rooms add column music_lounge boolean not null default false;

-- 1. New orgs: the seed function now lists all 79 library rows, in LIBRARY_ITEMS order. The members insert trigger and
--    the layout save call it by name, so they pick up this body.
create or replace function map_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  insert into map_item_catalogs (org_id) values (p_org) on conflict (org_id) do nothing;
  if found then
    insert into map_items (org_id, builtin_key, name, group_name, w, h) values
      (p_org, 'desk.single', 'desk single', 'desk', 2, 1),
      (p_org, 'bin.trash', 'bin trash', 'bin', 1, 1),
      (p_org, 'cabinet.filing', 'cabinet filing', 'cabinet', 1, 1),
      (p_org, 'chart.flip', 'chart flip', 'chart', 1, 1),
      (p_org, 'elevator', 'elevator', 'circulation', 2, 2),
      (p_org, 'stairs', 'stairs', 'circulation', 2, 2),
      (p_org, 'clock.wall', 'clock wall', 'clock', 1, 1),
      (p_org, 'cooler.water', 'cooler water', 'cooler', 1, 1),
      (p_org, 'door', 'door', 'door', 1, 2),
      (p_org, 'label.sign', 'label sign', 'label', 1, 1),
      (p_org, 'lamp.desk', 'lamp desk', 'lamp', 1, 1),
      (p_org, 'lamp.floor', 'lamp floor', 'lamp', 1, 1),
      (p_org, 'marker.blocked', 'marker blocked', 'marker', 1, 1),
      (p_org, 'jukebox', 'jukebox', 'music', 1, 1),
      (p_org, 'partition.glass', 'partition glass', 'partition', 1, 1),
      (p_org, 'plant.large', 'plant large', 'plant', 1, 1),
      (p_org, 'plant.small', 'plant small', 'plant', 1, 1),
      (p_org, 'prop.keyboard', 'prop keyboard', 'prop', 1, 1),
      (p_org, 'prop.mouse', 'prop mouse', 'prop', 1, 1),
      (p_org, 'prop.mug', 'prop mug', 'prop', 1, 1),
      (p_org, 'prop.papers', 'prop papers', 'prop', 1, 1),
      (p_org, 'rack.server', 'rack server', 'rack', 1, 1),
      (p_org, 'screen.projector', 'screen projector', 'screen', 2, 1),
      (p_org, 'chair.public', 'chair public', 'seating', 1, 1),
      (p_org, 'shelf.books', 'shelf books', 'shelf', 2, 1),
      (p_org, 'sofa', 'sofa', 'sofa', 2, 1),
      (p_org, 'table.coffee', 'table coffee', 'table', 2, 1),
      (p_org, 'table.meeting', 'table meeting', 'table', 3, 2),
      (p_org, 'wall.base', 'wall base', 'wall', 1, 1),
      (p_org, 'wall.corner.ne', 'wall corner ne', 'wall', 1, 1),
      (p_org, 'wall.corner.ne.face', 'wall corner ne face', 'wall', 1, 1),
      (p_org, 'wall.corner.nw', 'wall corner nw', 'wall', 1, 1),
      (p_org, 'wall.corner.nw.face', 'wall corner nw face', 'wall', 1, 1),
      (p_org, 'wall.corner.se', 'wall corner se', 'wall', 1, 1),
      (p_org, 'wall.corner.sw', 'wall corner sw', 'wall', 1, 1),
      (p_org, 'wall.face', 'wall face', 'wall', 1, 1),
      (p_org, 'wall.face.shade', 'wall face shade', 'wall', 1, 1),
      (p_org, 'wall.front', 'wall front', 'wall', 1, 1),
      (p_org, 'wall.front.end.e', 'wall front end e', 'wall', 1, 1),
      (p_org, 'wall.front.end.w', 'wall front end w', 'wall', 1, 1),
      (p_org, 'wall.inner.h.end.w', 'wall inner h end w', 'wall', 1, 1),
      (p_org, 'wall.inner.h.end.w.face', 'wall inner h end w face', 'wall', 1, 1),
      (p_org, 'wall.inner.v', 'wall inner v', 'wall', 1, 1),
      (p_org, 'wall.inner.v.end', 'wall inner v end', 'wall', 1, 1),
      (p_org, 'wall.side.e', 'wall side e', 'wall', 1, 1),
      (p_org, 'wall.side.w', 'wall side w', 'wall', 1, 1),
      (p_org, 'wall.side.w.end', 'wall side w end', 'wall', 1, 1),
      (p_org, 'wall.side.w.start', 'wall side w start', 'wall', 1, 1),
      (p_org, 'wall.t.e', 'wall t e', 'wall', 1, 1),
      (p_org, 'wall.t.s', 'wall t s', 'wall', 1, 1),
      (p_org, 'wall.t.s.face', 'wall t s face', 'wall', 1, 1),
      (p_org, 'wall.top', 'wall top', 'wall', 1, 1),
      (p_org, 'whiteboard', 'whiteboard', 'whiteboard', 2, 1),
      (p_org, 'window.double', 'window double', 'window', 2, 1),
      (p_org, 'window.single', 'window single', 'window', 1, 1),
      (p_org, 'window.single.top', 'window single top', 'window', 1, 1),
      (p_org, 'floor.carpet', 'floor carpet', 'floor', 1, 1),
      (p_org, 'floor.carpet.alt', 'floor carpet alt', 'floor', 1, 1),
      (p_org, 'floor.grey', 'floor grey', 'floor', 1, 1),
      (p_org, 'floor.lavender', 'floor lavender', 'floor', 1, 1),
      (p_org, 'floor.mint', 'floor mint', 'floor', 1, 1),
      (p_org, 'floor.newyear.confetti', 'floor newyear confetti', 'floor', 1, 1),
      (p_org, 'floor.newyear.frost2027', 'floor newyear frost2027', 'floor', 1, 1),
      (p_org, 'floor.newyear.gold2027', 'floor newyear gold2027', 'floor', 1, 1),
      (p_org, 'floor.newyear.night', 'floor newyear night', 'floor', 1, 1),
      (p_org, 'floor.peach', 'floor peach', 'floor', 1, 1),
      (p_org, 'floor.sand', 'floor sand', 'floor', 1, 1),
      (p_org, 'floor.sky', 'floor sky', 'floor', 1, 1),
      (p_org, 'floor.winter.frost', 'floor winter frost', 'floor', 1, 1),
      (p_org, 'floor.wood', 'floor wood', 'floor', 1, 1),
      (p_org, 'floor.xmas.candycane', 'floor xmas candycane', 'floor', 1, 1),
      (p_org, 'floor.xmas.gingerbread', 'floor xmas gingerbread', 'floor', 1, 1),
      (p_org, 'floor.xmas.gingerbread.house', 'floor xmas gingerbread house', 'floor', 1, 1),
      (p_org, 'floor.xmas.holly', 'floor xmas holly', 'floor', 1, 1),
      (p_org, 'floor.xmas.holly.sparse', 'floor xmas holly sparse', 'floor', 1, 1),
      (p_org, 'floor.xmas.pine', 'floor xmas pine', 'floor', 1, 1),
      (p_org, 'floor.xmas.plaid', 'floor xmas plaid', 'floor', 1, 1),
      (p_org, 'floor.xmas.snow', 'floor xmas snow', 'floor', 1, 1),
      (p_org, 'chair.office', 'chair office', 'chair', 1, 1)
    on conflict do nothing;
  end if;
end $$;

-- 2. Orgs seeded before this migration get the jukebox row once (re-running adds none). A row already named like the
--    new default name (case- and whitespace-insensitive) gets "<name> (built-in)". The conflict target is the primary
--    key only, so a second name clash raises 23505 and aborts the migration (no silent skip).
insert into map_items (org_id, builtin_key, name, group_name, w, h)
select c.org_id, v.builtin_key,
       case when exists (select 1 from map_items m
                         where m.org_id = c.org_id and device_type_key(m.name) = device_type_key(v.name))
            then v.name || ' (built-in)' else v.name end,
       v.group_name, v.w, v.h
  from map_item_catalogs c
 cross join (values
        ('jukebox', 'jukebox', 'music', 1, 1)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;
