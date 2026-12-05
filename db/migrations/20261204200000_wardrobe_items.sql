-- GAME-017 (VIS-06, OQ-97, OQ-99, D131, D137): wardrobe items. Expand-only: one nullable column, one new table, two
-- functions, a members trigger and a backfill. Forward-only; the previous image ignores the table and the column, and
-- its member inserts fire the new trigger and get the seed. The migrator runs the file in one transaction.
-- Rollback: forward-only; to undo, a later migration drops the trigger, the two functions, the table and the column
-- (nothing else references them).
set local lock_timeout = '5s';

-- Seed-once marker for items. It lives on the GAME-013 marker row so every character-data write takes one org lock.
alter table character_option_catalogs add column wardrobe_seeded_at timestamptz null;

create table wardrobe_items (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  slot text not null,
  builtin_key text null,
  image_drive_file_id text null,
  image_version integer not null default 0,
  name text not null,
  hair_mode text null,
  recolourable boolean not null default false,
  hidden boolean not null default false,
  sort integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wardrobe_items_pkey primary key (id),
  constraint wardrobe_items_org_id_key unique (org_id, id),
  constraint wardrobe_items_slot_check check (slot in ('top', 'outfit', 'headwear', 'face')),
  constraint wardrobe_items_builtin_key_check check (
    builtin_key is null or builtin_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint wardrobe_items_name_check check (btrim(name) <> '' and char_length(name) <= 40),
  constraint wardrobe_items_hair_mode_check check (
    hair_mode is null or hair_mode in ('full', 'trim', 'hidden')
  ),
  constraint wardrobe_items_source_check check (num_nonnulls(builtin_key, image_drive_file_id) = 1),
  constraint wardrobe_items_slot_hair_mode_check check ((slot = 'headwear') = (hair_mode is not null)),
  constraint wardrobe_items_recolour_check check (recolourable = false or slot in ('top', 'outfit'))
);

create unique index wardrobe_items_org_builtin_key
  on wardrobe_items (org_id, builtin_key) where builtin_key is not null;

-- Seed-once per org. The marker row belongs to character_options_seed: never insert it here (that would make its
-- `if found` false and skip the colour seed), so call it first. Nothing raises, so it cannot fail a member insert.
create function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set wardrobe_seeded_at = now()
   where org_id = p_org and wardrobe_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, sort) values
      (p_org, 'outfit',   'uniform-red',    'Red uniform',    null,   false, 0),
      (p_org, 'outfit',   'uniform-orange', 'Orange uniform', null,   false, 1),
      (p_org, 'outfit',   'casual',         'Casual',         null,   true,  2),
      (p_org, 'headwear', 'peaked-cap',     'Peaked cap',     'trim', false, 0),
      (p_org, 'headwear', 'baseball-cap',   'Baseball cap',   'trim', false, 1),
      (p_org, 'face',     'glasses',        'Glasses',        null,   false, 0),
      (p_org, 'face',     'sunglasses',     'Sunglasses',     null,   false, 1)
    on conflict do nothing;
  end if;
end
$$;

create function members_seed_wardrobe_items() returns trigger language plpgsql as $$
begin
  perform wardrobe_items_seed(new.org_id);
  return null;
end
$$;

create trigger members_seed_wardrobe_items_trg after insert on members
  for each row execute function members_seed_wardrobe_items();

-- Backfill after the trigger exists, so member inserts from the previous image during the rollout are covered.
select wardrobe_items_seed(o.org_id)
  from (
    select org_id from members
    union select org_id from rooms
    union select org_id from seats
    union select org_id from devices
    union select org_id from groups
    union select org_id from device_type_catalogs
    union select org_id from map_item_catalogs
    union select org_id from character_option_catalogs
  ) o;
