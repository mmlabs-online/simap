Status: READY

# Plan — SIM-140.2: Catalog-driven item spec for the renderer and the layout editor (no behaviour change)

## Scope summary
- Ticket goal: "Use the SIM-140.1 item spec lookup in the map renderer and the layout editor, so a catalog row without
  a library frame can later be drawn, placed and rotated. Existing maps and editor behaviour stay identical."
- Ticket scope: "`placement.ts` (`libraryOf`, `addRowItem` layer/tiles/blocks, `hosts`) and `item-art.ts`
  (`resolveItemArt` takes `libraryKey: string | null`; null = image → package sprite → placeholder)." / "Editor:
  `draft.ts`, `palette.ts`, `place-tool.ts` read directional, rotations and fixture group from the lookup." / "Clients
  get what the lookup needs from the catalog read they already have." Technical note: "Kinds wall and floor (D151)
  must map to the wall layer and the floor (zone) path; check `FloorPicker` / floor zones use the lookup."
- Out of scope (ticket): "Custom rows, migration, APIs (SIM-140.3, SIM-140.4)."
- `docs/spec-v1.md` LAY-06 (:665-668): "a custom image is drawn 1:1 in room pixels ... and is never rotated; a package
  or built-in sprite smaller than the item's size is drawn at its own size, bottom-left aligned in the footprint."
  LAY-07 Phase 3 (:778-781): kind "*furniture* (drawn on the furniture layer), *wall* (drawn on the wall layer ...) or
  *floor* (a floor tile, drawn under everything), **blocks** ... **directional**". (:784-785): "Placed fixtures
  reference it exactly as they reference a library item (D67), so saved layouts, the validator, `resolveLayout` and the
  editor treat it like any catalog row." (:800-801, OQ-112): "A new item ... is never a desk or chair". (:802-805):
  "placement, rotation (directional items only, else rotation 0), bounds, overlap and 'no fixture on a desk tile'
  follow its catalog size, kind and blocks. The map draws it by the LAY-06 rules; art that cannot be loaded draws the
  square placeholder." (:810-811): "library rows keep their behaviour from the sprite library ... no saved layout
  changes."
- `work/decisions.md` D151: "the Admin picks kind (furniture / wall / floor), blocks (default yes; floors never block)
  and directional (default no) at creation ... new items are never desks or chairs". D66 / OQ-48 (spec :1955): "custom
  images per direction (n/e/s/w); a missing direction falls back; never rotated."
- SIM-140.1 follow-up A4 (`work/tickets/SIM-140.1/plan.md` A4, `impl-log.md` Follow-ups): "move the editor to
  `ItemSpecLookup` and delete the `FootprintLookup` wrappers". This ticket does the move and deletes the wrappers that
  have no production caller left in the editor/client layer (see Approach 6, Assumption A3).
- `CLAUDE.md` R1 (all logic in `src/lib`; UI imports `src/lib` only), R4 (file list below), R5. No R2/R3/R6/R7
  surface: no migration, query, route or env change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Golden tests: `buildDrawList` output for the existing fixtures and the library is identical before and after; editor palette and place/rotate tests unchanged. | (a) `src/lib/sprites/placement.golden.test.ts` + `__snapshots__/placement.golden.test.ts.snap` and `src/lib/layout-editor/editor.golden.test.ts` + `__snapshots__/editor.golden.test.ts.snap` land in **commit 1 on the old code** (green there). (b) `git diff <commit1>..HEAD -- src/lib/sprites/__snapshots__/placement.golden.test.ts.snap src/lib/sprites/placement.golden.test.ts src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap src/lib/layout-editor/editor.golden.test.ts` is **empty**; only the two `*.golden-harness.ts` files change after commit 1. (c) `CI=true pnpm test` green (no snapshot writes; never `-u`). (d) `git diff <commit1>..HEAD -- src/lib/layout-editor/palette.test.ts src/lib/layout-editor/palette-filter.test.ts src/lib/layout-editor/floor-options.test.ts src/lib/sprites/placement.test.ts src/lib/sprites/rotations.test.ts` is empty. (e) In `draft.test.ts`, `place-tool.test.ts`, `tiles.test.ts`, `pointer-gesture.test.ts`, `save-run.test.ts`, `seat-sets.test.ts`, `reachability.test.ts` the diff touches only imports and the lookup argument lines named in *Tests to write* ("call site only"); no `expect` line changes. The two intended assertion edits (`editor-state.test.ts:597-623` field rename, `switch-rotation.test.ts` mock → injected lookup) are listed and justified in the impl-log. |
| 2 | An entry with `libraryKey: null` draws: its image 1:1 bottom-left, else the package frame bottom-aligned, else the footprint-sized placeholder; never rotated art (D66 / OQ-48); sort tier by its kind. | `src/lib/sprites/placement-custom.test.ts` (cases R1-R10 in *Tests to write*) with an injected `art.specs` and a matching `LayoutItem`; `src/lib/sprites/item-art.test.ts › resolveItemArt with libraryKey null` (A1-A3). |
| 3 | The editor places and rotates such an entry by its `directional` (rotation 0 only when false). | `src/lib/layout-editor/custom-item.test.ts` (cases E1-E10) with an injected `ItemSpecLookup`, plus the import guard E10 (editor modules no longer read registry behaviour). |
| 4 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `CI=true pnpm test`, `pnpm build`; CI `pnpm test:db` (no DB code touched; must stay green). |

## Ming verification after merge
None. Library rows draw and edit exactly as before (golden), and nothing in production produces a `libraryKey: null`
spec until SIM-140.3, so nothing an Admin or member sees changes. Ming may optionally open one room map and the layout
editor (place, rotate, drag, save one fixture) on the next deploy as a smoke check.

## Files to create / modify
No file below matches a High path in `.claude/loop.config.md` (no `db/migrations`, `**/*.sql`, `src/server/**`,
`src/proxy.*`, config, Docker or workflow file). No `src/server/**` file is touched.

**Product code**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/item-spec.ts` | Add `footprintAtSpec(sprite, rotation, specs)` and `nextRotationOf(spec, rotation)` (Approach 3). Mark `FootprintLookup`, `registryFootprints`, `footprintAt`, `specsWithSizes` `@deprecated` (test-only / legacy-wrapper use after this ticket). | AC 3; A4 | no |
| `src/lib/sprites/item-art.ts` | `resolveItemArt` `libraryKey: string \| null`; null skips the library-frame step (:93) and its `unknown.push` (:94). | Ticket scope bullet 1; AC 2 | no |
| `src/lib/sprites/placement.ts` | `art.specs?: ItemSpecLookup` (default `catalogSpecs(art.items ?? [], registrySpecs)`); a new custom branch before `libraryOf` in the fixture loop, a refusal in the seat loop, a custom branch in the floor loop; new `addCustomRowItem`; `addItem` extra accepts `blocks`. Library paths (`libraryOf`, `addRowItem`, `lookup`, `:453`, `:503`, `:640`) stay byte-identical (Approach 2). | Ticket scope bullet 1; AC 1, AC 2 | no |
| `src/lib/layout-editor/draft.ts` | All `lookup: FootprintLookup = registryFootprints` → `ItemSpecLookup = registrySpecs`; `checkLayoutRules`/`fixturesOnDesks`/`seatPartsOf` → their `...Spec` forms; :215 `lookup(i.sprite)?.directional`; :222 `nextRotationOf`; :251 `spec.rotations`. Drops `spriteInfo`, `nextRotation`, `rotationAllowed` imports. | Ticket scope bullet 2; AC 3 | no |
| `src/lib/layout-editor/place-tool.ts` | Lookup type → `ItemSpecLookup`; :53 `lookup(tool.sprite)?.kind !== "fixture"` → `layout_unknown_sprite`; :80 `footprintAtSpec`. Drops `FIXTURE_GROUPS`, `spriteInfo`, `footprintAt`. | Ticket scope bullet 2; AC 3 | no |
| `src/lib/layout-editor/tiles.ts` | Lookup type → `ItemSpecLookup` (default `registrySpecs`); :33, :46 `footprintAtSpec`. | **Not in the ticket list.** AC 3: hit box, outline and marquee of a placed custom item use `footprintAt`, which needs a registry frame (`item-spec.ts:107`), so a custom 3×2 item would be hit-tested as 1×1 (both consults). | no |
| `src/lib/layout-editor/pointer-gesture.ts` | `GestureCtx.footprints` → `specs?: ItemSpecLookup`; `dragPreview`/`marqueeKeys` lookup type. | **Not in the ticket list.** AC 3: drag ghost and marquee of a custom item (calls `tiles.ts` and `moveItems`); a type change forced by `tiles.ts`/`draft.ts`. | no |
| `src/lib/layout-editor/editor-state.ts` | `EditorState.footprints` → `specs: ItemSpecLookup`; `editorFootprints` → `editorSpecs` = `catalogSpecs([...palette, ...layoutItems], registrySpecs)`; `savePayload` → `validateLayoutSaveSpec`; all `state.footprints` → `state.specs`. | **Not in the ticket list.** AC 3 + ticket scope bullet 3 ("Clients get what the lookup needs from the catalog read they already have"): the editor's single lookup is built here; with `catalogFootprints` the spec is rebuilt through `specsWithSizes`, whose `registrySpecs` base returns null for a custom key (consult F5), so `setFloor`/`tryPlace` would refuse it. | no |
| `src/lib/layout-editor/save-run.ts` | `SaveInput.footprints` → `specs?: ItemSpecLookup`; :115 `validateLayoutSaveSpec(built.value, input.specs ?? registrySpecs, …)`. | **Not in the ticket list.** AC 3 (a placed custom item must pass the pre-save check); type change forced by `editor-state.ts`. | no |
| `src/lib/layout-editor/reachability.ts` | `draftWarnings(draft, specs: ItemSpecLookup)`; :20 passes `specs` to `walkGrid` directly (drops the `specsWithSizes` wrap from SIM-140.1). | **Not in the ticket list.** Type change forced by `editor-state.ts`; a custom blocking item must block the walk grid in the editor warnings. | no |
| `src/ui/roomlayout/RoomMap.tsx` | One `useMemo` `specs = catalogSpecs(items ?? [], registrySpecs)`; pass it to `walkGrid` (:145-149) and to `buildDrawList` art (:185-192, deps). Drop `catalogFootprints`, `specsWithSizes`, `registryFootprints` imports. | Ticket scope bullet 3 (one lookup from the catalog read the map already has); A4 (`catalogFootprints` removal) | no |
| `src/ui/roomlayout/EditorCanvas.tsx` | Prop `footprints?: FootprintLookup` → `specs?: ItemSpecLookup` (:24, :57, :76, :86-87, :108-125, :309); pass `specs` into the `buildDrawList` art (:100) and its deps (:103). | **Not in the ticket list.** AC 3: ghost, outlines and hit areas in the canvas; prop type forced by `tiles.ts`/`pointer-gesture.ts`. | no |
| `src/ui/roomlayout/LayoutEditor.tsx` | :137, :183, :272 `state.footprints` → `state.specs` (prop `specs=`). | **Not in the ticket list.** Field rename in `editor-state.ts` (Assumption A2). | no |
| `src/lib/map-items/footprints.ts` | **Delete** (`catalogFootprints`). | A4: no production caller left after `RoomMap.tsx` and `editor-state.ts` move to `catalogSpecs`. | no |

**Not modified (decided, with reason)**
- `src/lib/layout-editor/palette.ts` (named in the ticket scope): **no change.** Production palettes are already
  catalog-driven: `catalogPalette` (:48-70) reads `kind`, `group`, `directional` from the DTO, so a custom fixture row
  appears without change. `paletteEntries()` (:24-43) is registry-derived by design and called only by tests (consult
  F4); switching :27/:36 to `registrySpecs` would drop bases that have no rotation-0 frame (`item-spec.ts:125-126`
  skips them), i.e. a palette change that AC 1 forbids. :102 is a seat-set anchor, always a library desk/chair
  (OQ-112). Deleting `paletteEntries` is follow-up F3.
- `src/lib/layout-editor/floor-options.ts`, `src/ui/roomlayout/FloorPicker.tsx`, `src/ui/roomlayout/ItemSwatch.tsx`:
  already DTO-driven (`kind === "floor"`, consult F5). The only floor blocker was `setFloor` → `checked` →
  `specsWithSizes`, fixed in `draft.ts`.
- `src/lib/sprites/rotations.ts`: `nextRotation`/`rotationAllowed` keep their tests (`rotations.test.ts`) and become
  unused by product code; deletion is follow-up F2.
- `src/lib/validate/layout.ts`: legacy `FootprintLookup` wrappers (`checkLayoutRules`, `validateLayoutSave`,
  `seatPartsOf`, `fixturesOnDesks`) and the `footprintAt`/`registryFootprints` re-exports stay (≈48 uses in
  `validate/layout.test.ts` and other tests); they get no product caller after this ticket. Follow-up F1.
- `src/lib/map-items/types.ts`, all API routes and `src/server/**`: no DTO field is added (ticket "Out of scope").

**Tests**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.golden-harness.ts` (new, commit 1; changed in commit 2) | `draw(layout, opts)` adapter. Commit 1: `buildDrawList(..., { items, image, presence, idle, ambient, shapes })`. Commit 2: the same plus `specs: catalogSpecs(items, registrySpecs)` (pins explicit = default). | AC 1 | no |
| `src/lib/sprites/placement.golden.test.ts` (new, commit 1, never edited after) | Golden corpus P1-P5. | AC 1 | no |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` (new, commit 1, never edited after) | Generated on the old code. | AC 1 | no |
| `src/lib/layout-editor/editor.golden-harness.ts` (new, commit 1; changed in commit 2) | Lookup modes `registry`, `catalog(rows)`. Commit 1: `registryFootprints`, `catalogFootprints(rows, registryFootprints)`. Commit 2: `registrySpecs`, `catalogSpecs(rows, registrySpecs)`. Ops called through it. | AC 1 | no |
| `src/lib/layout-editor/editor.golden.test.ts` (new, commit 1, never edited after) | Golden corpus G1-G5. | AC 1 | no |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` (new, commit 1, never edited after) | Generated on the old code. | AC 1 | no |
| `src/lib/sprites/placement-custom.test.ts` (new) | R1-R10. | AC 2 | no |
| `src/lib/layout-editor/custom-item.test.ts` (new) | E1-E10. | AC 3 | no |
| `src/lib/sprites/item-art.test.ts` | Add A1-A3. | AC 2 | no |
| `src/lib/sprites/item-spec.test.ts` | Add S1-S2 (`footprintAtSpec`, `nextRotationOf`). | R5 | no |
| `src/lib/layout-editor/switch-rotation.test.ts` | Replace the `vi.mock` of `rotationAllowed` with an injected lookup (Approach 5). | Mock targets an implementation detail that no longer runs (consult F8) | no |
| `src/lib/layout-editor/editor-state.test.ts` | :597-623 `footprints` → `specs`, `editorFootprints` → `editorSpecs`; `toEqual([3, 1])` → `toMatchObject({ w: 3, h: 1 })` (3 asserts). | Field rename (A2) | no |
| `src/lib/layout-editor/draft.test.ts`, `place-tool.test.ts`, `tiles.test.ts`, `pointer-gesture.test.ts`, `save-run.test.ts`, `seat-sets.test.ts`, `reachability.test.ts` | Call site only (lines listed in *Tests to write*). | Lookup type change | no |
| `src/lib/sprites/resolve-layout.test.ts`, `src/lib/sprites/walk-path.test.ts` | Call site only: `specsWithSizes(catalogFootprints(rows, registryFootprints))` → `catalogSpecs(rows, registrySpecs)` (resolve :2-4, :273, :278, :287, :300; walk-path :2-4, :148-157, :173-177). | `footprints.ts` deleted | no |
| `src/lib/map-items/footprints.test.ts` | **Delete** with `footprints.ts`. Equivalent coverage: `item-spec.test.ts › catalogSpecs`. | A4 | no |

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|

None. No route, DTO or server change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| **Commit 1 (old code, must be green before any product change)** | |
| `placement.golden.test.ts › P1 library fixtures and seats` | Every `LIBRARY_ITEMS` key (assert 77) at each allowed rotation (registry rotations; non-directional at 0), placed in a 12×8 room as a fixture (fixture/floor kinds) or as a seat (seat kind; Standard shape), with these row variants: no row; library-size row (`libraryItem`); resized row (+1 w within 1-4, or −1 when at 4); a row whose `art[dir].sprite` is a frame of another size or a sub-tile frame (e.g. `prop.mug`, `table.meeting`); an image row that fits (`image` returns `{w: 32*w, h: 32*h}`); an image row that does not fit; a row whose `art.sprite` is not in the manifest. Serialize compactly: one line per op `type|layer|key-or-src|x,y,w,h|tint|flip`, then `seats`, `unknown`, `bounds`. |
| `placement.golden.test.ts › P2 floors` | Every floor library key as a full-room zone and a partial zone: no row, library row, image row 32×32, image row 32×48 (no fit), package-sprite row, row with a missing sprite. |
| `placement.golden.test.ts › P3 scenes` | `SIGNIN_SCENE`, every `WORLD_LAYOUTS` room, `defaultLayout` (2 seat counts), a local copy of the demo layout (as in `layout.golden.test.ts`), with and without `LIBRARY_ITEMS` rows. |
| `placement.golden.test.ts › P4 shapes, devices and presence` | Demo layout with seat shapes (desk_chair with a chair row, chair-only, desk-only), `seatDevices` (monitor, PC), `seatViews` with avatar seeds, `presence` (present/away), `idle: true`, `ambient: true` (serialize `idle` seatId/dir/x/y/mask length and `ambient`). |
| `placement.golden.test.ts › P5 hosts` | A sub-tile prop on a blocking table, on a non-blocking item and on a wall item, with and without rows (pins `sub`/`blocks`/`layer` sort tiers). |
| `editor.golden.test.ts › G1 tryPlace and placementPreview` | Every placeable base key (bases of `PLACEABLE_ENTRIES`, as `paletteEntries` computes them, so non-library keys such as `desk.pair` and partial walls are included) as a fixture tool at (0,0), (5,3) and (w−1,h−1) in a 10×8 room, `registry` and `catalog(LIB)` modes: result `ok`/`code`/key, and `placementPreview` box/ok. Plus desk tools for each seat set mode. |
| `editor.golden.test.ts › G2 rotate four turns` | For every key that G1 placed successfully: `rotateItems` 4 times from 0 (rotation/ok/code each step) and after each step `footprintBox`, `footprintCells`, `itemAt` at the far corner, `itemsInRect` over the box; `registry`, `catalog(LIB)` and `catalog(RESIZED)` (`prop.mug` 3×1, `screen.projector` 3×1, `bin.trash` 2×1, as SIM-140.1 G5). |
| `editor.golden.test.ts › G3 floors and room` | `setFloor` with every floor key, a non-floor key, `"nope"`; `resizeRoom` cuts; `currentFloor`. |
| `editor.golden.test.ts › G4 move, drag and marquee` | On the demo draft: `moveItems` by (±1,0)/(0,±1)/out of bounds, `dragPreview` and `marqueeKeys` for 3 gestures, `withoutDeskFixtures` on a draft with a fixture on a desk, `draftWarnings` (`registry`, `catalog(LIB)`). |
| `editor.golden.test.ts › G5 switch set and save check` | `switchSeatSet` Standard ↔ chair-only ↔ desk-only at the four rotations; `validateLayoutSave`-based pre-check through `runSave` input / `savePayload` (harness wraps the lookup) for a valid and an overlapping draft. |
| **Commit 2 (refactor)** | |
| `item-art.test.ts › A1 libraryKey null: image that fits wins` | Returns `image`, nothing pushed to `unknown`. |
| `item-art.test.ts › A2 libraryKey null: package sprite, then placeholder` | Sprite in frames → `{type:"frame", library:false}`; sprite missing → placeholder and only the sprite key in `unknown`; no art → placeholder, `unknown` empty (Q3 default). |
| `item-art.test.ts › A3 libraryKey null never reads frames[null]` | `frames` has a `"null"` key; result is still placeholder. |
| `item-spec.test.ts › S1 footprintAtSpec` | Non-directional at 0/90 (swapped at 90); directional four-way at all rotations; NS-only at 90 → null; unknown key → null; custom spec at allowed/disallowed rotation. |
| `item-spec.test.ts › S2 nextRotationOf equals nextRotation for every registry spec` | For each directional `registrySpecs` key and rotation in {0,90,180,270}: `nextRotationOf(spec, r) === nextRotation(k, r)`; non-directional spec → 0. |
| `placement-custom.test.ts` (lookup = `registrySpecs` plus `custom.1` furniture 2×1 blocking non-directional, `custom.2` furniture 2×1 directional, `custom.3` wall-layer fixture 1×1 non-blocking, `custom.4` floor; each with a matching `LayoutItem` row, group `"custom"`) | |
| › R1 image draws 1:1 bottom-left | `custom.1` with an `s` image 64×48: one `image` op at `x = fx*32`, `y = fy*32 + 1*32 − 48`, `w 64`, `h 48`, layer `furniture`. |
| › R2 package frame bottom-aligned | `custom.1` 2×2 row with `art.s.sprite = "plant.large"` (smaller frame): one `frame` op of that key whose tile y is `y + 2 − frame.tiles[1]`. |
| › R3 placeholder at footprint size | `custom.1` without art: one `placeholder` op `w 64`, `h 32`; `unknown` empty. |
| › R4 a non-fitting image falls to the package frame, else the placeholder | |
| › R5 never rotated art | `custom.2` at rotation 90 with only an `s` image → placeholder 1×2 tiles; with an `e` image 32×64 → that image. Non-directional `custom.1` at 0 uses `s`. |
| › R6 sort tier by kind | `custom.3` op has layer `wall` and sorts before a furniture op in the same row (rank by `manifest.layers`); `custom.1` op layer `furniture`. |
| › R7 a blocking custom item hosts a sub-tile prop | `prop.mug` on `custom.1` paints after it (`hosts` includes it); on non-blocking `custom.3` it does not. |
| › R8 custom floor zone | `custom.4` zone 2×2 draws 4 `image` (32×32) or 4 `placeholder` ops on layer `floor`, below furniture. |
| › R9 a custom row as a seat or with a non-fixture kind in fixtures is skipped | Seat `custom.1` → no op, key in `unknown`; fixture `custom.4` → skipped, key in `unknown`. |
| › R10 `unknown` never holds null and library rows ignore `specs` | `unknown.every((k) => typeof k === "string")`; a library-row layout drawn with `specs: registrySpecs` and with the default gives equal ops. |
| `custom-item.test.ts` (same synthetic lookup shape: `custom.1` 3×2 non-directional blocking, `custom.2` 2×1 directional four-way, `custom.4` floor) | |
| › E1 places a non-directional custom item and refuses to rotate it | `tryPlace` fixture `custom.1` ok; `rotateItems` on it → `layout_bad_rotation`. |
| › E2 directional custom item cycles 0→90→180→270→0 | Each turn ok; `footprintBox` 2×1 / 1×2 alternates; `itemAt` hits the swapped cells only. |
| › E3 placementPreview is 3×2 | `ok` true inside, false at the edge where 3×2 does not fit. |
| › E4 out of bounds and overlap use the spec size | `custom.1` overlapping `cabinet.filing` → `layout_overlap`. |
| › E5 `setFloor` accepts a custom floor | `setFloor(draft, "custom.4", specs)` ok; `currentFloor` single `custom.4`. |
| › E6 `tryPlace` refuses a floor-kind spec as a fixture | `layout_unknown_sprite`. |
| › E7 drag and marquee use the spec footprint | `dragPreview` boxes 3×2; `marqueeKeys` picks `custom.1` from a rect touching only its far cell. |
| › E8 save pre-check accepts the placed custom item | `validateLayoutSaveSpec` via `savePayload` on an `EditorState` with `specs` = the lookup. |
| › E9 `draftWarnings` treats `custom.1` as blocking | A seat walled off only by `custom.1` is unreachable. |
| › E10 import guard | Reads `draft.ts`, `place-tool.ts`, `tiles.ts`, `pointer-gesture.ts`, `editor-state.ts`, `save-run.ts`, `reachability.ts`; fails if a non-comment line names `spriteInfo`, `FIXTURE_GROUPS`, `rotationAllowed`, `nextRotation(`, `footprintAt(`, `FootprintLookup`, `registryFootprints`, `catalogFootprints`, `specsWithSizes`, `REGISTRY` or imports `@/lib/sprites/registry`. |
| `custom-item.test.ts › intended edge change (unreachable)` | A draft built with `draftFromLayout` holding a fixture whose key has `spriteInfo` but no spec (a partial wall without a rotation-0 frame): `rotateItems` → `layout_bad_rotation` (was `layout_unknown_sprite`); comment cites Assumption A5. |
| **Call-site-only edits (no `expect` line changes)** | |
| `draft.test.ts:7, :329`; `place-tool.test.ts:5-7, :202`; `pointer-gesture.test.ts:17, :231, :247-248`; `tiles.test.ts:3, :88, :111`; `save-run.test.ts:4-7, :327, :332` | A `FootprintLookup` `wide` becomes `specsWithSizes(wide)`; `ctx({ footprints })` → `ctx({ specs })`; `input.footprints` → `input.specs`; `registryFootprints` passed to an editor op → `registrySpecs`. `tiles.test.ts:109` keeps the deprecated `footprintAt`. |
| `seat-sets.test.ts:186-188, :409, :427`; `reachability.test.ts:4, :36` | `registryFootprints` → `registrySpecs` where passed to an editor op (`:425` `seatPartsOf` stays the legacy wrapper). |

## Approach
1. **Commit 1 — goldens on the old code** (consult R-e, SIM-140.1 pattern). Rebase on `origin/main` first so
   `public/sprites/office.json` is current. Add the two harnesses and two golden tests (P1-P5, G1-G5), run
   `pnpm test` once to write both snapshots, check them in. Commit
   `SIM-140.2: add renderer and editor golden tests on the current API`. The golden test files and snapshots are never
   edited after this commit; only the harnesses change. Use the real manifest from `public/sprites/office.json`
   (as `placement.test.ts:28-30`). A golden test may not import `src/app/**` (R1): copy the demo layout as
   `layout.golden.test.ts:27-56` does.
2. **Renderer** (`placement.ts`, `item-art.ts`; consult R-b, R-c, frontend 1-3):
   - `resolveItemArt({ libraryKey: string | null })`: after the image and package-sprite steps,
     `if (p.libraryKey !== null) { if (frames[libraryKey]) return library frame; unknown.push(libraryKey) }`, then
     placeholder.
   - `buildDrawList` art gains `specs?: ItemSpecLookup` (doc: "default: the catalog rows over the registry"); inside:
     `const specs = art.specs ?? catalogSpecs(art.items ?? [], registrySpecs)`. Import from `./item-spec` (leaf; no
     cycle, consult F10). `item-art.ts` must still not import `placement`/`map-items/library`.
   - `const customSpec = (sprite) => { if (!rows.has(sprite)) return null; const s = specs(sprite); return s?.libraryKey === null ? s : null; }`
     — the spec is consulted **only** when a row exists and only its `libraryKey === null` case changes the path.
   - Fixture loop (:407): before `libraryOf`, `const cs = customSpec(fx.sprite)`; if `cs`: `cs.kind === "fixture"` →
     `addCustomRowItem(fx.id, row, cs, itemArtDir(row, fx.rotation), fx.x, fx.y, itemBox(row, fx.rotation))`, else
     `unknown.push(fx.sprite)`; `continue`.
   - Seat loop (:424): `if (customSpec(seat.sprite)) { unknown.push(seat.sprite); continue; }` (seats are library-only,
     OQ-112). `:453` and `:503` stay.
   - `addCustomRowItem(id, row, spec, dir, x, y, box)`: `choice = resolveItemArt({ …, libraryKey: null })`;
     `own = { layer: spec.layer, sub: false, blocks: spec.blocks }`. Frame (package sprite) →
     `addItem(id, choice.key, x, y + box[1] − frame.tiles[1], own)` (bottom-aligned at its own size, spec :667-668).
     Image/placeholder → push an `Item` `{ id, key: row.builtinKey, x, y, w: box[0], d: box[1], offset: [0,0],
     under: false, hostRow: null, image: null, custom: choice, ...own }`. `emitItem` returns before
     `REGISTRY[item.key].shadow` (:630-638) for such items, so `:640` needs no change.
   - `addItem` extra type: add `"blocks"` to the `Pick`.
   - Floor loop (:348-364): `const cs = customSpec(zone.sprite)`; if `cs?.kind === "floor"`, `choice =
     resolveItemArt({ item: zoneRow, dir: "s", box: [1,1], libraryKey: null, … })` (never null, so `found` is not
     needed); otherwise today's code unchanged. A custom non-floor spec in floors takes today's path (unknown, skipped).
   - Do **not** replace `resolveFrameKey`/`REGISTRY` reads for library rows with spec values (`spec.libraryKey` is the
     base key, the library path uses the frame key; `addItem` takes `sub`/`blocks` from the package frame for library
     rows; `:312` must stay the registry size). Consult risk "silent equivalence breaks".
   - `hosts` (:586) and `tier` (:594) need no change: they read `Item.layer/sub/blocks`, now filled from the spec for
     custom items, so wall-kind items never host and furniture-kind blocking items do (D151 kinds).
3. **`item-spec.ts`** (consult R-d): add
   - `footprintAtSpec(sprite, rotation, specs)`: `spec && (!spec.directional || spec.rotations.includes(rotation)) ?
     footprintOfSpec(spec, rotation) : null` (reproduces the `resolveFrameKey` gate of `footprintAt`).
   - `nextRotationOf(spec, r)`: `spec.rotations[(spec.rotations.indexOf(r) + 1) % spec.rotations.length]` (NS-only at
     90 → 0, as `nextRotation`).
   - `@deprecated` JSDoc on `FootprintLookup`, `registryFootprints`, `footprintAt`, `specsWithSizes` naming follow-up F1.
4. **Editor** (consult R-d, frontend 4):
   - `draft.ts`: lookup params `ItemSpecLookup = registrySpecs` (parameter name may stay `lookup`); `checked` →
     `checkLayoutRulesSpec`; `withoutDeskFixtures` → `fixturesOnDesksSpec`; `switchSeatSet` → `seatPartsOfSpec`;
     `rotateItems`: `turnable = sel.has(i.key) && lookup(i.sprite)?.directional === true`, next =
     `nextRotationOf(lookup(i.sprite)!, i.rotation)`; `switchSeatSet` allowed =
     `spec?.directional ? spec.rotations.includes(r) : r === 0` with `spec = lookup(sprite)`.
   - `place-tool.ts`: kind check :53, preview :80 (`footprintAtSpec(sprite, 0, lookup) ?? [1, 1]`).
   - `tiles.ts`: :33, :46 → `footprintAtSpec(...) ?? [1, 1]`; defaults `registrySpecs`.
   - `pointer-gesture.ts`, `save-run.ts`, `reachability.ts`, `editor-state.ts`: as in the file table.
   - Equivalence argument for library keys (golden G1-G5 pins it): `catalogSpecs(rows, registrySpecs)` ≡
     `specsWithSizes(catalogFootprints(rows, registryFootprints))` and `registrySpecs` ≡
     `specsWithSizes(registryFootprints)` (same keys, same sizes); `kind === "fixture"` ≡ group in `FIXTURE_GROUPS`
     for every key with a spec (`item-spec.ts:113-119`); `spec.rotations` ≡ `allowedRotations` for directional keys.
5. **`switch-rotation.test.ts`**: remove the `vi.mock`; pass
   `specs = (k) => (k === "chair.office" ? { ...registrySpecs(k)!, rotations: [0] } : registrySpecs(k))` to
   `switchSeatSet`; same assertion (`rotation: 0`, x 4, y 4). It is a switch test, not a place/rotate test (AC 1).
6. **Clients and wrapper removal (A4)**: `RoomMap.tsx` memoised `specs` for `walkGrid` + `buildDrawList`;
   `EditorCanvas.tsx` / `LayoutEditor.tsx` rename; delete `map-items/footprints.ts` + test; migrate the two sprites
   tests. Build each lookup once per input change (`useMemo` / reducer state), never in JSX or per pointer move
   (frontend 5).
7. **Commit 2 harness switch**: change only the two `*.golden-harness.ts` files to the new API; `CI=true pnpm test`
   (no snapshot writes; never `-u`). Add the new tests and call-site edits. Commit
   `SIM-140.2: draw and edit catalog items through the item spec`.
8. Run all Checks; record in the impl-log the golden diff command of AC 1 (b) and (d), and the list of test files with
   call-site-only edits.

Rules: R1 (new logic in `src/lib`; UI imports only `@/lib/...`; `pnpm check:layers`), R4 (files above; any other file
is recorded in the impl-log with a reason), R5 (tests above). R2/R3/R6/R7 not touched.

## Specialist input used
`consult-software-architect.md`:
- Adopted: F1-F10; R-b (optional `art.specs`, spec consulted only with a row, library rows unchanged, seats refuse
  custom, floor branch); R-c; R-d (editor state carries `ItemSpecLookup`, `footprintAtSpec` with the exact predicate,
  `nextRotationOf`); R-e (goldens in commit 1, harness-only changes after); R-f (synthetic cases → R1-R10, E1-E9);
  R-g (call-site-only list, `switch-rotation.test.ts` rewrite, field rename); R-h partially (see below); risks
  (manifest drift → rebase first; equivalence breaks → P1 package-sprite variants).
- Adapted: R-b implemented as a separate `addCustomRowItem` branch before `libraryOf`, instead of editing `libraryOf`
  and `addRowItem`, so the library code path stays byte-identical (smaller golden risk).
- Rejected: R-a's new `src/lib/map-items/specs.ts` seam. In 140.2 it would only forward to `catalogSpecs(rows,
  registrySpecs)`; `catalogSpecs` already has the typed `custom` slot SIM-140.3 fills, so the seam adds a file with no
  behaviour. SIM-140.3 may add it when it maps new DTO fields.
- R-h: delete only `catalogFootprints`/`footprints.ts`; keep `footprintAt`, `registryFootprints`, `FootprintLookup`,
  `specsWithSizes` and the `validate/layout.ts` legacy wrappers as `@deprecated` (still used by ~50 test lines incl.
  `validate/layout.test.ts:405-412, :546`); follow-up F1.
- Q1 (rename `footprints` → `specs`): yes (A2). Q2: partial (above). Q3: no `unknown` entry for a custom item without
  art. Q4: keep `paletteEntries`, no change at all (see *Not modified*), follow-up F3.

`consult-frontend-developer.md`:
- Adopted: findings on `resolveItemArt`, floor path, sort tiers, editor library-only reads, `tiles.ts` in scope (Q2:
  yes), client data via `catalogSpecs` with no DTO change, memoisation (5), test list (6), `:640` safety (handled by
  the early return for custom items, verified by R3).
- Adapted: recommendation 1 "replace `REGISTRY[...]` reads in `addRowItem`, `addItem`, the floor loop and `libraryOf`
  with spec values" — only for the new custom branch; library rows keep registry reads (architect R-b, golden safety).
  Recommendation 3 (`libraryOf` returns `{key: null}`) replaced by the branch before `libraryOf`.
- Rejected: the `FootprintLookup | ItemSpecLookup` shim (4): runtime-indistinguishable, as the consult notes;
  call-site adapters with `specsWithSizes` are explicit and small.
- Open questions: 1 → change the type and rename fields (`specs`); 2 → `tiles.ts` in scope; 3 → optional `specs` with
  a derived default; 4 → custom items have `sub: false` (w, h ≥ 1).

## Assumptions
- **A1 (AC 1 reading).** "Editor palette and place/rotate tests unchanged" means no `expect` line, test case or input
  data changes; adapting the lookup argument to the new type (`specsWithSizes(wide)`, `registrySpecs`) is a call-site
  change, as accepted in SIM-140.1 (impl-log "Out-of-plan files"). Palette tests are fully untouched.
- **A2 (consult Q1).** `EditorState.footprints`, `GestureCtx.footprints`, `SaveInput.footprints` and the
  `EditorCanvas` prop become `specs`; `editorFootprints` becomes `editorSpecs`. The only assertion edits are
  `editor-state.test.ts:597-623` (tuple → `{w,h}`) and `switch-rotation.test.ts` (mock → injected lookup).
- **A3 (A4 scope).** After this ticket no product module uses `FootprintLookup`; the remaining legacy names live on
  for tests only. The orchestrator opens debt follow-up **F1** "Delete `FootprintLookup`, `registryFootprints`,
  `footprintAt`, `specsWithSizes` and the `checkLayoutRules`/`validateLayoutSave`/`seatPartsOf`/`fixturesOnDesks`
  wrappers; migrate their tests to the `...Spec` API" (labels `debt`, `project:simap`), **F2** "delete
  `nextRotation`/`rotationAllowed` from `rotations.ts`", **F3** "delete test-only `paletteEntries()`".
- **A4.** Until SIM-140.3, `catalogSpecs` returns null for a row without a registry spec, so no production path
  produces `libraryKey: null`; AC 2/AC 3 are proven only with injected lookups (both consults). SIM-140.3 must add a
  DB-to-render test.
- **A5 (unreachable edge changes).** (a) A draft fixture whose key has `spriteInfo` but no spec (a partial wall without
  a rotation-0 frame) now refuses `rotateItems` with `layout_bad_rotation` instead of `layout_unknown_sprite`; (b) such
  a key as a fixture tool at the fixture limit now returns `layout_unknown_sprite` instead of `fixture_limit`. Neither
  is reachable: stored layouts pass `resolveLayout` (drops these keys) and `tryPlace` refuses them. G1 includes these
  keys only through `tryPlace` below the limit (identical result); (a) is pinned in `custom-item.test.ts`.
- **A6.** The renderer draws a custom row's box from the row (`itemBox(row, rotation)`), like library rows; the spec
  and the row share `w/h` in real data (`catalogSpecs` copies the row size).
- **A7. Golden drift.** If `public/sprites/office.json` changes on `main` between commit 1 and the PR, rebase and
  regenerate the snapshots on the commit-1 code (old API harness), then re-apply commit 2; record it in the impl-log.
- **A8. Hotspots.** No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board (SIM-140.1 is `MERGED`), so no
  rebase is expected for `RoomMap.tsx`, `EditorCanvas.tsx`, `LayoutEditor.tsx` or `placement.ts`.
- **A9. Branch.** The session's mandated branch `claude/epic-clarke-u95zsa` is used instead of `ticket/SIM-140.2`.
- **A10. Size.** Product code ≈ 200-250 changed lines (mostly mechanical type/rename edits); new tests and harnesses
  ≈ 600 lines plus generated snapshots. One implement/review cycle, comparable to SIM-140.1 (+692/−192).

## Blocking questions
None.

## Split proposal
None. (If the implementer finds the renderer part alone exceeds the cycle, the natural split is renderer
(`item-art.ts`, `placement.ts`, `RoomMap.tsx`, P-goldens, R-tests) then editor; both halves keep AC 1 because each
has its own golden.)
