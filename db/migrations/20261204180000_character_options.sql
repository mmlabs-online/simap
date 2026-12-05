-- GAME-013 (VIS-06, VIS-03, D130, D137): character options. Expand-only: three new tables, one nullable column,
-- a seed function, a members trigger and a backfill. Forward-only; the previous image ignores the tables and the
-- column, and its member inserts fire the trigger and get the seed. The migrator runs the file in one transaction.
set local lock_timeout = '5s';

-- Seed-once marker per org (as map_item_catalogs).
create table character_option_catalogs (
  org_id uuid not null,
  seeded_at timestamptz not null default now(),
  constraint character_option_catalogs_pkey primary key (org_id)
);

-- The four colour lists. kind 'pants' is the "pants and shoes" list.
create table character_colours (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  kind text not null,
  builtin_key text null,
  name text not null,
  hex text not null,
  hidden boolean not null default false,
  sort integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint character_colours_pkey primary key (id),
  constraint character_colours_org_id_key unique (org_id, id),
  constraint character_colours_kind_check check (kind in ('skin', 'hair', 'shirt', 'pants')),
  constraint character_colours_name_check check (btrim(name) <> '' and char_length(name) <= 40),
  constraint character_colours_hex_check check (hex ~ '^#[0-9a-f]{6}$'),
  constraint character_colours_builtin_key_check check (
    builtin_key is null or builtin_key ~ ('^' || kind || '\.(0|[1-9][0-9]*)$')
  )
);

create unique index character_colours_org_kind_name_key
  on character_colours (org_id, kind, device_type_key(name));
create unique index character_colours_org_builtin_key
  on character_colours (org_id, builtin_key) where builtin_key is not null;

create table character_hair_styles (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  style_key smallint not null,
  name text not null,
  hidden boolean not null default false,
  sort integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint character_hair_styles_pkey primary key (id),
  constraint character_hair_styles_org_id_key unique (org_id, id),
  constraint character_hair_styles_org_style_key unique (org_id, style_key),
  constraint character_hair_styles_style_key_check check (style_key >= 1),
  constraint character_hair_styles_name_check check (btrim(name) <> '' and char_length(name) <= 40)
);

-- Reference-form look; members.pixel_look (index form) and its check stay untouched.
alter table members add column pixel_look_v2 jsonb null;
alter table members add constraint members_pixel_look_v2_check
  check (pixel_look_v2 is null or jsonb_typeof(pixel_look_v2) = 'object');

-- One code path for the backfill and for new orgs. Seed-once: a second call never re-inserts or unhides anything.
-- Every insert is `on conflict do nothing` and nothing raises, so it cannot fail a member insert.
create function character_options_seed(p_org uuid) returns void language plpgsql as $$
begin
  insert into character_option_catalogs (org_id) values (p_org) on conflict (org_id) do nothing;
  if found then
    insert into character_colours (org_id, kind, builtin_key, name, hex, sort) values
      (p_org, 'skin', 'skin.0', 'Skin 1', '#f6d0b1', 0),
      (p_org, 'skin', 'skin.1', 'Skin 2', '#e8b48f', 1),
      (p_org, 'skin', 'skin.2', 'Skin 3', '#c98e66', 2),
      (p_org, 'skin', 'skin.3', 'Skin 4', '#8d5a3b', 3),
      (p_org, 'hair', 'hair.0', 'Hair 1', '#2b2118', 0),
      (p_org, 'hair', 'hair.1', 'Hair 2', '#5a3a22', 1),
      (p_org, 'hair', 'hair.2', 'Hair 3', '#b07a3a', 2),
      (p_org, 'hair', 'hair.3', 'Hair 4', '#1f2a44', 3),
      (p_org, 'hair', 'hair.4', 'Hair 5', '#a33b3b', 4),
      (p_org, 'hair', 'hair.5', 'Hair 6', '#3b2b4a', 5),
      (p_org, 'shirt', 'shirt.0', 'Shirt 1', '#e05d5d', 0),
      (p_org, 'shirt', 'shirt.1', 'Shirt 2', '#3a7bd5', 1),
      (p_org, 'shirt', 'shirt.2', 'Shirt 3', '#2fa36b', 2),
      (p_org, 'shirt', 'shirt.3', 'Shirt 4', '#8e5bd6', 3),
      (p_org, 'shirt', 'shirt.4', 'Shirt 5', '#f0a03c', 4),
      (p_org, 'shirt', 'shirt.5', 'Shirt 6', '#3fb5b0', 5),
      (p_org, 'shirt', 'shirt.6', 'Shirt 7', '#5a6b8c', 6),
      (p_org, 'pants', 'pants.0', 'Pants 1', '#247cc6', 0),
      (p_org, 'pants', 'pants.1', 'Pants 2', '#353b45', 1),
      (p_org, 'pants', 'pants.2', 'Pants 3', '#8b95a7', 2),
      (p_org, 'pants', 'pants.3', 'Pants 4', '#c9a27a', 3),
      (p_org, 'pants', 'pants.4', 'Pants 5', '#a5805c', 4),
      (p_org, 'pants', 'pants.5', 'Pants 6', '#236e6b', 5)
    on conflict do nothing;
    insert into character_hair_styles (org_id, style_key, name, sort) values
      (p_org, 1, 'Style 1', 0),
      (p_org, 2, 'Style 2', 1),
      (p_org, 3, 'Style 3', 2),
      (p_org, 4, 'Style 4', 3),
      (p_org, 5, 'Style 5', 4),
      (p_org, 6, 'Style 6', 5),
      (p_org, 7, 'Style 7', 6)
    on conflict do nothing;
  end if;
end
$$;

-- New orgs: every path that creates a member (first visit, invitations, sync, seeder, previous image).
create function members_seed_character_options() returns trigger language plpgsql as $$
begin
  perform character_options_seed(new.org_id);
  return null;
end
$$;

create trigger members_seed_character_options_trg after insert on members
  for each row execute function members_seed_character_options();

-- Backfill after the trigger exists, so member inserts from the previous image during the rollout are covered.
select character_options_seed(o.org_id)
  from (
    select org_id from members
    union select org_id from rooms
    union select org_id from seats
    union select org_id from devices
    union select org_id from groups
    union select org_id from device_type_catalogs
    union select org_id from map_item_catalogs
  ) o;
