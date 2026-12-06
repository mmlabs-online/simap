Status: READY

# Plan — SIM-135: More built-in floors for rooms: pastel colours and Christmas / New Year 2027 themes

## Scope summary
- Spec LAY-04 (`docs/spec-v1.md:642-645`): "Each org starts with a catalog seeded with one row per base key of today's
  palette (...), every `floor.*` key and `chair.office`; each row has the library's group, a readable name from the key
  (e.g. "wall t s", "window double"), the library footprint as its size and no custom art."
- Spec pixel-art section (`docs/spec-v1.md:608`): "... pastel floors per zone ..." (D46).
- D73 (`work/decisions.md:80`): "New **built-in** map library items may be added ...: ... new registry keys with per-org
  catalog rows seeded by a forward-only migration, for existing and new orgs. Admin-created item kinds stay a later
  phase. First use: SIM-042".
- SIM-075: the floor picker lists the catalog's non-hidden floors (`src/lib/layout-editor/floor-options.ts:8-23`).
- Style guide `docs/art/style-guide.md` §3 (lines 49-77, "Add a colour only by updating this table") and §7 Floors row
  (line 144, "draw (simple)").
- Ticket scope: 18 new `floor.*` keys drawn as 32 × 32 tiles from the approved drafts in
  `work/tickets/SIM-135/preview/` (`preview.js`, `xmas.js`, `ref.js` + PNGs); Ming 2026-12-06 "làm tất cả".

**Spec conflict flagged:** the ticket asks for readable catalog names ("Mint", "Frost 2027") "if the seed allows it";
LAY-04 says the default name is "a readable name from the key". The spec wins, so this plan seeds key-derived names
("floor mint", "floor xmas plaid"), like today's four floors. See Assumptions A1 for the alternative.

### Final key list (frozen by this plan; keys are permanent once released)
Pastel: `floor.mint`, `floor.sky`, `floor.sand`, `floor.peach`, `floor.grey`.
Seasonal set 1 (`xmas.js`): `floor.xmas.plaid`, `floor.xmas.snow`, `floor.xmas.candycane`, `floor.xmas.pine`,
`floor.newyear.night`, `floor.newyear.confetti`, `floor.newyear.gold2027`.
Seasonal set 2 (`ref.js`): `floor.xmas.holly`, `floor.xmas.holly.sparse`, `floor.winter.frost`,
`floor.newyear.frost2027`, `floor.xmas.gingerbread`, `floor.xmas.gingerbread.house`.

Draft → key mapping: `xmas.js` T[0..6] in the order above (plaid, snow, candy cane, pine + lights, NYE night,
confetti, gold 2027); `ref.js` T[0..5] in the order above (holly, sparse holly, frost, frost 2027, gingerbread,
gingerbread house); `preview.js` NEW[0..4] (mint, sky, sand, peach, grey).

Resulting LIBRARY_ITEMS floor order (plain string sort of keys, `library.ts:56`): `floor.carpet`, `floor.carpet.alt`,
`floor.grey`, `floor.lavender`, `floor.mint`, `floor.newyear.confetti`, `floor.newyear.frost2027`,
`floor.newyear.gold2027`, `floor.newyear.night`, `floor.peach`, `floor.sand`, `floor.sky`, `floor.winter.frost`,
`floor.wood`, `floor.xmas.candycane`, `floor.xmas.gingerbread`, `floor.xmas.gingerbread.house`, `floor.xmas.holly`,
`floor.xmas.holly.sparse`, `floor.xmas.pine`, `floor.xmas.plaid`, `floor.xmas.snow`. LIBRARY_ITEMS: 59 → 77 rows.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | All 18 new floor keys are in the registry and the committed atlas, each 32 × 32 and matching its draft in `preview/`; only the (extended) style guide palette; recolour palette parity test passes | `pnpm test`: `scripts/sprites/floors.test.ts` (32 × 32, opaque, palette, recipe spot pixels, deterministic), `registry.test.ts` (SECTION_7 incl. 18 keys), `committed-atlas.test.ts` (manifest has every registry key, keep-atlas byte-for-byte), `recolour.test.ts` › "SECTION3 equals simap-style2.hex ...". Visual: the review sheet `.cache/sim-135-floors.png` (path in impl-log) next to `preview/floor-preview.png`, `floor-xmas-preview.png`, `floor-ref-preview.png` |
| 2 | After the migration every existing org and every new org has one catalog row per new key (kind floor, 1 × 1, not hidden, no custom art); applying twice adds no duplicates | `pnpm test` › `sql-sync.test.ts` (latest seed == LIBRARY_ITEMS, SIM-135 backfill == the 18 library rows); `pnpm test:db` › `map-items.db.test.ts` SIM-135 cases (new org gets 77 incl. the 18 with group/size/hidden/art defaults; backfill twice → 18 rows, no duplicates; name clash → "(built-in)"); `pnpm schema:check` (staged pre-SIM-042 orgs end with 77/76 rows, SIM-135 rows present, existing rows unchanged) |
| 3 | Floor picker and Map items page show the new floors with swatches; choosing one and saving draws the room with it | `FloorPicker.test.tsx` new case (22 options render inside the scroll list, each with its radio); `floor-options.test.ts` new case (22 catalog floors pass through). Local run (`pnpm dev` + `pnpm seed:dev`): Admin → layout editor → pick `floor mint` and `floor xmas plaid` → Save → room map shows the tile; Map items page lists 22 floors in the floor group with swatches |
| 4 | Existing rooms and floors draw exactly as before | `committed-atlas.test.ts` › new "every pre-SIM-135 frame is unchanged" (fixture over every key of the base atlas, incl. the 4 old floors) and the existing pre-GAME-0xx tests; no change to `layout_*` rows (migration has no update/delete) |
| 5 | The previous image keeps working against the migrated schema | Migration review: no DDL besides `create or replace function map_items_seed` with an identical signature, inserts only. Existing test `map-items.db.test.ts` › "a row with a builtin_key not in the library is not listed" shows the old image (no new keys in its library) ignores the extra rows |

## Ming verification after merge
- Readability on the real map: dark chair, teal chair and the "mine" tint on the busy/dark floors (`floor.xmas.plaid`,
  `floor.xmas.candycane`, `floor.newyear.night`, `floor.xmas.gingerbread.house`), including the evening/night tint.
  The implementer records his own check on the review sheet in impl-log; the final look is Ming's call.
- Taste check that each ported tile matches the approved draft.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/keys.json` (after `floor.carpet.alt` … `floor.wood`, ~2853-2884) | 18 entries copied from `floor.lavender` (group/layer `floor`, dir null, tiles [1,1], blocks false, shadow false), keep the file's key order convention | registry keys (AC1) | no |
| `scripts/sprites/placeholders.mjs` (`FLOORS` :50-55, `DRAW.floor` :172-179) | add the 5 pastel entries to `FLOORS` as `[tone0, tone2]`; `DRAW.floor` first calls `drawFloorTile(img, key)` from `floors.mjs` and returns if it drew, else the `FLOORS` lookup (unchanged for the old 4) | pack step draws the tiles | no |
| `scripts/sprites/floors.mjs` (new) | pure, deterministic port of the 13 seasonal recipes on `raster.mjs` (`fillRect` only): `xmas.js` helpers `flake`/`star`/`digits` (3×5 font), `ref.js` char-map motifs with `% 32` wrap and the house border loop; exports `SEASONAL_FLOORS` (key → draw fn) and `drawFloorTile` | port the drafts (AC1) | no |
| `scripts/sprites/floors.test.ts` (new) | tile tests (see Tests) | R5 | no |
| `scripts/sprites/recolour.mjs` (`SECTION3` :13-35) | new roles, one per new floor (`floorMint`, `floorSky`, `floorSand`, `floorPeach`, `floorGrey` with 3 tones each like `lavender`; `floorXmasPlaid` … `floorXmasGingerbreadHouse` with the tile's new colours only) | palette parity (AC1) | no |
| `assets/art/palette/simap-style2.hex`, `assets/art/palette/simap-style2.gpl` | the same new colours | parity test reads `.hex`; `.gpl` kept in step for art tools | no |
| `docs/art/style-guide.md` (§3 table :54-77, §7 Floors row :144) | §3: 5 "Floor <colour> / alt / line" rows and "Floors (seasonal): <tile>" rows with the new hexes; §7 Floors row lists all 22 keys, source "draw (simple)" | ticket scope, style guide rule "add a colour only by updating this table" | no |
| `scripts/sprites/registry.test.ts` (`SECTION_7` :8-12) | add the 18 keys | §7 parity | no |
| `assets/art/sprite-map.json` (`missing` :2605-2606) | add one entry noting the 18 SIM-135 floors are drawn (`scripts/sprites/floors.mjs`), like `floor.lavender` | doc of non-pack keys | no |
| `public/sprites/office.png`, `public/sprites/office.json` | regenerated by `pnpm sprites:pack` (keep-atlas flow, style guide §8b "Keep atlas (GAME-005)") | committed atlas (AC1) | no |
| `scripts/sprites/fixtures/atlas-before-sim-135.json` (new, generated) | `frameDigest` of every frame of the base atlas (before this change), same format as `atlas-before-game-016.json` | AC4 guard | no |
| `scripts/sprites/committed-atlas.test.ts` (:217-237) | line 236 count becomes `249 + WARDROBE_KEYS.length + 18` (import the key list from `floors.mjs`/`FLOORS`, or hardcode 18 with a comment); new test "every pre-SIM-135 frame is unchanged" + total = before + 18 | atlas grows by 18 | no |
| `db/migrations/20261206120000_map_items_more_floors.sql` (new) | see Data model | catalog rows for existing and new orgs (AC2, AC5) | **yes** |
| `src/server/map-items/sql-sync.test.ts` | update SIM-042 test, add SIM-135 backfill test (see Tests) | the 3rd test breaks once the library grows | no |
| `src/server/map-items/map-items.db.test.ts` | SIM-135 DB cases | AC2 | no |
| `scripts/schema-check.mjs` (:963-977, :995, :1009-1019) | counts 59 → 77 (stage2Org 58 → 76, after sofa delete 58 → 76), labels; add the 18 keys to the "existing rows unchanged" exclusion; new check "SIM-135 rows present on pre-existing orgs (group floor, 1×1, hidden false)" | script asserts exact counts after all migrations | no |
| `src/lib/map-items/library.test.ts` (:12-23, :42) | 59 → 77; `keys.slice(-5)` → last floors `floor.xmas.holly.sparse`, `floor.xmas.pine`, `floor.xmas.plaid`, `floor.xmas.snow`, `chair.office`; new describe "SIM-135 library keys" | counts change | no |
| `src/lib/layout-editor/floor-options.test.ts` | one case with 22 floors | AC3 | no |
| `src/ui/roomlayout/FloorPicker.tsx` (:33-51) | wrap the `options.map(...)` labels in `<div className="flex max-h-64 flex-col gap-1 overflow-auto rounded-md border border-divider">` (same classes as `Palette.tsx:134`, `EditorInspector.tsx:188`); `fieldset`, `legend`, radios and the Mixed/None status (above the list) unchanged | 22 rows ≈ 1000 px push the sidebar (ticket risk note); see A3 | no |
| `src/ui/roomlayout/FloorPicker.test.tsx` | one case | AC3 | no |

Not touched: `src/lib/map-items/library.ts`, `src/server/map-items/edit.ts` (only needed for readable names, A1),
`floor-options.ts`, renderer code.

## Data model / migration
No table, column, constraint or index change. New file `db/migrations/20261206120000_map_items_more_floors.sql`
(after the latest `20261205090000`), modelled on `20261126120000_map_items_new_builtin.sql`:
1. Header: SIM-135, D73; expand-only (no DDL besides the function body, no update/delete of existing rows); the 18 keys
   are permanent once released (`layout_fixtures.sprite_key` / floor zones reference them; on delete restrict).
2. `create or replace function map_items_seed(p_org uuid) returns void` with the same body shape, listing all 77
   rows in LIBRARY_ITEMS order, format `(p_org, '<key>', '<name>', '<group>', w, h)` exactly (the sync-test regex
   depends on it). Generate the list from `LIBRARY_ITEMS` (one-off node snippet, recorded in impl-log), never by
   hand-appending; the 18 rows interleave with the 4 existing floors. Comment updated to "all 77 library rows".
3. Backfill for orgs seeded earlier: `insert into map_items (org_id, builtin_key, name, group_name, w, h) select ...
   from map_item_catalogs c cross join (values <18 rows in LIBRARY_ITEMS order, format ('<key>', '<name>', 'floor', 1, 1)>)
   ... on conflict (org_id, builtin_key) do nothing`, with the same `case when exists (... device_type_key(m.name) =
   device_type_key(v.name)) then v.name || ' (built-in)' else v.name end` clash guard and the same comment about a
   second clash raising 23505.
- Defaults `hidden false` and no art come from the column defaults (as in SIM-042).
- Downgrade: none (forward-only, R2). The previous image ignores rows whose key is not in its library
  (`map-items.ts:41`) and calls `map_items_seed` by name with the same signature.
- Names (key-derived, ≤ 60 chars, all match the builtin_key regex): e.g. `floor xmas gingerbread house`,
  `floor newyear gold2027`.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/floors.test.ts` › "every SIM-135 floor draws a 32 × 32 fully opaque tile via drawPlaceholder" | AC1 size |
| `floors.test.ts` › "every SIM-135 floor uses only FURNITURE_PALETTE colours (no State colour)" | AC1 palette, confetti teal swap |
| `floors.test.ts` › "recipe spot pixels" (per tile 2-4 pixels from the draft recipe, e.g. plaid (12,12) = `#5f9068`, (25,0) = `#f3e6d0`; candycane (0,0) = `#e58a80`, (7,0) = `#9cc4a2`; gold2027 digit pixel (8,13) = `#d4b46a`; gingerbread.house (0,0) = `#b98450`, (5,1) = `#ffffff`; pastel mint (0,0) = `#d3ebdf`, (31,31) = `#b4d5c5`) | AC1 matches draft |
| `floors.test.ts` › "drawing is deterministic (two draws equal byte for byte)" and "the 4 existing floors still come from FLOORS unchanged" | keep-atlas, AC4 |
| `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-135 frame is unchanged" (+ updated count at :236) | AC1, AC4 |
| `scripts/sprites/registry.test.ts` (existing, SECTION_7 extended) | AC1 |
| `scripts/sprites/recolour.test.ts` (existing parity + "FURNITURE_PALETTE excludes the State overlay colours") | AC1 |
| `src/lib/map-items/library.test.ts` › "LIBRARY_ITEMS ... (77 rows)" (updated) and new "SIM-135 library keys: 18 floor items, kind floor, 1×1, fixedSize, not directional, name = mapItemName(key)" | AC1, AC2 |
| `src/server/map-items/sql-sync.test.ts` › "the first migration seed lists the original rows and the latest map_items_seed equals LIBRARY_ITEMS" (unchanged text; now reads the SIM-135 file, 77 rows) | AC2 |
| `sql-sync.test.ts` › "the SIM-042 backfill rows equal LIBRARY_ITEMS minus the first migration's seed and minus the SIM-135 keys" (hardcoded 18-key set, which also freezes the keys) | drift guard |
| `sql-sync.test.ts` › "the SIM-135 backfill rows equal the 18 SIM-135 LIBRARY_ITEMS rows, in order" | AC2 |
| `src/server/map-items/map-items.db.test.ts` › "a new org gets the SIM-135 floors with library name, group floor, 1×1, hidden false, no art" | AC2 new orgs |
| `map-items.db.test.ts` › "the SIM-135 backfill adds the 18 floors once to an org seeded without them; a second run adds none; a row renamed to a new default name makes the new row '<name> (built-in)'" — on one client in `begin … rollback`: delete the 18 rows of a seeded org, rename `plant.small` to `floor mint`, run the backfill statement (read from the migration file, the text after the `-- 2.` comment) twice, assert 18 rows, `floor mint (built-in)`, other rows unchanged | AC2 existing orgs, idempotency |
| `src/lib/layout-editor/floor-options.test.ts` › "lists all 22 non-hidden catalog floors in catalog order" | AC3 |
| `src/ui/roomlayout/FloorPicker.test.tsx` › "many floors render inside one scroll list with a radio each; the Mixed status stays outside the list" | AC3, A3 |
| `scripts/schema-check.mjs` (updated counts + SIM-135 check), run with `pnpm schema:check` against the local DB | AC2, AC5 |

## Approach
1. **Base fixture first:** before touching sprites, generate `scripts/sprites/fixtures/atlas-before-sim-135.json` from
   the committed atlas with `frameDigest` (same snippet as GAME-016's impl-log), record the command in impl-log.
2. **Registry:** add the 18 keys to `keys.json` and `SECTION_7`.
3. **Palette:** add the new colours to `SECTION3`, `simap-style2.hex`, `simap-style2.gpl` and style guide §3 in one
   step (56 new hexes; list them once in impl-log and check all four places). Colours already in the palette are
   reused, not re-added: `#ffffff` (deskTop), `#e86a5a` `#f2c14e` (accent), `#5a7bd6` (soft). The unused draft colour
   `ref.js` `p` `#f2a7a7` is not added.
4. **Draw:** pastel tiles = `FLOORS` entries `[tone0, tone2]` (the lavender tile has only base + line, so this gives the
   approved pixels; tone1 is listed in §3 like lavender's alt but not drawn). Seasonal tiles in `floors.mjs`, a
   line-by-line port of the draft `mk(...)` callbacks; transparent `.` cells skipped; the house border loop runs before
   the motif items and the `#b98450` top/left lines last, exactly as in `ref.js:35`. Confetti: `#14b8a6` → `#4fb3ac`
   (A4). No outline (layer `floor`, `placeholders.mjs:515`).
5. **Pack:** `pnpm sprites:pack` (keep-atlas flow), commit `office.png/json`; run `pnpm test` (keep-atlas byte test,
   pre-SIM-135 / pre-GAME frame tests).
6. **Review sheet:** render each new floor 5 × 4 with `desk.single.s`, `device.monitor.s`, two `chair.office.n` and
   `state.mine.tint` on one seat, plus the 4 old floors, to `.cache/sim-135-floors.png` (one-off script in the
   scratchpad or `pnpm sprites:contact`; command in impl-log). Compare with the three preview PNGs; note readability of
   the four busy/dark tiles. Do not change approved art for contrast; record concerns for Ming.
7. **Migration** (High path, R2): write as in Data model; then `sql-sync.test.ts`, `library.test.ts`,
   `schema-check.mjs`, DB tests. Run `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm schema:check`,
   `pnpm test:db`.
8. **UI:** scroll wrapper in `FloorPicker.tsx` + tests; manual run per AC3.
9. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (no new imports across layers; `FloorPicker` stays ui → lib), R2 (new forward-only expand-only migration,
no applied migration edited), R6 (rows are per `org_id`; no query paths change), R7/R3 not touched, R4 (picker CSS
change is in this plan, see A3), R5 (tests listed above).

## Specialist input used
- database-optimizer: adopted the SIM-042 migration pattern (full seed regenerated from LIBRARY_ITEMS, backfill with
  `on conflict` + "(built-in)" guard), the sql-sync test split, the "run backfill twice" DB test, freezing keys in the
  plan, updating the 59 counts. Readable names via a `DEFAULT_NAMES` override: not adopted by default (spec LAY-04
  wins, A1). Renaming the 4 existing floors: rejected (not expand-only, out of scope).
- frontend-developer: adopted code-drawn tiles in a new `floors.mjs` called from `DRAW.floor` (source `placeholder`,
  passes `committed-atlas.test.ts:62-70`), the base+line pastel finding, palette in 3 places + style guide +
  `SECTION_7`, the count at `committed-atlas.test.ts:236`, `schema-check.mjs` counts, the FloorPicker scroll container
  with the existing `max-h-64 overflow-auto rounded-md border border-divider` classes, the optional
  `atlas-before-sim-135.json` guard (adopted as required for AC4), the confetti-teal hazard. Exported PNGs: rejected
  (ticket says port the recipes; code keeps them reviewable).

## Assumptions
For Ming to confirm at the plan-approval gate (each has a default the implementer follows):
- **A1 Names: key-derived** ("floor mint", "floor xmas plaid", "floor newyear frost2027"), because spec LAY-04 says the
  default name is "a readable name from the key" and it matches today's four floors with no logic change. Admins can
  rename any floor. *Alternative if Ming prefers readable names:* add a `DEFAULT_NAMES` map in
  `src/lib/map-items/library.ts` used by `make()`, change `resetMapItem` (`src/server/map-items/edit.ts:275`) to
  `lib.name`, seed those names in both SQL lists, extend `library.test.ts`; proposed strings: Mint, Sky blue, Sand,
  Peach, Light grey, Christmas plaid, Snow, Candy cane, Pine lights, New Year night, New Year confetti, Gold 2027,
  Holly, Sparse holly, Winter frost, Frost 2027, Gingerbread, Gingerbread house; plus a spec LAY-04 amendment. This
  adds ~40 lines and one server file.
- **A2 Keys final** as listed in Scope summary (including the 4-segment `floor.xmas.holly.sparse` and
  `floor.xmas.gingerbread.house`, which are valid under the builtin_key regex and have `dir: null`).
- **A3 FloorPicker scroll container:** a CSS-only change (`max-h-64 overflow-auto` list, ≈ 6 rows visible) despite the
  ticket line "no picker code change"; the ticket's own risk note asks for it. No grid, no logic change.
- **A4 Confetti teal:** `#14b8a6` is the State "mine" colour, which floors and furniture must not use
  (`FURNITURE_PALETTE` excludes it); the port uses the chair highlight teal `#4fb3ac` (already in the palette).
- **A5 Code-drawn** tiles in the pack step (atlas source `placeholder`, like `floor.lavender`), not exported PNGs.
- A6 Pastel mid tones (`#c8e3d6`, `#c6daee`, `#e7dabd`, `#eccfc3`, `#dbd9d5`) are listed in §3 like lavender's alt but
  not drawn, since the approved previews do not show them.
- A7 D73 speaks of pack props; the ticket (Ming) cites it as the mechanism for these self-drawn floors. No licence
  question: every tile is drawn from the recipes; Ming's watercolour references are not used as art.
- A8 `assets/art/palette/simap-style2.png` (swatch) has no generator script; it is left as is and a follow-up is noted
  in impl-log.
- A9 Size: the diff exceeds ~400 lines, but most is generated data (77-row seed, fixture JSON, office.json, palette
  lists); hand-written logic is ~250 lines. One cycle, no split.
- Hotspots: no other open ticket (IN_PROGRESS / REVIEW / DONE) edits these files (only SIM-132, chat, is DONE).
  `public/sprites/office.png/json` and `db/migrations` are shared hotspots in general: if another sprite or migration
  ticket merges first, re-run `pnpm sprites:pack`, regenerate the fixture and re-check the migration timestamp is
  still the latest that defines `map_items_seed`.

## Blocking questions
None.

## Split proposal
None.
