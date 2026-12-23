Status: READY

# Plan — SIM-255.1: Tết decor, second set: bánh chưng, lanterns, câu đối and floors (LAY-07 Tết decor)

## For Ming to confirm

High risk (database migration), so this plan needs approval. Each point has a default; none blocks.

| # | Question | Default |
|---|---|---|
| Q1 | How red is `floor.tet.red`? | A muted brick red (`#c96f66`) with dark red tile lines and a small gold diamond. A bright lacquer red over a whole room would hide the red "cannot seat" sign and the red decor. |
| Q2 | `decor.tet.mam` already has one small bánh chưng. Keep a separate item? | Yes, as the spec says. It is a stack of three large cakes on a red tray, so the two look different. |
| Q3 | On the south (front) wall the map shows only the top of the wall. What should a lantern or câu đối show there? | The plain back of its upper half, rising above the wall. The lower half is hidden by the wall. |
| Q4 | When do you approve the art? | On the review sheet in the PR, before merge (OQ-339). Changes after that sheet cost one more re-pack, not a new migration. |

What the migration does: it adds five catalog rows to every org. It changes no table and no existing row.

## Scope summary
- Spec LAY-07 *Tết decor* (`docs/spec-v1.md:897-903`): "`decor.tet.banhchung` (a stack of bánh chưng on a red tray)
  (group "decor", 1 × 1, blocking, resizable like `plant.tall`), `decor.tet.lantern` (a pair of red lanterns) and
  `decor.tet.caudoi` (a pair of red couplet scrolls with abstract gold strokes) (group "decor", wall-mounted like
  `picture.wall`, 1 × 1, not blocking, n/e/s/w); optionally two Tết floors `floor.tet.*` (OQ-342). No behaviour; seeded
  per org like the other decor by an expand-only migration (R2, High path). […] the LAY-08 AI generator never places them."
- OQ-342 (`:5560-5562`): "`floor.tet.red` (red tiles with a small gold pattern) and `floor.tet.blossom` (cream with
  scattered mai petals), shown in the palette like the `floor.xmas.*` floors."
- SHL-07 *Art* (`:1631-1636`): "original and drawn by code in simap (D138), in the style-guide palette […] no readable Hán
  or Nôm characters (couplets and "Phúc" shapes are abstract gold strokes, so nothing can be miswritten)."
- D229 (defaults accepted), D238 (G1 split, G3 AI skips `floor.tet.*`), D138. Model: merged SIM-255.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The atlas holds the new keys with the committed art; existing frames are unchanged | `committed-atlas.test.ts` › "every pre-SIM-255.1 frame is unchanged" and › "the SIM-255.1 frames …"; the existing keep-atlas byte-for-byte test |
| 2 | Every org, existing and new, has the five catalog rows; forward-only and expand-only (R2) | `sql-sync.test.ts`, `map-items.db.test.ts`, `pnpm schema:check`; reviewer diffs the seed body against `20261223120000_pet_battles.sql:150-253`: five added rows only, `arena.pet` still there; no DDL, update or delete |
| 3 | An Admin can place, move and save the items and floors; wall items work on all four walls with the right anchor | `palette.test.ts`, `layout.test.ts`, `layout.db.test.ts`, `placement.test.ts` (SIM-255.1 cases); snapshot diffs only add lines; `/dev/tet-decor` screenshot of a walled room |
| 4 | Bánh chưng blocks walking; wall items and floors do not | `item-spec.test.ts` and `layout.test.ts` (SIM-255.1 cases); existing "committed manifest blocks equal the registry" |
| 5 | The AI generator never places any of the five | `brief.test.ts` › SIM-255.1 (real registry specs, including both floors) |
| 6 | The art review sheet is ready for Ming (OQ-339) | `work/tickets/SIM-255.1/screenshots/tet-sheet-2.png` equals the `pnpm sprites:tet` output and is shown in the PR body |
| 7 | Câu đối carry no readable characters | `tet.test.ts` › "câu đối marks …"; reviewer looks at the 3x view on the sheet |

## Ming verification after merge
- **Before merge:** approve the art review sheet in the PR (OQ-339). This is a merge condition.
- **Before the production migration:** back up, then run the name-clash query in the migration header; it must return no
  row. A second clash in one org aborts the deploy (23505). Add this to M-259 if both ship in the same release.
- After deploy: in a real org, place a lantern and a câu đối on each wall and paint one Tết floor.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261223130000_map_items_tet_more.sql` | New, see *Data model*. **Re-check the version just before the PR** | AC2 | **Yes** |
| `db/migrations/README.md` | Entry at the end, worded like `:569-580`: five keys, 101 rows, pre-check, rollback | Migration convention | No |
| `scripts/sprites/tet.mjs` | Nine draw functions added to `TET_KEYS`; `CAUDOI_MARKS`; `previewSheet2()`; header comment. `previewSheet()` keeps a fixed list of the six SIM-255 keys, so the old sheet stays the same | Art, AC6 | No |
| `scripts/sprites/tet.test.ts` | See *Tests* | Pins the art | No |
| `scripts/sprites/floors.mjs` | Two entries in `SEASONAL_FLOORS` (`:124`); motif letters `y Y l` in `C` (`:57`); header comment | Floor art | No |
| `scripts/sprites/floors.test.ts` | `NEW_FLOORS` (`:9`) and the count (`:20`) leave out `floor.tet.*`; new SIM-255.1 block | It pins 13 seasonal floors | No |
| `assets/art/export/decor.tet.banhchung.png`, `decor.tet.{lantern,caudoi}.{n,e,s,w}.png` | Generated by `pnpm sprites:tet --export` (9 files). No PNG for the floors | Packer source | No |
| `src/lib/sprites/keys.json` | 11 entries in key order. `banhchung`: copy `decor.tet.quat` (`:2759`). `lantern.*`, `caudoi.*`: copy `picture.wall.*` (`:3354-3385`) with group `decor`. Floors: copy `floor.sky` (`:3148`), placed between it and `floor.winter.frost` | Registry | No |
| `scripts/sprites/placeholders.mjs` | `SUB` (`:29`): `decor.tet.lantern` and `decor.tet.caudoi`, both `[32, 32, 32]`. `DRAW.decor` (`:449`): simple red shapes for these two before the figure branch, with a 1 px margin; a colour for `banhchung` (`:468`). Floors need nothing here | Every key needs a drawer | No |
| `scripts/sprites/placeholders.test.ts` | Nine rows at `:28-33`: `banhchung` 32x48 `[0,-16]`; the wall views 32x32 `[0,0]` | Canvas parity | No |
| `public/sprites/office.png`, `office.json` | Re-packed with `pnpm sprites:pack --keep-atlas public/sprites`; expect 752 frames | AC1 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (`:8`) and `SCENE_PROPS` x/y (`:27-31`) from the new `office.json`; values only | Its tests fail after a re-pack | No |
| `scripts/sprites/fixtures/atlas-before-sim-255-1.json` | New: digest of all 741 frames, taken before any other change | AC1 | No |
| `scripts/sprites/committed-atlas.test.ts` | See *Approach* step 4 | Older tests count every frame | No |
| `scripts/sprites/registry.test.ts` | Five base keys in `SECTION_7` (`:9`) | Inventory | No |
| `src/lib/map-items/library.test.ts` | 96 → 101 (`:55-57`, `:192`), fixtures 72 → 75 (`:66`), floors 22 → 24 (`:174`); the SIM-255 order check (`:150-155`) allows for the new neighbours; new test | AC2, AC3 | No |
| `src/lib/sprites/item-spec.test.ts` | 96 → 101 (`:56-57`), new test | AC4 | No |
| `src/lib/sprites/placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | 96 → 101 (`:93-94`, `:141-142`) | Counts | No |
| `src/lib/layout-editor/palette.test.ts`, `src/lib/validate/layout.test.ts`, `src/lib/sprites/placement.test.ts` | New cases next to the SIM-255 ones (`:294`, `:657`, `:1854`) | AC3, AC4 | No |
| `src/lib/layout-ai/brief.test.ts` | New case; replace the stand-in at `:78-79` with the real `floor.tet.*` specs | AC5 | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | `pnpm test -u`, additions only | Goldens iterate the library | No |
| `src/server/map-items/sql-sync.test.ts` | Frozen `SIM_255_1_KEYS`, added to `later` (`:139-148`); backfill test like `:182` | AC2 | No |
| `src/server/map-items/map-items.db.test.ts` | New-org and backfill tests like `:462-521`; counts 78 → 83, 96 → 101 (`:575-576`) | AC2 | No |
| `src/server/map-items/map-items-edit.db.test.ts`, `src/server/layout/layout.db.test.ts` | New cases after `:320` and `:905` | AC3, R6 | No |
| `scripts/schema-check.mjs` | 96 → 101 and 95 → 100 (`:1663-1677`, `:1695`); `sim2551Keys` in `newKeys` (`:1716`); five-row check after `:1809`. **No change at `:7133-7134`**: it already excludes `arena.pet`, `decor.tet.%` and `floor.tet.%` | `pnpm schema:check` | No |
| `src/app/dev/tet-decor/TetDecorDemo.tsx` | Add a second, walled room below the current one (step 7) | Manual test, screenshots | No |
| `docs/spec-v1.md` | LAY-07 `:900-901`: replace "optionally two Tết floors `floor.tet.*`" with the two keys, 1 × 1, not blocking | Docs match what ships | No |
| `docs/art/style-guide.md` | §3 row `:93` also names `floor.tet.*`; §7 floors row (`:162`) and Tết row (`:174`); §8 `:198`: full-tile 32 × 32 canvas for wall views | Docs; the palette test reads §3 | No |
| `work/decisions.md` | D240 (or the next free number): Q1 to Q4 as approved | Record | No |
| `work/tickets/SIM-255.1/screenshots/*.png` | Sheet and dev-page shots | AC6, UI PR rule | No |

No change to `library.ts` (nothing here has a fixed size), `brief.ts` (`:21` already has `decor.tet.` and `floor.tet.`),
`item-spec.ts`, `art.ts`, `rotations.ts`, `pack.mjs`, `package.json`, `CLAUDE.md`, `recolour.mjs` or the palette files.

## Data model / migration
No DDL. One forward-only, expand-only data migration in the shape of `20261223110000_map_items_tet.sql`.

- **Header:** purpose; the previous image ignores the unknown keys; rollback note; pre-check query for these five names
  and their `(built-in)` forms: `decor tet banhchung`, `decor tet caudoi`, `decor tet lantern`, `floor tet blossom`,
  `floor tet red`.
- `set local lock_timeout = '5s';`
- **`-- 1.`** `create or replace function map_items_seed(p_org uuid)`: copy the 96-row body from
  **`20261223120000_pet_battles.sql:150-253`**, not from the SIM-255 file (that one lacks `arena.pet`). Copy only that
  function, no other part of the file. Add five rows, 101 in all:
  ```
  (p_org, 'decor.tet.banhchung', 'decor tet banhchung', 'decor', 1, 1),   -- after counter.coffee
  (p_org, 'decor.tet.caudoi', 'decor tet caudoi', 'decor', 1, 1),         -- before decor.tet.dao
  (p_org, 'decor.tet.lantern', 'decor tet lantern', 'decor', 1, 1),       -- between decor.tet.goat and decor.tet.mai
  (p_org, 'floor.tet.blossom', 'floor tet blossom', 'floor', 1, 1),       -- after floor.sky
  (p_org, 'floor.tet.red', 'floor tet red', 'floor', 1, 1),               -- before floor.winter.frost
  ```
  (The position comments are for this plan; leave them out of the SQL.)
- **`-- 2.`** (literal comment; the tests slice on it) backfill of the same five rows in the same order, copied from
  `20261223110000_map_items_tet.sql:126-141`: clash lookup with `m.org_id = c.org_id`, `(built-in)` fallback,
  `on conflict (org_id, builtin_key) do nothing`. Wall items need one row per base key, not one per direction.
- **Downgrade:** forward-only. A later migration restores the then-current body without these rows, removes placed
  fixtures and floor zones that use them, then deletes the five rows.
- **Version:** the newest file in the tree is `20261223120000`. Two PRs recently collided on one version. Just before
  opening the PR, fetch and list `db/migrations` on `origin/main` and in other open PRs. If `20261223130000` is taken or
  no longer sorts last, rename the file and update every reference (README, `sql-sync.test.ts`, `map-items.db.test.ts`).
  If a newer file redefines `map_items_seed`, copy that body instead.

## API contract
None. The map-items and layout routes are generic over the library.

## Art decisions

**Palette.** No new colour. Every colour below is already in style guide §3, so the palette files and
`recolour.mjs` stay as they are. Names such as `red` refer to `C` in `tet.mjs`. Draw with its existing helpers, light from
the top left, 1 px outline on objects, none on floors.

### Floors: drawn in `floors.mjs`, not exported
- **Drawn** as two `SEASONAL_FLOORS` entries, like all 13 existing seasonal floors, through `drawPlaceholder` →
  `drawFloorTile`. Their atlas source is therefore `placeholder`, as for `floor.xmas.*`. An export PNG would be a second
  source for the same art.
- **Tiled** as one 32 × 32 opaque tile repeated on every tile of a zone. It must join on all four sides; `motifs()` wraps
  at 32.
- **Seeded** as group `floor`, 1 × 1, at the end of the `floor.s*` rows (see *Data model*). Kind `floor` gives fixed size
  and no blocking without extra code.
- Do not use the state colours (`#f59e0b`, `#14b8a6`, `#ef4444`); `floors.test.ts` refuses them on floors.

`floor.tet.red`: base `#c96f66`; a 1 px light line `#d9837a` on row 0 and column 0; a 1 px grout line `#a8343c` on row 31
and column 31; a 2 × 2 dot `#d4b46a` at (3,3), (27,3), (3,27), (27,27); this 9 × 9 gold diamond at (11,11):
```
....Y....        Y #d4b46a   y #f2c14e   l #fff6d8   . base
...YyY...
..Yy.yY..
.Yy.l.yY.
Yy.lyl.yY
.Yy.l.yY.
..Yy.yY..
...YyY...
....Y....
```
`floor.tet.blossom`: base `#fbf7f0`, no grout line. Full mai flowers (below) at (4,5) and (20,19). Small flowers
`.y. / yby / .Y.` at (23,6) and (8,24). Loose petals `ly / Y.` at (14,12), (29,14), (15,27), (2,17) and (31,30), the last
one wrapping round the edge. Keep it sparse, so it does not look like `floor.newyear.confetti`.
```
..lyy..          b #c98a4b   r #d64a52
..yyY..
yyyhyyy          h = b (use the letter b in the code)
lyhrhyY
.yYhYy.
.yy.yy.
.YY.YY.
```

### Bánh chưng: `decor.tet.banhchung`, 32 × 48, anchor [0,-16]
- Three square cakes stacked as a pyramid on a red lacquer tray, standing on the bottom row (use `ground()`).
- Tray, y 40 to 46, x 2 to 29: `red` top, `redDark` front, a 1 px `gold` rim line, two short feet.
- Two cakes side by side, each 13 wide and 12 tall, at x 3 and x 16, y 28 to 39. One cake on top, centred, x 9 to 22,
  y 16 to 27.
- Each cake: a 4 px top face in `leafLight` with a few `leaf` pixels, an 8 px front in `leaf`, right and bottom edge
  `leafDark`. Bamboo string in `stringLight`: two vertical lines over top and front, one horizontal line across the front.
- The top cake has a small string bow and a plain 4 × 4 red paper square with one gold pixel. No text.

### Wall items: how the four views work
`tiles: null`, layer `furniture`, not blocking, no shadow, one key per direction. Rotation 0 / 90 / 180 / 270 draws
`s` / `e` / `n` / `w`. All eight frames use a **full 32 × 32 canvas**, so the packer gives anchor `[0,0]` and the
drawing's own position in the canvas decides where it hangs. A tight canvas like `picture.wall`'s would be centred in the
tile and could not sit flush against a side wall. Like `picture.wall`, the item is placed **on the wall tile**.

| View | Wall and tile | Wall geometry in the tile | Drawing |
|---|---|---|---|
| `s` | North wall, on `wall.face` | Face over the whole tile, skirting in the last rows | Full front view, lowest pixel at y 26 or above, so the skirting stays visible |
| `e` | West wall, on `wall.side.w` | Wall in the left half (`sprite-map.json`), room from x 16 | Profile, fixed to the wall edge at x 14 to 16, art to the right |
| `w` | East wall, on `wall.side.e` | Mirror of the above | Exactly `flipX(e)`, pinned by a test |
| `n` | South wall, on `wall.front` | Only the wall top is drawn, expected from y 16 down | Back view of the upper half, nothing below y 16 (Q3) |

I read the side-wall geometry from the sprite map and the `wall.front` split from the atlas image, not from pixel values.
Measure the four wall frames in the committed atlas first; if the edges differ, move the 14 to 16 and y 16 limits.

`decor.tet.lantern`, a pair of round red lanterns:
- **s:** a `redDark` lacquer bar, y 2 to 3, x 3 to 28, with gold ends. Two lanterns centred on x 8 and x 23. Each has a 1 px
  gold cord (y 4 to 5), a gold cap 5 wide (y 6 to 7), an 11 × 10 belly (y 8 to 17), a gold base 5 wide (y 18 to 19) and a
  red and gold tassel 3 wide (y 20 to 25). Belly: `red`, `redLight` on the upper left, `redDark` on the lower right, two
  curved `redDark` ribs, a plain 3 × 3 gold diamond in the middle.
- **e:** a short red bracket at y 3 to 4 from the wall edge to x 22. One full lantern, 9 wide, centred on x 22,
  y 10 to 27. The second one sits 8 px higher behind it, so only its cap and upper belly show. No diamond.
- **n:** the bar and both lanterns from cap to mid-belly, one tone darker, no diamond, ending at y 16.

`decor.tet.caudoi`, a pair of narrow red scrolls:
- **s:** two scrolls 9 wide, x 4 to 12 and x 19 to 27. Each has a gold roller 11 wide at y 2 to 3 and at y 24 to 25, and a
  `red` body between them with a 1 px `goldDark` border on both sides and `redDark` on the lower right. Four gold marks per
  scroll, 5 × 3, starting at y 5, 10, 15 and 20.
- **Marks are not writing.** Use only these two flicks, alternating A B A B on the left scroll and mirrored on the right:
  ```
  A  ...gg      B  gg...
     .gg..         ..gg.
     g...d         d...g
  ```
  No crossing strokes, corners, boxes or upright strokes, and no copying from a real character or font. Keep them in an
  exported `CAUDOI_MARKS`, so a test can check them.
- **e:** the two scrolls seen almost edge-on along the wall: red strips 5 wide at x 16 to 20, y 3 to 14 and y 17 to 28,
  each with gold rollers 1 px wider and two short gold dashes.
- **n:** the plain `redDark` backs with the top rollers, y 3 to 16, no marks.

**Atlas version.** Any re-pack changes `meta.version` and frame positions, so `officeScene.ts` must be updated after the
last re-pack, including one after art feedback.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `tet.test.ts` › existing palette and outline tests, now over all 15 keys; canvas test adds `banhchung` 32x48 and the eight wall views 32x32; the bottom-row test skips the wall views | Art rules |
| `tet.test.ts` › "wall views: w is the mirror of e; s keeps rows 27 to 31 empty; e keeps x < 13 empty; n has nothing below y 17" (limits include the outline) | AC3 |
| `tet.test.ts` › "câu đối marks: no mark pixel has both a horizontal and a vertical neighbour; the side and back views have no marks" | AC7 |
| `tet.test.ts` › "the second preview sheet is drawn" | AC6 |
| `floors.test.ts` › "SIM-255.1 floors: 32x32, opaque, FURNITURE_PALETTE only, deterministic, spot pixels" | Floor art |
| `committed-atlas.test.ts` › "every pre-SIM-255.1 frame is unchanged" (741) | AC1 |
| `committed-atlas.test.ts` › "the SIM-255.1 frames: banhchung 32x48 anchor [0,-16] blocks; wall views 32x32 anchor [0,0], not blocking; these nine are export frames equal to tet.mjs; the floors equal floors.mjs" | AC1, AC4 |
| `library.test.ts` › "SIM-255.1: banhchung 1x1 resizable, lantern and caudoi 1x1 directional, two 1x1 floors; names and order" | AC2, AC3 |
| `item-spec.test.ts` › "SIM-255.1 specs: banhchung blocks; lantern and caudoi do not and take [0,90,180,270]; the floors are kind floor" | AC4 |
| `palette.test.ts` › "SIM-255.1: three keys in group decor" | AC3 |
| `layout.test.ts` › "SIM-255.1": wall items save at all four rotations and on `wall.face`, `wall.side.w`, `wall.side.e` and `wall.front` without overlap; another item on `banhchung` gives `layout_overlap`; both floors validate as zones | AC3, AC4 |
| `placement.test.ts` › "SIM-255.1": each wall item at (3,3) draws `.s/.e/.n/.w` at x 96, y 96, 32x32, for 0/90/180/270, and paints after a wall on the same tile; a floor zone repeats its frame on every tile | AC3 |
| `brief.test.ts` › "the five SIM-255.1 items are never offered, even when shown in the palette" | AC5 |
| `sql-sync.test.ts` › "the SIM-255.1 backfill rows equal the five LIBRARY_ITEMS rows, in order" | AC2 |
| `map-items.db.test.ts` › "SIM-255.1: a new org gets the five items and still gets arena.pet"; "backfill adds the five rows once; a second run adds none; a name clash gets (built-in)" | AC2 |
| `map-items-edit.db.test.ts` › "SIM-255.1: renaming and hiding decor.tet.lantern in org A audits in A only and leaves org B unchanged" | R6 |
| `layout.db.test.ts` › "SIM-255.1: a layout with the three items and both floors saves, a lantern is moved and turned, and it reads back" | AC3 |
| `schema-check.mjs` › "11 SIM-255.1 tet items on pre-existing orgs …" (5 rows) | AC2 |

## Approach
1. **Fixture first.** Write `atlas-before-sim-255-1.json` from the committed atlas, in the format described in
   `work/tickets/SIM-255/impl-log.md:7`. Measure the wall frames.
2. **Art.** Draw in `tet.mjs` and `floors.mjs`. `previewSheet2()` writes `.cache/sprites/tet-preview-2.png` at 1x and 3x:
   bánh chưng on light and dark floors, each wall view on a simple wall drawn in §3 colours with the geometry above, and
   each floor tiled 3 × 3. Look at the sheet and correct the art before going on. The pixel positions above are a starting
   point; the rules (palette, wall edges, no writing) are fixed.
3. **Registry**, placeholders, `sprites:tet --export`, re-pack. Expect 741 + 11 = 752 frames. Update `officeScene.ts`.
4. **Atlas tests.** Set `SIM_135_FLOORS` (`:90`) to the literal 18, or the two new floors are counted twice. Add
   `LATER_KEYS = [...SIM_255_KEYS, ...SIM_260_KEYS, ...SIM_255_1_KEYS]` and use it in the 15 older tests that repeat the
   first two lists (GAME-016 `:308` to GAME-055 `:930`). Also adjust the SIM-255 filter (`:964`), the `TET_KEYS` equality
   (`:970`) and the SIM-262 key list (`:1242`).
5. **Library tests**, then `pnpm test -u` once. Read the `.snap` diff; if an existing line changed, stop and find out why.
6. **Migration**, DB tests, `schema-check.mjs`, README. Run `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` and
   `pnpm test:db` on a local Postgres.
7. **Dev page.** Keep the current room. Add a walled room of about 12 × 9 using the tile roles in
   `src/lib/layout-ai/walls.ts:49-61`, with a lantern and a câu đối on each of the four walls, bánh chưng next to the mâm,
   half of the floor in each Tết floor, and one occupied desk. Canvas only, no visible text.
8. **Docs**, screenshots, all Checks from `loop.config.md`, and `pnpm check:dev-bundle` after the build. The editor palette
   needs an Identity sign-in; if that is not available, the PR says so.
9. **Version check** (see *Data model*) as the last step before the PR.

Rules: R1 no new cross-layer import. R2 expand-only migration. R4 the file list above. R5 tests above. R6 seed and
backfill are per org; edit and audit paths do not change. R3 and R7 are not touched.

## Specialist input used
Both SIM-255 consults were reused; no new consult.
- **database-optimizer:** adopted the row order, clash pre-check, `-- 2.` slicing, org-scoped lookup and version rule. Its
  counts (100) and seed base are out of date; this plan uses 96 → 101 and the SIM-260 body.
- **frontend-developer:** adopted the registry shape, the `SUB` entries, the mirrored side views and the full-width canvas
  so the art can touch the wall. Its anchor idea is applied to the wall tile, where `picture.wall` is placed.
- **Rejected:** its advice to draw the floors in `tet.mjs`, export them and keep them out of `SEASONAL_FLOORS`. The reason
  was a test that counts that list; fixing the count is simpler than a second way of making floors.
- **SIM-255 security review:** an org created while the migration runs can miss the rows. Accepted as before; the check
  query there works with `decor.tet.lantern`.

## Assumptions
- On an older app image, a placed new item is skipped when drawing and may be lost at the next save of that room, as noted
  for SIM-260. I did not run this.
- An item placed on a floor tile beside a side wall hangs away from the wall. `picture.wall` has the same limit.
- I read the code and ran nothing. The 752 frames and the row counts are calculated.
- **Hotspots:** no other ticket on the board is in progress. SIM-264 (backlog) may add a migration, and any atlas change
  that merges first means: take main's atlas, regenerate the "before" fixture, re-pack. Never hand-merge the atlas.
- I could not see open PRs, so the migration version and D240 are free only as far as the current tree shows.
- `decor.tet.banhchung` has a public default name "decor tet banhchung", like the other keys; Admins can rename it.

## Blocking questions
None.

## Split proposal
None. The diff is above the ~400-line guide, but most of it is the copied seed body, generated files and tests that follow
SIM-255. Splitting again would cost another migration and another re-pack.
