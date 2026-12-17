Status: READY

# Plan — SIM-250: Christmas decor items: big tree, snowman, Santa and Snow Queen

> **Decisions for Ming to confirm at the plan gate.** The consults left five points open. Each has a default below
> (D-1 to D-5). None of them blocks planning, but D-1 cannot be changed cheaply after merge.
>
> - **D-1 Tree footprint: 2 × 2**, anchor `[0, -64]`. The art is 64 × 128, so 2 tiles hang over the footprint.
>   This was the ticket's default proposal and both consults recommend it. The drawn base is a 2-wide square and
>   the trunk and presents stay inside the blocked tiles. The other option, 2 × 1 with anchor `[0, -96]`, would let
>   avatars walk "inside" the trunk row.
>   Changing it after release needs a data migration like SIM-224.
> - **D-2 Group name: `decor`.** All four keys use it. It matches the first segment of the keys, as `plant.*` →
>   `plant` and `counter.*` → `counter` do, and the palette lists the group under "decor". The DB consult proposed
>   `xmas`. That reads as more seasonal, but it does not match the key prefix, and later decor (Tết, Halloween)
>   would each need another group. The Admin can still regroup rows per org (LAY-07).
> - **D-3 Not offered to the LAY-08 AI generator.** `itemRole` returns null for keys that start with `decor.xmas.`,
>   in the same way as the kiosk. The ticket lists "Placing them with the LAY-08 AI generator" as out of scope.
> - **D-4 Fixed size: only the tree.** The tree is added to `FIXED_SIZE_FIXTURES`, so its 2 × 4-tile art is never
>   drawn in a resized footprint. The three 1 × 1 figures stay resizable, like `plant.tall` (SIM-178).
> - **D-5 Packer headroom: an optional registry field.** `keys.json` gets an optional `headroom` field (px), set to
>   `64` on `decor.xmas.tree` only. `exportAnchor` and the placeholders read it. Existing keys keep the strict
>   "+0 or +16 px" rule. The alternative was to loosen the packer for every key.

## Scope summary
- Ticket goal: "Admins can place a Christmas decor set on the room map from the layout editor: a big tree, a snowman,
  Santa and a Snow Queen, using the art already drawn by `scripts/sprites/xmas.mjs`."
- `docs/spec-v1.md:871-874` LAY-07 *Decor items* (SIM-178): "library keys `rug` … `plant.cactus` and `plant.tall`
  (group "plant", 1 × 1, blocking), `counter.coffee` … seeded per org like `jukebox`." This ticket adds a sibling
  bullet for the four `decor.xmas.*` keys.
- `docs/spec-v1.md:875-876` LAY-07: "Every catalog change is audited (SYS-03) and is refused for any org but the
  token's (R6)."
- `docs/spec-v1.md:1484-1487` SHL-04, `:1560-1561` SHL-06 and `:3854-3859` §10 list "Christmas trees on the map" and
  "seasonal map tiles or furniture" as out of scope ("he tickets them later"). The ticket says: "this is that ticket
  (Ming, 2026-12-17). The plan amends those lines and LAY-07."
- Style guide `docs/art/style-guide.md` §7 inventory (`:158-175`) and §8 export convention (`:187-193`: "canvas height =
  tiles deep × 32 + 16 px headroom on top for tall things").
- Out of scope (ticket): seasonal auto-show/hide (SHL-04), animation, sit spots, Santa hats, new floors, placement by
  the AI generator.
- No `work/decisions.md` entry covers xmas decor. The SIM-178 pattern is reused.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The atlas holds the four keys with the committed art: the tree is 64 × 128 (2 wide, 4 tall), the others are 32 × 48 on 1 × 1. Existing frames are unchanged | `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-250 frame is unchanged" and › "the four decor.xmas frames are export frames: tree 64x128 anchor [0,-64] tiles [2,2]; figures 32x48 anchor [0,-16] tiles [1,1]; pixels equal xmas.mjs". The existing keep-atlas byte-for-byte self-test (`:121`) and every older "pre-X" test (updated) also pass. `pnpm test` is green |
| 2 | Every org has the four catalog rows after the migration, and a new org gets them. The migration is forward-only and expand-only (R2) | `src/server/map-items/sql-sync.test.ts` › latest seed equals `LIBRARY_ITEMS` (89 rows), plus the SIM-250 backfill-rows test. `map-items.db.test.ts` › "SIM-250: a new org gets …" and › "SIM-250 backfill adds the four rows once …". `pnpm schema:check` "11 SIM-250 xmas decor keys on pre-existing orgs". The migration has no DDL (reviewer reads it) |
| 3 | The palette lists the four items with a preview. An Admin can place, move and save them. The map draws them with the right anchor (the tree's footprint bottom on its tile row) | `palette.test.ts` › "SIM-250 xmas decor in the palette". `layout.test.ts` › "SIM-250 xmas decor" (save at rotation 0, tree 2 × 2 out of bounds at the last column/row). `layout.db.test.ts` › "SIM-250: a layout with the four xmas items saves …". `placement.test.ts` › "SIM-250 tree draws at dy = y*32-64, 64x128, sorts on its footprint bottom row; occluder baseY = (y+2)*32". The golden snapshot diffs only add lines. Screenshots (palette, placed set, avatar behind/in front of the tree) |
| 4 | The four items block walking on their footprint tiles (no avatar or blocking item shares those tiles), like `plant.tall` | `item-spec.test.ts` › "SIM-250 specs" (blocks true, layer furniture). `layout.test.ts` › "a blocking item on any of the tree's 4 tiles or on a figure gives layout_overlap". `committed-atlas.test.ts` › "committed manifest blocks equal the registry" (`:82`, existing) |
| 5 | Catalog reads and changes stay org-scoped (R6) and audited like the other map items | `map-items-edit.db.test.ts` › "SIM-250: rename/hide decor.xmas.snowman in org A writes one audit row in A, org B unchanged; resizing decor.xmas.tree is refused (fixed size), no audit". The seed and backfill read only `p_org` / `map_item_catalogs c` rows (reviewer reads the SQL; the clash subquery is scoped by `m.org_id = c.org_id`) |
| 6 | Spec LAY-07 and the §10 / SHL-04 out-of-scope lines and the style guide §7 inventory are amended | Reviewer reads the diff of `docs/spec-v1.md` (LAY-07 bullet; SHL-04 `:1484-1487`, SHL-06 `:1560-1561`, §10 `:3854-3859` no longer list "Christmas trees on the map" or seasonal map furniture as out of scope, and point to LAY-07) and `docs/art/style-guide.md` (§7 row, §8 headroom note) |

## Ming verification after merge
- Run the migration on production. Check the name-clash pre-check query (in the migration header and the README entry)
  returns no row with two clashes before deploying, as for SIM-178.
- Look at the four items in a real org room after deploy: the tree in front of a wall and the figures beside desks.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217200000_map_items_xmas.sql` | New. Header, `set local lock_timeout`, `-- 1.` redefines `map_items_seed` (the SIM-224 body plus 4 rows, 89 in all), `-- 2.` backfill (see Data model) | Catalog rows are required: `layout_fixtures` has an FK to `map_items (org_id, builtin_key)` (`map_items.sql:150-152`) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Entry after the SIM-224 / lobby entries in the SIM-178 wording (`:271-278`): 4 keys, group, size, 89 rows, clash pre-check query, rollback | Migration docs convention | No |
| `assets/art/export/decor.xmas.tree.png`, `decor.xmas.snowman.png`, `decor.xmas.santa.png`, `decor.xmas.snowqueen.png` | New, generated by `pnpm sprites:xmas --export`. Never hand-edited | Packer source (`pack.mjs:72-88`, export wins) | No |
| `package.json` | Add `"sprites:xmas": "node scripts/sprites/xmas.mjs"` next to `sprites:pets` (`:24`) | Ticket scope ("a package.json script if the plan adds one") | No |
| `CLAUDE.md` | Commands line: add `sprites:xmas` (writes `assets/art/export/decor.xmas.*.png` with `--export`, review sheet in `.cache/`; then `pnpm sprites:pack --keep-atlas`, SIM-250) | Ticket scope: the script is "listed in CLAUDE.md Commands". Ming approves this edit at the plan gate | No |
| `src/lib/sprites/keys.json` | 4 entries after `counter.coffee` (`:2709-2716`), before `desk.*`: `{"group":"decor","dir":null,"layer":"furniture","tiles":[1,1],"blocks":true,"shadow":true}` for santa, snowman, snowqueen; tree the same with `"tiles":[2,2],"headroom":64` | Registry drives the library, specs and packer | No |
| `src/lib/sprites/types.ts` | `RegistryEntry` gains `headroom?: number` with a doc comment ("px of art above the footprint for an export canvas; default 0 or 16 (style guide §8); SIM-250 tree") | D-5 | No |
| `src/lib/sprites/item-spec.ts` | Add `"decor"` to `FIXTURE_GROUPS` (`:41-69`), alphabetically between `"counter"` and `"door"` | Without it `pick()` (`library.ts:62`) skips the items | No |
| `src/lib/map-items/library.ts` | `FIXED_SIZE_FIXTURES` (`:19`) adds `"decor.xmas.tree"`; update the doc comment (LAY-07 *Decor items*) | D-4 | No |
| `src/lib/layout-ai/brief.ts` | In `itemRole` (`:26-36`), inside the `libraryKey !== null` block, next to the kiosk line: `if (key.startsWith("decor.xmas.")) return null; // LAY-07: the AI generator never places seasonal decor (SIM-250)`. Update the doc comment | D-3, ticket out-of-scope | No |
| `scripts/sprites/pack.mjs` | `Entry` typedef (`:13`) adds `headroom?: number`. In `exportAnchor` (`:42-54`), when `entry.headroom !== undefined` the canvas must be exactly `ew × (eh + entry.headroom)`, otherwise the existing rule applies. The error text names the allowed heights | D-5. Without it the tree export is a pack error ("canvas 64x128 must be 64x64 or 64x80") | No |
| `scripts/sprites/placeholders.mjs` | Add `"decor"` to `TALL` (`:11-25`). At `:626`, `const head = entry.headroom ?? (TALL.has(group) ? HEADROOM : 0)`, widening the `@param` type to include `headroom`. Add a `decor` drawer to `DRAW`: a simple tree (2-wide) or figure silhouette in palette colours | `drawPlaceholder` throws for an unknown group (`:640-641`), which breaks `registry.test.ts`, `placeholders.test.ts` and `--no-map` packs | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Re-packed with `pnpm sprites:pack --keep-atlas public/sprites` (exact flag form as in GAME-038 / CLAUDE.md) | AC1 | No |
| `scripts/sprites/fixtures/atlas-before-sim-250.json` | New. `frameDigest` of every frame in the committed atlas **before** re-packing, same shape as `atlas-before-game-049.json` | AC1 "existing frames are unchanged" | No |
| `scripts/sprites/committed-atlas.test.ts` | `SIM_250_KEYS` constant after `SIM_218_KEYS` (`:55`), the new tests (see Tests), and `SIM_250_KEYS` added to the length sums and `!(k in before)` exclusions of every older "pre-X" test that counts frames: GAME-016 (`:270-280`), SIM-135 (`:304-325`), SIM-178 (`:349-366`), SIM-090.2 (`:390-396`), SIM-090.3 (`:420-425`), GAME-038 (`:449-452`), GAME-044 (`:477-482`), GAME-047 (`:506-510`), GAME-049 (`:534-538`). In the GAME-044/047/049 tests, add a `SIM_250_KEYS.includes(k)` skip before the `pet.` regex and the `PET_KEYS` checks | These tests count all frames | No |
| `scripts/sprites/pack.test.ts` | Extend "export anchor from canvas size" (`:61-67`) | D-5 | No |
| `scripts/sprites/placeholders.test.ts` | Rows near `:23-25`: `["decor.xmas.santa", 32, 48, [0, -16]]`, the same for snowman and snowqueen, `["decor.xmas.tree", 64, 128, [0, -64]]` | Placeholder canvas = export canvas | No |
| `scripts/sprites/registry.test.ts` | Add the 4 keys to the inventory list (`:55-88`, after `counter.coffee`). Add a test: "headroom is set only on decor.xmas.tree (64)" | Inventory coverage, D-5 | No |
| `src/lib/sprites/item-spec.test.ts` | Length `85` → `89` (`:57`). New "SIM-250 specs" test next to `:73-79` | AC3, AC4 | No |
| `src/lib/map-items/library.test.ts` | `85` → `89` (`:42-43`, `:120`), fixtures `61` → `65` (`:52`). New SIM-250 test after `:84` | AC2, AC3 | No |
| `src/lib/layout-editor/palette.test.ts` | New "SIM-250 xmas decor in the palette" block after `:275` | AC3 | No |
| `src/lib/validate/layout.test.ts` | New "SIM-250 xmas decor" describe after `:640` | AC3, AC4 | No |
| `src/lib/sprites/placement.test.ts` | New test in or after the "SIM-178 decor drawing" describe (`:1797`) | AC3 (anchor, depth) | No |
| `src/lib/sprites/placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | `LIBRARY_ITEMS.length` `85` → `89` (`:94`, `:142`) | Counts | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Regenerated with `pnpm test -u`. **Additions only** for the 4 keys. If an existing line changes, stop and record why in impl-log | Goldens iterate `LIBRARY_ITEMS` / `PLACEABLE_ENTRIES` | No |
| `src/lib/layout-ai/brief.test.ts` | New test next to the kiosk test (`:33-39`) | D-3 | No |
| `src/server/map-items/sql-sync.test.ts` | `backfill250` read and frozen `SIM_250_KEYS`. Add them to the `later` set (`:120-126`). New test mirroring `:151-156` | Seed/backfill = TS library | No |
| `src/server/map-items/map-items.db.test.ts` | `SIM_250` table, new-org test and backfill test, mirroring `:299-353`. SIM-135 test counts `67`/`85` → `71`/`89` (`:407-408`) | AC2 | No |
| `src/server/map-items/map-items-edit.db.test.ts` | New SIM-250 R6 + audit + fixed-size test | AC5 | No |
| `src/server/layout/layout.db.test.ts` | New save test near the jukebox tests (`:839-846`) | AC3 (place / save through the FK) | No |
| `scripts/schema-check.mjs` | Counts `85`/`84` → `89`/`88` (`:1507-1539`). `sim250Keys` added into `newKeys` (`:1555-1556`). New check after `:1617` with `.length === 4` | `pnpm schema:check` | No |
| `docs/spec-v1.md` | LAY-07: new bullet after `:874`. SHL-04 `:1484-1487`, SHL-06 `:1560-1561`, §10 `:3854-3859`: remove "Christmas trees on the map" / "seasonal map … furniture" from the out-of-scope lists and point to LAY-07 *Christmas decor* (SIM-250, Ming 2026-12-17). Santa hats, banners, seasonal tiles tied to the season and auto-show/hide stay out of scope | AC6 | No |
| `docs/art/style-guide.md` | §7: new row after `:170`, "Christmas decor (SIM-250) \| `decor.xmas.tree` (2×2, 64 × 128, 64 px headroom), `decor.xmas.snowman`, `decor.xmas.santa`, `decor.xmas.snowqueen` (1×1, 32 × 48) \| … \| 1 \| draw (code, `pnpm sprites:xmas`)". The Snow Queen is noted as an original character. §8 (`:188-189`): one sentence that a key may declare a larger `headroom` in `keys.json` (only the xmas tree, 64 px) | AC6 | No |
| `work/tickets/SIM-250/screenshots/*.png` | Playwright shots (see Approach step 9) | CLAUDE.md UI PR rule | No |

Not changed, checked: `src/lib/map-items/art.ts` (`ALLOWED_GROUPS` derives from the library, and `spriteFits` already
limits the tree frame to items ≥ 2 × 2). `src/server/map-items/edit.ts` / `map-items.ts` (generic over `libraryItem`,
audit already written). `scripts/sprites/derive.mjs:231` (entries without `headroom` behave as before).
`scripts/sprites/xmas.mjs` and `xmas.test.ts` (art pinned, not redrawn). `MAP_ITEM_LIMITS.list` 400 ≥ 89 + 200 + 100.

## Data model / migration
No DDL. One forward-only, expand-only data migration: `db/migrations/20261217200000_map_items_xmas.sql`. The
timestamp is after the newest migration, `20261217190100_lobby_contract.sql`. The newest `map_items_seed` definition
is `20261217100000_lottery_kiosk_wide.sql:36-128`, and no later migration redefines it.

- **Header** (model: `20261209140000_map_items_decor.sql:1-6`). SIM-250, four decor catalog items per seeded org;
  expand-only; the previous image ignores the four unknown `builtin_key`s (`libraryItem` returns null, the row is
  dropped). Includes the production name-clash pre-check query for `decor xmas santa|snowman|snowqueen|tree` and the
  `(built-in)` variants. Rollback is forward-only (R2): a later migration restores the SIM-224 seed body and deletes the
  four rows, deleting placed `layout_fixtures` first because the FK is `on delete restrict`.
- `set local lock_timeout = '5s';`
- **`-- 1.`** `create or replace function map_items_seed(p_org uuid)`, same signature and same
  `map_item_catalogs … on conflict do nothing; if found then` guard. The body is the SIM-224 body
  (`lottery_kiosk_wide.sql:40-126`) **verbatim** (the kiosk stays `2, 1`), plus four rows between `counter.coffee`
  (`:49`) and `door` (`:50`):
  ```
  (p_org, 'decor.xmas.santa', 'decor xmas santa', 'decor', 1, 1),
  (p_org, 'decor.xmas.snowman', 'decor xmas snowman', 'decor', 1, 1),
  (p_org, 'decor.xmas.snowqueen', 'decor xmas snowqueen', 'decor', 1, 1),
  (p_org, 'decor.xmas.tree', 'decor xmas tree', 'decor', 2, 2),
  ```
  That gives 89 rows in `LIBRARY_ITEMS` order (desk, then fixtures by group then key, then floors, then chair).
- **`-- 2.`** (literal comment; `map-items.db.test.ts` slices the file there). Backfill copied from
  `decor.sql:105-122`: `insert into map_items (org_id, builtin_key, name, group_name, w, h) select c.org_id, …` with
  the `device_type_key` clash → `'<name> (built-in)'`, `from map_item_catalogs c cross join (values …the same 4 rows
  without p_org, same order…) on conflict (org_id, builtin_key) do nothing`. It is idempotent and touches no existing
  row. A second clash in one org raises 23505 and aborts the deploy, by design.
- Constraints are already satisfied: the key regex and length, `group_name` ≤ 40, and w/h in 1..4
  (`map_items.sql:29-33`). Every row comes from its own org (`p_org` or `c.org_id`), so R6 holds and nothing is read
  across orgs.
- The `members_seed_map_items_trg` trigger and the seat-sets code call `map_items_seed` by name, so new orgs get the
  rows.

## API contract
None. The existing map-items and layout routes are generic over `libraryItem` / catalog rows.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-250 frame is unchanged" (fixture `atlas-before-sim-250.json`; length = fixture count + 4; every key not in the fixture is in `SIM_250_KEYS`) | AC1 |
| `scripts/sprites/committed-atlas.test.ts` › "the four decor.xmas frames are export frames: tree 64x128 anchor [0,-64] tiles [2,2]; figures 32x48 anchor [0,-16] tiles [1,1]; blocks true; pixels equal xmas.mjs draw()" (compare `cut(key)` to `XMAS_KEYS[key]()` pixel data) | AC1 |
| `scripts/sprites/pack.test.ts` › "export anchor from canvas size": `exportAnchor({tiles:[2,2],headroom:64,…}, 64, 128)` → `{anchor:[0,-64]}`; `(…, 64, 80)` and `(…, 64, 64)` → error; the existing `desk.single.s` cases are unchanged | D-5 |
| `scripts/sprites/placeholders.test.ts` › table rows for the 4 keys (canvas and anchor equal the export) | placeholders |
| `scripts/sprites/registry.test.ts` › "headroom is set only on decor.xmas.tree (64)" | D-5 guard |
| `src/lib/sprites/item-spec.test.ts` › "SIM-250 specs: the four decor.xmas keys are non-directional fixtures in group decor, layer furniture, blocks true, shadow true; tree footprint 2x2, figures 1x1" | AC3, AC4 |
| `src/lib/map-items/library.test.ts` › "SIM-250 xmas decor: santa/snowman/snowqueen 1x1 resizable, tree 2x2 fixed size; group decor; kind fixture; names = mapItemName; order santa, snowman, snowqueen, tree between counter.coffee and door" | AC2, D-2, D-4 |
| `src/lib/layout-editor/palette.test.ts` › "SIM-250 xmas decor in the palette: paletteEntries lists the four keys in group decor" | AC3 |
| `src/lib/validate/layout.test.ts` › "SIM-250 xmas decor: the four keys save at rotation 0; the tree at x = w-1 or y = h-1 gives layout_out_of_bounds; plant.large on any of the tree's 4 tiles, or on a figure, gives layout_overlap" | AC3, AC4 |
| `src/lib/sprites/placement.test.ts` › "SIM-250: a tree at (3,4) draws decor.xmas.tree at x 96, y 4*32-64, 64x128 on the furniture layer; with depth it sorts after a row-5 item and before a row-6 item; its occluder baseY is 6*32; the shadow strip sits at 6*32-1" (committed manifest) | AC3 (anchor, footprint bottom, depth) |
| `src/lib/layout-ai/brief.test.ts` › "decor.xmas.* items are never offered, even when shown in the palette (SIM-250)": `buildBrief` with the four rows, `itemRole` is null, `briefText` does not contain `decor.xmas` | D-3 |
| `src/server/map-items/sql-sync.test.ts` › "the SIM-250 backfill rows equal the four SIM-250 LIBRARY_ITEMS rows, in order" (the existing latest-seed test then covers the 89-row body) | AC2 |
| `src/server/map-items/map-items.db.test.ts` › "SIM-250: a new org gets decor.xmas.santa, snowman, snowqueen, tree (name, group decor, w, h, not hidden, fixture, not directional, fixedSize tree only)" | AC2 |
| `src/server/map-items/map-items.db.test.ts` › "SIM-250 backfill adds the four rows once to an org seeded without them; a second run adds none; a name clash gets (built-in)" (slice at `-- 2.`) | AC2 |
| `src/server/map-items/map-items-edit.db.test.ts` › "SIM-250: renaming and hiding decor.xmas.snowman in org A writes audit rows in A only and leaves org B's row unchanged; resizing decor.xmas.tree is refused (fixed size) with no audit" | AC5, D-4 |
| `src/server/layout/layout.db.test.ts` › "SIM-250: a layout with the tree and the three figures saves and reads back; a figure on a tree tile is refused layout_overlap" | AC3, AC4 |
| `scripts/schema-check.mjs` › "11 SIM-250 xmas decor keys on pre-existing orgs (name, group decor, w, h, not hidden, custom columns null)" `.length === 4` | AC2 |

## Approach
1. **Fixture first.** On the branch, before touching `keys.json` or the atlas, generate
   `scripts/sprites/fixtures/atlas-before-sim-250.json`. Use `frameDigest` over every frame of the committed
   `office.json` / `office.png`, in the same shape as the GAME-049 fixture. Record the one-off command in impl-log.
2. **Registry and packer.**
   - Add the `headroom` type (`types.ts`, `pack.mjs` typedef) and the `exportAnchor` rule (strict: when set, the
     canvas height must be exactly `eh + headroom`).
   - Add the four `keys.json` entries (group `decor`), `"decor"` in `FIXTURE_GROUPS`, and the tree in
     `FIXED_SIZE_FIXTURES`.
   - Update placeholders: `TALL`, the headroom line and a `decor` drawer.
3. **Art.** Add the `sprites:xmas` script and run `pnpm sprites:xmas --export`, which writes the four PNGs. Then run
   `pnpm sprites:pack --keep-atlas public/sprites` (map-sheet sources are not in the repo, so `--keep-atlas` is
   mandatory). Check that the pack reports `source: export` for the four keys and no errors.
4. **Atlas tests.** Add `SIM_250_KEYS`, the two new tests, and the sums and exclusions in the nine older "pre-X" tests.
   Run `pnpm test scripts/sprites`.
5. **Library tests and goldens.** Update the counts (85→89, 61→65) and add the new unit tests. Run `pnpm test -u` once
   and review the `.snap` diff. Only added lines for the four keys are acceptable.
6. **AI exclusion.** Add the `itemRole` line and its brief test.
7. **Migration.** Write the migration as in Data model. Copy the seed body from `lottery_kiosk_wide.sql`, **not** from
   `decor.sql`, which would revert the SIM-224 kiosk to 1 × 1. Update `sql-sync.test.ts`, `map-items.db.test.ts`,
   `map-items-edit.db.test.ts`, `layout.db.test.ts`, `schema-check.mjs` and `db/migrations/README.md`. Run
   `pnpm migrate`, `pnpm test:db` and `pnpm schema:check` against the local compose Postgres.
8. **Docs.** Update spec LAY-07 / SHL-04 / SHL-06 / §10, style guide §7 / §8, and the CLAUDE.md Commands line.
9. **Screenshots** (`work/tickets/SIM-250/screenshots/`, Playwright, `pnpm dev`):
   - (a) The four items placed on a floor with a wall behind, one avatar standing behind the tree and one in front.
     Use `/dev/roommap-busy`. If that page cannot take extra fixtures without code, add the four items to its demo
     layout data only and record that file in impl-log as a dev-only addition.
   - (b) The tree on room rows 0–1, to show the top overhang and the map bounds.
   - (c) The layout editor palette "decor" group with the four previews; check the 64 × 128 tree swatch scaling.
   - (d) Armed placement plus a refused overlap.
10. **Checks:** `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db`,
    `pnpm schema:check`, `pnpm migrate:smoke`.

Rules:
- R1: no new imports across layers. `brief.ts` and `library.ts` stay in lib and only read lib.
- R2: expand-only data migration with a documented forward rollback.
- R3: no config.
- R6: the seed and backfill are per-org, and the edit and audit paths are unchanged and tested.
- R7: no route change.
- R4: the files are listed above. The demo-layout fallback in step 9 is the only allowed extra, and it must be logged.
- R5: new tests are listed above.

## Specialist input used
- **consult-database-optimizer:**
  - Adopted all of the migration findings: no DDL, base the seed on SIM-224, the `-- 2.` section, the backfill
    pattern, the clash pre-check, the sql-sync / db-test / schema-check updates, and the README entry.
  - Rejected group `xmas` in favour of `decor` (D-2). Reason: it matches the key prefix and the frontend consult.
  - Open question 3 (timestamp): the next free slot, `20261217200000`.
- **consult-frontend-developer:**
  - Adopted: the packer `headroom` field (B), the placeholder drawer and `TALL` (C), group `decor` (D), the atlas
    fixture and the "pre-X" updates (F), additions-only goldens and the placement depth test (G), the 2 × 2 footprint
    (H), the `sprites:xmas` script (I), no UI code (J), and the screenshot list (K).
  - Adapted the AI exclusion. It is by key prefix `decor.xmas.` rather than by group `decor`, so later non-seasonal
    `decor` items are not silently excluded.
  - Adopted the optional fixed-size idea for the tree only (D-4).
  - Skipped `assets/art/sprite-map.json:2685`: it is a comment, not a maintained list.

## Assumptions
- The committed art in `xmas.mjs` produces the tree at 64 × 128 and the figures at 32 × 48 (ticket, solo
  2026-12-17; `xmas.test.ts` pins it). If the export differs, the pack fails loudly. Stop and report; do not redraw.
- Adding a 64 × 128 frame may grow the atlas height. The committed-atlas tests validate the manifest against the new
  PNG size, so this is fine.
- A tree placed at `y < 2` draws above the room and grows the map bounds upward (`placement.ts:283`, `:822`). No
  validator rule blocks it. This is accepted for v1 and shown in screenshot (b). A rule would be a follow-up.
- Depth uses the existing occluder logic (`placement.ts:924-929`, `depth.ts:61-62`). An avatar behind the tree is
  masked by its overhang, as with `plant.tall`. No placement code change is expected; if one is needed, stop and
  record it.
- Hotspots:
  - SIM-248 (PLANNING, lobby pets) names `src/ui/roomlayout/**` and `src/lib/sprites/pet-*`. Overlap is possible
    only if step 9 touches the `/dev/roommap-*` demo data.
  - `committed-atlas.test.ts`, `keys.json` and the atlas are re-packed by every art ticket. Expect a rebase and a
    re-pack if another art ticket merges first.
  - A later migration on `main` before merge is fine if it does not redefine `map_items_seed`. If it does, rebase the
    seed body.
- The palette shows the group heading as the raw group name `decor`, as it does for `games` and `music`. There is no
  label map to update.

## Blocking questions
None. D-1 to D-5 at the top are defaults for Ming to confirm at the plan gate.

## Split proposal
None. The change is about 350 to 450 hand-written lines, mostly tests and a seed body copy. The atlas,
`atlas-before-sim-250.json` and the snapshots are generated.
