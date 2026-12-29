# Consult: database-optimizer (SIM-302)

## Findings

**1. Size check and seed**
- The only DB size limit is `map_items_size_check` (`db/migrations/20261125200000_map_items.sql:33`).
- The newest seed body is `20261229130000_map_items_scene_tet_bench.sql:21-133` (105 rows).
- App limits: `sizeMax: 4` (`src/lib/map-items/types.ts:10`) is used by PATCH (`src/lib/validate/map-item.ts:36`) and by the size select (`src/ui/mapItems/MapItemEditorDetails.tsx:16-19,69`). A fixed 7 × 5 item has no matching option there.

**2. Palette**
- The palette skips only `hidden` rows (`src/lib/layout-editor/palette.ts:59`).
- `hidden` belongs to the Admin, who can unhide, and Reset sets it false (`src/server/map-items/edit.ts:277`). So a data update cannot meet "cannot be placed again".
- The save already allows stored copies of a hidden key and refuses extra ones (`src/server/layout/save.ts:291-317`).

**3. Old image**
- It drops the unknown row from the catalog (`src/server/map-items/map-items.ts:93-94`) and the fixture on read (`src/lib/sprites/item-spec.ts:218-224`).
- The room's next save deletes it (`save.ts:217-222`).

**4. One-key assumptions**
- `src/lib/validate/layout.ts:185` (limit) and `src/lib/sprites/xidach.ts:15` (rect, used by `CheckinPage.tsx:633` and `RoomMap.tsx:628`).
- `src/server/xidach/settle.ts:37-38,92,105`, `settings.ts:35-37`, `store.ts:92` and `read.ts:78`.
- `src/lib/layout-ai/brief.ts:39` (AI exclusion).
- The schema has one live round per room (`20261229100000_xidach.sql:90`). Rounds and participants store no table key or tile.

## Recommendations

**Migration** (for example `20261230090000_map_items_xidach_large.sql`, sorting after the bench one):
```sql
set local lock_timeout = '5s';
alter table map_items drop constraint map_items_size_check,
  add constraint map_items_size_check check (
    (w between 1 and 4 and h between 1 and 4)
    or (builtin_key = 'table.xidach.large' and w = 7 and h = 5));
```
- A plain drop and add is enough. It takes ACCESS EXCLUSIVE and scans `map_items` (about 100 rows per org), held to commit. NOT VALID in the same file gains nothing.
- Copy the bench seed body and add `(p_org, 'table.xidach.large', 'table xidach large', 'games', 7, 5)` after `table.xidach`. Keep the old row, which `toDto` and rollback need.
- Backfill as at bench lines 138-148: `(built-in)` suffix, `on conflict (org_id, builtin_key) do nothing`. A second clash aborts.
- Production pre-check:
```sql
select org_id, count(*) from map_items
 where device_type_key(name) in ('table xidach large','table xidach large (built-in)')
 group by org_id having count(*) > 1;
```

**Retiring the old item (AC4)**
- Use a code-level retired set, with no data update.
- Filter it in the palette (both `paletteEntries` and the catalog palette), and treat it like `hidden` in `refuseNewHidden`.
- A room with an old table still saves and can move it. Renamed, hidden or edited rows stay as they are.
- While SIM-303/304 are pending, one constant should keep the new key retired (palette and server) and flip to retiring the old one.

**Code**
- Add the new key to `LIBRARY_ITEMS` and `FIXED_SIZE_FIXTURES` (`src/lib/map-items/library.ts:23-34`), and give the size select a 7/5 option for it.
- Define both keys once. Use `= any($n::text[])` in SQL and return the sprite key from the table lookup, so geometry can branch.
- In the Xì dách settings list, group by room and add a `smallTable` flag for the hint.

**Swap during a round (AC3)**
- The save deletes and reinserts in one transaction, so no reader sees a room without a table.
- No round data needs changing, provided every lookup accepts both keys. Otherwise a swap closes a round with no bet and blocks further bets.

**Rollback header (AC7)**
- The old image shows the other fixtures, hides the large table, and deletes it at that room's next save.
- A round with no bet at it is closed and the bank returned (`settle.ts:30-38`). A round with a bet settles at its deadline.
- Restoring the old check needs the placed fixtures and catalog rows deleted first.
- 0.7.7 and current main treat the row the same way. The migration is expand-only, including while the old image runs.

## Risks
- A browser tab loaded before the deploy may drop a newly placed large table and delete it on save.
- After a swap, reach is measured from the new footprint (`rounds.ts:337`). Players who have not moved could be out of reach mid-round.
- `blocks` is one flag per item (`item-spec.ts:32`), so the 13 open tiles need a per-tile mask in the walk grid and reach logic.
- Admin custom art on the new item would replace the separately drawn chairs and break draw order.
- Tests that will need updates: `src/lib/map-items/library.test.ts:83,319`, `src/server/map-items/sql-sync.test.ts:154-174`, and probably the snapshots.

**DB tests**
- Existing and new orgs get exactly one 7 × 5 row; a second seed call adds none.
- 7 × 5 is accepted only for this key. Other library and custom rows at 5 wide, and this key at other sizes, get 23514.
- Name clash suffix.
- A stored old table saves and moves; a new or extra copy is refused. Old plus new gives `xidach_table_limit`.
- An old-to-new swap in betting (with and without a bet) and in players keeps the round. Removal still stops it.
- The settings list marks small tables.

## Open questions
- If an org hid the old table, should the new one start hidden? My default is no: show it, and note this for Ming.
- Should custom art be refused for `table.xidach.large`? I recommend yes.

I read code only and ran nothing. I did not inspect the 0.7.7 tag itself; statements about it come from code on this checkout and the ticket notes.
