Status: READY

# Plan — SIM-300: Tết bamboo bench scene for the room map (LAY-07)

## Choices for Ming (gate: plan-approval)
High path: one new SQL migration. Approving the plan accepts the defaults.

| # | Choice | Default | Alternative |
|---|---|---|---|
| G1 | Migration `20261229130000_map_items_scene_tet_bench.sql`: replaces the seed function and adds one catalog row per org. No table change, no existing row changed | Approve | - |
| G2 | The middle place can only be reached from the tile in front of it (the end places are also sit spots, the backdrop is behind). A bench placed with its front against a wall or furniture has places nobody can reach | Accept, as with sofas; the PR says to keep the row in front free | A rule in the layout editor (separate ticket) |
| G3 | Size: over the 400-line guide, mostly the copied seed, art and tests | One PR | Two PRs, see *Split proposal* |

Ming also approves the art (review sheet and the picture with three sitters) in the PR, before merge.

## Scope summary
`docs/spec-v1.md:927-934` (LAY-07 *Scene items: Tết bamboo bench*):
> `scene.tet.bench` is a second scene: default name "Tết bamboo bench", seeded and ruled like `scene.tet` (group "decor",
> 3 × 2, blocking, not directional, fixed size, the same one-scene-per-room limit and AI exclusion), except that it is
> sittable: three **sit spots** on its front row, one per tile, facing the viewer, by the *Sittable items* rules. Art: a
> yellow wall with a round mirror, red couplet scrolls on the left, a large mai tree with red paper lanterns on the right,
> a bamboo bench with a woven mat, bánh chưng and a tray at its two ends, white pebbles below. Original art; Ming's
> picture is only the idea and the scrolls carry abstract strokes, not readable text. The three sitters stay clearly visible.

`:860-872` (*Sittable items*): "Back-row tiles stay blocking (OQ-123)"; "Removing or moving a sittable item clears its sitters".
`:2688-2690` (PRE-17 *Second scene*): "members sit on it by the PRE-09 sit rules as soon as it ships [...] the pet resting as
beside any sit spot (VIS-08)". `work/decisions.md`: D264 (this scene), D263 G2 ("one scene per room" counts every kind).

Not here, for both scenes in SIM-298: the labelled keyboard control, click-anywhere, the "full" text, the takeover. The
picture is SIM-299. `scene.tet` does not change. Until SIM-298 a member clicks a front-row place or steps onto it with an
arrow key, like a sofa.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Expand-only migration seeds `scene.tet.bench` ("Tết bamboo bench", decor, 3 × 2, blocking, not directional, fixed size) for every existing and new org | Diff the seed body against `20261229120000_map_items_scene_tet.sql:20-131`: exactly one row added. `sql-sync`, `library`, `item-spec` tests; `pnpm test:db`; `pnpm schema:check` |
| 2 | Shows in the layout palette with its preview; can be placed in rooms and lobbies | `palette.test.ts`; `layout.db.test.ts` saves it in a room and a lobby; `committed-atlas.test.ts` (preview frame exists) |
| 3 | Three checked-in members sit at once, one per front-row tile, facing the viewer; other tiles block | `sit-spots.test.ts`, `walk-path.test.ts`, `positions.db.test.ts`; dev page |
| 4 | A room with either scene refuses another scene of any kind (422 `scene_limit`) | `layout.test.ts` (both orders, two benches), `route.test.ts`, `layout.db.test.ts`, `place-tool.test.ts` |
| 5 | The described art; three sitters look seated and stay clearly visible | `tet-bench.test.ts`; then **look at** the review sheet and the dev-page screenshots against the checklist in *Approach* 5. Approval is Ming's, in the PR |
| 6 | The LAY-08 AI generator never places it | `brief.test.ts`, `compile.test.ts` |

## Ming verification after merge
- Before the production deploy: run the name-clash query from the migration header; it must return no row.
- Place the bench only after the new image is live everywhere: an older image drops it on read and deletes it at that
  room's next save.
- In production: three people sit on it in one room and one lobby, at normal zoom.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261229130000_map_items_scene_tet_bench.sql` | New, see *Data model*. It must still sort last; re-check before the PR | AC1 | **Yes** |
| `db/migrations/README.md` | Entry after `:654-659`: 105 rows, clash query, rollout, rollback | Migration convention | No |
| `src/lib/sprites/scene.ts` | `SCENE_TET_BENCH_KEY = "scene.tet.bench"`, added to `SCENE_KEYS` (`:9`) | AC4 | No |
| `src/lib/sprites/keys.json` | `scene.tet.bench` after `scene.tet` (`:4078-4086`), same fields: group `decor`, dir null, layer `furniture`, tiles [3,2], blocks true, shadow false, headroom 64 | Library, specs, packer, palette | No |
| `src/lib/map-items/library.ts` | Key in `FIXED_SIZE_FIXTURES` (`:23`) and `NAMES` (`:42`); comment `:22` | AC1 | No |
| `src/lib/sprites/sit-spots.ts` | `SIT_RULES` entry (`:15`) `{ dir: "s" }`, using the key constant; comment `:11-14` | AC3 | No |
| `scripts/sprites/tet-bench.mjs` | New: `drawTetBench()`, `previewSheet()`, `--export` | AC5 | No |
| `scripts/sprites/tet-scene.mjs` | Only `export` on `layer`, `tree`, `blossom`, `lantern`, and only on those used; no pixel change | Shared helpers | No |
| `scripts/sprites/tet.mjs` | Only `export` on `roller` if used | Shared scroll part | No |
| `package.json` | `"sprites:tet-bench": "node scripts/sprites/tet-bench.mjs"` after `:27` | Art command | No |
| `assets/art/export/scene.tet.bench.png` | Generated by `pnpm sprites:tet-bench --export` | Packer source | No |
| `scripts/sprites/placeholders.mjs` | Branch for the key beside `:463`: yellow wall plus a bench on the front row | Every registry key has a placeholder | No |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` | AC2, AC5 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (`:8`) and any moved `SCENE_PROPS` x/y (`:27-31`) | Its test fails after a re-pack | No |
| `scripts/sprites/fixtures/atlas-before-sim-300.json` | New: `frameDigest` of all 894 frames, taken **before** `keys.json` changes | Proves other art is unchanged | No |
| `src/app/dev/tet-scene/TetSceneDemo.tsx` | Render the bench demo below the two current rooms, which stay as they are | Screenshots, AC5 | No |
| `src/app/dev/tet-scene/BenchDemo.tsx` | New: bench rooms on the real `RoomMap`, see *Approach* 4 | Real seated frames, pets, name tags | No |
| `docs/art/style-guide.md` | §3 Tết row (`:93`), §7 row after `:181`, §8 headroom and export sentences (`:208-209`) | Art inventory; palette test reads §3 | No |
| `CLAUDE.md` | Commands: `sprites:tet-bench`, worded like `sprites:tet-scene` | Command list | No |
| `scripts/schema-check.mjs` | 104 → 105 and 103 → 104 (`:1712-1744`); bench check beside `:1746-1754`; key in `newKeys` (`:1777`) and the exclusion list (`:7279`) | `pnpm schema:check` | No |
| Test files and snapshots in *Tests to write* | New cases, counts, goldens | R5 | No |
| `work/tickets/SIM-300/screenshots/*.png` | Review sheet; three sitters in a room and in a lobby, 1x and 2x | UI PR rule, AC5 | No |

No change needed: `validate/layout.ts:189`, the error code and copy, `edit.ts` reset, the `"scene."` AI prefix, walk grid,
position server code, `placement.ts`. All of them already work from the key lists.

## Data model / migration
No table, column, constraint or index change. The new file copies the structure of `20261229120000_map_items_scene_tet.sql`:
1. Header: expand-only (R2); the previous image drops a placed bench on read and deletes it at that room's next save;
   positions are memory-only, so sitters are cleared by a restart; pre-check query; rollback.
2. `set local lock_timeout = '5s';`
3. `create or replace function map_items_seed`: exact copy of `:20-131` plus
   `(p_org, 'scene.tet.bench', 'Tết bamboo bench', 'decor', 3, 2)` between `scene.tet` and `door` (105 rows).
4. Backfill: copy of `:136-146` with that single row, keeping the `(built-in)` fallback and
   `on conflict (org_id, builtin_key) do nothing`.

"ế" is one precomposed character (NFC) in SQL and TypeScript. Pre-check (must return no row; two clashes in one org abort
the migration):
```sql
select org_id, count(*) from map_items
 where device_type_key(name) in ('tết bamboo bench', 'tết bamboo bench (built-in)')
 group by org_id having count(*) > 1;
```
Downgrade: forward-only. A later migration restores the then-current seed without the row, deletes placed
`scene.tet.bench` fixtures, then the catalog rows (`layout_fixtures` references `map_items` on delete restrict).

## API contract
None. No endpoint, code or wire field changes; the existing 422 `scene_limit` now also counts the bench.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scene.test.ts` › `isSceneKey` accepts the bench | AC4 |
| `sit-spots.test.ts` › bench at (3,4) gives (3,5), (4,5), (5,5), all facing `s`; key list at `:62` | AC3 |
| `walk-path.test.ts` › the back row is blocked; each of the three spots is reachable with a free row in front; the middle one is not when only its front tile is blocked | AC3, G2 |
| `library.test.ts` › name, group, 3 × 2, fixed size, not directional, order `scene.tet`, `scene.tet.bench`, `door` (`:110`); counts 104 → 105 (`:83-85`, `:289`), fixtures 78 → 79 (`:94`), fixed-size list (`:168`) | AC1 |
| `item-spec.test.ts` › blocking, no shadow; count `:56-57` | AC1 |
| `sql-sync.test.ts` › the backfill row equals the library row; key added to the `later` list (`:150-165`) | AC1 |
| `map-items.db.test.ts` › new org; backfill twice adds one row; existing " TẾT  Bamboo Bench " gives "Tết bamboo bench (built-in)"; counts 86 → 87, 104 → 105 (`:788-789`) | AC1, diacritics |
| `map-items-edit.db.test.ts` › rename changes and audits org A only; reset restores the name; resize refused | AC1, R6 |
| `palette.test.ts` › the decor group lists the bench | AC2 |
| `validate/layout.test.ts` › one bench saves; `scene.tet` + bench in both orders and two benches give `scene_limit`; overlap on a front-row tile refused | AC2, AC4 |
| `place-tool.test.ts` › the bench is refused beside `scene.tet`, and the reverse | AC4 |
| layout `route.test.ts` › both scenes give 422, `saveRoomLayout` not called | AC4 |
| `layout.db.test.ts` (near `:863`) › both scenes refused with nothing changed; the bench saves in a room and in a lobby | AC2, AC4 |
| `positions.db.test.ts` › like `sofaWorld` (`:321`), with a third member seated in R1 and a free row in front: three members sit at the same time, the list shows three `sit: true`; a held spot gives 409 `spot_taken`; a back-row tile gives 422; changing spot frees the old one; a save without the bench drops all three | AC3 |
| `brief.test.ts`, `compile.test.ts` › never offered, even when shown; a plan naming it places none | AC6 |
| `placement.test.ts` › at (3,4) draws 96 × 128 from y 4*32-64, no shadow op, occluder line 6*32; one row in front of a seated member it hides them (like `:2352`) | AC5, depth |
| `scripts/sprites/tet-bench.test.ts` › 96 × 128; opaque pixels in all three columns of the front row; palette and outline rules as in `tet-scene.test.ts`; review sheet is drawn | AC5 |
| `committed-atlas.test.ts` › the 894 earlier frames unchanged, only the bench added; export frame, anchor [0,-64], pixels equal `drawTetBench()`; `SIM_300_KEYS` in `LATER_KEYS` (`:129`), in the filters at `:991`, `:1296`, `:1325`, `:1361`, `:1413`, `:1446`, and in the SIM-297 case (`:1482`) | AC5 |
| `registry.test.ts` › inventory (`:86`), headroom list and title (`:144-146`); `placeholders.test.ts:49` › 96 × 128, [0,-64] | AC5 |
| `placement.golden.test.ts:93`, `layout.golden.test.ts:141` counts; placement, layout and editor snapshots: additions only | Goldens iterate the library |

## Approach
1. Rebase on `origin/main`. Write `atlas-before-sim-300.json` from the committed atlas first.
2. Pure logic (R1, lib only): `scene.ts`, `keys.json`, `library.ts`, `sit-spots.ts`, unit tests.
3. Migration, README, sql-sync, DB tests, `schema-check.mjs`.
4. Dev demo **before** finishing the art. `BenchDemo.tsx` uses the real `RoomMap`, modelled on
   `dev/roommap-lobby/LobbyDemo.tsx` (members with `positions: { …, sit: true }`, `who.character`, `who.pet`):
   - An open lobby and a walled room, each with the bench and three sitters with Vietnamese names.
   - One sitter wears tall headwear (`khan-man`), one `khan-dong`, one has plain hair. All three have pets: the middle one a
     32 × 48 pet (`pet.magician`) in one room and a 16 × 16 pet (`pet.shiba`) in the other.
   - In the walled room, one member is seated behind the backdrop.
5. Art, in this order. **Do not fix the bench height from numbers alone.**
   1. Draft the bench, export, `pnpm sprites:pack --keep-atlas`, open `/dev/tet-scene`, take a 2x screenshot and look at it.
   2. Starting values from the consult (canvas rows, read from code, not rendered): head 92-109, tall headwear from about 88,
      hips 115, feet 119; mat top about 112-117, front edge 118-120, bamboo legs 121-126, pebbles 124-127.
   3. Adjust and repeat until the sitters clearly sit **on** the mat: no gap under the hips, no floating feet, no standing in
      front of the bench. Record the final rows and each round in `impl-log.md`. Then finish the rest of the picture.
   4. Look at the final picture, at 1x and 2x, against this list:

   | Part | Where | Must be true |
   |---|---|---|
   | Yellow wall | Whole backdrop | Clearly yellow, calm behind the heads (rows 86-111), not a copy of the Tết corner: no tiled roof, no red pillars |
   | Red couplet scrolls | Left third | Two long scrolls, **staggered** (one hangs lower), gold rollers, abstract strokes only (`CAUDOI_MARKS` rules, `tet.mjs:1223-1230`) |
   | Round mirror | Between scrolls and tree | Round, with a frame and a light reflection, above the middle head |
   | Mai tree | Right third, rising above the wall's middle | One **large** tree with trunk, branches and yellow blossoms; the crown is the biggest thing on the right |
   | Lanterns | Hanging from the mai branches | At least two round red **paper** lanterns with ribs and **tassels**, at different heights |
   | Bench | Front row, full width | Bamboo poles with visible joints, a woven mat on top |
   | Bánh chưng, tray | The two **ends** (about x 0-8 and 87-95) | Green parcel with string at one end, tray at the other; never over a face or body |
   | White pebbles | Below the bench | Separate light stones, readable on a light and a dark floor |
   | Sitters | One per tile | Faces, headwear and bodies fully visible; mirror, lanterns, strokes and blossoms mostly above row 86 |

   - Yellow on yellow: blossoms and wall must not merge. Use different yellows of the Tết palette (`C.goldDark` against
     `C.mai` / `C.maiLight`) and an outlined crown. If that is not enough, add one wall yellow to style guide §3.
   - `lantern` in `tet-scene.mjs` has fixed rows and is 15 px wide: write a smaller one here instead of parameterising it.
   - One sprite, no foreground layer: sitters and their pets are always drawn in front of it.
6. Final export and pack, `officeScene.ts`, atlas tests, goldens (`-u`, then check that the diff only adds).
7. All Checks, plus `pnpm test:db` and `pnpm schema:check` on a local database. Put the review sheet and the four sitter
   screenshots in the PR, with the G2 note. The real editor needs a sign-in; if there is no screenshot of it, the PR says why.

Rules: R2 (new forward-only file, no applied migration edited), R6 (rows scoped by `org_id`, no new query), R7 (domain 422,
unchanged), R4 (nothing for SIM-298 or SIM-299), R5.

## Specialist input used
- `consult-database-optimizer.md`: adopted the migration shape, pre-check, counts, test lists and the three-people DB cases.
  Rejected the "old image" `walkGrid` unit test: it would test today's code with a fake spec, not the old image.
- `consult-frontend-developer.md`: adopted the `SIT_RULES` entry, starting rows, clear zones, separate script and the demo
  cases. Changed: the bench demo uses the real `RoomMap` instead of hand-ordered draw ops, so depth, pets and name tags are
  the real ones. Its open question (keyboard control) is answered: SIM-298, for both scenes.

## Assumptions
- The ticket's BUG-046 note is out of date: BUG-046 is MERGED (`work/backlog.md:520`), so a seated person behind the backdrop
  should be hidden. If the demo shows otherwise, record it as a follow-up; do not change `placement.ts`.
- With three sitters, the middle pet overlaps its owner's tile, shifted 8 px and drawn behind the owner (VIS-08). A large pet
  can cover part of the gap beside the owner. This is existing behaviour and stays.
- Custom art uploaded by an Admin never changes the sit spots and keeps the existing overhang limit.
- For the orchestrator: the SIM-298 ticket names only the Tết corner. Before it is planned, its scope should name both scenes
  and the labelled keyboard control.
- Hotspots: any parallel ticket that re-packs the atlas or replaces `map_items_seed` forces a rebase: regenerate the atlas,
  never hand-merge, and copy the newest seed. SIM-288 (PLANNING) shares neither according to the board. SIM-298 comes later.

## Blocking questions
None. G1 to G3 have defaults and are confirmed by the plan approval.

## Split proposal
Rough estimate: 800 to 1,000 changed lines without generated files, over the 400-line guide; about 150 are the copied seed and
about half of the rest is tests. The plan covers the whole ticket (G3), because the art is part of its acceptance criteria.
If Ming prefers two PRs:
1. SIM-300: art script and review sheet, with no registry key, so nothing reaches Admins.
2. SIM-300.1: registry key, sit rule, atlas, migration, tests and dev demo.
