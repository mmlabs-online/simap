-- GAME-037 (VIS-08, D208, OQ-256): wardrobe slot `pet` and the 4 starter pets per org. Expand-only: two widened
-- checks (same names), one nullable column, one new function, `create or replace` of wardrobe_items_seed (same
-- clothing body + the pet seed) and a backfill. The previous image (v0.4.8, GAME-036) skips `pet` rows in its list,
-- never reads the column, and its member inserts and option writes call wardrobe_items_seed, so they seed pets too.
-- Plain drop and add, no NOT VALID split: one transaction holds ACCESS EXCLUSIVE anyway; the table is tiny and both
-- checks only widen. Rollback: forward-only; a later migration may hide pets or restore the GAME-017 seed body; pet rows
-- are never deleted (wardrobe_unlocks may reference them) and the checks stay wide while pet rows exist.
set local lock_timeout = '5s';

alter table wardrobe_items drop constraint wardrobe_items_slot_check;
alter table wardrobe_items add constraint wardrobe_items_slot_check
  check (slot in ('top', 'outfit', 'headwear', 'face', 'pet'));
alter table wardrobe_items drop constraint wardrobe_items_builtin_key_check;
alter table wardrobe_items add constraint wardrobe_items_builtin_key_check
  check (builtin_key is null or builtin_key ~ '^[a-z0-9]+([-_][a-z0-9]+)*$');

alter table character_option_catalogs add column pets_seeded_at timestamptz null;

-- Seed-once per org; never inserts the marker row (character_options_seed owns it). Nothing raises.
create function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set pets_seeded_at = now()
   where org_id = p_org and pets_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'pet', 'cat_orange', 'Orange cat', null, false, 500, 0),
      (p_org, 'pet', 'cat_black',  'Black cat',  null, false, 500, 1),
      (p_org, 'pet', 'shiba',      'Shiba',      null, false, 500, 2),
      (p_org, 'pet', 'corgi',      'Corgi',      null, false, 500, 3)
    on conflict do nothing;
  end if;
end
$$;

-- Same body as 20261204200000 (7 clothing rows) + the pet seed after `end if`.
create or replace function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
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
  perform wardrobe_pets_seed(p_org);
end
$$;

-- Backfill: same org union as GAME-017 (20261204200000_wardrobe_items.sql).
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
