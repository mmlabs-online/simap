Status: READY

# Plan — SIM-251: Vertical sofa on the room map

> **Decisions for Ming to confirm at the plan gate.** None of these blocks planning. Each has a default below, and
> both consults agree with D-1 and D-2.
>
> - **D-1 The existing `sofa` becomes directional. No new library key and no migration.** `keys.json` gets
>   `sofa.e` and `sofa.w` (tiles [1,2]). The plain `sofa` frame stays as the south art. Library `directional` is
>   derived from the registry (`item-spec.ts:75-84`, `library.ts:33-43`) and is never stored for library rows
>   (`20261207120000_map_items_custom.sql:14-28`, `db/migrations/README.md:195`). The seed row stays
>   `('sofa','sofa','sofa',2,1)`, so `map_items_seed` already matches `LIBRARY_ITEMS`. The LAY-07 phase 3 rule "directional is
>   fixed after creation" covers Admin-made items only, so it does not apply here. The alternative, a new key such as
>   `sofa.vertical`, would need a seed and backfill migration and would split the sofa into two catalog rows.
> - **D-2 North is refused.** The sofa may take rotations 0, 90 and 270 only. The editor's turn order is
>   0 → 90 → 270 → 0. A save at 180 gives `layout_bad_rotation`. A fallback to the south art at N would draw a
>   south-facing sofa with north-facing sit spots on its back row (consult-frontend, Findings "N").
> - **D-3 The LAY-08 AI generator can place vertical sofas.** This needs no code: `brief.ts:63-65` derives `facings` from
>   `spec.rotations`, so the sofa is offered with facings `s, e, w`. The ticket lists AI placement as out of scope
>   "unless it comes for free", and it does. Nothing is built for it and no AI test is added.
> - **D-4 The Map items page offers `e` and `w` art slots for the sofa, not `n`.** This follows from D-1 and D-2:
>   `artDirAllowed` (`map-items/art.ts:19-22`) and `map-item-art.ts:13` read `allowedDirs`. An org that has custom
>   south art on its sofa keeps it at rotation 0. E and W use the library vertical frames until the Admin sets
>   those slots.
> - **D-5 Accepted rollout risk (code only, not data).** If the previous image runs after an Admin has saved a sofa
>   at 90 or 270, that image skips the fixture: it is not drawn, does not block and has no sit spots
>   (`walk-path.ts:72` `continue`). Re-saving that layout is refused with `layout_bad_rotation`. The DB already accepts
>   every rotation (`20261122120000_room_tile_layout.sql:32-34`), so nothing needs a migration.

## Scope summary
- Ticket goal: "Let Admins place the sofa standing vertically (1 × 2 tiles, seat facing east or west), so rooms can
  have U-shaped lounges, and let members sit on it facing the seat side."
- `docs/spec-v1.md:855-856` LAY-07 *Sittable items*: "`sofa` (all variants): one sit spot per tile of its seating row,
  facing the sofa's direction; a resized sofa gets one per tile of its width; back-row tiles stay blocking (OQ-123)."
- `docs/spec-v1.md:857`: "Placement and overlap rules are those of any fixture (LAY-01)."
- `docs/spec-v1.md:4215-4216` OQ-123 (answered, D152): "one spot per tile of the seating row facing the sofa's
  direction, one per tile of width when the Admin resized it; back-row tiles block."
- `work/decisions.md:159` (PRE-09): "sofa sit spots per seating-row tile".
- Spec gap the ticket asks the plan to settle: the spec does not say how the sofa gets a direction or what N looks
  like. This plan picks D-1 and D-2 and writes them into LAY-07 *Sittable items*.
- Ticket scope item "Catalog change … ships as a forward-only migration … only if the chosen design needs it": D-1 needs
  no catalog change, so there is **no migration**. The ticket's `db` area is therefore not exercised. The
  orchestrator may drop it from the ticket.
- Out of scope (ticket): north-facing art, new colours or sizes, changes to the horizontal art, and AI placement beyond
  what comes for free (D-3).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The atlas contains `sofa.e` and `sofa.w` (32 × 64, tiles [1,2]) and the pack/atlas tests pass | `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-251 frame is unchanged" and › "sofa.e and sofa.w are export frames 32x64, anchor [0,0], tiles [1,2], blocks true; pixels equal sofa-vertical.mjs". Every older "pre-X" test (updated) also passes, as does the keep-atlas byte-for-byte test (`:133`). `officeScene.test.ts` passes with the new version. `pnpm test` is green |
| 2 | In the layout editor an Admin can place a sofa facing east and facing west. It renders with the vertical art and blocks its 1 × 2 footprint. Existing placed sofas render and behave exactly as before | `rotations.test.ts` › "sofa allows 0/90/270 …". `item-spec.test.ts` › "SIM-251 sofa spec …". `layout.test.ts` › "SIM-251 vertical sofa: 90 and 270 save; 180 gives layout_bad_rotation; …overlap…". `placement.test.ts` › "SIM-251: sofa at rotation 90 draws sofa.e …; rotation 0 still draws sofa …". The editor golden diff is limited to the sofa turn lines. The placement golden diff only adds sofa r90/r270 lines and changes no r0 line. Screenshots: the editor with the turned sofa, and the lounge |
| 3 | `sitSpotsOf` gives an east-facing vertical sofa two spots on its east column facing `e`, and a west-facing one two spots on its west column facing `w`. Unit tests cover both plus the unchanged south sofa | `sit-spots.test.ts` › "SIM-251 sofa: rotation 90 → 2 spots facing e on the east column; 270 → w; 0 unchanged; resized 3x1 at 90 → 3 spots" |
| 4 | A member can sit on a vertical sofa in the lobby/room map and is drawn facing the seat side | `walk-path.test.ts` › "SIM-251: a sofa at rotation 90 gives sit spots facing e on both its tiles, and a walk target to one ends in a sit pose facing e". `positions.unit.test.ts` › "SIM-251: sitting on a vertical sofa spot is accepted with dir e/w; a tile not on the sofa is not a sit spot". Screenshot of the lobby demo with members sitting on `sofa.e` and `sofa.w` |
| 5 | If the catalog changes: forward-only migration, seed = `LIBRARY_ITEMS`, `pnpm test:db` / `pnpm schema:check` pass | The catalog does not change (D-1). `src/server/map-items/sql-sync.test.ts` stays green **unchanged**, which proves the latest seed still equals `LIBRARY_ITEMS`. As a sanity run, `pnpm test:db` and `pnpm schema:check` pass. The reviewer checks that the diff has no `db/migrations/**` file |
| 6 | Spec LAY-07 *Sittable items* says how the sofa gets its direction, and the PR shows screenshots of a U-shaped lounge | The reviewer reads the `docs/spec-v1.md` diff (`:855-856` and the OQ-123 note at `:4215-4216`). The screenshots are under `work/tickets/SIM-251/screenshots/` |

## Ming verification after merge
- In a real org, place a U-shaped lounge (one horizontal sofa and two vertical ones) in a room. Sit on each side from
  two browsers and check the other browser sees the sitter facing the seat side.
- Check that existing rooms with sofas look the same as before the deploy.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/keys.json` | After `sofa` (`:3454-3461`), add `"sofa.e": {"group":"sofa","dir":"e","layer":"furniture","tiles":[1,2],"blocks":true,"shadow":true}` and `"sofa.w"` the same with `"dir":"w"`. No `artOf` | Frames for `resolveFrameKey` (`frame-key.ts:8-13`); makes `sofa` directional (`item-spec.ts:80-82`). The packer errors on unknown export keys (`pack.mjs:81-83`), so this comes first | No |
| `src/lib/sprites/rotations.ts` | Add `const ESW_ONLY: ReadonlySet<string> = new Set(["sofa"]);` with the comment "SIM-251: the sofa has south art (plain `sofa`) and vertical e/w art, no north art". `allowedRotations` → `[0, 90, 270]` and `allowedDirs` → `["s", "e", "w"]` for it. `nextRotation` steps through `allowedRotations(base)` in order and wraps; a rotation outside the list goes to the first entry. This keeps the NS_ONLY toggle and the four-step cycle | D-2. `nextRotationOf` must equal `nextRotation` (`item-spec.test.ts:391-399`) | No |
| `src/lib/sprites/sit-spots.ts` | `SIT_RULES.sofa = { dir: "rotation" }` (`:17`). Rewrite the comment at `:11-14`: the sofa faces its rotation (s, e or w; N is never allowed); its seating row or column is the footprint edge on that side (OQ-123) | AC3 | No |
| `src/lib/map-items/art.ts` | Doc comment only (`:18`): "…clock.wall and screen.projector use `n` and `s` (SIM-049); sofa uses `s`, `e` and `w` (SIM-251)" | D-4, keeps the comment true | No |
| `scripts/sprites/sofa-vertical.mjs` | Header comment lines 5-6: replace "Not packed yet …" with "Registered in keys.json and packed (SIM-251): run `pnpm sprites:sofa-vertical --export`, then `pnpm sprites:pack --keep-atlas public/sprites`". The art is not changed | Stale comment | No |
| `assets/art/export/sofa.e.png`, `assets/art/export/sofa.w.png` | New, generated by `pnpm sprites:sofa-vertical --export`. Never edit them by hand | Packer source (export wins) | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Re-packed with `pnpm sprites:pack --keep-atlas public/sprites` | AC1 | No |
| `scripts/sprites/fixtures/atlas-before-sim-251.json` | New. `frameDigest` of every frame of the committed atlas **before** re-packing, same shape as `atlas-before-sim-250.json` (572 frames expected; use the real count) | AC1 "existing frames unchanged" | No |
| `scripts/sprites/committed-atlas.test.ts` | Add `SIM_251_KEYS = ["sofa.e", "sofa.w"]` after `SIM_250_KEYS` (`:58-63`), and `import { SOFA_VERTICAL_KEYS } from "./sofa-vertical.mjs"`. Add `SIM_251_KEYS` to every length sum and new-key exclusion that already lists `SIM_250_KEYS`: GAME-016 (`:282-293`), SIM-135 (`:326`, `:337`), SIM-178 (`:371`, `:380`), SIM-090.2 (`:413`, `:418`), SIM-090.3 (`:446`, `:450`), GAME-038 (`:475`, `:477`), GAME-044 (`:503`, `:505`), GAME-047 (`:533`, `:535`), GAME-049 (`:562`, `:564`) and SIM-250 (`:591`, `:593`). Add the two new tests (see Tests) | These tests count all frames | No |
| `scripts/sprites/registry.test.ts` | "every directional group has exactly n/e/s/w …" (`:95-114`): add one named exception. For base `sofa`, the directional frames are exactly `e` and `w`, `REGISTRY.sofa.dir` is null, and the `e`/`w` tiles are the plain `sofa` tiles swapped. Every other group keeps the n/e/s/w rule | The new keys would fail the existing rule | No |
| `src/lib/sprites/rotations.test.ts` | New cases (see Tests) | D-2 | No |
| `src/lib/sprites/sit-spots.test.ts` | New cases (see Tests). Existing rotation-0 cases unchanged | AC3 | No |
| `src/lib/sprites/item-spec.test.ts` | New "SIM-251 sofa spec" test | AC2 | No |
| `src/lib/map-items/art.test.ts` | Extend near `:25-32`: sofa `s`/`e`/`w` allowed, `n` refused | D-4 | No |
| `src/lib/map-items/library.test.ts` | New SIM-251 test: `libraryItem("sofa")` is a fixture, group `sofa`, 2 × 1, `directional: true`, not fixed size. Row counts unchanged | D-1 (no new row) | No |
| `src/lib/validate/layout.test.ts` | `:186-191` "refuses 90 on sofa and plant.large" becomes plant.large only. New "SIM-251 vertical sofa" describe (see Tests) | AC2, D-2 | No |
| `src/lib/sprites/placement.test.ts` | New SIM-251 draw test (see Tests) | AC2 | No |
| `src/lib/sprites/walk-path.test.ts` | New SIM-251 test near the sofa test (`:243-245`) | AC4 | No |
| `src/server/positions/positions.unit.test.ts` | New SIM-251 sit test using a `{ ...SOFA, rotation: 90 }` fixture (`:45-52`) | AC4 (server arbitration uses `walkGrid`, `positions.ts:73`) | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerated (`pnpm test -u`). Expected change: only the sofa turn lines (`:3483-3491`, `:4068-4076`, `:4653-4661`). They become turns to r90 (box 1x2), r270, r0 and r90 instead of `layout_bad_rotation` | Deliberate change from D-2 | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Regenerated. Additions only (sofa r90/r270 lines), no existing r0 line changes. If anything else changes, stop and record why in impl-log | Goldens iterate `allowedRotations` (`placement.golden.test.ts:90`) | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (`:8`) = the new `meta.version`. Also update any frame `x`/`y` (`:27-31`) that `officeScene.test.ts` reports as moved | Test pins version and coordinates against the atlas | No |
| `src/app/dev/roommap-lobby/lobby-fixture.ts` | Add `{ id: "sofa-e", sprite: "sofa", x: 5, y: 5, rotation: 90 }` and `{ id: "sofa-w", sprite: "sofa", x: 8, y: 5, rotation: 270 }`. With the existing sofa at (6,4) this makes a U that opens south. Update the doc comment | Dev demo for the lounge screenshot (CLAUDE.md UI PR rule) | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | `positions` (`:81-85`): add `[ids[3]]: { x: 5, y: 6, sit: true }` and `[ids[4]]: { x: 8, y: 5, sit: true }`, guarded like the others if fewer members are checked in. Update the comment at `:78-80` | Screenshot of members sitting facing e/w | No |
| `package.json` | Add `"sprites:sofa-vertical": "node scripts/sprites/sofa-vertical.mjs"` after `sprites:xmas` (`:25`) | Ticket scope | No |
| `CLAUDE.md` | Commands line, after the `sprites:xmas` clause: "`sprites:sofa-vertical` writes the vertical sofa review sheet in `.cache/`, with `--export` to `assets/art/export/sofa.{e,w}.png`, then run `pnpm sprites:pack --keep-atlas`, SIM-251" | Ticket scope. Ming approves this edit at the plan gate | No |
| `docs/spec-v1.md` | LAY-07 *Sittable items* `:855-856` (text below). OQ-123 `:4215-4216`: append "(SIM-251: for a vertical sofa the seating column is the east or west column)" | AC6 | No |
| `docs/art/style-guide.md` | §7 Meeting / lounge row (`:168`): `sofa` → "`sofa` (+ `sofa.e`/`sofa.w` vertical, 1×2, SIM-251)" | Inventory stays true | No |
| `work/tickets/SIM-251/screenshots/*.png` | Playwright shots (Approach step 8) | CLAUDE.md UI PR rule | No |

Spec text for LAY-07 `:855-856` (replace the bullet):
> - `sofa` (all variants): directional with three facings (SIM-251, Ming 2026-12-17). South (rotation 0) is the
>   horizontal art. East and west (rotation 90 and 270) use the vertical art `sofa.e` / `sofa.w`, and the footprint
>   turns to 1 × 2 (a resized W × H sofa becomes H × W). North is never offered: there is no back-facing art. One sit spot
>   per tile of its seating row or column, on the side it faces. A resized sofa gets one per tile of that edge.
>   Back-row tiles stay blocking (OQ-123). The sofa keeps one catalog row; its direction is the placement's rotation.

Not changed, checked:
- `frame-key.ts`: the plain-key fallback already gives `sofa` at rotation 0.
- `item-spec.ts`: `SPRITES` marks `sofa` directional, `footprintOfSpec` swaps at 90/270, and `nextRotationOf` reads
  `spec.rotations`.
- `library.ts`: `w`/`h` come from `footprintOf(sofa, 0)` and stay [2,1].
- `placement.ts:391-393`: `row.w`/`row.h` are rotation-0 sizes compared with the rotation-0 library tiles, so a
  library-size vertical sofa gets `shift` 0. A resized one is bottom-aligned, like a resized horizontal sofa.
- `walk-path.ts:70-80`: uses the rotated footprint.
- `positions.ts`, `spawn.ts`, `near.ts`: all go through `walkGrid`.
- `brief.ts`: D-3.
- `placeholders.mjs`: the `sofa` drawer handles a 32 × 64 canvas, and the export wins anyway.
- `sql-sync.test.ts` and every migration are unchanged.

## Data model / migration
None. Library rows store no `directional` flag (D-1). `map_items_seed` and `LIBRARY_ITEMS` are unchanged, and
`layout_fixtures.tile_rotation` already accepts 90 and 270.

## API contract
None. The layout save, map-items art and positions routes are generic over `catalogSpecs` / `allowedDirs`. Their
behaviour for the sofa follows from D-1, D-2 and D-4 and is covered by the lib tests below. No route changes, so R7 is not
touched.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/sit-spots.test.ts` › "SIM-251 sofa: rotation 90 on a 1x2 footprint at (4,2) gives [(4,2,e),(4,3,e)]; rotation 270 gives the same tiles facing w; rotation 0 on 2x1 still gives the bottom row facing s; a resized sofa 3x1 at rotation 90 (footprint 1x3) gives 3 spots facing e" | AC3 |
| `src/lib/sprites/rotations.test.ts` › "sofa allows 0/90/270 and dirs s,e,w; rotationAllowed(sofa, 180) is false; nextRotation cycles 0→90→270→0 and maps 180 to 0" (the NS/FOUR cases stay) | D-2 |
| `src/lib/sprites/item-spec.test.ts` › "SIM-251 sofa spec: directional, rotations [0,90,270], w 2 h 1, footprintAtSpec 90 and 270 = [1,2], 180 = null; resolveFrameKey(sofa, 0/90/270) = sofa / sofa.e / sofa.w" (S2 `nextRotationOf === nextRotation` stays green) | AC2, D-2 |
| `src/lib/map-items/library.test.ts` › "SIM-251: sofa stays one 2 x 1 fixture row in group sofa, now directional, resizable" | D-1 |
| `src/lib/map-items/art.test.ts` › "artDirAllowed: the sofa allows s, e and w, not n (SIM-251)" | D-4 |
| `src/lib/validate/layout.test.ts` › "SIM-251 vertical sofa: rotation 90 and 270 save ok, 180 gives layout_bad_rotation; a sofa at 90 at (x, h-1) gives layout_out_of_bounds; plant.large on either tile of a sofa at 90 gives layout_overlap; a sofa at 0 is unchanged" | AC2, D-2 |
| `src/lib/sprites/placement.test.ts` › "SIM-251: a sofa at (3,2) rotation 90 draws sofa.e at x 96, y 64, 32x64 on the furniture layer and sorts on row 3; rotation 270 draws sofa.w; rotation 0 still draws sofa 64x32" (committed manifest) | AC2 |
| `src/lib/sprites/walk-path.test.ts` › "SIM-251: a sofa at rotation 90 blocks both tiles and gives sit spots facing e on both; walkTarget to one ends in a sit pose facing e; rotation 270 faces w" | AC4 |
| `src/server/positions/positions.unit.test.ts` › "SIM-251: a member sits on a vertical sofa spot (rotation 90): accepted and stored with dir e; the tile east of the sofa is not a sit spot" (follow the existing SOFA sit test's shape) | AC4 |
| `scripts/sprites/committed-atlas.test.ts` › "every pre-SIM-251 frame is unchanged" (fixture `atlas-before-sim-251.json`; length = fixture count + 2; every key not in the fixture is in `SIM_251_KEYS`) | AC1 |
| `scripts/sprites/committed-atlas.test.ts` › "sofa.e and sofa.w are export frames 32x64, anchor [0,0], tiles [1,2], blocks true; pixels equal sofa-vertical.mjs" (compare `cut(key)` with `SOFA_VERTICAL_KEYS[key]()`) | AC1 |
| `scripts/sprites/registry.test.ts` › the amended directional-group test (sofa: exactly e/w, plain `sofa` dir null, e/w tiles = `sofa` tiles swapped) | AC1 guard |

## Approach
1. **Fixture first.** Before touching `keys.json` or the atlas, generate
   `scripts/sprites/fixtures/atlas-before-sim-251.json` from the committed `office.json` / `office.png` with
   `frameDigest`, the same way as the SIM-250 fixture. Record the one-off command in impl-log.
2. **Registry.** Add `sofa.e` and `sofa.w` to `keys.json`. Amend `registry.test.ts`.
3. **Art.** Add the `sprites:sofa-vertical` script. Run `pnpm sprites:sofa-vertical --export`, then
   `pnpm sprites:pack --keep-atlas public/sprites`. Check that the pack reports `source: export` for both keys and no
   errors (canvas 32 × 64 = tiles [1,2] × 32, no headroom, so the anchor is [0,0] under `exportAnchor`, `pack.mjs:55-58`).
   Update the `sofa-vertical.mjs` header comment.
4. **Atlas tests.** Add `SIM_251_KEYS`, the two new tests and the sums and exclusions in the ten older tests. Update
   `OFFICE_ATLAS_VERSION` and any moved coordinates. Run `pnpm test scripts/sprites src/ui/announcements`.
5. **Direction rule.** Make the `rotations.ts` changes (`ESW_ONLY`, generic `nextRotation`) and set
   `SIT_RULES.sofa = { dir: "rotation" }`. Update the comments in `sit-spots.ts` and `art.ts`.
6. **Tests and goldens.** Add the unit tests above and change `layout.test.ts:186-191`. Run `pnpm test -u` once and
   review the `.snap` diff. Editor: only the sofa turn lines change. Placement and layout goldens: additions only. Any
   other change means stop and record it in impl-log.
7. **Docs.** Update spec LAY-07 / OQ-123, the style guide §7 row and the CLAUDE.md Commands line.
8. **Screenshots** (`work/tickets/SIM-251/screenshots/`, Playwright, `pnpm dev`):
   - (a) `/dev/roommap-lobby` with the U lounge and two members sitting on `sofa.e` and `sofa.w`, facing the seat
     side.
   - (b) A close-up of (a) at a higher zoom.
   - (c) If the layout editor can be opened without sign-in, an armed sofa turned to E, showing the 1 × 2 preview.
     Otherwise, the PR says why and (a) carries the AC.
9. **Checks:** `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`. Also run `pnpm test:db` and
   `pnpm schema:check` as a sanity run (AC5), and `pnpm migrate:smoke`.

Rules:
- R1: no new imports across layers. The lobby demo already imports lib only.
- R2: no schema change.
- R3: no config.
- R6: no query changes, and every catalog and layout path stays org-scoped as before.
- R7: no route change.
- R4: only the files listed above. The lobby demo files are dev-only and exist for the screenshot rule.
- R5: new logic (`rotations.ts`, the sit rule) has the tests listed above.

## Specialist input used
- **consult-frontend-developer:** adopted recommendations 1 to 6 (registry keys, N refused through a rotations.ts set,
  sit rule `rotation`, the test and snapshot updates, the spec text, the `sitSpotsOf` caller check). Corrections:
  - Risk "placement.ts:391 never counts a vertical frame as library-sized": rejected after reading the code. Line
    393 compares `row.w`/`row.h` (rotation-0 sizes, 2 × 1) with the rotation-0 tiles, so a library-size vertical
    sofa gets `shift` 0. The placement test pins the drawn `y`.
  - Open question on the shadow: `shadow: true` is enough (same as `sofa`). No extra art.
  - Missing from the consult: `registry.test.ts:95-114` requires n/e/s/w for every directional group. The plan adds a
    named sofa exception.
- **consult-database-optimizer:** adopted. No migration, `sql-sync.test.ts` stays green unchanged,
  `nextRotation` skips 180, and `test:db` / `schema:check` are only a sanity run. Its rollback risk is D-5, and
  its custom-art risk is D-4.

## Assumptions
- The committed generator output is 32 × 64 for both keys (`sofa-vertical.test.ts:18-25` pins it). If the pack
  refuses the canvas, stop and report. Do not redraw.
- `--keep-atlas` appends the two new frames without moving existing ones, as in SIM-250. If officeScene coordinates
  move anyway, update them (the ticket allows this).
- A sitter on the vertical sofa is drawn on top of it through the same layer and depth path as `chair.public` at e/w. If
  `depth` puts the sitter behind the sofa back, record it in impl-log. A depth fix is a follow-up unless it is a
  one-line spec flag.
- Pets of sofa sitters (OQ-253, `pet-follow.ts:58` `sideTiles(a.dir)`) already handle e/w facings through
  `chair.public`. No change is expected.
- A 1-wide vertical sofa has no back-row tiles: both of its tiles are sit spots. This matches "one per tile of its
  seating column", because the art's backrest sits inside those tiles.
- Hotspots:
  - SIM-248.1 (PLANNING, lobby pets) may touch `src/app/dev/roommap-lobby/**`. Expect a small rebase on
    `LobbyDemo.tsx` / `lobby-fixture.ts`.
  - `committed-atlas.test.ts`, `keys.json`, `public/sprites/office.*` and `officeScene.ts` are re-packed by every art
    ticket. SIM-250 (DONE) is already on this branch. If another art ticket merges first, rebase and re-pack.
- Branch: the session works on `claude/practical-archimedes-h49oet`, not `ticket/SIM-251`.

## Blocking questions
None. D-1 to D-5 at the top are defaults for Ming to confirm at the plan gate.

## Split proposal
None. About 200 to 300 hand-written lines, mostly tests. The atlas, the export PNGs, the fixture and the snapshots are
generated.
