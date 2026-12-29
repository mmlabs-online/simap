-- SIM-300 (LAY-07 *Scene items: Tết bamboo bench*, D264): the `scene.tet.bench` catalog item "Tết bamboo bench"
-- (decor, 3 x 2). Expand-only (R2): one replaced seed body (same signature) and one inserted catalog row per seeded
-- org. No table, column, constraint or index changes, and no existing row is updated or deleted.
-- Previous image: ignores the unknown catalog key (libraryItem returns null). A bench placed by this image is dropped
-- on read by an older one and deleted at its next save of that room, so Admins place it only after rollout. Positions
-- are memory-only, so a restart clears its sitters.
-- One scene per room is a layout rule (422 `scene_limit`), not a database rule.
-- Pre-check before deploy (production): no org may have two rows that clash with the new default name, because a second
-- clash in one org raises 23505 and aborts the migration (a single clash gets the "(built-in)" suffix):
--   select org_id, count(*) from map_items
--    where device_type_key(name) in ('tết bamboo bench', 'tết bamboo bench (built-in)')
--    group by org_id having count(*) > 1;
-- Rollback: forward-only (R2). A later migration restores the then-current seed body without `scene.tet.bench`,
-- deletes the placed `scene.tet.bench` fixtures and then the catalog rows (layout_fixtures references map_items on
-- delete restrict). Later seed changes keep this entry.

set local lock_timeout = '5s';

-- 1. New orgs: the seed function now lists all 105 library rows, in LIBRARY_ITEMS order (the SIM-297 body plus
--    `scene.tet.bench`). The members insert trigger and the layout save call it by name, so they pick up this body.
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
      (p_org, 'counter.coffee', 'counter coffee', 'counter', 1, 1),
      (p_org, 'decor.tet.banhchung', 'decor tet banhchung', 'decor', 1, 1),
      (p_org, 'decor.tet.caudoi', 'decor tet caudoi', 'decor', 1, 1),
      (p_org, 'decor.tet.dao', 'decor tet dao', 'decor', 2, 2),
      (p_org, 'decor.tet.goat', 'decor tet goat', 'decor', 1, 1),
      (p_org, 'decor.tet.lantern', 'decor tet lantern', 'decor', 1, 1),
      (p_org, 'decor.tet.mai', 'decor tet mai', 'decor', 2, 2),
      (p_org, 'decor.tet.mam', 'decor tet mam', 'decor', 1, 1),
      (p_org, 'decor.tet.phao', 'decor tet phao', 'decor', 1, 1),
      (p_org, 'decor.tet.quat', 'decor tet quat', 'decor', 1, 1),
      (p_org, 'decor.xmas.santa', 'decor xmas santa', 'decor', 1, 1),
      (p_org, 'decor.xmas.snowman', 'decor xmas snowman', 'decor', 1, 1),
      (p_org, 'decor.xmas.snowqueen', 'decor xmas snowqueen', 'decor', 1, 1),
      (p_org, 'decor.xmas.tree', 'decor xmas tree', 'decor', 2, 2),
      (p_org, 'scene.tet', 'Tết corner', 'decor', 3, 2),
      (p_org, 'scene.tet.bench', 'Tết bamboo bench', 'decor', 3, 2),
      (p_org, 'door', 'door', 'door', 1, 2),
      (p_org, 'arena.pet', 'arena pet', 'games', 3, 2),
      (p_org, 'kiosk.lottery', 'kiosk lottery', 'games', 2, 1),
      (p_org, 'machine.tug', 'machine tug', 'games', 2, 1),
      (p_org, 'table.xidach', 'table xidach', 'games', 3, 2),
      (p_org, 'label.sign', 'label sign', 'label', 1, 1),
      (p_org, 'lamp.desk', 'lamp desk', 'lamp', 1, 1),
      (p_org, 'lamp.floor', 'lamp floor', 'lamp', 1, 1),
      (p_org, 'marker.blocked', 'marker blocked', 'marker', 1, 1),
      (p_org, 'jukebox', 'jukebox', 'music', 1, 1),
      (p_org, 'partition.glass', 'partition glass', 'partition', 1, 1),
      (p_org, 'picture.wall', 'picture wall', 'picture', 1, 1),
      (p_org, 'plant.cactus', 'plant cactus', 'plant', 1, 1),
      (p_org, 'plant.large', 'plant large', 'plant', 1, 1),
      (p_org, 'plant.small', 'plant small', 'plant', 1, 1),
      (p_org, 'plant.tall', 'plant tall', 'plant', 1, 1),
      (p_org, 'prop.keyboard', 'prop keyboard', 'prop', 1, 1),
      (p_org, 'prop.mouse', 'prop mouse', 'prop', 1, 1),
      (p_org, 'prop.mug', 'prop mug', 'prop', 1, 1),
      (p_org, 'prop.papers', 'prop papers', 'prop', 1, 1),
      (p_org, 'rack.server', 'rack server', 'rack', 1, 1),
      (p_org, 'rug', 'rug', 'rug', 2, 1),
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
      (p_org, 'floor.tet.blossom', 'floor tet blossom', 'floor', 1, 1),
      (p_org, 'floor.tet.red', 'floor tet red', 'floor', 1, 1),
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

-- 2. Orgs seeded before this migration get the row once (re-running adds none). A row already named like the new
--    default name (case- and whitespace-insensitive) gets "<name> (built-in)". The conflict target is the primary
--    key only, so a second name clash raises 23505 and aborts the migration (no silent skip).
insert into map_items (org_id, builtin_key, name, group_name, w, h)
select c.org_id, v.builtin_key,
       case when exists (select 1 from map_items m
                         where m.org_id = c.org_id and device_type_key(m.name) = device_type_key(v.name))
            then v.name || ' (built-in)' else v.name end,
       v.group_name, v.w, v.h
  from map_item_catalogs c
 cross join (values
        ('scene.tet.bench', 'Tết bamboo bench', 'decor', 3, 2)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;
