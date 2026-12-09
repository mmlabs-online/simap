# SIM-167 consult: database-optimizer

## Findings

Nothing was edited. SIM-153's pattern is a single migration with two parts. The 79 and 61 counts below are the numbers the existing tests hard-code, and the library will go to 84.

**Migration structure** (`db/migrations/20261208170000_music.sql`)
- Part 1 is `create or replace function map_items_seed(p_org uuid)`. It lists every library row in `LIBRARY_ITEMS` order, as `(p_org, 'key', 'name', 'group', w, h)`, inside `insert into map_item_catalogs ... on conflict do nothing; if found then insert ... on conflict do nothing`.
- Part 2 is a backfill: `insert into map_items ... select from map_item_catalogs c cross join (values (...)) v(builtin_key,name,group_name,w,h) on conflict (org_id, builtin_key) do nothing`.
- The `case when exists (... device_type_key(m.name) = device_type_key(v.name)) then v.name || ' (built-in)'` clause handles name clashes.
- Other migrations (`seat_sets`, `seat_sets_harden`, `seat_sets_seed_lock`) only call `map_items_seed` by name, so redefining it once is enough.

**Constraints that matter** (`20261125200000_map_items.sql`)
- Primary key `map_items_pkey (org_id, builtin_key)`. This is the backfill's `on conflict` arbiter, and it is what makes a second run a no-op.
- Unique index `map_items_org_name_key (org_id, device_type_key(name))`, so names are unique per org after normalisation.
  - The `exists` clash check reads the pre-statement snapshot. It does not see the other new rows in the same `INSERT`, so the five new names must be mutually distinct and distinct from all 79 existing names. `plant large` and `plant small` already exist, so "cactus" and the tall plant must not normalise to them.
  - Use names like `plant cactus` and `plant tall`, following the dotted-key-to-spaced-name convention. For example, `rug` becomes name `rug`, `picture.wall` becomes `picture wall`, and `counter.coffee` becomes `counter coffee`.
  - Pick the final names and keys once. Keys are permanent after release.
- The backfill's `on conflict` target is the primary key only. A second name clash for the same key, such as an existing `rug (built-in)` or a custom item (migration `20261207120000_map_items_custom`) already named `rug`, raises 23505 and aborts the deploy. This is by design in SIM-153.
- The seed uses only `org_id, builtin_key, name, group_name, w, h`. `origin`, `kind`, `blocks` and `directional` come from defaults or `LIBRARY_ITEMS`. Do not add columns to the insert.

**Placement rule**
- Name the file with a timestamp after `20261208170000`, e.g. `20261209xxxxxx_map_items_decor.sql`. `sql-sync.test.ts` picks the newest file containing `function map_items_seed` by filename sort, and requires it to equal `LIBRARY_ITEMS`.

**Tests that need updating**
- `src/server/map-items/sql-sync.test.ts`:
  - Line 93: add the five keys to `later`.
  - Add a `backfill167` constant and a test that its rows equal the five `LIBRARY_ITEMS` rows.
  - The first-seed 53 count stays.
  - The `backfillRows` regex `('key','name','group',w,h)` matches only the cross-join values list, so keep that exact formatting.
- `src/server/map-items/map-items.db.test.ts`:
  - Add a seeded-org test per new key (name, group, w, h, `hidden` false, `kind`, `directional` and `fixedSize`), modelled on the SIM-153 jukebox test at line 233.
  - Add a backfill test modelled on lines 247-283. Slice from `insert into map_items` after the `-- 2.` marker, delete the five rows, run the backfill twice, expect exactly one row each, then rename `plant.small` to `' Rug '` and expect `rug (built-in)`.
  - Line 337-338 hard-codes `before = 61` and `after = 79` in the SIM-135 test. Both change: `after` becomes 84, and `before` becomes 61+5, unless the five new rows are also deleted in that test.
- `scripts/schema-check.mjs`:
  - Lines 975-989: the three "79" counts become 84.
  - Line 1023: add the five keys to `newKeys`. Otherwise the "leaves existing rows unchanged" check at 1025 fails.
  - After line 1068, add a section "11 SIM-167 decor keys on pre-existing orgs". For each key it should check name, group, w, h, `not hidden`, `origin='library'`, and `kind`, `blocks`, `directional` and `created_by` null. It should also check exactly one row per key.
  - Lines 2950 and following use the clash path via `map_items_seed`. Check the numbering convention and that nothing else depends on 79.
  - Optionally add an idempotency check that re-runs the backfill SQL.
- Also grep for other hard-coded `79` or `LIBRARY_ITEMS.length`. `layout.db.test.ts`, `rooms.db.test.ts` and `library.test.ts` appeared in the jukebox grep.

## Recommendations
1. Write one forward-only migration, `20261209...`, with the same header style as SIM-153. It should declare itself expand-only: one function body replaced with the same signature, plus inserted rows, no DDL, no update or delete.
2. Start with `set local lock_timeout = '5s';`.
3. Use `-- 1.` for the seed function and `-- 2.` for the backfill. The DB test slices on the `-- 2.` marker.
4. Copy the 84-row seed body verbatim with the five new rows inserted at the same positions as in `LIBRARY_ITEMS`. The test checks order. A sensible choice is to append after `chair.office`, matching how SIM-153 and the chair rows were placed, or group with plants and walls. Whatever is chosen, `LIBRARY_ITEMS` must match exactly.
5. Backfill with the same cross-join values template, with all five keys in one `INSERT`. Group values:
   - Plants use group `plant`.
   - The wall picture uses a group like `picture` or `decor`.
   - The rug uses a group like `rug` or `floor-decor`.
   - The counter uses a group like `counter`.
   - Keep each group name within `MAP_ITEM_LIMITS.group` and consistent with `FIXTURE_GROUPS` in `layout.ts`.
6. Do not touch `blocks` or `directional` in SQL. These come from the library or the `item-spec` registry, so the planner's rug-layer decision is purely TS and sprite-side with no DB impact.
7. Expand-only compatibility with the previous image: unknown `builtin_key` rows are dropped by `libraryItem` returning null, as it was for `jukebox`. State this in the header. Mention the rollback note (a later migration restores the previous seed body, and placed fixtures must be removed first because of `on delete restrict`).
8. Add a README entry in `db/migrations/README.md` after the SIM-153 entry near line 237. Include the pre-deploy production query for clashes, e.g. `select org_id, name from map_items where device_type_key(name) in (...5 names..., and their '(built-in)' forms)`.
9. Update the `docs/spec-v1.md` library keys line (ticket scope note), and keep the key list frozen in the tests, as `SIM_135_KEYS` is.

## Risks
- **Name clash abort.** A custom (Admin-created) item or a renamed library item named like a new default gets `(built-in)`. A second clash aborts the whole deploy with 23505. Run the check query against production first.
- **Name collision inside the batch.** Two new names normalising to the same `device_type_key` would pass the `exists` check and then fail on the unique index.
- **Test and snapshot drift.** Hard-coded 79 and 61, the `newKeys` list and the golden snapshots (`editor.golden`, `layout.golden`, `placement.golden`) all change together.
- **Seed and library mismatch.** If order, group or size differs between `LIBRARY_ITEMS` and the seed body, `sql-sync.test.ts` fails. This includes the wall picture's 1x1 DB size even though it has no tile footprint in the sprite registry. The DB row needs w/h, and `clock.wall` is 1x1 in the seed.
- **Deleted rows stay deleted.** An Admin who deleted a catalog row will not get it back, but also will not get these new rows if they delete them after backfill. That is accepted behaviour. A catalog with no marker row is seeded on first member insert.
- **Unreleased key rename.** Keys cannot be renamed after merge.

## Open questions
- Final key names and groups: planner to decide; the rug and wall picture especially depend on whether new `FIXTURE_GROUPS` are needed in `src/lib/validate/layout.ts`.
- Does `library.test.ts` or any other test hard-code 79 or a group list? Grep it before planning.
- Should the migration also be mentioned in `docs/spec-v1.md` data-model text beyond the library keys line?
