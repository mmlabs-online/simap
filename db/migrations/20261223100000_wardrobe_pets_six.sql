-- GAME-056 (VIS-08, D237, OQ-256): Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician join the bundled
-- pets, sort 13..18, visible, 500, not recolourable. `create or replace` of wardrobe_pets_seed (the GAME-053 body: its
-- 13 rows unchanged, + 6), then a per-key backfill of marked orgs (`on conflict do nothing` on
-- wardrobe_items_org_builtin_key: never updates a row, so Admin renames, hides, prices and orders stay), then the
-- GAME-037 union for unmarked orgs. No second marker. Re-runnable.
-- Previous image: calls the same function and lists pet rows by slot and builtin key without a PET_IDS filter. The
-- frames come with GAME-055; an image without them lists and sells these pets without a picture.
-- Rollback: forward-only; a later migration may hide the pets or restore the GAME-053 body; rows are never deleted.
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
      (p_org, 'pet', 'suit_boy',    'Suit boy',    null, false, 500, 12),
      (p_org, 'pet', 'dino', 'Dino', null, false, 500, 13),
      (p_org, 'pet', 'bell_cat', 'Bell cat', null, false, 500, 14),
      (p_org, 'pet', 'bear_kid', 'Bear kid', null, false, 500, 15),
      (p_org, 'pet', 'kungfu_kid', 'Kung fu kid', null, false, 500, 16),
      (p_org, 'pet', 'detective_kid', 'Detective kid', null, false, 500, 17),
      (p_org, 'pet', 'magician', 'Magician', null, false, 500, 18)
    on conflict do nothing;
  end if;
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, 'pet', v.key, v.name, null, false, 500, v.sort
  from character_option_catalogs k
 cross join (values ('dino', 'Dino', 13),
                    ('bell_cat', 'Bell cat', 14),
                    ('bear_kid', 'Bear kid', 15),
                    ('kungfu_kid', 'Kung fu kid', 16),
                    ('detective_kid', 'Detective kid', 17),
                    ('magician', 'Magician', 18)) v(key, name, sort)
 where k.pets_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261222100000.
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
