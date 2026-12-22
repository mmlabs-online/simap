-- GAME-053 (VIS-08, D234, D235, OQ-256): Chibi girl, Dress girl and Suit boy join the bundled pets, sort 10..12, visible,
-- 500, not recolourable. `create or replace` of wardrobe_pets_seed (the GAME-051 body: its 10 rows unchanged, + 3), then
-- a per-key backfill of marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a row, so
-- Admin renames, hides, prices and orders stay), then the GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function and lists pet rows by slot and builtin key without a PET_IDS filter. Safe
-- when the running image has the GAME-052 and GAME-054 frames (tag v0.6.5 holds all three pets); otherwise the pets
-- are listed and sold without a picture.
-- Rollback: forward-only; a later migration may hide the pets or restore the GAME-051 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_pets_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set pets_seeded_at = now()
   where org_id = p_org and pets_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'pet', 'cat_orange',  'Orange cat',  null, false, 500, 0),
      (p_org, 'pet', 'cat_black',   'Black cat',   null, false, 500, 1),
      (p_org, 'pet', 'shiba',       'Shiba',       null, false, 500, 2),
      (p_org, 'pet', 'corgi',       'Corgi',       null, false, 500, 3),
      (p_org, 'pet', 'butterfly',   'Butterfly',   null, false, 500, 4),
      (p_org, 'pet', 'snake',       'Snake',       null, false, 500, 5),
      (p_org, 'pet', 'snowman',     'Snowman',     null, false, 500, 6),
      (p_org, 'pet', 'chibi_boy',   'Chibi boy',   null, false, 500, 7),
      (p_org, 'pet', 'coat_boy',    'Coat boy',    null, false, 500, 8),
      (p_org, 'pet', 'snake_white', 'White snake', null, false, 500, 9),
      (p_org, 'pet', 'chibi_girl',  'Chibi girl',  null, false, 500, 10),
      (p_org, 'pet', 'dress_girl',  'Dress girl',  null, false, 500, 11),
      (p_org, 'pet', 'suit_boy',    'Suit boy',    null, false, 500, 12)
    on conflict do nothing;
  end if;
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('chibi_girl', 'Chibi girl', 10),
                    ('dress_girl', 'Dress girl', 11),
                    ('suit_boy', 'Suit boy', 12)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261218120000.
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
