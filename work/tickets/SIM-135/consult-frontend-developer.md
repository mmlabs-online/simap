# SIM-135 consult — frontend-developer (2026-12-06)

## Findings (SIM-135 consult, frontend/sprites/picker; read-only)

**Pipeline**
- `pack.mjs` priority per key: `assets/art/export/<key>.png` > sprite-map > placeholder (pack.mjs:135-179). Floors today are drawn by `placeholders.mjs` `DRAW.floor`. It looks colours up in the `FLOORS` table (`[base, line]`, flat fill plus 1 px bottom and right line). A key missing from `FLOORS` throws on destructure.
- `committed-atlas.test.ts:62-70` accepts "placeholder or export" for non-map keys. So drawn floors packed as `source: "placeholder"` pass. `floor.lavender` is already listed that way (`assets/art/sprite-map.json` "missing", `office.json` meta.sources).
- The draft scripts (`preview.js`, `xmas.js`, `ref.js`) are Playwright browser-canvas scripts (`getContext`, `fillRect`, `drawImage`, `putImageData`). They are not reusable as-is. They need a port to `raster.mjs` (`create`, `fillRect`, `blit`) as pure, deterministic functions. Recipe details:
  - `xmas.js`: rect fills, flake/star helpers, 3x5 digit font for "2027".
  - `ref.js`: char-map motifs (holly, pine, bow, berry, flake, gingerbread). Placement wraps with `% 32`. The gingerbread-house border uses a `x%4<2` loop.
  - `preview.js`: recolours the committed lavender tile by exact hex index. Its tone list has 3 entries (`#d3cdea #cbc4e5 #bcb3db`), but the placeholder lavender tile only uses 2 (`#d3cdea` base, `#bcb3db` line). `#cbc4e5` never occurs, so the middle pastel tone (e.g. `#c8e3d6`) is never drawn. Porting as "base+line" gives the same pixels the approved PNG shows. Check against `floor-preview.png` before adding a middle tone.
- Atlas tests are safe from the atlas growing:
  - The "pre-GAME-0xx unchanged" fixtures compare w/h/anchor/head/tiles/blocks/source/sha, not x/y. `shelfPack` reshuffles positions but the fixtures stay valid, with no new fixture needed.
  - The `--keep-atlas` byte-for-byte test passes only if the new `public/sprites/office.png/json` are regenerated and committed and the drawing is deterministic.
  - Must change: `committed-atlas.test.ts:236` hardcodes `249 + WARDROBE_KEYS.length`. Make it `+ 18` (or assert against the registry).
- Palette parity (`recolour.test.ts:29`): `new Set(SECTION3 values)` must equal `assets/art/palette/simap-style2.hex` minus 3 greys. So every new hex must be added to three places: `SECTION3` in `recolour.mjs`, `simap-style2.hex`, and `simap-style2.gpl`. Also add them to style guide §3 and the Floors row (§7, line 144), and to the `SECTION_7` list in `registry.test.ts`. The recipes use about 60 distinct colours. `ref.js` has 17 character colours plus backgrounds. `xmas.js` has about 25.
- Colour hazards:
  - Confetti uses `#14b8a6` (a State overlay colour; `FURNITURE_PALETTE` deliberately excludes the State row). If you add it to a floor role, `FURNITURE_PALETTE` should keep excluding it, or pick a different teal.
  - `#e86a5a`, `#f2c14e` and `#5a7bd6` already exist (accent/soft).
  - `#ffffff`, `#2a3140`-adjacent and the `#fff3c4`/`#fff6d8` highlights are new unless already present.
- Floor tiles must carry no outline (style guide §4). `placeholders.mjs:515` skips the outline for layer `floor`, so it is fine.

**Registry / library / catalog**
- Add 18 entries to `src/lib/sprites/keys.json` (group `floor`, dir null, layer `floor`, tiles [1,1], blocks false, shadow false), copying the 4 existing ones. The registry derives from it. Add the keys to `SECTION_7` in `registry.test.ts`. `PLACEABLE_ENTRIES` and `LIBRARY_ITEMS` follow automatically. Floors are sorted by group, then key, so the new floors interleave alphabetically with `floor.carpet` etc., and `floor.wood` is no longer last among floors.
- `LIBRARY_ITEMS` becomes 77 rows. Hardcoded 59s to update:
  - `library.test.ts:12-14, 16-22 (keys.slice(-5)), 42`.
  - `scripts/schema-check.mjs:963-977` (59 appears 5 times, plus the "SIM-042" labels).
  - The DB tests use `LIBRARY_ITEMS.length`, so they are fine.
- `sql-sync.test.ts:45-47` requires the latest `map_items_seed` rows to `toEqual(libraryRows)`. That means the same order as `LIBRARY_ITEMS`, and names equal to `mapItemName(key)` ("floor xmas plaid"). Line 50-61 requires that the SIM-042 backfill still equals library minus the first seed, so it needs a new assertion for the new backfill. The 63-line test needs a SIM-135 case. The new migration redefines `map_items_seed` with all 77 rows in `LIBRARY_ITEMS` order (copy `20261126120000_map_items_new_builtin.sql`, insert the 18 rows among the floors), plus a backfill `insert ... select ... cross join (values ...) on conflict (org_id, builtin_key) do nothing`. That is idempotent. Reuse the "(built-in)" suffix guard on `device_type_key(name)` clashes. Without it, the unique-name index would abort the migration for orgs that renamed items to "Mint" and so on.
- **Readable names conflict with the tests.** The ticket wants "Mint", "Frost 2027". But `mapItemName(key)` and `sql-sync` assert name = key-derived, and `library.test.ts:41` asserts name uniqueness. Readable names need an optional `name` override map in `library.ts` (`build()`) that the seed SQL mirrors, with `sql-sync` still comparing. This is a small `src/lib` change, still R1-clean. It also changes `libraryItem(...).name` semantics only for these floors. Cheapest alternative is key-derived names ("floor mint", "floor xmas plaid"), which match today's four floors, with no logic or test change. Ming should decide.
- The catalog list is limited to `MAP_ITEM_LIMITS.list = 200` (`map-items.ts:75`, ordered by `lower(name)`). 77 rows is fine.
- High path: the migration (R2, forward-only, expand only). The previous image reads the extra rows harmlessly. Because `layout_fixtures.sprite_key` references keys with on delete restrict, the keys are permanent once released. Rename/prune before merge, not after.

**Floor picker / UI**
- `floorOptions` (`src/lib/layout-editor/floor-options.ts`) needs no code change. It lists non-hidden catalog floors in catalog order (by name, so by key-derived or readable name). `floor-options.test.ts` uses its own fixtures and stays valid, so add only an optional test that 22 floors pass through.
- **`FloorPicker.tsx` is a flat radio list with one row per floor and `min-h-control` per row. It has no scroll container.** At 22 floors this is roughly 22 x 44 px = about 1000 px in the right sidebar, pushing `ShortcutList` far down. Palette and Inspector lists use `max-h-64 overflow-auto rounded-md border border-divider` (`Palette.tsx:134`, `EditorInspector.tsx:188`). Recommend wrapping the options in the same container, or a 2-column swatch grid. This is a small CSS-only change in `src/ui/roomlayout/FloorPicker.tsx`. It conflicts with the ticket line "no picker code change"; add it to the plan explicitly (R4). Keep the `fieldset`/`legend` and radios so `FloorPicker.test.tsx` (regex on `value="floor.carpet"`, checked) still passes. Rows with `Mixed/None` status stay above the scroll area.
- Map items page: `map-item-art.ts:42` handles floor as a 1x1 tile and `map-items-state` groups by `group`, so 22 floors become one group. No change expected. Check the Hide toggle and swatch rendering visually.
- Contrast: `plaid`, `candycane`, `newyear.night` (`#3e4f78`) and `gingerbread.house` (`#d29a62`) are busy or dark. Check chair `#3a4250`, the teal/dark chair and the "mine" tint (`state.mine.tint`) on each. Night (`#3e4f78`) is the riskiest against the dark chair and outline. The evening/night time tint (`time-tint.ts`) darkens it further.
- Not affected: the tile repeats every 32 px, so edge lines and motifs repeat in a grid. That is accepted (variants are out of scope).

## Recommendations
1. Port to a new `scripts/sprites/floors.mjs` (pure, raster.mjs only; export `drawFloor(key)`; `FLOOR_TILES` keyed map). Call it from `placeholders.mjs` `DRAW.floor` before the `FLOORS` lookup. Keep the old 4 byte-identical. Deterministic, so the keep-atlas test passes after `pnpm sprites:pack`. Alternative: generate 18 PNGs into `assets/art/export/` once (source `export`). That freezes the art as data and drops the code, but loses the recipes. The ticket says port recipes, so prefer code.
2. Unit-test the new floors in a `floors.test.ts` beside `pack.test.ts`:
   - Each tile is 32x32, fully opaque, and uses only `SECTION3`/`FURNITURE_PALETTE` colours.
   - A golden sha per tile, ideally compared with the approved previews.
3. Extend `SECTION3` (new roles such as `pastelMint`, `pastelSky`, `floorSeasonal`...), `simap-style2.hex`/`.gpl`, style guide §3 and §7 Floors row, `SECTION_7`, `keys.json`, `committed-atlas.test.ts:236`, `library.test.ts` and `schema-check.mjs` counts, plus the new migration, the `sql-sync` additions and a DB test for "applied twice, no duplicates, new org gets 77".
4. Add the scroll container to `FloorPicker` (small, justified by the ticket's own risk note) and a story or test for 22 options.
5. Decide the names: key-derived, or an override map kept in step with the seed SQL.
6. Optionally generate a new `atlas-before-sim-135.json` fixture (via `frameDigest`) and a test like the GAME ones, to guard the unchanged frames (including the 4 existing floors, AC "existing rooms draw as before").

## Risks
- Missing hex in any of the 3 palette files fails the parity test (about 60 new colours; easy to miss one).
- Keys are permanent; a bad name or key proposal becomes a long-lived `layout_fixtures` reference.
- Readable names create an inconsistency between `library.ts`, the seed SQL and the backfill SQL. The sql-sync test catches drift only if extended.
- Name-clash in backfill (an org that renamed any item to "Sand" and so on) would abort the migration without the "(built-in)" guard.
- Pack must be run with the same Node/PNG encoder as committed. A drift in `office.png` changes `meta.version` and the byte-for-byte test.
- The 22-row picker without scrolling degrades the editor sidebar, especially at 320-400 px viewports.
- The reference-derived tiles are inspiration only (licence unknown); redraw verified as pixel art from the recipes, which already are hand-made.

## Open questions
- Readable catalog names (override map) or key-derived names?
- Ok to change `FloorPicker` (scroll/grid) despite "no picker code change"?
- The confetti teal `#14b8a6` is the State "ok" colour; swap for another teal, or accept?
- Ming: key names (`floor.xmas.holly.sparse`, `floor.xmas.gingerbread.house` are 4-segment keys) final? The keys can't be changed after release.
- Code-drawn in the pack step (placeholder source) or exported PNGs (source `export`)?
