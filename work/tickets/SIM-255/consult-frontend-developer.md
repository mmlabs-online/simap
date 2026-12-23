## SIM-255 frontend consult

Paths are relative to `/home/user/simap/`. This is from reading the code only; nothing was run.

### Findings

**Counts and ticket conflicts**
- The merged scope gives 9 decor catalog items (mai, dao, quat, goat, mam, phao, banhchung, lantern, caudoi) and 2 floors.
  - That is 11 catalog rows, taking the library from 89 to 100.
  - It is 17 atlas frames: 7 single, 4 lantern, 4 caudoi, 2 floors.
- `work/tickets/SIM-255/ticket.md:31` (dao 1 x 1, resizable) contradicts `:43` (dao 64 x 128, 2 x 4 tall like mai). The later line should win: footprint 2 x 2, `headroom: 64`, fixed size.
- `docs/spec-v1.md:892-900` and OQ-335 (`:5528`) still say five items. `:4153` lists the Goat mascot as an extra needing Ming's go. Both need the amendment.

**Files a new sprite key touches**
- `src/lib/sprites/keys.json`: the entry (see `:2741` for the tree, `:3296` for wall views).
- `scripts/sprites/placeholders.mjs`: every registry key needs a placeholder drawer, even with export art.
  - A new sub-tile key needs a `SUB` entry (`:37`). Without one, `decor.tet.lantern` falls back to `decor`, finds nothing and crashes at `:656-659`.
  - The `decor` drawer (`:449-472`) only knows the xmas tree and a 32 x 48 figure.
  - `floor.tet.*` needs `FLOORS` entries (`:57`, `:185-187`), or it throws.
- `scripts/sprites/tet.mjs` and `tet.test.ts`, `assets/art/export/*.png`, `public/sprites/office.png` and `.json`, `package.json`, `CLAUDE.md`.
- `src/lib/map-items/library.ts:19`: add mai and dao to `FIXED_SIZE_FIXTURES`. Group `decor` is already in `FIXTURE_GROUPS` (`item-spec.ts:49`), so `item-spec.ts` and `art.ts` probably need no change, despite `ticket.md:71`.
- `src/ui/announcements/officeScene.ts:8,26-32`: hard-coded atlas version and frame x/y. A re-pack breaks its tests (this happened in SIM-250).
- `src/lib/layout-ai/brief.ts:22,29`.
- `scripts/schema-check.mjs`:
  - `:1669-1671`: `newKeys`, plus a SIM-255 check like the one at `:1733`.
  - `:7071`: the exclusion must cover `decor.tet.%` and `floor.tet.%`, not only decor.
  - The row counts.
- Also `db/migrations/README.md`, the new migration, `docs/spec-v1.md`, `docs/art/style-guide.md` (§3 row, §7 row near `:172`, §8 headroom note at `:194`).
- The palette needs no code. It lists from the catalog and registry (`src/lib/layout-editor/palette.ts:53`).

**Wall items in four directions**
- The `picture.wall` model is `layer: furniture`, `tiles: null`, `blocks: false`, `shadow: false`, one key per direction with `dir` set.
- Rotation maps 0/90/180/270 to s/e/n/w (`src/lib/sprites/frame-key.ts:5`). All four are allowed by default, so `rotations.ts` needs no change.
- With `tiles: null`, the export canvas is at most 32 x 32 and is anchored bottom-centre (`scripts/sprites/pack.mjs:43-46`). The câu đối pair and the lantern must fit in that.
- `picture` placeholder convention: `e` has the frame on the left edge and faces right (west wall), `w` mirrors it, `n` is the back (`placeholders.mjs:412-436`). Side views are 8 px wide and end up centred in the tile, not flush to the wall.
- Non-blocking items do not take part in the overlap check (`src/lib/validate/layout.ts:278-288`), so they can sit on wall tiles and do not block walking.

**Tall items, anchors, depth**
- A 64 x 128 canvas with `headroom: 64` gives anchor `[0,-64]` (`pack.mjs:50-53`), the same as the xmas tree. No packer change is needed.
- quat, goat, mam and phao at 32 x 48 fit the standard 16 px headroom. The draft's `ground()` puts the lowest pixel on the bottom row.
- Depth sorts by the bottom footprint row (`src/lib/sprites/placement.ts:754-770`). A sub-tile item sorts with a blocking furniture host on its tile (`:752-759`). So a tree one row below a wall item correctly paints over it.
- A tree at y < 2 overhangs above the room. SIM-250 accepted this.

**Tests**
- `scripts/sprites/committed-atlas.test.ts`:
  - Add a fixture `atlas-before-sim-255.json`, generated from the committed atlas before editing `keys.json` (method in `work/tickets/SIM-250/impl-log.md:5`).
  - Add `SIM_255_KEYS` to every earlier "pre-X unchanged" test (`:625-700`). SIM-250 had to update nine.
  - Add an export-pixels-equal-`tet.mjs` test like `:673`.
- `registry.test.ts:132-135` asserts headroom only on the xmas tree. The inventory list in that file also needs the keys.
- Also `placeholders.test.ts`, `pack.test.ts`, `library.test.ts`, `palette.test.ts`, `brief.test.ts`, `item-spec.test.ts`.
- `placement.golden.test.ts:94` pins 89 library items. The three `.snap` files (placement, editor, layout validate) should regenerate with additions only.
- DB and SQL: `src/server/map-items/sql-sync.test.ts:37`, `map-items.db.test.ts:355-415`, plus the edit and layout DB tests.
- The draft test is not run from `work/` today (`vitest.config.ts:19`, `tsconfig.json:25-33`). Its imports resolve once it moves to `scripts/sprites/`.

### Recommendations
1. **Registry (AC1, AC3, AC4):**
   - All items use group `decor`.
   - mai and dao: tiles [2,2], `headroom: 64`, blocking, fixed size.
   - quat, goat, mam, phao, banhchung: [1,1], blocking, resizable like the snowman.
   - lantern and caudoi: `tiles: null`, following `picture.wall`.
2. **Wall art (AC3):**
   - Draw one front view, a mirrored pair of side views and a back view in `tet.mjs`, and pin e/w mirroring in the test.
   - Judge side views on real side walls. If centred 8 px art floats, use a 32 px wide canvas with the art at the wall-side edge. The packer then anchors it at x = 0.
3. **Floors (AC1):** draw them in `tet.mjs` and export them. Give `placeholders.mjs` a simple fallback. Do not add them to `SEASONAL_FLOORS`, because `committed-atlas.test.ts:42` counts that list.
4. **AI exclusion (AC5):** one small lib constant of seasonal prefixes used by `brief.ts`, or a second `startsWith`. Test all nine tet keys. Floors are `kind: floor` and stay offered, as xmas floors are today. Confirm that is intended.
5. **Migration (AC2, R2):**
   - Base it on `20261217200100_map_items_xmas.sql`, which is still the newest seed body.
   - The version must sort after `20261222100000`; re-check against `origin/main` before the PR. SIM-250's rework was partly this.
   - List all 11 names in the clash pre-check.
6. **Dev page (AC3, AC6):**
   - Add `src/app/dev/tet-decor/{page.tsx,TetDecorDemo.tsx}`, gated like `dev/roommap-busy/page.tsx`.
   - Build it on `useAtlas`, `buildDrawList` and `paintRoom` as `BusyRoomDemo.tsx:22-38` does, which needs no sign-in or database.
   - Show every item, lantern and caudoi on all four walls, both floors, both trees next to a desk and a character (`depth: true`), and the xmas tree for scale.
   - Do not use `/dev/roommap`; SIM-250 recorded it throwing for lack of a provider.
   - The editor palette screenshot needs sign-in and a database. Say so in the PR if it is skipped.
7. **Split (R4, size L):** split into two tickets.
   - **A, art only:** `tet.mjs`, test, style guide palette, `sprites:tet`, review sheet for Ming (AC6). Nothing goes in `assets/art/export/`, because the packer rejects PNGs with unknown keys (`pack.mjs:81-83`). This has no High path.
   - **B, wiring:** keys, atlas, fixtures, migration, AI and schema-check filters, dev page, spec. This is High and needs plan approval.
   - This avoids redoing atlas, fixtures and snapshots after art feedback. Do not split by item group, which would mean two migrations and two atlas fixtures.

### Risks
- Any atlas-touching PR merged meanwhile forces a re-pack, a new fixture and new `officeScene.ts` values.
- The draft covers 6 of the 9 items. Lantern and caudoi in four views at 32 x 32 or less are the hardest art left.
- The draft test limits colours to style guide §3. I did not check that all the draft colours are there; add any missing ones to the Tết row.
- mam already includes a bánh chưng, so a separate `decor.tet.banhchung` may look redundant next to it.
- A 2 x 4 đào where the spec promised a small branch takes much more room space. Admins cannot shrink it.

### Open questions
1. Confirm đào is the 2 x 2 footprint, fixed-size tree (`ticket.md:43` over `:31`).
2. Is a separate bánh chưng item still wanted, given the mâm already has one?
3. Should `floor.tet.*` stay available to the AI generator, as xmas floors are?
4. Is the two-ticket split acceptable, with art approved first?
