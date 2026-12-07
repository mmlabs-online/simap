# Consult — software-architect — SIM-140.2 (2026-12-07)

## SIM-140.2 architect consult (read-only)

### Findings

**F1. Renderer (placement.ts): every row-backed path assumes a library frame.** Several spots would crash or skip an entry that has `libraryKey: null`.
- `addRowItem` takes `libraryKey: string` (`src/lib/sprites/placement.ts:292-300`).
  - It reads `REGISTRY[libraryKey].layer` (:315).
  - It reads `REGISTRY[libraryKey]` for layer, `sub` and `blocks` (:327-337). With null this throws.
  - It reads the library size from `REGISTRY[resolveFrameKey(row.builtinKey,0)]` (:312), which decides the bottom-align `shift` (:313-314).
- `libraryOf` (:397-405) pushes to `unknown` and skips when `resolveFrameKey` is null (:399-403). Today a custom fixture would silently not draw.
- The floor zone path (:349-364) needs `resolveFrameKey(zone.sprite,0)` before it calls `resolveItemArt`. A custom floor would fall to `lookup` and end up in `unknown`.
- The seat path reads `REGISTRY[found.key].dir` (:453) and `REGISTRY[deskArt.key]?.top` (:503). Seats are library-only (spec :800-801, OQ-112), so these can stay as they are.
- `hosts` (:586) and `tier` (:594) read `Item.layer`, `Item.sub` and `Item.blocks`. Those come from `REGISTRY` in `addItem` (:271-282) and in the custom branch (:331-337).
- `emitItem` returns before `REGISTRY[item.key].shadow` (:640) for custom image or placeholder items (:630-638), so a non-registry `item.key` is safe there. A package-sprite frame for a custom row goes through `addItem` with a registry frame key, which is also safe.

**F2. `resolveItemArt` (`src/lib/sprites/item-art.ts:67-96`)** needs only two changes for null: skip the library-frame step at :93, and do not push a null key to `unknown` at :94. The rest is already right:
- `imageFits` (:52-64) and `itemArtDir` (:44-45) are row/DTO-driven, so they work for any key.
- Direction fallback already never rotates art (spec :667, :713). `itemArtDir` picks the placed direction, and a missing direction goes to the package sprite, then the placeholder.
- `placedArtEntries` (:99-125) is row-keyed and already works for custom keys.

**F3. Editor geometry ignores specs, which is wider than the ticket's file list.**
- `footprintAt` (`src/lib/sprites/item-spec.ts:102-111`) gates on `resolveFrameKey`, so for a custom key every editor geometry helper falls back to `[1,1]`:
  - `tiles.ts:33,46`: `footprintCells`, `footprintBox`, `itemAt`, `itemsInRect`.
  - `place-tool.ts:80`: `placementPreview`.
  - `pointer-gesture.ts:138-167`: drag ghost and marquee.
  - `EditorCanvas.tsx:123,309`: outlines.
- So AC3 ("places and rotates such an entry") needs `tiles.ts`, `pointer-gesture.ts`, `EditorCanvas.tsx`, `editor-state.ts`, `save-run.ts:50,115`, `reachability.ts:16-20` and `LayoutEditor.tsx:137,183,272`, not just `draft.ts`, `palette.ts` and `place-tool.ts`. Under R4 the plan must list them.

**F4. Registry reads in the ticket's three files, and the spec replacement for each.**
- `draft.ts:215`: `spriteInfo(i.sprite)?.directional` becomes `specs(i.sprite)?.directional`.
- `draft.ts:222`: `nextRotation(i.sprite, r)` is key-based (`src/lib/sprites/rotations.ts:22-25`). It needs a spec form. `nextRotationOf(spec, r) = spec.rotations[(spec.rotations.indexOf(r)+1) % len]` gives the same result for every case: all-four keys, the NS-only 0↔180 pair, and an NS-only key at 90/270, which goes to 0.
- `draft.ts:251`: `spriteInfo(sprite)?.directional ? rotationAllowed(sprite,r) : r===0` becomes `spec?.directional ? spec.rotations.includes(r) : r===0`.
- `place-tool.ts:53`: `FIXTURE_GROUPS.includes(spriteInfo(...).group)` becomes `specs(tool.sprite)?.kind === "fixture"`. This is the same for every library key, because `kindOf` maps `FIXTURE_GROUPS` to fixture (`item-spec.ts:113-119`). Today it would refuse any custom row, whose group is typed by the Admin.
- `palette.ts:27,36` are in `paletteEntries()`, which no production code calls (only tests; production uses `catalogPalette` and `seatSetPalette`, `LayoutEditor.tsx:82-83`). `palette.ts:102` is a seat-set anchor, which is always a library key.
- `catalogPalette` (:48-70) already reads `kind` and `directional` from the DTO, so custom fixtures appear in the palette.

**F5. Floors in the editor are already catalog-driven, except for the validation step.** `floorOptions` (`src/lib/layout-editor/floor-options.ts:8-23`) filters on DTO `kind === "floor"`. `FloorPicker` and `ItemSwatch` (`src/ui/roomlayout/ItemSwatch.tsx:49`) show an empty slot when there is no frame. But `setFloor` → `checked` → `checkLayoutRules(…, lookup)` (`draft.ts:101-102, 329-335`) wraps the lookup in `specsWithSizes(lookup)`, whose base is `registrySpecs`, so a custom floor is refused with `layout_unknown_sprite`. Moving `EditorState` to an `ItemSpecLookup` fixes this.

**F6. Wall kind needs no new code path.** It is `kind: "fixture"` with `layer: "wall"` (item-spec doc :13-15). The fixture loop draws it, and it ranks through `manifest.layers.indexOf(op.layer)` (:750-752), provided the layer comes from the spec. It is excluded from `hosts` (:586), as library walls are today.

**F7. Client data.** `LayoutItem`/`MapItemDto` (`src/lib/map-items/types.ts:23-39`) has `builtinKey, w, h, kind, directional, art` but no `blocks`, `layer` or `libraryKey`.
- For library rows that is enough: `catalogSpecs(rows, registrySpecs)` (`item-spec.ts:151-166`) takes everything except size from the registry.
- `catalogSpecs` ignores `custom` until SIM-140.3, so a `libraryKey: null` entry cannot come from real DTOs in 140.2. The renderer and editor must accept an injected `ItemSpecLookup` so it can be tested.

**F8. Existing tests that the API change would break.**
- `switch-rotation.test.ts:4-7` mocks `rotationAllowed`. `REGISTRY_SPECS` is built from `allowedRotations` at load time, so once `draft.ts:251` reads `spec.rotations` the mock has no effect. The switch would then pick rotation 180 and the test would fail.
- Editor tests pass a `FootprintLookup` and would need call-site changes:
  - `draft.test.ts:329`, `place-tool.test.ts:202`, `pointer-gesture.test.ts:231`, `tiles.test.ts:88,109`, `save-run.test.ts:327`, `seat-sets.test.ts:186-188,409,427`, `reachability.test.ts:36`.
  - `editor-state.test.ts:597-623` also asserts `s.footprints(k)` returns a tuple, so an assertion changes, not just a call site.

**F9. No golden test for `buildDrawList` exists yet.** The only snapshot is `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`. `placement.test.ts:28-29` uses the real `public/sprites/office.json`, which can serve as the golden manifest.

**F10. No import cycle.** `placement.ts` can import `item-spec.ts`: item-spec imports only registry, frame-key, rotations and types, and `validate/layout.ts` no longer imports placement (:1-22). The cycle warning at `item-art.ts:6-7` remains: item-art must not import placement or map-items. It needs no spec import, because its signature only widens to `libraryKey: string | null`.

### Recommendations

**R-a: one lookup per view, owned by the caller (AC2, AC3).**
- Add a lib seam in `src/lib/map-items/specs.ts`: `catalogItemSpecs(items, fallback = registrySpecs)`, which wraps `catalogSpecs`. In 140.2 it only passes rows through. 140.3 fills `custom` from the new DTO fields there and nowhere else.
- Replace `catalogFootprints` in `RoomMap.tsx:147` and `editor-state.ts:105-110`.
- In `RoomMap`, compute the lookup with one `useMemo` and pass it to both `walkGrid` and `buildDrawList`.

**R-b: `buildDrawList` gets `art.specs?: ItemSpecLookup`, defaulting to `catalogSpecs(art.items ?? [], registrySpecs)` (AC1, AC2).**
- Consult specs only when `rows.has(sprite)`. The rowless path (sign-in scene, small world, `lookup` at :253-261) stays as it is.
- Rules for `libraryOf` and `addRowItem` with a row present:
  - spec null: `unknown` and skip, as today.
  - `spec.libraryKey !== null`: today's code, unchanged.
  - `spec.libraryKey === null` and fixture: call `resolveItemArt` with `libraryKey: null`.
    - Frame choice: `shift = box[1] - frame.tiles[1]`, which bottom-aligns. `choice.library` is false here, so :312 is never reached.
    - Image or placeholder: push an `Item` with `key: row.builtinKey`, `layer: spec.layer`, `sub: false`, `blocks: spec.blocks`.
    - In this branch also pass `layer`, `sub: false` and `blocks` from the spec to `addItem`, so the sort tier follows the kind.
  - `spec.libraryKey === null` and seat: refuse or skip, because a custom row is never a seat.
- Library rows keep `REGISTRY`-derived `sub` and `blocks`, including package sprites, so the golden output cannot move. Do not "simplify" library rows to spec values in this ticket.
- Floors (:349-364): when the zone row's spec has `kind === "floor"` and `libraryKey === null`, call `resolveItemArt` with null. Otherwise keep today's code.

**R-c: `resolveItemArt(libraryKey: string | null)`.** Null skips :93-94: image, then package sprite (unknown is pushed only for a missing package sprite), then placeholder.

**R-d: editor state carries `specs: ItemSpecLookup` in place of `footprints: FootprintLookup` (AC3, A4).**
- Thread it through draft, place-tool, tiles, pointer-gesture, save-run (`validateLayoutSaveSpec`), reachability (`walkGrid` directly, dropping the `specsWithSizes` wrap) and the three UI components.
- Add `footprintAtSpec(sprite, r, specs)` with the exact predicate `spec && (!spec.directional || spec.rotations.includes(r)) ? footprintOfSpec(spec, r) : null`. This reproduces today's `resolveFrameKey` gate: a non-directional key resolves at every rotation, and a directional key only at allowed ones. Geometry then stays identical even for odd rotations.
- Add `nextRotationOf(spec, r)` to `item-spec.ts`.
- `palette.ts:27,36,102` → `registrySpecs` (library-only by design, so no signature churn). The ticket names them, but they are low value. Optionally delete `paletteEntries` if Ming agrees; that is a follow-up, not in this ticket.

**R-e: goldens in commit 1 on the old code, as in 140.1 (AC1).**
- Add `src/lib/sprites/placement.golden.test.ts` plus a harness, with a snapshot that is never edited after commit 1. Corpus, all against the real manifest:
  - Every `LIBRARY_ITEMS` key as a fixture or seat at each allowed rotation, with: no row; a library-size row; a resized row; a row whose `art.sprite` is a frame of a different size or sub-tile (this pins `sub`, `blocks` and `layer`); an image row that fits; an image row that does not fit.
  - Floors with and without rows.
  - `SIGNIN_SCENE`, `WORLD_LAYOUTS`, `defaultLayout`, and a copy of the demo layout.
  - One scene with `presence`, `idle` and `ambient` on.
  - Serialize ops compactly.
- Add an editor golden in the same commit: per library fixture, `tryPlace` at corners, four `rotateItems` turns, `placementPreview`, `footprintBox` and `itemAt`.
- Commit 2 changes only the harness files.

**R-f: synthetic `libraryKey: null` tests (AC2, AC3).**
- Renderer, with `art.specs` injected plus a matching `LayoutItem`:
  - Image draws 1:1 bottom-left (`y + d*TILE - h`).
  - A non-fitting image falls to the package frame, bottom-aligned.
  - No art draws a `w*TILE × d*TILE` placeholder.
  - Directional at 90 with only an `s` image draws the placeholder, never the `s` art.
  - Layer `wall` ranks below furniture.
  - A blocking custom item is a host for a `prop.mug` on it.
  - A custom floor zone draws an image or placeholder per tile on the floor layer.
  - `unknown` never contains null.
- Editor:
  - A 3×2 non-directional item places, previews 3×2 and refuses rotate (`layout_bad_rotation`).
  - A directional item cycles 0→90→180→270 with swapped `footprintBox` and `itemAt`.
  - `setFloor` accepts a custom floor.
  - `tryPlace` refuses a spec whose kind is floor.

**R-g: test churn handling.**
- List the editor test files in the plan as "call site only".
- Rewrite `switch-rotation.test.ts` to inject a spec lookup in place of the mock, e.g. `chair.office` with `rotations: [0]`. The reviewer should record this as a necessary change: the mock targeted an implementation detail. It is a switch test, not a place/rotate test, so AC1 still holds.
- For `editor-state.test.ts:597-623`, either rename to `s.specs(k)` with `w`/`h` (an assertion change), or keep the field name `footprints` with type `ItemSpecLookup`. Open question Q1 below.

**R-h: wrapper deletion (A4).**
- In 140.2, delete only what has no production caller left: `catalogFootprints` and `footprints.ts`, `footprintAt`, `specsWithSizes`, and editor use of `registryFootprints`.
- Keep `checkLayoutRules`, `validateLayoutSave`, `seatPartsOf` and `fixturesOnDesks` as wrappers only if tests still need them. `validate/layout.test.ts` uses them about 48 times, and `resolve-layout.test.ts`, `walk-path.test.ts` and others also use them. Mark them `@deprecated` and open a follow-up to delete them.
- Deleting them all here would roughly double the diff and mix behaviour-neutral test churn into the golden commit.

### Risks
- **Golden drift from art regeneration.** `public/sprites/office.json` is generated by `pnpm sprites:pack`. A sprite change on `main` during this ticket would change the snapshot. Rebase before commit 1, or pin a manifest copy in the test.
- **Silent equivalence breaks in the renderer.** These two are invisible in the current unit tests; R-e's package-sprite cases are what catch them.
  - Using `spec.layer` or `spec.blocks` for library rows that have a package sprite (today `addItem` takes `sub` and `blocks` from the package frame, :281-282).
  - Using the catalog-sized spec for the "library size" at :312: it must stay the registry size.
- **Scope creep under R4.** The real file list is about 12 product files, 3 of them UI (F3). Size M holds only if wrapper deletion is limited (R-h).
- **Hotspot.** `LayoutEditor.tsx`, `EditorCanvas.tsx` and `RoomMap.tsx` are frequently edited UI files; check the board for concurrent tickets before planning.
- **140.3 coupling.** Until 140.3, nothing in production produces a null-`libraryKey` spec. A bug in the null branch is unreachable in production, so only the synthetic tests guard it. 140.3 must add a DB-to-render test, which its AC already has.

### Open questions
- **Q1.** Is a field rename `EditorState.footprints` → `specs` with its assertion in `editor-state.test.ts:597-623` acceptable under AC1? Default: yes, a rename only, recorded in the impl-log.
- **Q2.** Should A4's wrapper deletion be done fully here, or partially with a follow-up (R-h)? Default: partially.
- **Q3.** Should the renderer push anything to `unknown` for a custom item that has no art (placeholder by design)? Default: no.
- **Q4.** Should `paletteEntries()` (test-only, registry palette) be deleted? Default: keep it, move it to `registrySpecs`, and log a follow-up.

Files referenced:
- /home/user/simap/src/lib/sprites/placement.ts
- /home/user/simap/src/lib/sprites/item-art.ts
- /home/user/simap/src/lib/sprites/item-spec.ts
- /home/user/simap/src/lib/sprites/rotations.ts
- /home/user/simap/src/lib/layout-editor/draft.ts
- /home/user/simap/src/lib/layout-editor/palette.ts
- /home/user/simap/src/lib/layout-editor/place-tool.ts
- /home/user/simap/src/lib/layout-editor/tiles.ts
- /home/user/simap/src/lib/layout-editor/pointer-gesture.ts
- /home/user/simap/src/lib/layout-editor/editor-state.ts
- /home/user/simap/src/lib/layout-editor/save-run.ts
- /home/user/simap/src/lib/layout-editor/reachability.ts
- /home/user/simap/src/lib/layout-editor/floor-options.ts
- /home/user/simap/src/lib/layout-editor/switch-rotation.test.ts
- /home/user/simap/src/lib/map-items/footprints.ts
- /home/user/simap/src/lib/map-items/types.ts
- /home/user/simap/src/ui/roomlayout/RoomMap.tsx
- /home/user/simap/src/ui/roomlayout/EditorCanvas.tsx
- /home/user/simap/src/ui/roomlayout/LayoutEditor.tsx
- /home/user/simap/src/ui/roomlayout/ItemSwatch.tsx
- /home/user/simap/docs/spec-v1.md (:665-668, :769-812)
