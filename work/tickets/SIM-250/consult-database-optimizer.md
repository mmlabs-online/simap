SIM-250 consult (db): the migration needs no DDL. I copied the SIM-178 shape, using the SiLoteri body as the base. I read the SIM-178 and SiLoteri migrations, schema-check.mjs, sql-sync.test.ts, map-items.db.test.ts, library.ts and item-spec.ts. I did not read the audit code, the layout-ai role code, or the /dev golden snapshots.

## Findings

1. **Catalog shape.**
   - `map_items` (db/migrations/20261125200000_map_items.sql:6-33) has no palette-order or "shown in palette" column. The only visibility column is `hidden boolean default false`; "shown" means `hidden = false`.
   - Palette order is not stored. `LIBRARY_ITEMS` in src/lib/map-items/library.ts:59 sorts fixtures by group, then by key.
   - Group, w and h come from the sprite registry (`spriteInfo` and `footprintOf`, library.ts:35-39), which reads src/lib/sprites/keys.json.
   - So "group/order/size" in the ticket reduces to the keys.json entry plus the position of the rows in the seed body.
2. **Constraints.**
   - No check needs widening. Key regex `^[a-z0-9]+(\.[a-z0-9]+)*$` and length ≤ 100 (map_items.sql:29-30) accept `decor.xmas.tree`.
   - `group_name` only has a non-empty and ≤ 40 characters check (map_items.sql:32).
   - The size check is w and h between 1 and 4 (map_items.sql:33), so a tree of 2 x 2 or 2 x 1 passes.
   - Custom-row checks (map_items_custom.sql:17-31) only apply to `origin = 'custom'`, and the default is `'library'`.
   - Placed fixtures reference `map_items (org_id, builtin_key)` through a foreign key (map_items.sql:150-152). Without the catalog rows, placing a new key fails with 23503, so the rows are required.
3. **Group list is TS-side.** `FIXTURE_GROUPS` in src/lib/sprites/item-spec.ts:41-69 lists the allowed fixture groups. A group missing from it is not a fixture group, so `pick()` (library.ts:62) skips the item. `ALLOWED_GROUPS` in src/lib/map-items/art.ts:8 is derived from `LIBRARY_ITEMS`.
4. **New orgs.**
   - The `members_seed_map_items_trg` trigger (map_items.sql:120-125) calls `map_items_seed(org)`. So does the seat-sets code (seat_sets.sql:41, seat_sets_harden.sql:43, seat_sets_seed_lock.sql:9).
   - The newest body is db/migrations/20261217100000_lottery_kiosk_wide.sql:36-128. It lists 85 rows, with `kiosk.lottery` as 2 x 1 and group `games`. Base the new body on this one and not on the SIM-178 file. The SIM-178 body (decor.sql:12-103) has 84 rows and 1 x 1 kiosk data. Copying it would silently revert SIM-224.
   - The seed is guarded by `insert into map_item_catalogs ... on conflict do nothing; if found then ...`. So a deleted row is never restored, and existing orgs need a separate backfill.
5. **Backfill pattern.** SIM-178 decor.sql:108-122 and SiLoteri lottery_schema.sql:297-307 use `insert ... select from map_item_catalogs c cross join (values ...) on conflict (org_id, builtin_key) do nothing`, with a name-clash fallback of `<name> (built-in)`.
   - The clash test is `device_type_key(m.name) = device_type_key(v.name)`.
   - There is no conflict target on the name, so a second clash raises 23505 and aborts the deploy.
   - This is idempotent and does not touch existing rows. The previous image ignores unknown keys because `libraryItem` returns null.
6. **Tests that pin the seed.**
   - src/server/map-items/sql-sync.test.ts:98-101: `seedRows(latestSeed)` must equal `libraryRows` in order. The `latestSeed` regex (sql-sync.test.ts:19) automatically picks the newest migration containing `function map_items_seed`. It extracts rows from the body with `/\(p_org, 'k', 'name', 'group', w, h\)/`.
   - sql-sync.test.ts:118-130 (SIM-042 backfill test): `later` is a frozen exclusion list of keys added after the SIM-042 backfill. The four new keys must be added there. `libraryRows` will contain them, but the SIM-042 backfill file does not.
   - sql-sync.test.ts:36-37 and 151-156: the pattern to copy is a frozen `SIM_250_KEYS` list, a `backfill250` file read, and a test that `backfillRows(backfill250)` equals the four `libraryRows`.
   - map-items.db.test.ts:407-408: the SIM-135 backfill test hard-codes `before` = 67 and `after` = 85. The library becomes 89 rows, so `after` becomes 89 and `before` becomes 71.
   - map-items.db.test.ts:299-353 is the SIM-178 pattern. It has a table of key/name/group/w/h/directional, a new-org test, and a backfill test that slices the migration at `migration.indexOf("insert into map_items", migration.indexOf("-- 2."))`. The new migration needs a section comment `-- 2.` before the backfill insert so that slice works.
   - Other `LIBRARY_ITEMS.length` assertions (db.test.ts:48-158) adapt on their own.
7. **schema-check.mjs.**
   - Lines 1555-1556 define `sim178Keys` and `newKeys`. The "11 SIM-042 backfill leaves existing rows unchanged" check (line 1562) excludes `newKeys` from the stage-2 snapshot. Add a `sim250Keys` list into `newKeys`, or this check fails.
   - Lines 1602-1617 hold the SIM-178 pre-existing-org check, with a row-tuple `in (...)` list and `.length === 5`. Add the same kind of check for the four new keys with `.length === 4`.
   - The seed checks near lines 3349 and 3497 and the kiosk check at line 6856 may count rows. Grep for hard-coded 85 and 84 before finishing.
8. **Group choices.** The existing precedent is a new fixture group for a new family: `games` for the kiosk, `music` for the jukebox. The 1 x 1 figures do not fit an existing group.
9. **Source of truth for the tree.** The art is 64 x 128, 2 x 4 tiles. keys.json `tiles` drives w and h, so the seed row must match whichever footprint you choose.

## Recommendations

1. **Migration.** Create `db/migrations/20261217XXXXXX_map_items_xmas.sql` (any timestamp later than 20261217100000). It is forward-only and expand-only: one replaced function body (same signature) and four inserted rows per seeded org, no DDL.
   - Start with `set local lock_timeout = '5s';` and a header comment copied from decor.sql:1-6. Say the previous image ignores the four unknown keys, and say the rollback is forward-only (a later migration restores the SIM-224 seed body and deletes the four rows, with placed fixtures first because the foreign key is `on delete restrict`).
   - Section 1: `create or replace function map_items_seed` with the full SIM-224 body plus the four new rows, 89 in all.
   - Section 2 (the comment must literally be `-- 2.`): the `insert ... select ... cross join (values ...) on conflict (org_id, builtin_key) do nothing` backfill, with the `(built-in)` clash fallback, copied from decor.sql:108-122.
2. **Group.** Use a new group `xmas`, added to `FIXTURE_GROUPS` (item-spec.ts:41), and set `"group": "xmas"` in keys.json for all four. Alternative: `decor`, which would keep the four items next to the rug family, but the palette groups by name, so a family group is clearer. Pick one name and use it identically in the seed, keys.json, FIXTURE_GROUPS, the new tests and the schema-check tuples.
3. **Row order in the seed body.** It must equal the `LIBRARY_ITEMS` order exactly: fixtures sorted by group, then key. The fixtures block ends at `window.single.top`, and floors start at `floor.carpet`.
   - With `xmas`, the rows go after `window.single.top` and before `floor.carpet`: `decor.xmas.santa`, `decor.xmas.snowman`, `decor.xmas.snowqueen`, `decor.xmas.tree`.
   - With `decor`, the rows go after `counter.coffee` and before `door`, in the same key order.
   - Names follow `mapItemName` (`.` becomes a space): `decor xmas santa`, `decor xmas snowman`, `decor xmas snowqueen`, `decor xmas tree`. All are ≤ 60 characters. The backfill `values` use the same names.
   - Seed rows are 1, 1 for the three figures. The tree is the open question below.
4. **keys.json entries.** Each entry has `dir: null`, `layer: "furniture"`, `blocks: true` and `shadow: true`, like `plant.tall` (keys.json:3319-3326) and `kiosk.lottery` (3191-3198). `tiles` is `[1,1]` for the three figures and the chosen footprint for the tree.
5. **Tree footprint.**
   - I recommend 2 x 2, anchor `[0, -64]`. Reasons: it is blocked on a small footprint of 4 tiles, and the 2-wide art does not read well on a single 1-tile-high row.
   - 2 x 1 with anchor `[0, -96]` would let avatars walk directly behind the trunk's row. 2 x 2 is the more natural footprint for a 2-wide tree with a 4-tall sprite.
   - Both pass the size check (w, h in 1..4), so this is a pure design choice, but ask Ming. The seed and backfill must carry the chosen w and h.
   - The `2 x 2` option matches `elevator` and `stairs` (circulation, 2 x 2) in the seed.
6. **R6 and audit.**
   - The seed and backfill write only rows with their own `org_id`, taken from `map_item_catalogs` or `p_org`. They never read or sum across orgs in any query (the `device_type_key` clash check is scoped `m.org_id = c.org_id`). Keep it so.
   - Seed migrations (SIM-178, SiLoteri) write no audit rows. Catalog edits by an Admin (rename, resize, hide) are audited by the existing map-items endpoints. Because the catalog route is generic, nothing new is needed unless the library-key allowlist changes. I did not read the audit code, so check that the item routes do not hard-code a key list.
7. **Tests to update.**
   - sql-sync.test.ts: add `backfill250`, `SIM_250_KEYS`, the `later` list and a test mirroring lines 151-156.
   - map-items.db.test.ts: add a `SIM_250` table, a new-org test and a backfill test mirroring lines 299-353, and change 407 and 408 to 71 and 89.
   - schema-check.mjs: add `sim250Keys` into `newKeys` (1555-1556) and add a four-row check after 1617.
   - Other tests the new library keys touch, from the grep: src/lib/map-items/library.test.ts, src/lib/sprites/item-spec.test.ts, src/lib/layout-editor/palette.test.ts, scripts/sprites/registry.test.ts (lists keys), scripts/sprites/committed-atlas.test.ts, scripts/sprites/placeholders.test.ts and the golden snapshots (editor.golden, layout.golden, placement.golden).
   - src/lib/layout-ai/brief.test.ts and compile.test.ts need a look: they decide which items the AI generator may offer, and the ticket excludes the AI generator. The new items must not be offered. Check how `itemRole` decides, and add a test like the kiosk one at brief.test.ts:33-38 if group-based roles would offer them.
8. **README.** Add an entry to db/migrations/README.md near line 271 for the new migration, in the same words as the SIM-178 entry: the four keys with group, size and the clash query.

## Risks

- **Seed revert.** If the new body is copied from the SIM-178 file, the kiosk becomes 1 x 1 for new orgs and the sql-sync test fails. Copy it from lottery_kiosk_wide.sql:36-128.
- **Seed order or group mismatch.** The sql-sync test fails (sql-sync.test.ts:98-101) and the palette sorts differently from the seed.
- **Name clash.** A second clash in one org aborts the deploy by design (23503/23505 pattern). Add the production pre-check query in the migration header and the README, as SIM-178 did, for `decor xmas ...` names and `(built-in)` variants.
- **Footprint change later.** Changing the tree's w or h after release needs a data migration like SIM-224 (the kiosk 2 x 1 fix, which moved placed fixtures and bumped `layout_version`). Decide before merge.
- **Tall sprite overhang.** A 4-tall tree overhangs walls and avatars behind it. Ming's depth-order risk is visual, not a DB issue.
- **FIXTURE_GROUPS forgotten.** The rows seed fine but `LIBRARY_ITEMS` omits the items, so the sql-sync test fails and nothing can be placed.

## Open questions

1. Tree footprint: 2 x 2 (my recommendation) or 2 x 1? Ming decides.
2. Group name: `xmas` or `decor`?
3. Should the migration filename use a specific timestamp, or the next free one after 20261217100000?
4. Do the four items stay out of the AI layout generator (the ticket says so)? If so, check that the group-based `itemRole` leaves them out.
