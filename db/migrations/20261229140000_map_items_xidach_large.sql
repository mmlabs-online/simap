-- SIM-302 (GAM-13 *Fixture*, LAY-07 *Xì dách table*, D269): the `table.xidach.large` catalog item "table xidach large"
-- (games, 7 x 5: a 5 x 3 table top with 7 chairs) and the size check relaxed for that key only; every other item stays
-- within 4 x 4. Expand-only (R2): one replaced check that accepts every existing row, one replaced seed body (same
-- signature) and one inserted catalog row per seeded org. No existing row is updated or deleted.
-- Previous image (after a rollback):
--   * it does not know the key: it leaves the row out of the Map items list and the table out of the room on read;
--     every other fixture of that room still shows;
--   * the next layout save of that room DELETES the placed table;
--   * at the new table nobody can open a round or bet. A round without a bet is closed and its bank returned. A round
--     with a bet is still dealt and paid at its deadline;
--   * until SIM-304 nobody can place the table, so a rollback of this release loses nothing.
-- One xì dách table per room, old or new, is a layout rule (422 `xidach_table_limit`), not a database rule.
-- Pre-check before deploy (production): no org may have two rows that clash with the new default name, because a second
-- clash in one org raises 23505 and aborts the migration (a single clash gets the "(built-in)" suffix):
--   select org_id, count(*) from map_items
--    where device_type_key(name) in ('table xidach large', 'table xidach large (built-in)')
--    group by org_id having count(*) > 1;
-- Rollback: forward-only (R2). A later migration deletes the placed `table.xidach.large` fixtures, then the catalog
-- rows (layout_fixtures references map_items on delete restrict), then restores the then-current seed body without the
-- key and the old size check. Later seed changes keep this entry.

set local lock_timeout = '5s';

-- 1. Before any 7 x 5 row is written: only `table.xidach.large` may be 7 x 5, and it has no other size. The catalog is
--    small (about 105 rows per org), so the exclusive lock and the re-check are short.
alter table map_items
  drop constraint map_items_size_check,
  add constraint map_items_size_check check (
    case when builtin_key = 'table.xidach.large' then w = 7 and h = 5
         else w between 1 and 4 and h between 1 and 4 end);

-- 2. New orgs: the seed function now lists all 106 library rows, in LIBRARY_ITEMS order (the SIM-300 body plus
--    `table.xidach.large`). The members insert trigger and the layout save call it by name, so they pick up this body.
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
      (p_org, 'table.xidach.large', 'table xidach large', 'games', 7, 5),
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

-- 3. Orgs seeded before this migration get the row once (re-running adds none). A row already named like the new
--    default name (case- and whitespace-insensitive) gets "<name> (built-in)". The conflict target is the primary
--    key only, so a second name clash raises 23505 and aborts the migration (no silent skip). `hidden` keeps its
--    default false, also in an org that hid the old table.
insert into map_items (org_id, builtin_key, name, group_name, w, h)
select c.org_id, v.builtin_key,
       case when exists (select 1 from map_items m
                         where m.org_id = c.org_id and device_type_key(m.name) = device_type_key(v.name))
            then v.name || ' (built-in)' else v.name end,
       v.group_name, v.w, v.h
  from map_item_catalogs c
 cross join (values
        ('table.xidach.large', 'table xidach large', 'games', 7, 5)
      ) as v(builtin_key, name, group_name, w, h)
    on conflict (org_id, builtin_key) do nothing;
