-- SIM-140.3 (LAY-07 phase 3, D151): a map_items row may be an Admin-created item (key custom.<n>), not only a library
-- item. Expand-only (R2): new columns are nullable or have a constant default (metadata-only on PG 11+, no rewrite),
-- plus named checks. Library rows are unchanged (origin 'library', the new columns null). map_items_seed is not
-- redefined. The previous image keeps working: its inserts list the six old columns and take the defaults, its toDto
-- drops any custom row (none exist before SIM-140.4), and its updates never touch the new columns.
-- Every check is null-safe: a CHECK that evaluates to NULL passes, so each uses `is not null` / `is false`.
-- `kind` is the custom item's draw layer (furniture / wall / floor, OQ-110); custom items are never seats or chairs (OQ-112).
set local lock_timeout = '5s';

alter table map_items
  add column origin text not null default 'library',
  add column kind text,
  add column blocks boolean,
  add column directional boolean,
  add column created_by uuid;

alter table map_items
  add constraint map_items_origin_check check (origin in ('library', 'custom')),
  add constraint map_items_custom_key_check check (
    (origin = 'custom') = (left(builtin_key, 7) = 'custom.')
    and (origin <> 'custom' or builtin_key ~ '^custom\.[1-9][0-9]{0,8}$')
  ),
  add constraint map_items_custom_cols_check check (
    case
      when origin = 'custom' then
        kind is not null and kind in ('furniture', 'wall', 'floor')
        and blocks is not null and directional is not null and created_by is not null
      else kind is null and blocks is null and directional is null and created_by is null
    end
  ),
  add constraint map_items_custom_floor_check check (
    kind is distinct from 'floor' or (blocks is false and directional is false and w = 1 and h = 1)
  );

-- The last custom.<n> handed out for the org; only ever incremented (SIM-140.4, under the catalog row lock).
alter table map_item_catalogs
  add column custom_seq integer not null default 0,
  add constraint map_item_catalogs_custom_seq_check check (custom_seq between 0 and 999999999);

comment on column map_items.origin is 'library = seeded library row; custom = Admin-created (D151, key custom.<n>)';
comment on column map_items.kind is 'custom items only: furniture / wall / floor = the draw layer; not ItemSpec.kind, not layout_fixtures.kind';
comment on column map_items.created_by is 'custom items only: the creating actor''s Identity sub; no FK';
comment on column map_item_catalogs.custom_seq is 'last custom.<n> number handed out for the org; never reused';
