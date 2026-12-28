-- GAME-058 (VIS-06, PTS-09, D251): three áo dài outfits and two Tết headpieces join the bundled clothing, visible, 200
-- cookies. `create or replace` of wardrobe_items_seed (the GAME-037 body: its 7 rows unchanged with price null, + 5),
-- then a per-key backfill of marked orgs (`on conflict do nothing` on wardrobe_items_org_builtin_key: never updates a
-- row, so Admin edits stay), then the org union for unmarked orgs. Re-runnable.
-- Previous image: calls the same function and lists items by slot without a key filter. The frames come with GAME-057;
-- an image without them lists and sells these items but draws the base clothes.
-- Rollback: forward-only; a later migration may hide the items or restore the GAME-037 body; rows are never deleted.
set local lock_timeout = '5s';

create or replace function wardrobe_items_seed(p_org uuid) returns void language plpgsql as $$
begin
  perform character_options_seed(p_org);
  update character_option_catalogs set wardrobe_seeded_at = now()
   where org_id = p_org and wardrobe_seeded_at is null;
  if found then
    insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort) values
      (p_org, 'outfit',   'uniform-red',    'Red uniform',    null,   false, null, 0),
      (p_org, 'outfit',   'uniform-orange', 'Orange uniform', null,   false, null, 1),
      (p_org, 'outfit',   'casual',         'Casual',         null,   true,  null, 2),
      (p_org, 'outfit',   'ao-dai-red',     'Red áo dài',     null,   false, 200,  3),
      (p_org, 'outfit',   'ao-dai-men',     'Men''s áo dài',  null,   false, 200,  4),
      (p_org, 'outfit',   'ao-dai-colour',  'My colour áo dài', null, true,  200,  5),
      (p_org, 'headwear', 'peaked-cap',     'Peaked cap',     'trim', false, null, 0),
      (p_org, 'headwear', 'baseball-cap',   'Baseball cap',   'trim', false, null, 1),
      (p_org, 'headwear', 'khan-dong',      'Khăn đóng',      'full', false, 200,  2),
      (p_org, 'headwear', 'khan-man',       'Mấn',            'full', false, 200,  3),
      (p_org, 'face',     'glasses',        'Glasses',        null,   false, null, 0),
      (p_org, 'face',     'sunglasses',     'Sunglasses',     null,   false, null, 1)
    on conflict do nothing;
  end if;
  perform wardrobe_pets_seed(p_org);
end
$$;

insert into wardrobe_items (org_id, slot, builtin_key, name, hair_mode, recolourable, price, sort)
select k.org_id, v.slot, v.key, v.name, v.hair_mode, v.recolourable, 200, v.sort
  from character_option_catalogs k
 cross join (values ('outfit',   'ao-dai-red',    'Red áo dài',       null,   false, 3),
                    ('outfit',   'ao-dai-men',    'Men''s áo dài',    null,   false, 4),
                    ('outfit',   'ao-dai-colour', 'My colour áo dài', null,   true,  5),
                    ('headwear', 'khan-dong',     'Khăn đóng',        'full', false, 2),
                    ('headwear', 'khan-man',      'Mấn',              'full', false, 3))
            v(slot, key, name, hair_mode, recolourable, sort)
 where k.wardrobe_seeded_at is not null
on conflict do nothing;

-- Unmarked orgs: same org union as 20261223100000.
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
