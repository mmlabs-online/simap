# SIM-255 consult: database (read-only)

## Findings

1. **Seed base.** The newest `map_items_seed` body is `/home/user/simap/db/migrations/20261217200100_map_items_xmas.sql:20-116`, with 89 rows. No later migration redefines it.
2. **Shape.** As in SIM-250, this needs no DDL: one `create or replace function` plus a backfill from `map_item_catalogs` (same file, `:121-134`).
3. **Count.** The merged scope adds 11 rows, 100 in all:
   - 9 decor: `banhchung`, `caudoi`, `dao`, `goat`, `lantern`, `mai`, `mam`, `phao`, `quat`
   - 2 floors: `floor.tet.blossom`, `floor.tet.red`
4. **Version order.** The migrator refuses a duplicate version (`/home/user/simap/db/migrator.js:49`) and a version older than the newest applied one (`:75`). The newest file I see is `20261222100000_wardrobe_pets_girls_suit.sql`. SIM-250 was sent to rework for a version clash (`/home/user/simap/work/tickets/SIM-250/review.md:51-64`).
5. **AI filter.** `/home/user/simap/src/lib/layout-ai/brief.ts:29` excludes only `decor.xmas.`. Floors fall through to role `floor` at `:34`, so `floor.tet.*` would be offered.
6. **Spec and ticket differ on the AI and floors.** `/home/user/simap/docs/spec-v1.md:892-900` lists `floor.tet.*` in the Tết decor bullet and says the AI generator "never places them". The ticket's acceptance criterion names only `decor.tet.*`.
7. **Spec and ticket differ on `dao`.** Spec `:894-895` says 1 x 1 and resizable. The merged ticket scope makes it 2 x 4 tall "like `decor.tet.mai`".
8. **Fixed size** is a key list at `/home/user/simap/src/lib/map-items/library.ts:19`. Any other fixture is resizable.
9. **Group.** `decor` already exists, and picture-style `.n/.e/.s/.w` keys collapse to one base key (`library.ts:29-31`). Catalog rows need no per-direction entries.
10. **Older image.** The renderer skips unknown sprites (`/home/user/simap/src/lib/sprites/placement.ts:239`), and SIM-250 accepted the same expand-only behaviour for its keys.

## Recommendations

1. **Migration** (criterion 2, R2). Add `/home/user/simap/db/migrations/<ts>_map_items_tet.sql`.
   - Pick `<ts>` later than every migration on `origin/main`, and re-check just before the PR.
   - Start with `set local lock_timeout = '5s';`.
   - Section 1 is the full 89-row SIM-250 body plus the 11 rows.
   - Section 2 is the backfill. Its comment must start with `-- 2.` (the tests slice on it). Keep the `(built-in)` fallback and `on conflict (org_id, builtin_key) do nothing`.
   - Put the name-clash pre-check query for all 11 names and their `(built-in)` forms in the header.
   - Rollback note: a later migration restores the SIM-250 body (or the then-current body without the Tết rows), removes placed fixtures first, then deletes the rows.
2. **Seed order** must equal `LIBRARY_ITEMS` (group, then key).
   - Decor goes after `counter.coffee` and before `decor.xmas.santa`, in this order: `banhchung`, `caudoi`, `dao`, `goat`, `lantern`, `mai`, `mam`, `phao`, `quat`.
   - `floor.tet.blossom` and `floor.tet.red` go after `floor.sky` and before `floor.winter.frost`.
3. **Sizes** (criterion 3). `mai` and `dao` are 2 x 2 and all others 1 x 1, in the seed, backfill and `keys.json` alike. Add `decor.tet.mai` and `decor.tet.dao` to `FIXED_SIZE_FIXTURES`.
4. **AI filter** (criterion 5, spec wins). Exclude `decor.xmas.`, `decor.tet.` and `floor.tet.`. Do not exclude `floor.xmas.*`, which is existing behaviour outside this ticket. Update the comment at `brief.ts:22` and add to the test at `/home/user/simap/src/lib/layout-ai/brief.test.ts:41`.
5. **`/home/user/simap/scripts/schema-check.mjs`** (criteria 2 and 5)
   - `:1619-1634`: 89 becomes 100, and `stage2Org` 88 becomes 99.
   - `:1652`: 88 becomes 99.
   - `:1669-1671`: add a `sim255Keys` list to `newKeys`.
   - After `:1747`: add an 11-row check for pre-existing orgs (name, group, w, h, not hidden, custom columns null).
   - `:7071`: exclude both `decor.tet.%` and `floor.tet.%`. A `decor.` filter alone would fail this check on the floors.
6. **`/home/user/simap/src/server/map-items/sql-sync.test.ts`**. Add a frozen `SIM_255_KEYS` list (all 11), add it to `later` (`:128-135`), and add a backfill-equality test like `:160-167`.
7. **`/home/user/simap/src/server/map-items/map-items.db.test.ts`**
   - `:466-467`: 71 becomes 82, and 89 becomes 100.
   - Add new-org and backfill tests like `:355-412`, including the two floors (group `floor`).
8. **R6 and audit** (criterion 5). Keep the backfill's clash lookup scoped by `m.org_id = c.org_id`. Seed migrations write no audit rows, and Admin edits go through the existing generic routes. Add one Tết case like `/home/user/simap/src/server/map-items/map-items-edit.db.test.ts:280` (rename and hide in org A, org B unchanged, resize of `mai` or `dao` refused).
9. **Docs.** Add an entry to `/home/user/simap/db/migrations/README.md` like the SIM-250 one (`:529-540`), and amend spec LAY-07 for `dao`, the added items and the final floor keys.
10. **Hand-off to SIM-260.** SIM-260 must merge after this and copy this 100-row body, not the SIM-250 one.
    - Its version must be later than this migration's.
    - `arena.pet` (group `games`) goes just before `kiosk.lottery`, giving 101 rows.
    - The counts above move again (101, 100, and 83 for the SIM-135 `before`).
    - The `:7071` exclusion also needs `arena.pet`.

## Risks

- **Silent revert.** A body copied from anything older than the previous redefinition drops rows for new orgs. This applies to SIM-255 and again to SIM-260. `sql-sync.test.ts:106-109` catches it only if `LIBRARY_ITEMS` still has those keys.
- **Name clash.** Two clashing rows in one org abort the deploy with 23505. With 11 names, run the pre-check on production first.
- **Sizes are permanent in data.** Changing `dao` or `mai` after release needs a data migration that handles placed fixtures. Settle the size before merge.
- **Rollback of the app.** An older image skips placed Tết items when drawing. I expect it to refuse saving a layout that still holds them (`/home/user/simap/src/server/layout/save.ts:180`), but I did not verify the load-then-save path.
- **Not run.** I ran no tests or database checks. The line numbers for count changes come from grep and reads of the current tree.

## Open questions

1. Is `decor.tet.dao` 2 x 2 and fixed size like `mai`? My default is yes, since the ticket says "2 x 4 tall like `decor.tet.mai`". The footprint and resize rule are not stated outright.
2. Should the AI generator skip `floor.tet.*` even though it may use `floor.xmas.*`? My default is yes, following the spec sentence. Ming can confirm at plan approval.
3. Are the floor keys exactly `floor.tet.red` and `floor.tet.blossom`, both in this migration? My default is yes, as the ticket scope says (the spec says "optionally").
