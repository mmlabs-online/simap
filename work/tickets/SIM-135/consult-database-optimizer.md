# SIM-135 consult — database-optimizer (2026-12-06)

FINDINGS
- SIM-042 precedent (db/migrations/20261126120000_map_items_new_builtin.sql): (1) `create or replace function map_items_seed` listing ALL library rows in LIBRARY_ITEMS order (new-org path; seed only inserts when map_item_catalogs insert `found`; members trigger and layout save call it by name); (2) backfill `insert ... select ... from map_item_catalogs c cross join (values ...) v ... on conflict (org_id, builtin_key) do nothing`, with a `case when exists (name clash via device_type_key) then name || ' (built-in)'` guard.
- Sync test (src/server/map-items/sql-sync.test.ts): latest migration defining map_items_seed (by sorted filename) must equal LIBRARY_ITEMS exactly (regex `(p_org,'k','name','group',w,h)`); first migration seed has 53 rows; SIM-042 backfill values must equal "LIBRARY_ITEMS minus first-migration seed". The third test WILL BREAK once the 18 floors join the library (the expected list would then include them). Change it to "library minus first seed minus SIM-135 keys" and add a separate SIM-135 backfill check (last 18 floor rows) plus latest-seed == LIBRARY_ITEMS.
- Order column: none. map_items PK is (org_id, builtin_key); no sort column. Order only matters as row order in the seed `values` list = LIBRARY_ITEMS order (seats, fixtures, floors, chairs; floors sorted by plain string compare of key). New keys interleave with the 4 existing floors (e.g. floor.grey/mint between floor.carpet.alt and floor.lavender; floor.xmas.* after floor.wood), so regenerate the whole list from LIBRARY_ITEMS; do not append. Palette sorts by name at read time (palette.ts:61). No new column needed.
- Counts: 59 rows now -> 77. library.test.ts:42 hardcodes 59 (unique deviceTypeKey count); SQL comment says 59. Update both.
- Idempotency: already satisfied by create-or-replace + on conflict (org_id, builtin_key) do nothing; migrator is forward-only so it runs once; test by running the backfill SQL twice in pnpm test:db.
- Name uniqueness: unique index map_items_org_name_key on (org_id, device_type_key(name)) (case/space-insensitive); name check btrim<>'' and <=60 chars. Backfill's `(built-in)` suffix handles a clash with an Admin-renamed item, but the conflict target is the PK only, so a second clash (e.g. org already has both "Mint" and "Mint (built-in)") raises 23505 and aborts the migration (intentional per SIM-042, but a deploy-time hazard). Readable names ("Mint", "Sky", "Frost 2027") clash more likely than key-derived ones ("floor mint").
- Readable default names: feasible in SQL (literal name column), BUT names are derived in TS: `mapItemName(key)` = key.replace(/[._]/g,' ') drives LIBRARY_ITEMS[].name, `resetMapItem` (src/server/map-items/edit.ts:275 `next.name = mapItemName(key)`), the sync test, and library.test.ts:35-38,111. Seeding "Mint" in SQL while TS yields "floor mint" would fail the sync test and make Reset silently rename back to "floor mint". Needs a small DEFAULT_NAMES override map for the 18 keys in src/lib/map-items/library.ts applied in make(); resetMapItem should use lib.name instead of mapItemName(key). Existing 4 floors keep "floor wood/carpet/carpet alt/lavender" (renaming them would be an update of existing rows, not expand-only), so the picker would mix styles.
- Key-derived fallback is valid: all 18 keys match builtin_key regex ^[a-z0-9]+(\.[a-z0-9]+)*$ and names are well under 60 chars.

RECOMMENDATIONS
1. New db/migrations/<ts>_map_items_more_floors.sql (ts later than 20261126120000, High path -> plan-approval): header comment (SIM-135, D73, expand-only, keys permanent since layout_fixtures.sprite_key is on delete restrict); create or replace map_items_seed with all 77 rows generated from LIBRARY_ITEMS; backfill insert-select over map_item_catalogs x 18 values, on conflict (org_id, builtin_key) do nothing, with the same (built-in) clash guard.
2. Add DEFAULT_NAMES override in library.ts (if readable names chosen); resetMapItem uses lib.name; update library.test.ts (77, readable-name assertions, line 111).
3. Update sql-sync.test.ts as described above.
4. pnpm test:db cases: existing orgs get exactly 18 new rows (group floor, 1x1, not hidden, no art); new org gets 77; backfill twice -> no duplicates; org with pre-existing item named like a new default gets "(built-in)" and migration doesn't abort; existing rows unchanged.
5. Freeze the 18 keys in the plan before generating the migration (keys are permanent once released).

RISKS
- Renaming a key after release leaves an orphan row/reference.
- Seed text, LIBRARY_ITEMS and backfill drifting apart (sync tests are the guard).
- Second name clash aborts the migration at deploy.
- Old image: reads rows by key, so should keep working (expand-only); I did not verify the old picker's handling of unknown floor keys.

OPEN QUESTIONS
1. Readable names via DEFAULT_NAMES override (touches library.ts, edit.ts Reset, tests) or key-derived names? Exact strings if readable?
2. Accept the style mix with the 4 existing floors (recommended) or rename them in a separate non-expand data migration?
3. Are the 18 proposed keys final?

Files: db/migrations/20261126120000_map_items_new_builtin.sql, db/migrations/20261125200000_map_items.sql, src/server/map-items/sql-sync.test.ts, src/lib/map-items/library.ts, src/server/map-items/edit.ts, work/tickets/SIM-135/ticket.md
