Status: READY

# Plan — SIM-178: Decor items: rug, wall picture, new plants and a coffee machine

## Scope summary
- Ticket scope: "New registry keys in `src/lib/sprites/keys.json`: rug, 2x1 tiles, non-blocking, drawn under furniture
  and avatars; wall picture frame, wall-mounted like `clock.wall` (no tile footprint, directions e/n/s/w); cactus and a
  tall potted plant (group `plant`, 1x1, blocking, shadow); coffee machine on a small kitchen counter (1x1, blocking,
  shadow)." Plus placeholder drawers, repacked atlas ("only the new frames change"), a forward-only seed + backfill
  migration ("expand only; previous image keeps working"), and the mechanical updates.
- `docs/spec-v1.md` data model *MapItem* (line 143): "`chair.public` is a new library key seeded as a fixture row, not a
  new item kind. `jukebox` (PRE-14, D173) is seeded the same way". LAY-07 :747-750 (Jukebox bullet) is the pattern for
  a new library key.
- D66 (1): "Catalog rows are keyed by (`org_id`, `builtin_key`) and seeded per org; placed fixtures keep storing
  `sprite_key` (expand-only, saved layouts unchanged)." D66 (7): every item has a size `w × h`, default the library
  footprint.
- D61 (1): "fixtures can no longer be placed on desk tiles (SIM-035)". This still applies to the rug (see Assumptions).
- SIM-049 (Ming 2026-11-26): `clock.wall` and `screen.projector` face only n/s because "the side views (e/w) ... are thin
  slivers". The ticket asks for e/n/s/w for the picture, so the picture does **not** join that n/s-only set (see the
  decisions below and Assumptions A2).

### Decisions (planner)
| Item | Key (permanent) | Group | Name (`mapItemName`) | Registry entry | Catalog row |
|---|---|---|---|---|---|
| Rug | `rug` | `rug` (new, added to `FIXTURE_GROUPS`) | `rug` | dir null, **layer `floor`**, tiles [2,1], blocks false, shadow false | fixture, 2×1, not directional, resizable |
| Wall picture | `picture.wall.{e,n,s,w}` (base `picture.wall`) | `picture` (new, added to `FIXTURE_GROUPS`) | `picture wall` | like `clock.wall.*`: layer `furniture`, tiles null, blocks false, shadow false | fixture, 1×1, directional, **all four rotations** |
| Cactus | `plant.cactus` | `plant` | `plant cactus` | like `plant.small`: layer `furniture`, tiles [1,1], blocks true, shadow true | fixture, 1×1 |
| Tall plant | `plant.tall` | `plant` | `plant tall` | like `plant.large` | fixture, 1×1 |
| Coffee machine + counter | `counter.coffee` | `counter` (new, added to `FIXTURE_GROUPS`) | `counter coffee` | like `jukebox`: dir null, layer `furniture`, tiles [1,1], blocks true, shadow true | fixture, 1×1, not directional |

- **Rug layer and walkability.** The rug is a normal fixture (kind `fixture`, group `rug`) whose registry `layer` is
  `floor`. No renderer change is needed:
  - `placement.ts:361/377` takes an item's layer from `REGISTRY[libraryKey].layer`, and `:931-936` sorts ops by
    `manifest.layers` (`floor, wall, shadow, furniture, avatar, overlay`). Floor-zone tiles are emitted first
    (`:434-490`), so a stable sort draws the rug above the zone floor and below walls, contact shadows, furniture and
    avatars.
  - `:838` never makes a `floor` op an occluder, so walking avatars draw over it.
  - `blocks: false` keeps it out of the walk grid (`walk-path.ts:75`) and out of overlap checks (`layout.ts:277`).
  - It is not a "host" for sub-tile props (`placement.ts:713` needs layer `furniture`).
  - Rejected: layer `shadow`. That draws the rug over other items' contact shadows depending on emit order.
  - Rejected: group `floor`. `kindOf` would make it a 1×1 floor zone (`item-spec.ts:129`).
- **One knock-on fix.** `spriteAllowedFor` (`src/lib/map-items/art.ts:28`) gates the Map items art picker with
  `(e.layer === "floor") === (item.kind === "floor")`. With a floor-layer fixture, that rule would hide the rug's own
  frame from the rug's picker. Change it to `(e.group === "floor") === (item.kind === "floor")`. Today layer `floor` ⇔
  group `floor` for every key (all 22 floor entries), so existing behaviour is unchanged.
- **Wall picture follows `clock.wall`** in every respect except rotations:
  - same registry shape (four dir frames, tiles null, blocks false, shadow false, layer furniture);
  - same sub-tile canvas mechanism in `placeholders.mjs` (`SUB`, bottom-centred anchor), so it draws at the bottom of
    the `wall.face` cell it is placed on;
  - same validator behaviour (no tile claimed, so it sits on `wall.face` cells without `layout_overlap`);
  - same 1×1 catalog row.
  - It is **not** added to `NS_ONLY` (`rotations.ts:5`), because the ticket asks for e/n/s/w. The e/w views are drawn
    8 px wide (clock: 6) with a visible face, to avoid the SIM-049 sliver.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The five new keys are in the registry and in `LIBRARY_ITEMS` as fixtures with the footprints, blocking and directions above; the validator accepts them | `library.test.ts › SIM-178 decor keys …`; `item-spec.test.ts › SIM-178 specs …`; `layout.test.ts › SIM-178 decor items › *`; `registry.test.ts` (four dirs for `picture.wall`, §7 list) |
| 2 | `pnpm sprites:pack` produces a frame for every new key (four for the picture); no existing frame changes | `committed-atlas.test.ts › every pre-SIM-178 frame is unchanged` (new fixture, 406 keys) + updated counts; `placeholders.test.ts › SIM-178 drawers …`; impl-log records `pnpm sprites:pack --keep-atlas` output (414 frames) |
| 3 | Every existing org and every new org has exactly one catalog row per new key, shown in "Add items"; running the migration twice is a no-op | `sql-sync.test.ts` (seed equals `LIBRARY_ITEMS`; backfill167 rows); `map-items.db.test.ts › SIM-178: a new org gets …`, `› SIM-178 backfill … twice … (built-in)` (CI `test:db`); `pnpm schema:check` locally (84 counts, section "11 SIM-178 decor keys on pre-existing orgs"); `palette.test.ts › SIM-178 decor in the palette` |
| 4 | The rug never blocks walking and draws under furniture and avatars | `walk-path.test.ts › a rug never blocks the walk grid`; `placement.test.ts › SIM-178 rug draws on the floor layer …`; `layout.test.ts › rug overlaps table.coffee, sofa and a chair spot …` |
| 5 | The wall picture places on a wall like `clock.wall` and draws in all four directions | `layout.test.ts › picture.wall on wall.face cells gives no overlap; accepts 0/90/180/270`; `item-spec.test.ts` (rotations `[0,90,180,270]`); `placement.test.ts › picture.wall draws picture.wall.<d> for each rotation`; atlas has `picture.wall.{e,n,s,w}` |
| 6 | Style guide §7 lists the new keys; all checks pass | Read `docs/art/style-guide.md` §7; `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green; `test:db` green in CI |

## Ming verification after merge
- Before deploying, run the pre-deploy clash query (in the README entry) against production. Agents never touch the
  shared Postgres.
- Look at the new placeholders in a real room. The `pnpm sprites:contact` sheet is attached to the PR, as the
  ticket's manual test asks. Check especially that the e/w picture views read well (see A2).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/keys.json` | Add `counter.coffee` (after `cooler.water.w`, ~:2636), `picture.wall.{e,n,s,w}` (after `partition.glass`, ~:3174), `plant.cactus` / `plant.tall` (around `plant.large`/`plant.small`, ~:3175-3190, alphabetical), `rug` (after `rack.server`, ~:3236). Entries as in the Decisions table; keep the file's alphabetical order | AC1 | no |
| `src/lib/sprites/item-spec.ts` (:41-65) | Add `"counter"`, `"picture"`, `"rug"` to `FIXTURE_GROUPS` (alphabetical) | kindOf → fixture; library and palette pick them up | no |
| `src/lib/map-items/art.ts` (:24-29) | `spriteAllowedFor`: compare `e.group === "floor"` instead of `e.layer === "floor"`; update the doc comment | Rug is a floor-layer fixture (Decisions) | no |
| `scripts/sprites/placeholders.mjs` | `TALL` (:11-23) gets `"counter"`; `SUB` (:26-50) gets `"picture.wall": [18, 14, 8]`; new `DRAW.rug`, `DRAW.picture`, `DRAW.counter`; `DRAW.plant` (:343-352) gets branches for `plant.cactus` and `plant.tall`. The existing `plant.large`/`plant.small` branch must stay pixel-identical | AC2 | no |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated by `pnpm sprites:pack --keep-atlas` (406 → 414 frames) | AC2 | no |
| `scripts/sprites/fixtures/atlas-before-sim-178.json` (new, generated) | `frameDigest` of every frame of the committed atlas **before** any change, same format as `atlas-before-sim-135.json` | AC2 guard ("no existing frame changes") | no |
| `scripts/sprites/committed-atlas.test.ts` (:35-37, :242-244, :268-271) | `SIM_167_KEYS` (8 frame keys); add them to both totals and to the "new key" matcher at :270; new test "every pre-SIM-178 frame is unchanged" (406 keys) | AC2 | no |
| `scripts/sprites/placeholders.test.ts` (new) | Drawer tests (see Tests) | Ticket test plan "placeholder drawers render non-empty frames" | no |
| `scripts/sprites/registry.test.ts` (:8-82) | Add `rug`, `picture.wall`, `plant.cactus`, `plant.tall`, `counter.coffee` to `SECTION_7` | §7 ↔ registry guard | no |
| `assets/art/sprite-map.json` (`missing`, :2605-2627) | One line: "jukebox (SIM-153), rug, picture.wall, plant.cactus, plant.tall, counter.coffee (SIM-178; drawn in scripts/sprites/placeholders.mjs)" | Doc of non-pack keys (SIM-135 precedent) | no |
| `db/migrations/20261209140000_map_items_decor.sql` (new) | See Data model | AC3 | **yes** |
| `db/migrations/README.md` (after :245) | New entry (see Data model) | Migration docs | **yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` (:975-1007, :1023, after :1068) | Counts 79→84, 78→83 (lines 976, 977, 978, 985, 986, 989, 1007); add the five keys to `newKeys`; new check "11 SIM-178 decor keys on pre-existing orgs" | AC3 | no |
| `src/server/map-items/sql-sync.test.ts` | `backfill167` file read; add the 5 keys to `later` (:93); new test "the SIM-178 backfill rows equal the five LIBRARY_ITEMS rows, in order"; freeze `SIM_167_KEYS` | AC3 | no |
| `src/server/map-items/map-items.db.test.ts` | New-org test and backfill test (see Tests); :337-338 become `66` / `84` | AC3 | no |
| `src/lib/map-items/library.test.ts` | :27-29, :76 79→84; :38 55→60; new SIM-178 test | AC1 | no |
| `src/lib/sprites/item-spec.test.ts` (:56-57) | 79→84; new SIM-178 spec test | AC1, AC5 | no |
| `src/lib/sprites/placement.golden.test.ts` (:93-94), `src/lib/validate/layout.golden.test.ts` (:141-142) | 79→84 | Count drift | no |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate with `pnpm vitest run -u <those three test files>`; review that the diff only adds rows for the five keys (plus count lines) | Goldens iterate `LIBRARY_ITEMS` | no |
| `src/lib/validate/layout.test.ts` (after :585) | New `describe("SIM-178 decor items")` | AC1, AC4, AC5 | no |
| `src/lib/sprites/walk-path.test.ts` | Rug walkability test | AC4 | no |
| `src/lib/sprites/placement.test.ts` | Rug layer / occluder test; picture four-direction test | AC4, AC5 | no |
| `src/lib/map-items/art.test.ts` (:43-52) | Assertions for the new rule | Knock-on fix | no |
| `src/ui/mapItems/map-item-art.test.ts` (:122) | `REGISTRY[k]!.layer === "floor"` → `REGISTRY[k]!.group === "floor"` | Knock-on fix (the rug's own frame is now a valid choice for the rug) | no |
| `src/lib/layout-editor/palette.test.ts` (after :249) | `describe("SIM-178 decor in the palette")` | AC3 "shown in the Add items palette" | no |
| `docs/art/style-guide.md` §7 (:158-174) | Add a row: `Decor` → `rug` (2×1, floor layer, non-blocking), `picture.wall` (sub-tile, n/e/s/w), `counter.coffee` (1×1); extend the Plants row with `plant.cactus`, `plant.tall`; mention `jukebox` in Meeting / lounge if it is missing | AC6 | no |
| `docs/spec-v1.md` (:143 and after :750) | :143 add "The decor keys `rug`, `picture.wall`, `plant.cactus`, `plant.tall` and `counter.coffee` (SIM-178) are seeded the same way." New LAY-07 bullet after the Jukebox bullet: "**Decor items** (SIM-178): library keys `rug` (group "rug", 2 × 1, not blocking, drawn on the floor layer under furniture and avatars, walkable), `picture.wall` (group "picture", wall-mounted like `clock.wall`, 1 × 1, not blocking, n/e/s/w), `plant.cactus` and `plant.tall` (group "plant", 1 × 1, blocking), `counter.coffee` (group "counter", 1 × 1, blocking, no behaviour); seeded per org like `jukebox`." | Ticket scope reference ("the spec line listing library keys should name the new keys") | no |

No other file is touched. The JSON fixture, atlas and snapshots are generated.

## Data model / migration
`db/migrations/20261209140000_map_items_decor.sql` (High path). No DDL, no update or delete.

- Header in the SIM-153 style. It states:
  - SIM-178; expand-only: one function body replaced (same signature) and inserted catalog rows only;
  - the previous image ignores the five unknown `builtin_key`s (`libraryItem` returns null, the row is dropped), as it
    did for `jukebox`;
  - Rollback: forward-only (R2). A later migration restores the SIM-153 seed body and deletes the five rows; placed
    fixtures go first (`on delete restrict`).
- `set local lock_timeout = '5s';`
- `-- 1.` `create or replace function map_items_seed(p_org uuid)` with the SIM-153 body copied verbatim and **84 rows
  in `LIBRARY_ITEMS` order**. Fixtures sort by (group, key) (`library.ts:58`), so the new rows go:
  - `('counter.coffee', 'counter coffee', 'counter', 1, 1)` after `cooler.water`;
  - `('picture.wall', 'picture wall', 'picture', 1, 1)` after `partition.glass`;
  - `('plant.cactus', 'plant cactus', 'plant', 1, 1)` before `plant.large`;
  - `('plant.tall', 'plant tall', 'plant', 1, 1)` after `plant.small`;
  - `('rug', 'rug', 'rug', 2, 1)` after `rack.server`.
  - The comment says "all 84 library rows".
  - Do not hand-type the order: generate the values list from `LIBRARY_ITEMS` (SIM-135 used a temporary vitest,
    deleted afterwards) and let `sql-sync.test.ts` confirm it.
- `-- 2.` backfill, the exact SIM-153 template (`insert into map_items (org_id, builtin_key, name, group_name, w, h)
  select … case when exists (… device_type_key …) then v.name || ' (built-in)' else v.name end … from
  map_item_catalogs c cross join (values …) as v(builtin_key, name, group_name, w, h) on conflict (org_id,
  builtin_key) do nothing;`):
  - the five rows go in one `values` list, in the order above;
  - keep the `('key', 'name', 'group', w, h)` spacing, because `sql-sync.test.ts:52` parses it.
- Idempotency: the seed only runs when the `map_item_catalogs` insert is new. The backfill's PK conflict target makes
  a second run a no-op. A second name clash raises 23505 and aborts by design (SIM-153).
- The five names are mutually distinct under `device_type_key` and distinct from all 79 existing names
  (`plant large` / `plant small` exist; `plant cactus` / `plant tall` do not clash).
- README entry (after :245) says:
  - what was added (5 rows, seed now 84 rows);
  - the clash rule and the pre-deploy query: `select org_id, name from map_items where device_type_key(name) in
    ('rug', 'rug (built-in)', 'picture wall', 'picture wall (built-in)', 'plant cactus', 'plant cactus (built-in)',
    'plant tall', 'plant tall (built-in)', 'counter coffee', 'counter coffee (built-in)')`;
  - that Admin-deleted rows stay deleted;
  - expand-only reasoning and the rollback note.
- R6: the backfill writes one row per org from that org's own `map_item_catalogs` row; no cross-org read of org data.

## API contract
None. The existing `/api/map-items` and layout routes serve the new rows unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/map-items/library.test.ts › SIM-178 decor keys: rug 2x1, picture.wall 1x1 directional, plant.cactus/plant.tall/counter.coffee 1x1; all fixtures, resizable; names = mapItemName` | AC1: `libraryItem` for each key `toEqual` the full object; `REGISTRY["rug"].blocks === false`, `.layer === "floor"`; `REGISTRY["plant.cactus"/"plant.tall"/"counter.coffee"].blocks/shadow === true`; `REGISTRY["picture.wall.s"].tiles === null`, `.blocks === false` |
| `src/lib/map-items/library.test.ts` (updated counts) | 84 rows, 60 fixtures, 84 unique `deviceTypeKey` names |
| `src/lib/sprites/item-spec.test.ts › SIM-178 specs: rug fixture/floor layer/not blocking; picture.wall rotations [0,90,180,270]; counter.coffee blocks` | AC1, AC5 |
| `src/lib/validate/layout.test.ts › SIM-178 decor items › all five keys save at rotation 0; picture.wall at 0/90/180/270` | AC1, AC5 |
| `… › picture.wall on wall.face cells gives no overlap (like clock.wall)` | AC5 |
| `… › rug overlaps table.coffee, sofa, a plant and a seat's chair spot without layout_overlap` | AC4 |
| `… › rug on a desk tile gives layout_fixture_on_desk (D61 unchanged)` | Edge case (A1) |
| `… › plant.cactus, plant.tall, counter.coffee on another blocking item give layout_overlap; rug out of bounds at the last column (2 wide) gives layout_out_of_bounds` | Blocking, bounds edge |
| `src/lib/sprites/walk-path.test.ts › a rug never blocks the walk grid (path crosses both rug tiles)` | AC4 |
| `src/lib/sprites/placement.test.ts › SIM-178 rug draws on the floor layer above the zone floor and below every shadow/furniture op; with depth it adds no occluder` | AC4 |
| `src/lib/sprites/placement.test.ts › picture.wall draws picture.wall.<s,w,n,e> at rotation 0/90/180/270` | AC5 |
| `scripts/sprites/placeholders.test.ts › SIM-178 drawers: each of the 8 frames is non-empty, has the expected canvas and anchor (rug 64x32 [0,0]; picture s/n 18x14 [7,18], e/w 8x14 [12,18]; plants and counter 32x48 [0,-16]), and uses only style guide §3 colours plus the outline` | AC2 (ticket test plan) |
| `scripts/sprites/placeholders.test.ts › plant.small and plant.large drawings are unchanged by the new branches` | Covered by the atlas fixture too; keep it cheap (compare with the committed atlas crop) |
| `scripts/sprites/committed-atlas.test.ts › every pre-SIM-178 frame is unchanged` (+ counts) | AC2 |
| `src/server/map-items/sql-sync.test.ts › the SIM-178 backfill rows equal the five SIM-178 LIBRARY_ITEMS rows, in order` (+ `later` set) | AC3 |
| `src/server/map-items/map-items.db.test.ts › SIM-178: a new org gets rug, picture.wall, plant.cactus, plant.tall, counter.coffee (name, group, w, h, hidden false, kind fixture, directional, fixedSize false)` | AC3 (new orgs) |
| `src/server/map-items/map-items.db.test.ts › SIM-178 backfill adds the five rows once to an org seeded without them; a second run adds none; a name clash gets (built-in)`. Slice from `insert into map_items` after `-- 2.`; delete the five; run twice; expect one row each; then delete again, rename `plant.small` to `' Rug '`, run, expect `rug (built-in)` | AC3 (existing orgs, idempotent) |
| `src/lib/layout-editor/palette.test.ts › SIM-178 decor in the palette › paletteEntries lists the five keys in groups counter, picture, plant, rug` | AC3 "shown in Add items" |
| `src/lib/map-items/art.test.ts` (extend :43) | `spriteAllowedFor(rug, "rug")` true; `(floor.carpet, "rug")` false; `(rug, "floor.wood")` false |
| `scripts/schema-check.mjs` new section "11 SIM-178 decor keys on pre-existing orgs". Per key: name, group, w, h, `not hidden`, `origin = 'library'`, `kind`/`blocks`/`directional`/`created_by` null; exactly 5 rows | AC3 (real schema, local) |

## Approach
1. **Base fixture first**, before touching keys or art. Generate `scripts/sprites/fixtures/atlas-before-sim-178.json`
   from the committed `public/sprites/office.{png,json}`, using `frameDigest` from `scripts/sprites/pack.mjs` (same
   one-off `node --input-type=module -e` as GAME-009/011, writing `{w,h,anchor,head?,tiles,blocks,source,sha}`). The
   result is 406 keys. Record the command in impl-log.
2. **Registry**: add the keys to `keys.json` and the three groups to `FIXTURE_GROUPS`.
3. **Art**:
   - Add the drawers in `placeholders.mjs`, using only §3 palette colours and no new palette rows:
     - rug: border `#4462b5`, field `#5a7bd6`, inner band `#7d98e3`, small `#f2c14e` accents, 2-4 px floor margin.
       It gets no outline because it is on the floor layer (`:535`), so draw the border in the darker tone (§4).
     - picture: frame `#a5805c`/`#c9a27a`, picture `#bfe3f5` sky + `#4ea56b` hill + `#f2c14e` sun on `s`, the back
       board on `n`, and on e/w a 2 px frame edge plus a 4-5 px face toward the room.
     - cactus and tall plant: leaf `#4ea56b`/`#337a4d`/`#7cc893`, pot `#f2efe9`/`#d6d1c6`.
     - counter: body `#c9a27a`/`#a5805c`, top `#ead9c0`, machine `#353b45`/`#4a515d`, LED `#5ee08f`, cup `#e86a5a`.
   - Run `pnpm sprites:pack --keep-atlas` and confirm in the output that 8 frames are new (414 total).
   - Update `committed-atlas.test.ts`, `registry.test.ts` and `sprite-map.json` `missing`.
   - Run `pnpm sprites:contact` for the PR.
4. **Knock-on fix**: `spriteAllowedFor` group rule, plus its two tests.
5. **Migration**: generate the seed values list from `LIBRARY_ITEMS`, write the SQL, the README entry,
   `sql-sync.test.ts`, `map-items.db.test.ts` and `schema-check.mjs`. Run `pnpm migrate`, `pnpm schema:check` and
   `pnpm test:db` against the local compose Postgres.
6. **Tests and goldens**:
   - Update the counts.
   - Add the tests above.
   - Regenerate the three snapshots with `-u` and check the diff is additive only.
   - Grep once more for a hard-coded `79`, `55` or `78` tied to the library.
7. **Docs**: style guide §7 and the spec lines.
8. Run the checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules:
- R1: all edits are in lib, scripts, tests, docs and SQL; no new imports across layers.
- R2: forward-only, expand-only migration, never editing an applied one.
- R3: no config.
- R4: stay inside this file list.
- R5: new logic (drawers, art rule, migration) has tests.
- R6: per-org backfill.
- R7: no route change.

## Specialist input used
`consult-database-optimizer.md`:
- **Adopted:**
  - the single migration in two parts (`-- 1.` seed, `-- 2.` backfill), the `lock_timeout`, and the timestamp after
    `20261208170000`;
  - the cross-join template and its exact formatting;
  - names derived from the keys and checked for clashes;
  - no `blocks`/`directional` in SQL;
  - the count updates (`map-items.db.test.ts:337-338` → 66/84; `schema-check.mjs` 79→84 and 78→83, plus `newKeys`);
  - the new schema-check section and the README entry with the pre-deploy query;
  - frozen key lists in tests.
- **Corrected:**
  - Recommendation 4 suggested placing the rows "after `chair.office`" or grouped freely. Order is not free:
    `LIBRARY_ITEMS` is derived (seats, fixtures sorted by group then key, floors, chair), so the rows go where the
    sort puts them (Data model).
  - The consult also placed `FIXTURE_GROUPS` in `layout.ts`. It lives in `src/lib/sprites/item-spec.ts:41` and is
    re-exported by `layout.ts:64-71`.
- **Open questions answered:**
  - Keys and groups: see the Decisions table.
  - Hard-coded counts: `library.test.ts`, `item-spec.test.ts`, `placement.golden.test.ts`, `layout.golden.test.ts`
    and `map-items.db.test.ts`; `layout.db.test.ts:567` uses `LIBRARY_ITEMS.length` and needs no change.
  - Spec text beyond the library keys line: one LAY-07 bullet.
- **Not adopted:** a separate idempotency re-run in `schema-check.mjs`. The DB test already runs the backfill twice.

## Assumptions
- **A1 (rug under desks).** D61 still refuses any fixture on a desk tile (`layout_fixture_on_desk`), the rug
  included. "Draws under furniture" is met for tables, sofas, plants, counters and seat chair spots. If Ming wants
  rugs under desks, that amends D61 and is a follow-up.
- **A2 (picture directions).** The ticket says "directions e/n/s/w" and AC5 "all four directions", so `picture.wall`
  takes all four rotations, unlike `clock.wall` (SIM-049, n/s only). If Ming prefers n/s only at plan approval, the
  change is one line: add `"picture.wall"` to `NS_ONLY` in `src/lib/sprites/rotations.ts`, and the art and seat-set
  direction rules follow automatically. The e/w tests then flip to `layout_bad_rotation`.
- **A3 (rug orientation).** The rug is not directional, like `sofa` and `shelf.books` (2×1). The ticket gives it no
  directions. An Admin can resize the catalog row, but cannot rotate a placed rug. A rotatable rug is a follow-up.
- **A4 (editor selection).** `itemAt` (`src/lib/layout-editor/tiles.ts:48`) picks the last-added fixture on a tile.
  A rug placed after a table is selected first on the shared tiles. This is the same rule as any overlapping
  non-blocking item. Preferring non-floor items is a follow-up, not in this ticket.
- **A5 (coffee machine).** No interaction and no animation (ticket Out of scope). The counter is not a host for
  `prop.mug`-style "on top" props beyond the existing generic rule.
- **A6 (style guide palette).** Every new colour is already in the §3 table, so §3 does not change.
- **Hotspot.** SIM-145 (Points schema, PLANNING) will also add a migration and probably edit `scripts/schema-check.mjs`
  and `db/migrations/README.md`. Whichever ticket merges second rebases. Migration timestamps must stay ordered; this
  one uses `20261209140000`. No IN_PROGRESS, REVIEW or DONE ticket touches these files today.
- **Size.** The hand-written diff is about 450-550 lines (the copied 84-row seed body, tests, drawers, schema-check).
  Generated files (fixture JSON, atlas, snapshots) come on top. That exceeds the ~400 guide, but the parts cannot be
  shipped apart: keys without the migration fail `sql-sync.test.ts`. So no split.

## Blocking questions
None.

## Split proposal
None. The registry, art and migration are coupled by `sql-sync.test.ts` and the committed-atlas tests, so they must
land together.
