Status: READY

# Plan — SIM-302: Bigger xì dách table with chairs: item and placement (GAM-13, LAY-07)

## Scope summary
`docs/spec-v1.md`:
- GAM-13 *Fixture* (:4220-4224): "One item of **7 × 5 tiles**: a 5 × 3 table top in the middle and 7 chairs around it, seeded per org by an expand-only migration (R2, High path) under the new library key `table.xidach.large`. Palette group "games", not directional, fixed size, at most one xì dách table per room, old or new, in any number of rooms (422 `xidach_table_limit`, OQ-358). The LAY-08 AI generator never places it."
- GAM-13 *Chairs* (:4225-4238): the seven tiles, and "The table top and the chairs block walking; the other 13 tiles are open floor that anyone may walk on, but no other fixture or seat may stand there."
- GAM-13 *Room behind the banker* (:4239-4241): "the editor warns "The banker cannot reach their chair. Leave a free row above the table." and still saves".
- GAM-13 *Old 3 × 2 tables* (:4242-4246): "stays where it is and is played as before [...] It leaves the palette when the new item appears and cannot be placed again; saving a room that already has one still works. The **Xì dách** section marks each room that has one: "Small table without chairs. Replace it with the new one to sit around it." Replacing it in one layout save counts as moving the table (*Stopping*)."
- GAM-13 *Stopping* (:4254-4257): "Moving the table inside its room stops nothing."
- LAY-07 *Xì dách table* (:892-898): "Only this built-in item may be larger than 4 × 4 tiles; every other item, Admin-made ones included, keeps that limit."
- GAM-15 *Where* (:4282-4284): the reach of 2 tiles, checked at open and bet. D269; OQ-394, OQ-396, OQ-397 at their defaults.

**One thing the ticket asks that this ticket does not switch on.** AC4 says the old table is "no longer offered in the palette". The new table stays unavailable until SIM-304, so `main` can be released at any time. Until then the old table is still offered and the hint is not shown, because it tells Admins to use an item they cannot place. This ticket builds and tests both states behind one constant; SIM-304 flips it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Seeded in every org, old and new, by a forward-only migration; other items stay within 4 × 4, in the database too | `sql-sync.test.ts`, `map-items.db.test.ts` (backfill, new org, size check), `pnpm schema:check` (106 rows) |
| 2 | Chairs as in the GAM-13 table; top and chairs block, 13 tiles walkable, no other fixture or seat on them | `xidach.test.ts` (22 blocked, 13 open), `walk-path.test.ts`, `layout.test.ts` (rug, wall item, plant, door and seat refused on every open tile) |
| 3 | One table per room, old or new; a swap in one save counts as a move and a round goes on | `layout.test.ts` (old+old, new+new, old+new), `layout.db.test.ts` (swap during a round, with the new table offered) |
| 4 | Old table looks and plays as before and its room saves; not offered; hint shown | Existing old-table tests pass unedited in their expectations. `palette.test.ts`, `layout.db.test.ts` and `XidachSection.test.tsx` test **both** states of the constant. In the shipped state the old table is still offered (see above) |
| 5 | No free tile above columns 2 to 4: warning, still saves | `reachability.test.ts`, `EditorWarnings.test.tsx`, a screenshot of the editor |
| 6 | A full round opened, bet on, played and revealed from up to 2 tiles away | `rounds.db.test.ts` and `play.db.test.ts` at the large table: reach 2 ok, reach 3 refused, through to the reveal. `/dev/xidach/map?table=large` for the map |
| 7 | Previous image after a rollback: other fixtures still show; written in the header | Migration header, read by the reviewer; `resolve-layout.test.ts` with a lookup that does not know the key (stands in for the previous image, which is not run) |

## Ming verification after merge
None for this ticket: nothing new can be placed until SIM-304. Before the production deploy, the pre-check query below is run by whoever deploys.

## Choices for Ming (gate: plan-approval)
| # | Choice | Default | Alternative |
|---|---|---|---|
| 1 | When Admins can place the new table | Only from SIM-304, when sitting works. The old one stays available until then | Offer it now, without sitting |
| 2 | An org that hid the old table in Map items | The new one is shown in the palette, as every new item | Copy the hidden setting |
| 3 | Own picture for the new table | Not allowed: one picture cannot be drawn both behind and in front of people | Allow it and accept people drawn wrongly |
| 4 | Rugs, wall pictures and other flat decor on the set's 7 × 5 tiles | Refused, as the spec says "no other fixture". Floor colours are still allowed | Allow flat decor |
| 5 | Warning about other chairs | Banker only, as in the spec | Warn for every chair (see Assumptions for how often it matters) |

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261229140000_map_items_xidach_large.sql` (new) | Size check, seed body, backfill, header | AC1, AC7 | **Yes** (`**/*.sql`) |
| `db/migrations/README.md` | One entry for the migration and the changed check | Convention | **Yes** (`db/migrations/**`) |
| `src/lib/sprites/xidach.ts` | `XIDACH_LARGE_KEY`, `XIDACH_TABLE_KEYS`, `OFFERED_XIDACH_TABLE`, `retiredXidachTable()`, `XIDACH_CHAIRS`, `footprintBlocks()`, `coversXidachSet()`; `xidachTableRect` finds both and returns `key` | One home for table facts; stays a leaf | No |
| `src/lib/sprites/keys.json` (next to :4594) | `table.xidach.large`: games, 7 × 5, blocks, `shadow` false | AC1 | No |
| `src/lib/map-items/library.ts` (:23-34) | Large key in `FIXED_SIZE_FIXTURES` | Fixed size | No |
| `src/lib/map-items/art.ts` (:19-29) | `customArtAllowed(item)`; `artDirAllowed` is false for the large key | Choice 3, used by `edit.ts` and `image.ts` | No |
| `src/lib/sprites/walk-path.ts` (:60-75 only) | Fill skips the open tiles of the large set | AC2 | No |
| `src/lib/sprites/resolve-layout.ts` (after :147) | Drop a stored non-blocking fixture under the large set | Keeps "never yields a layout that `checkLayoutRules` refuses" | No |
| `src/lib/validate/layout.ts` (:13, :185-186, :293-303) | Limit counts both keys; non-blocking fixture on the set is `layout_overlap` | AC2, AC3 | No |
| `src/lib/layout-ai/brief.ts` (:39) | Leave out both keys | Never AI-placed | No |
| `src/lib/layout-editor/palette.ts` (:54-60) | `catalogPalette(items, offered = OFFERED_XIDACH_TABLE)` skips the retired key | AC4 | No |
| `src/lib/layout-editor/reachability.ts` | `bankerBlocked(draft, specs)`, its own function like `lobbyNoDoor` | AC5 | No |
| `src/ui/roomlayout/EditorWarnings.tsx` | `bankerBlocked` prop and line | AC5 | No |
| `src/ui/roomlayout/LayoutEditor.tsx` (:308-312, :444-449) | Compute and pass it | AC5 | No |
| `src/ui/copy/roomlayout.ts` (:208-216) | Warning text | AC5 | No |
| `src/server/layout/save.ts` (:59-65, :186, :291-299) | `offered` parameter; retired key joins the `hidden` set before the early return | AC4 on the server | No |
| `src/server/pet-battle/arena.ts` (:12-37, :56) | `findRoomFixture` takes keys; `sprite_key = any($2::text[])` | Shared lookup | No |
| `src/server/xidach/store.ts` (:92) | Pass both keys | AC6 | No |
| `src/server/xidach/read.ts` (:78) | Pass both keys | AC6 | No |
| `src/server/xidach/settle.ts` (:26-38, :92, :105) | `f.sprite_key = any($2::text[])` and the array parameter | A round at the new table must not be closed as "no table" | No |
| `src/server/xidach/settings.ts` (:24-40) | Both keys, one row per room, `small` = old key | Hint | No |
| `src/lib/xidach/settings.ts` (:5) | `small: boolean` on `XidachTable` | Hint | No |
| `src/ui/gaming/xidach-api.ts` (:22-50) | Copy `small`; a missing field reads as false | Old server during a rollout | No |
| `src/ui/gaming/XidachSection.tsx` (:96-118) | Hint per small room, only when the large table is offered | AC4 | No |
| `src/ui/copy/xidach.ts` (:28-50) | Hint text | AC4 | No |
| `src/ui/mapItems/MapItemEditorDetails.tsx` (:16-19, :65-79) | A fixed-size item lists its own size as the only option | 7 and 5 are not in the 1-4 list | No |
| `src/ui/mapItems/MapItemEditorAppearance.tsx` (:141-215) | One line of text instead of the picture controls when `customArtAllowed` is false | Choice 3 | No |
| `src/ui/copy/mapItems.ts` | That text | Choice 3 | No |
| `src/lib/xidach/table-art.ts` (:126-138) | `cardTable(rect)`: where the 3 × 2 card area lies and its depth line; `cardOccluders` uses it | AC6 on the map | No |
| `src/ui/roomlayout/XidachCards.tsx` (:36-74) | `line` prop instead of `table.y + table.h` | Otherwise the set's own picture erases the cards | No |
| `src/ui/roomlayout/RoomMap.tsx` (:627-630, :685, :878-886, :994-1005) | Use `cardTable` for the cards | AC6 on the map | No |
| `scripts/sprites/placeholders.mjs` (:463-476) | Simple placeholder, clear on the 13 open tiles | Ticket scope | No |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas` | One new frame | No |
| `scripts/schema-check.mjs` (:1712-1726, :1787, :1994-1998, :7289) | 105 to 106 rows; 7 × 5 cases | Seed count | No |
| `scripts/sprites/fixtures/atlas-before-sim-302.json` (new) | The atlas frames before this ticket | Old frames unchanged | No |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | `?table=large` | Screenshots | No |
| `docs/spec-v1.md` | The corrections listed under Approach 9 | Spec is the source of truth | No |
| `work/tickets/SIM-302/screenshots/*` (new) | Editor with warning; round at the new table; old table; desktop and 390 px | UI PR rule | No |

Test files are listed under *Tests to write*. `src/ui/checkin/CheckinPage.tsx` needs no change: it uses `xidachTableRect`, whose result only gains a field.

## Data model / migration
`20261229140000_map_items_xidach_large.sql`. The newest file in this checkout is `20261229130000_map_items_scene_tet_bench.sql`. I could not list `origin/main`, so **before naming the file run** `git fetch origin main && git ls-tree --name-only origin/main db/migrations/ | tail -3` and take a later timestamp if needed; check again just before the merge.

Order inside the file (the check must be relaxed before any 7 × 5 row is written):
```sql
set local lock_timeout = '5s';

alter table map_items
  drop constraint map_items_size_check,
  add constraint map_items_size_check check (
    case when builtin_key = 'table.xidach.large' then w = 7 and h = 5
         else w between 1 and 4 and h between 1 and 4 end);
```
1. The check above. It also refuses the large key at any other size. The table is small (about 105 rows per org), so the exclusive lock and re-check are short.
2. `create or replace function map_items_seed`: the SIM-300 body plus `(p_org, 'table.xidach.large', 'table xidach large', 'games', 7, 5)` directly after `table.xidach`. 106 rows.
3. Backfill one row per org in `map_item_catalogs`, copying the SIM-300 backfill, with its `(built-in)` suffix on a name clash. `hidden` keeps its default false (choice 2).

`MAP_ITEM_LIMITS.sizeMax` stays 4, so the API and Admin-made items keep their limit.

**Production pre-check** (must return no row; a row means the migration would stop with 23505):
```sql
select org_id, count(*) from map_items
 where device_type_key(name) in ('table xidach large', 'table xidach large (built-in)')
 group by org_id having count(*) > 1;
```

**Previous image** (goes in the header):
- It does not know the key. It leaves the row out of the Map items list and the table out of the room; every other fixture still shows.
- The next layout save of that room **deletes** the placed table.
- At the new table nobody can open a round or bet. A round without a bet is closed and its bank returned. A round with a bet is still dealt and paid at its deadline.
- Until SIM-304 nobody can place the table, so a rollback of this release loses nothing.

**Undo** (forward-only, R2): a later migration deletes the placed `table.xidach.large` fixtures, then the catalog rows, then restores the seed body and the old check.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | Existing codes only: 422 `xidach_table_limit` (old and new counted together), `layout_overlap` (anything on the set), `layout_item_hidden` (adding the table that is not offered) | Admin, unchanged |
| GET | the xì dách settings endpoint | unchanged | `tables[]` gains `small: boolean` | unchanged | unchanged |
| PUT, DELETE | the map item art and image endpoints | unchanged | unchanged | 422 `not_allowed` for `table.xidach.large` (existing code) | Admin, unchanged |

All are domain refusals (R7); no new 401 or 403.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/xidach.test.ts` › seven chairs as GAM-13; 22 blocked and 13 open tiles; open tiles listed one by one | AC2 |
| same › `xidachTableRect` finds either key; the other key is retired, for both values of the constant | AC3, AC4 |
| `src/lib/sprites/walk-path.test.ts` › large set: 13 tiles free, 22 blocked; an old table still blocks 6; set partly at the room edge | AC2 |
| `src/lib/validate/layout.test.ts` › limit for old+old, new+new, old+new; rug, wall item, plant, door, seat and seat chair on an open tile refused; the same items beside the set accepted; a floor zone under it accepted; a rug under an **old** table still accepted | AC2, AC3 |
| `src/lib/sprites/resolve-layout.test.ts` › a stored rug under the set is dropped in either stored order; the result passes `checkLayoutRules`. With a lookup that does not know the large key, only that fixture is dropped | Invariant, AC7 |
| `src/lib/layout-editor/reachability.test.ts` › set at row 0 warns; one of the three tiles free does not; all three blocked by furniture warns; works in a lobby and in a room without seats; an old table never warns | AC5 |
| `src/ui/roomlayout/EditorWarnings.test.tsx` › exact GAM-13 text, also as the only warning | AC5 |
| `src/lib/layout-editor/palette.test.ts` › exactly one table offered in each state; a hidden one is not offered | AC4 |
| `src/lib/map-items/library.test.ts` (:55-96, :307-319) › new item; 106 rows, 80 fixtures; size at most 4 except this key | AC1 |
| `src/lib/map-items/art.test.ts`, `src/server/map-items/edit.test.ts`, `image.test.ts` › no picture for the large key; no upload is started | Choice 3 |
| `src/ui/mapItems/MapItemEditorDetails.test.tsx`, `MapItemEditorAppearance.test.tsx`, `map-item-form.test.ts` › shows 7 and 5; no picture controls; renaming sends no size | Map items |
| `src/server/map-items/sql-sync.test.ts` (:125-174) › seed equals `LIBRARY_ITEMS`; backfill row | AC1 |
| `src/server/map-items/map-items.db.test.ts` (pattern :309-336) › backfill, new org, name clash; hidden old table leaves the new one shown; 5 × 4 for another key, a 5 × 5 custom item and the large key at 3 × 3 give 23514 | AC1 |
| `src/server/layout/layout.db.test.ts` (:922, :1118) › not-offered table refused for a new place, stored one can be moved and saved, in both states; swap old for new during a round keeps the round and its bets | AC3, AC4 |
| `src/server/xidach/rounds.db.test.ts`, `play.db.test.ts` › full round at the large table; open and bet at 2 tiles ok, 3 refused; after a swap a player out of reach can still draw and stand, and a new bet from there is refused | AC3, AC6 |
| `src/server/xidach/settle.db.test.ts`, `read.db.test.ts`, `settings.db.test.ts` (:180-211) › the large table counts as a table; removing it still stops the round; `small` flag, one row per room | AC3, AC4 |
| `src/ui/gaming/xidach-api.test.ts`, `XidachSection.test.tsx` › missing `small` is false; hint in the flipped state only | AC4 |
| `src/lib/xidach/table-art.test.ts`, `src/ui/roomlayout/XidachCards.test.tsx`, `RoomMap.test.tsx` › old numbers unchanged; at the large set all cards lie inside the table top and are not masked by the set's own picture | AC6 |
| `src/lib/layout-ai/brief.test.ts` (:49), `src/lib/sprites/item-spec.test.ts` (:84), `scripts/sprites/placeholders.test.ts` (:28), `scripts/sprites/committed-atlas.test.ts` › new key | Lists |

`editor.golden.test.ts` must stay green **without** a snapshot update for `draftWarnings`; that is why the banker check is a separate function. Only entries that list every library key may change.

## Approach
1. **Facts first** (`src/lib/sprites/xidach.ts`), with tests. `OFFERED_XIDACH_TABLE` starts as the old key. Functions that depend on it take it as an optional parameter, so tests cover both states without mocks.
2. **Migration**, seed and its sync tests (R2, D3).
3. **Rules.** `footprintBlocks` is used by `walkGrid` only. Overlap keeps reserving the full 7 × 5, which already refuses blocking items, doors and seats; one extra check refuses non-blocking fixtures. Server reach, positions and spawn tiles use the same grid, so they follow.
4. **Server lookups** take both keys. Org scoping is unchanged: every query keeps `org_id = $1` (R6).
5. **Swap during a round.** Nothing in a round stores the table's key or place, and the save is one transaction, so no reader sees a room without a table. Reach is checked only when opening and betting. A player who ends up too far away, or whose tile is now a chair, keeps their hand: the sheet, **Draw** and **Stand** do not depend on distance. No code is needed beyond step 4; tests prove it.
6. **Palette and server** use the same constant. In `save.ts` the retired key joins `hidden` *before* the early return at :299, so rooms that already have it still save.
7. **Editor warning and hint.** A tile counts as free when it is inside the room and `grid.free` is 1.
8. **Cards until SIM-302.1.** The old card area is drawn in the middle of the new top (2 tiles right, 1.5 tiles down from the set's corner), with the set's bottom edge as its depth line. The old table gives exactly today's numbers.
9. **Spec corrections**, applied if Ming accepts the choices:
   - LAY-07 *Xì dách table* (:892-898): add "It takes no custom art, because its parts are drawn both behind and in front of people."
   - GAM-13 *Chairs* (:4238): after "no other fixture or seat may stand there" add "(rugs and wall decor included; floor zones are allowed)".
   - One changelog row (table near :6344).
   Nothing else in the named sections is wrong. I checked by geometry that the banker's chair can be reached only from above columns 2 to 4.

Ledger: no change; rows are keyed by round and hand, not by table.

R1: new logic is in `src/lib`; UI imports only lib. R5: `pnpm typecheck`, `check:layers`, `test`, `test:db`, `schema:check`, `format:check`, `build`.

## Specialist input used
- `consult-frontend-developer.md` (sections cited as in the file). Adopted: *Lookup*, *Partial block*, the hint flag, the migration advice, the split. Changed: `bankerBlocked` is separate from `draftWarnings` (golden snapshots); `paletteEntries` is not filtered, because `library.test.ts:292` needs it to list every library key. Moved to SIM-302.1: *Parts and depth*, *Places*.
- `consult-database-optimizer.md`. Adopted: relaxing the check before seeding, seed and backfill on the SIM-300 body, name-clash pre-check, notes on the previous image. Its size check is written as a `case`, so the large key is also refused at other sizes.

## Assumptions
- **Shared with SIM-298** (in progress elsewhere): `walk-path.ts` (298: `walkTarget`, :175-179; here only :60-75), `RoomMap.tsx` (298: :456-501, :892-913 and an overlay before `SeatOverlay`; here :627-630, :685, :878-886, :994-1005), and the changelog in `docs/spec-v1.md`. **Merge this after SIM-298** and rebase. Everything else is independent of it and can be built now.
- SIM-295 (in progress) also edits `RoomMap.tsx`; the board says one map ticket at a time. Any ticket that adds a sprite conflicts in `office.png`: repack, do not merge by hand.
- **A browser tab from before the deploy.** Its editor does not know the new table. It keeps the item in its draft, and its own check then refuses the save (`layout_unknown_sprite`), so it does not drop the table silently. A tab opened before the table was placed gets 409 `layout_stale`. This is from reading the current client code (`draft.ts:15-54`, `editor-state.ts:148-163`), not from running an old build. Accepted: reloading the page fixes it.
- **Other chairs that can be cut off.** Against the top wall only the banker is cut off. In a top corner seat 1 or 2 is too, but the banker warning already shows. In a bottom corner seat 5 (left) or 6 (right) is cut off **without** a warning; so can a side chair be when furniture closes that side. So it takes a bottom corner or tightly packed furniture. The same grid could test all seven chairs with a flood fill, about 20 lines; not done, as the spec names only the banker.
- Until SIM-302.1, someone on an open tile inside the set can be partly hidden by the placeholder where they overlap a chair or the top.
- Admins see "table xidach large" in Map items before they can place it. Harmless; SIM-304 ends it.
- The production image was not checked. If it is older than SIM-300, the previous-image notes still hold.
- **SIM-304 must**: flip `OFFERED_XIDACH_TABLE`, and update the shipped-state tests.

## Blocking questions
None. The choices above have defaults.

## Split proposal
Already split: art, card places and names are SIM-302.1. This slice is still at the top of M: about 350 changed lines of product code, plus a migration that mostly repeats the seed list, plus tests. A further split would separate the placement rules from the lookups that make them safe, so none is proposed.
