Status: READY

# Plan — SIM-255: Tết decor items and floors for the room map (LAY-07 Tết decor), slice 1

> **This plan covers slice 1 only: the six items Ming picked from the draft sheet** (`decor.tet.mai`, `.dao`, `.quat`,
> `.goat`, `.mam`, `.phao`), wired end to end. Bánh chưng, lanterns, câu đối and the two floors are slice 2 (see
> *Split proposal*). Points for Ming to confirm at the plan gate; each has a default and none blocks:
>
> - **G1 Split.** Default: two slices as above. Slice 2 adds a second seed migration and a second atlas re-pack.
> - **G2 Đào size.** Default: 2 × 2 footprint, drawn 2 × 4, blocking, fixed size, exactly like mai. The later
>   instruction (`ticket.md:43`, "Merge both lists") replaces the 1 × 1 resizable branch (`ticket.md:31`, spec
>   `:894-895`). The size cannot be changed cheaply after release (placed fixtures would need a data migration).
> - **G3 AI generator.** Default: it skips all Tết decor, floors included (`decor.tet.*` and `floor.tet.*`), as the spec
>   says. `floor.xmas.*` stays available to it, as today.

## Scope summary
- Spec LAY-07 *Tết decor* (`docs/spec-v1.md:892-900`): "`decor.tet.mai` (a potted yellow apricot tree; group "decor",
  2 × 2 footprint drawn 2 × 4 tiles tall like `decor.xmas.tree`, blocking, fixed size) […] No behaviour; seeded per org
  like the other decor by an expand-only migration (R2, High path). Like the Christmas decor they stay on the map until
  an Admin removes them (no season auto-show or hide, OQ-337), and the LAY-08 AI generator never places them."
- Ticket, added by Ming 2026-12-18 ("Merge both lists", `ticket.md:40-51`): "`decor.tet.dao` uses the draft's big potted
  peach tree (64 x 128, 2 x 4 tall like `decor.tet.mai`) instead of a 1 x 1 branch"; "`decor.tet.quat` […],
  `decor.tet.goat` […], `decor.tet.mam` […], `decor.tet.phao` […]: 1 x 1, blocking, 32 x 48 like `decor.xmas.snowman`";
  "Spec LAY-07 / SHL-07 and the OQ-335 default […] are amended by the plan; a new decision row records Ming's choice."
- SHL-07 *Art* (`:1628-1633`): "original and drawn by code in simap (D138), in the style-guide palette (§3, "seasonal:
  Tết" rows), with a review sheet Ming checks before merge (OQ-339)"; "no readable Hán or Nôm characters".
- LAY-07 (`:901`): "Every catalog change is audited (SYS-03) and is refused for any org but the token's (R6)."
- D229 (season decor, seeded like SIM-250), D138. Model: SIM-250.

## Acceptance criteria → verification
| # | Criterion (ticket AC, narrowed to slice 1) | How the reviewer verifies it |
|---|---|---|
| 1 | The atlas holds the six new keys with the committed art; existing frames are unchanged | `committed-atlas.test.ts` › "every pre-SIM-255 frame is unchanged" and › "the six decor.tet frames are export frames …"; the existing keep-atlas byte-for-byte test |
| 2 | Every org has the six rows after the migration and a new org gets them too; forward-only, expand-only (R2) | `sql-sync.test.ts`, `map-items.db.test.ts` (SIM-255 tests), `pnpm schema:check`; reviewer reads the SQL: no DDL, no update or delete |
| 3 | The palette lists the six items with previews; an Admin can place, move and save them; the map draws them with the right anchor and depth (mai and đào like the Christmas tree) | `palette.test.ts`, `layout.test.ts`, `layout.db.test.ts`, `placement.test.ts` (SIM-255 tests); golden diffs only add lines; `/dev/tet-decor` screenshots |
| 4 | The six items block walking on their footprint | `item-spec.test.ts` (blocks true), `layout.test.ts` (overlap refused on every footprint tile), existing "committed manifest blocks equal the registry" |
| 5 | The AI generator never places `decor.tet.*`, `floor.tet.*` or `decor.xmas.*`; catalog reads and writes stay org-scoped (R6) and audited | `brief.test.ts`; `map-items-edit.db.test.ts` › SIM-255; reviewer checks the backfill's clash lookup has `m.org_id = c.org_id` |
| 6 | The review sheet is committed for Ming (OQ-339) | `work/tickets/SIM-255/screenshots/tet-sheet.png` exists, equals `pnpm sprites:tet` output, and the PR body shows it |
| 7 | Spec, style guide and decisions say what ships | Reviewer reads the diff of the docs files listed below |

Ticket criteria for wall items, bánh chưng and floors move to slice 2.

## Ming verification after merge
- **Before merge:** approve the art review sheet in the PR (OQ-339). This is a merge condition, not a reviewer check.
- **Before the production migration:** run the name-clash pre-check query from the migration header; it must return no
  row. Two clashing names in one org abort the deploy (23505).
- After deploy: in a real org, open the layout editor, check the "decor" group and place mai and đào near a wall.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223100000_map_items_tet.sql` | New, see *Data model*. Re-check the timestamp before the PR | AC2 | **Yes** |
| `db/migrations/README.md` | Entry at the end, wording of the SIM-250 entry (`:529-540`): six keys, 95 rows, pre-check, rollback | Migration convention | No |
| `scripts/sprites/tet.mjs` | Moved from `draft-art/tet.mjs`, pixels unchanged | Ticket scope | No |
| `scripts/sprites/tet.test.ts` | Moved from `draft-art/tet.test.ts` | Pins the art | No |
| `work/tickets/SIM-255/draft-art/tet.mjs`, `tet.test.ts` | Deleted by the move; `preview.png` stays as the record of what Ming picked | One source for the art | No |
| `package.json` | `"sprites:tet": "node scripts/sprites/tet.mjs"` after `:25` | Ticket scope | No |
| `CLAUDE.md` | Commands: add `sprites:tet`, worded like `sprites:xmas` | Ticket scope | No |
| `assets/art/export/decor.tet.{mai,dao,quat,goat,mam,phao}.png` | Generated by `pnpm sprites:tet --export` | Packer source | No |
| `src/lib/sprites/keys.json` | Six entries before `decor.xmas.santa` (`:2717`), copying the xmas shape: group `decor`, dir null, layer `furniture`, blocks and shadow true. mai and dao: `tiles [2,2]`, `headroom 64`; the others `[1,1]` | Registry drives library, specs, packer and palette | No |
| `src/lib/map-items/library.ts` | `FIXED_SIZE_FIXTURES` (`:19`) adds `decor.tet.dao`, `decor.tet.mai`; doc comment | G2 | No |
| `src/lib/layout-ai/brief.ts` | Replace the prefix test at `:29` with a constant `AI_EXCLUDED_PREFIXES = ["decor.xmas.", "decor.tet.", "floor.tet."]`; update the comment at `:22` | AC5, G3 | No |
| `scripts/sprites/placeholders.mjs` | `decor` drawer (`:449-472`): mai and dao use the tree silhouette in their own colours; the 1 × 1 items use the figure branch with a colour each | Every registry key needs a placeholder | No |
| `public/sprites/office.png`, `office.json` | Re-packed with `pnpm sprites:pack --keep-atlas public/sprites` | AC1 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (`:8`) and the five `SCENE_PROPS` x/y (`:27-31`) from the new `office.json`; values only | Its tests fail after any re-pack | No |
| `scripts/sprites/fixtures/atlas-before-sim-255.json` | New: `frameDigest` of every frame, taken **before** `keys.json` or the atlas changes (638 frames on the current tree) | AC1 | No |
| `scripts/sprites/committed-atlas.test.ts` | `SIM_255_KEYS`, two new tests, and the new keys added to all **14** older tests that count frames: GAME-016, SIM-135, SIM-178, SIM-090.2, SIM-090.3, GAME-038, GAME-044, GAME-047, GAME-049, SIM-250, SIM-252, GAME-050, GAME-052, GAME-054 (`:272-812`). Tests with a `pet.` regex need a skip for the new keys first, as at `:547` | They count every frame | No |
| `scripts/sprites/registry.test.ts` | Six keys in the inventory (`:71`); headroom test (`:132-136`) expects `decor.tet.dao`, `decor.tet.mai`, `decor.xmas.tree`, all 64 | Inventory | No |
| `scripts/sprites/placeholders.test.ts` | Six rows next to `:27-30` | Placeholder canvas equals export canvas | No |
| `src/lib/map-items/library.test.ts` | 89 → 95 (`:41-43`, `:149`), fixtures 65 → 71 (`:52`), new SIM-255 test. The SIM-250 order check (`:104-112`) now has `decor.tet.quat`, not `counter.coffee`, before santa | AC2, AC3 | No |
| `src/lib/sprites/item-spec.test.ts` | 89 → 95 (`:56-57`), new SIM-255 test | AC4 | No |
| `src/lib/layout-editor/palette.test.ts`, `src/lib/validate/layout.test.ts`, `src/lib/sprites/placement.test.ts`, `src/lib/layout-ai/brief.test.ts` | New SIM-255 cases next to the SIM-250 ones (`:277`, `:657`, `:1854`, `:41`) | AC3 to AC5 | No |
| `src/lib/sprites/placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | 89 → 95 (`:93-94`, `:141-142`) | Counts | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Regenerated with `pnpm test -u`, additions only | Goldens iterate the library | No |
| `src/server/map-items/sql-sync.test.ts` | Frozen `SIM_255_KEYS`, added to `later` (`:128-135`); backfill test like `:160-167` | AC2 | No |
| `src/server/map-items/map-items.db.test.ts` | New-org and backfill tests like `:355-412`; counts 71 → 77, 89 → 95 (`:466-467`) | AC2 | No |
| `src/server/map-items/map-items-edit.db.test.ts`, `src/server/layout/layout.db.test.ts` | New SIM-255 cases next to `:280` and `:853` | AC3, AC5 | No |
| `scripts/schema-check.mjs` | Labels and counts 89 → 95, 88 → 94 (`:1620-1634`, `:1652`); `sim255Keys` in `newKeys` (`:1669-1671`); six-row check after `:1747`; `:7071` also excludes `decor.tet.%` and `floor.tet.%` | `pnpm schema:check` | No |
| `src/app/dev/tet-decor/page.tsx`, `TetDecorDemo.tsx`, `page.test.tsx` | New dev-only page, gated like `dev/roommap-busy/page.tsx`; test like `dev/tet-blossoms/page.test.tsx` | Ticket test plan ("a dev page with every item placed") and PR screenshots | No |
| `docs/spec-v1.md` | LAY-07 `:892-900`: đào as in G2, add quat, goat, mam, phao. SHL-07 `:1636-1638` and §10 `:4152-4154`: the Goat mascot is no longer out of scope as map decor. OQ-335 and OQ-336 (`:5528-5535`): one line "Amended by D237" each. Keep the bánh chưng, lantern, câu đối and floor text (slice 2) | AC7 | No |
| `docs/art/style-guide.md` | §3 row "Decor (seasonal): Tết" listing the colours `tet.mjs` uses; §7 row after `:172`; §8 (`:194-195`): headroom also on mai and dao, exports by `pnpm sprites:tet` | AC7 | No |
| `work/decisions.md` | D237 (or the next free number): Ming's "Merge both lists" list and G1 to G3 as approved. Amends D229, OQ-335, OQ-336 | Ticket scope | No |
| `work/tickets/SIM-255/screenshots/*.png` | Review sheet and dev-page shots | AC6, UI PR rule | No |

No change expected in `item-spec.ts` (`decor` is already a fixture group), `src/lib/map-items/art.ts` or `pack.mjs`
(`headroom` exists since SIM-250), although `ticket.md:71-72` names the first two.

## Data model / migration
No DDL. One forward-only, expand-only data migration modelled on `20261217200100_map_items_xmas.sql`, which is the
newest `map_items_seed` body (89 rows).

- **Header:** purpose; the previous image ignores the six unknown keys; the clash pre-check query for the six names
  (`decor tet dao`, `goat`, `mai`, `mam`, `phao`, `quat`) and their `(built-in)` forms; rollback note.
- `set local lock_timeout = '5s';`
- **`-- 1.`** `create or replace function map_items_seed(p_org uuid)`: the SIM-250 body verbatim plus six rows between
  `counter.coffee` and `decor.xmas.santa`, 95 in all:
  ```
  (p_org, 'decor.tet.dao', 'decor tet dao', 'decor', 2, 2),
  (p_org, 'decor.tet.goat', 'decor tet goat', 'decor', 1, 1),
  (p_org, 'decor.tet.mai', 'decor tet mai', 'decor', 2, 2),
  (p_org, 'decor.tet.mam', 'decor tet mam', 'decor', 1, 1),
  (p_org, 'decor.tet.phao', 'decor tet phao', 'decor', 1, 1),
  (p_org, 'decor.tet.quat', 'decor tet quat', 'decor', 1, 1),
  ```
- **`-- 2.`** (literal comment, the tests slice on it) backfill of the same six rows from `map_item_catalogs`, copied
  from the SIM-250 file `:121-134`, including the org-scoped clash lookup, the `(built-in)` fallback and
  `on conflict (org_id, builtin_key) do nothing`.
- **Downgrade:** forward-only. A later migration restores the then-current body without these rows, removes placed
  fixtures first (`on delete restrict`), then deletes the six rows.
- **Version:** must sort after every migration on `origin/main` (newest in the tree: `20261222100000`). Re-check just
  before the PR; SIM-250 went to rework over this.

## API contract
None. The map-items and layout routes are generic over the library.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/tet.test.ts` › the five draft tests, unchanged | Art size, palette, outline, ground row |
| `committed-atlas.test.ts` › "every pre-SIM-255 frame is unchanged" | AC1 |
| `committed-atlas.test.ts` › "the six decor.tet frames are export frames: mai and dao 64x128 anchor [0,-64] tiles [2,2]; the others 32x48 anchor [0,-16] tiles [1,1]; pixels equal tet.mjs" | AC1 |
| `library.test.ts` › "SIM-255 tet decor: dao and mai 2x2 fixed size, goat/mam/phao/quat 1x1 resizable; group decor; order between counter.coffee and decor.xmas.santa" | AC2, G2 |
| `item-spec.test.ts` › "SIM-255 specs: non-directional fixtures, furniture layer, blocking, shadowed" | AC4 |
| `palette.test.ts` › "SIM-255 tet decor in the palette" | AC3 |
| `layout.test.ts` › "SIM-255 tet decor": six keys save; mai and dao out of bounds at the last column and row; an item on any of their four tiles, or on a 1 × 1 item, gives `layout_overlap` | AC3, AC4 |
| `placement.test.ts` › "SIM-255": mai and dao at (3,4) draw at x 96, y 4*32-64, 64x128, occluder baseY 6*32; quat draws 32x48 with a 16 px overhang | AC3 |
| `brief.test.ts` › "decor.tet.* items are never offered, even when shown in the palette (SIM-255)", plus `itemRole("floor.tet.red", <spec of floor.wood>)` is null and `floor.xmas.snow` is still `floor` | AC5, G3 |
| `sql-sync.test.ts` › "the SIM-255 backfill rows equal the six SIM-255 LIBRARY_ITEMS rows, in order" | AC2 |
| `map-items.db.test.ts` › "SIM-255: a new org gets the six Tết items" and "SIM-255 backfill adds the six rows once; a second run adds none; a name clash gets (built-in)" | AC2 |
| `map-items-edit.db.test.ts` › "SIM-255: renaming and hiding decor.tet.goat in org A writes audit rows in A only and leaves org B unchanged; resizing decor.tet.mai or decor.tet.dao is refused with no audit" | AC5, G2 |
| `layout.db.test.ts` › "SIM-255: a layout with the six items saves, one is moved and saved again, and it reads back; an item on a mai tile is refused" | AC3, AC4 |
| `dev/tet-decor/page.test.tsx` › production and test mode call notFound; development renders | Dev page stays out of production |
| `schema-check.mjs` › "11 SIM-255 tet decor keys on pre-existing orgs …" (6 rows) | AC2 |

## Approach
1. **Fixture first.** Generate `atlas-before-sim-255.json` from the committed atlas (method:
   `work/tickets/SIM-250/impl-log.md:5`) before touching `keys.json`.
2. **Art.** Move the script and test, add `sprites:tet`, and run it with `--export`. Do not redraw: Ming picked these
   drawings. Copy the sheet to `screenshots/tet-sheet.png`.
3. **Registry.** Add the keys, `FIXED_SIZE_FIXTURES` and the placeholders, then re-pack. Expect 644 frames and
   `source: export` for the six. Update `officeScene.ts`.
4. **Atlas and library tests.** Update the counts, add the new tests, then run `pnpm test -u` once and read the `.snap`
   diff. If any existing line changed, stop and find out why.
5. **AI exclusion** and its test.
6. **Migration** and the DB tests, `schema-check.mjs` and the README. Run `pnpm migrate`, `pnpm migrate:smoke`,
   `pnpm schema:check` and `pnpm test:db` on a local Postgres.
7. **Dev page.** Use `useAtlas`, `buildDrawList` (with `depth: true`) and `paintRoom` as `BusyRoomDemo.tsx:22-38` does; no
   sign-in or database. Show the six items, the Christmas tree for scale, and a desk and character in front of and
   behind mai and đào. Do not use `/dev/roommap` (it lacks a provider, SIM-250 follow-up).
8. **Docs**, screenshots, then the Checks from `loop.config.md`. The editor palette needs sign-in and a database: take
   that shot if the local setup allows, otherwise the PR says why it is missing.

Rules: R1 no new cross-layer import (the dev page uses ui and lib only). R2 expand-only migration. R4 the file list
above. R5 tests above. R6 seed and backfill are per org; edit and audit paths are unchanged and tested. R3 and R7 are not
touched.

## Specialist input used
- **The AI and floors contradiction.** The database consult excludes `floor.tet.*`; the frontend consult leaves the
  floors available, like `floor.xmas.*`. **The spec settles it for exclusion:** the *Tết decor* bullet lists the two
  `floor.tet.*` floors among its keys and ends "the LAY-08 AI generator never places them" (`:897-900`). The *Christmas
  decor* bullet (`:887-891`) lists no floors, so `floor.xmas.*` is not covered and does not change.
- **consult-database-optimizer:** adopted the seed base, row order, clash pre-check, version rule, test and schema-check
  edits, and fixed size for mai and đào. Its totals (100 rows) are for the full scope; slice 1 is 95.
- **consult-frontend-developer:** adopted the registry shape, placeholders, `officeScene.ts`, the fixture method, the dev
  page and "`item-spec.ts` and `art.ts` need no change". Corrected: 14 older atlas tests count frames now, not nine.
  Its wall-art and floor advice goes to slice 2.
- **Rejected: its art-only first slice.** The six drawings already exist and Ming picked them, so an art-only slice would
  deliver nothing usable and leave SIM-260 waiting for the seed body.

## Assumptions
- The draft passes its own test once moved. By reading, every colour in `C` is already in style guide §3; I ran nothing.
- An older app image skips placed Tết items when drawing. The database consult expects it to refuse saving a layout that
  still holds them and did not verify that. Same exposure as SIM-250.
- A tree at y < 2 overhangs above the room, as accepted in SIM-250.
- **Hotspot, PR 566 (GAME-055, six new pets, another session):** it also re-packs the atlas, so expect conflicts in
  `office.png/json`, `officeScene.ts` and `committed-atlas.test.ts`, and maybe in `keys.json` and the snapshots. Whichever
  merges second takes main's atlas, regenerates its own "before" fixture from it, re-packs and updates the counts. Never
  hand-merge the atlas. If GAME-055 lands first, 638 and 644 above change, and its pet keys join the "pre-SIM-255" test.
- D237 and the migration timestamp are free in the tree today; PR 566 may take either. Re-check both before the PR.
- **Hand-off to SIM-260:** copy this ticket's 95-row body, not SIM-250's. `arena.pet` goes just before `kiosk.lottery`,
  giving 96 rows (the consult's 101 assumed the full scope). SIM-260 must also exclude `arena.pet` at
  `schema-check.mjs:7071`.

## Blocking questions
None.

## Split proposal
The full ticket is well over the ~400-line guide: 11 catalog rows, 17 frames, a migration, about 15 test files, a dev
page, and new art for five keys, two of them in four directions.

- **Slice 1 (this plan):** the six drafted items, wired end to end. It is still above the guide, but most of it is the
  moved draft, the copied seed body, generated files and tests that mirror SIM-250. The art risk is low, and it gives
  SIM-260 its seed body.
- **Slice 2 (new ticket, suggested ID SIM-255.1, P1, High path):** everything still to be drawn.
  - `decor.tet.banhchung`: 1 × 1, blocking, resizable.
  - `decor.tet.lantern` and `decor.tet.caudoi`: wall-mounted, `tiles: null`, not blocking, n/e/s/w. The canvas is at most
    32 × 32 (`pack.mjs:43-46`). Judge the side views on real side walls. No readable characters.
  - `floor.tet.red` and `floor.tet.blossom`, with `FLOORS` placeholder entries.
  - A second seed migration with five rows, copied from whichever `map_items_seed` body is newest then; another atlas
    re-pack and fixture; its own art approval; the ticket criteria for wall items on all four walls and for wall items
    and floors not blocking.
- **Order:** slice 2 and SIM-260 both replace `map_items_seed`, so they must not run in parallel. Default: SIM-260 first,
  because it is next in the batch and slice 2 waits on art review. Slice 2 must be on `main` by about 2027-01-22 (OQ-340).
- **Cost:** one extra seed migration and one extra re-pack compared with a single ticket. If Ming prefers one ticket, this
  plan needs a revision that adds the five keys, and SIM-260 waits for that art.
- **For the orchestrator:** after approval, create the slice 2 ticket and move the remaining scope lines and criteria
  there, so SIM-255 can close on slice 1.
