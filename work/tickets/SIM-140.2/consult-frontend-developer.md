# Consult — frontend-developer — SIM-140.2 (2026-12-07)

## Findings

**Renderer (src/lib/sprites/placement.ts, item-art.ts)**
- `buildDrawList` (placement.ts:182) takes `art.items` (LayoutItem rows) and nothing else. Library data comes straight from `REGISTRY` and `resolveFrameKey`: placement.ts:272, 312, 315, 327, 337, 350, 397-405 and 453. No `ItemSpecLookup` is passed in yet.
- Row art goes through `addRowItem` (placement.ts:292-346), which requires `libraryKey: string`. Callers pass `found.key` from `libraryOf` (placement.ts:397). For a custom row, `libraryOf` returns null when `resolveFrameKey` finds nothing, and the item is skipped and pushed to `unknown`. That is why a null-library entry is never drawn today.
- `resolveItemArt` (item-art.ts:67-96) takes `libraryKey: string`, and the library-frame step uses `p.frames[p.libraryKey]`. With `null` it must skip that step and the `unknown.push`, then return image, then package sprite, then placeholder.
- The placeholder branch (placement.ts:327-345) reads `REGISTRY[libraryKey]` for `layer`, `tiles` (`sub`) and `blocks`. These must come from `spec.layer`, `spec.blocks` and the footprint. For a null-library entry, `sub` should be false unless the footprint is sub-tile, and `key` has no registry entry. `Item.key` is used downstream: placement.ts:453 (`REGISTRY[found.key].dir`), :503 (`REGISTRY[deskArt.key]?.top`) and :640 (`REGISTRY[item.key].shadow`). Line 640 will throw for a key not in the registry, so it needs `?.`. The placeholder `Item` already carries `custom: choice` (placement.ts:342); check that downstream drawing keys on `custom` rather than on `key`.
- `addRowItem` computes the bottom-align `shift` with `REGISTRY[resolveFrameKey(row.builtinKey,0)].tiles` (placement.ts:312). This should become the library footprint from `spec.libraryKey`, with the `shift` branch skipped when `libraryKey` is null (the library-frame choice cannot occur then).
- The floor path (placement.ts:348-394) uses `libraryKey = resolveFrameKey(zone.sprite,0)` and drops the zone if it is null. It needs `spec.libraryKey` and `spec.kind === "floor"` instead. Null library plus a row resolves to image or placeholder via `resolveItemArt`, which already handles the loop. The `lookup(zone.sprite,0)` fallback for the no-row case stays unchanged.
- The sort tiers (placement.ts:586-594) read `i.layer`, `i.blocks` and `i.sub` from `Item`. If `Item` is filled from the spec (layer, blocks), "sort tier by its kind" follows automatically. The AC wording "tier by its kind" really means layer (wall layer) plus blocks. Wall kind maps to `layer: "wall"`, so it is not a host and has no `sub` tier.
- `itemArtDir` (item-art.ts:44) uses `item.kind === "floor" || !item.directional` from the row. D66/OQ-48 "never rotated art" is already satisfied for non-directional rows. A row that is directional but has a null library entry still gets its direction art (not rotated art), which is fine.

**Editor (src/lib/layout-editor)**
- Every op takes `FootprintLookup` (about 15 signatures, default `registryFootprints`). `editor-state.ts:66` keeps it as `state.footprints`, and `editorFootprints` (editor-state.ts:105) builds it with `catalogFootprints([...palette, ...layoutItems], registryFootprints)`.
- Library-only reads that bypass the lookup:
  - draft.ts:215 `spriteInfo(i.sprite)?.directional` (turnable)
  - draft.ts:222 `nextRotation(i.sprite, …)` and draft.ts:251 `rotationAllowed(sprite, r)`. Both take the base key and use the hard-coded `NS_ONLY` set (rotations.ts:5-25). They must switch to `spec.rotations` (cycle through `spec.rotations`; the same for NS_ONLY, which gives `[0,180]`, and `[0]` when not directional).
  - place-tool.ts:53 `FIXTURE_GROUPS.includes(spriteInfo(...).group)`. This is the "is it a fixture" check; it should be `spec.kind === "fixture"` and non-null. `group` is information only per item-spec.ts:14, so this must not be kept.
  - place-tool.ts:80 `footprintAt(sprite,0,lookup)`, which calls `resolveFrameKey` and returns null for a null-library key (the preview falls back to 1x1). Replace with `footprintOfSpec(spec, 0)`.
  - tiles.ts:33, 46 use `footprintAt`, which returns null without a registry frame and falls back to `[1,1]`. A custom 2x1 item would have the wrong hit box. This is not in the ticket's file list but is needed for the AC "places and rotates such an entry".
  - palette.ts:27, 36-37, 102 use `spriteInfo` and `FIXTURE_GROUPS`. `paletteEntries()` is registry-derived (LIBRARY_ITEMS), and `catalogPalette` (palette.ts:48-70) already uses `i.kind`, `i.group` and `i.directional` from the DTO. Only palette.ts:102 (seat-set anchor `directional`) is a registry lookup. The ticket lists palette.ts:27/36/102, so migrate them to the lookup, or leave them for the seed set (low risk).
- Validators already take `ItemSpecLookup` via `specsWithSizes(lookup)`. Examples are `validateLayoutSave` and `checkLayoutRules` (validate/layout.ts:125, 205, 284, 407) and reachability.ts:20. `specsWithSizes` keeps registry behaviour (directional, rotations, kind) and only overrides the size. It cannot represent a null-library entry, because `base = registrySpecs` returns null for it (item-spec.ts:174). So the editor cannot carry a custom spec until `catalogSpecs` fills `custom` (SIM-140.3). In this ticket, AC 2 and AC 3 can be tested only with a hand-built `ItemSpecLookup`, which means the editor ops must accept an `ItemSpecLookup` directly.
- Floor: `floorOptions` (floor-options.ts:8-22) and `FloorPicker` (FloorPicker.tsx) take `LayoutItem` rows with `kind === "floor"` from the DTO. They do not touch `REGISTRY`. `setFloor` (draft.ts:329) validates through `checked(..., lookup)` and the validator's `spec.kind === "floor"` check (validate/layout.ts:92). FloorPicker needs no change for the data flow. The only floor-zone work is the renderer path above (placement.ts:348).

**Client data flow**
- Clients already have the rows: `items` (layout rows) reach `RoomMap` (RoomMap.tsx:147, 185) and `EditorCanvas` (EditorCanvas.tsx:100). The editor also has `state.palette` and `state.layoutItems`, merged in `editorItems` and `editorFootprints` (editor-state.ts:97-110).
- Today the server builds `catalogSpecs` from `{builtinKey,w,h}` rows only (server/layout/layout.ts:212, server/layout/save.ts:170). A `MapItemDto` / `LayoutItem` already carries `kind`, `directional`, `group` and `w`/`h` (types.ts:23, layout.ts:64) but has no `blocks`, `layer` or custom `libraryKey`. This ticket needs no API change. Until SIM-140.3 extends the DTO, `catalogSpecs(rows, registrySpecs)` suffices. Do not add DTO fields here (scope).

## Recommendations

1. Add an optional `specs?: ItemSpecLookup` to the `art` options of `buildDrawList` (placement.ts:188), defaulting to `catalogSpecs(art.items ?? [], registrySpecs)`. Library-only callers (signin-scene.ts:49, small-world-scenes.ts:185) then get registry behaviour with no change. Replace `REGISTRY[...]` reads in `addRowItem`, `addItem`, the floor loop and `libraryOf` with `spec.libraryKey / layer / blocks / w,h`. This satisfies AC 1 and AC 2.
2. In `resolveItemArt`, make `libraryKey: string | null`. With null, skip the library-frame step and the `unknown.push`, and return the placeholder (item-art.ts:93-95).
3. In `libraryOf` (placement.ts:397), a row with a null library key must not be skipped. Return `{key: null}` and let `addRowItem` draw it. `seatParts` and `chairFor` use the key, so keep null library keys to fixtures and floors only (OQ-110/112 keep seats on library keys).
4. Editor: change the ops' `lookup` parameter type to `ItemSpecLookup`, keep `state.footprints` as the single source (renamed `specs`), and derive the size lookup where needed with a thin `sizeOf(specs)`. Then:
   - rotate: `spec.directional`, `spec.rotations`
   - place: `spec.kind === "fixture"`
   - preview and `tiles.ts`: `footprintOfSpec`
   Rewrite `nextRotation` and `rotationAllowed` to take `rotations`.
   - A shim, if "editor tests unchanged" is firm: accept `FootprintLookup | ItemSpecLookup` via a wrapper `toSpecs(lookup)` that uses `specsWithSizes`. The two function types are indistinguishable at runtime (both are `(key) => X | null`), so overloading by arity or shape is not possible. Choose between a mechanical test edit (a helper `sizes → specsWithSizes(sizes)`) and a new parallel parameter.
5. Performance: build the lookup once per input change, not per render or per call.
   - `catalogSpecs` builds a `Map` of the rows, so call it inside `useMemo` or in the reducer state (the editor does this already; `initEditor` and the `catalog` action rebuild it at editor-state.ts:117 and 304).
   - `RoomMap` should `useMemo` `catalogSpecs(items)` (today it builds `specsWithSizes(catalogFootprints(...))` inside the grid memo, RoomMap.tsx:147). Pass the same memoised lookup to `walkGrid` and `buildDrawList`.
   - `placementPreview` and `dragPreview` run on pointer move, so avoid `specsWithSizes(lookup)` inside them (each call allocates a spec per lookup). Use the memoised lookup.
   - `catalogSpecs` spreads an object per key (item-spec.ts:163), which is cheap once. Add a `WeakMap<rows, lookup>` cache if tests call it in loops.
6. Tests:
   - Golden `buildDrawList`: snapshot the full op list (`JSON`) for the current fixtures (the signin scene and the `placement.test.ts` fixtures with rows, floors, shapes and devices) captured BEFORE the refactor, and compare after (the repo has the pattern in `validate/layout.golden-harness.ts` and `layout.golden.test.ts`). Commit the snapshot in the first commit, then refactor so it stays green. Also snapshot the library: all placeable keys at 4 rotations, with and without rows.
   - New cases with a hand-built lookup (a `libraryKey: null` spec):
     - image drawn 1:1 bottom-left
     - package frame bottom-aligned
     - placeholder at footprint size
     - never rotated: draw at rotation 90 and compare the art op
     - sort tier: wall layer vs furniture layer
     - floor kind through the floor loop
   - Editor tests (draft.ts, place-tool, palette): a non-directional entry rotates to `[0]` only (`rotateItems` refuses with `layout_bad_rotation`); a directional entry cycles `spec.rotations`; the existing tests must still pass.

## Risks
- placement.ts:640 `REGISTRY[item.key].shadow` and :503 `REGISTRY[deskArt.key]?.top` are unguarded for a non-registry key; a custom key will throw unless guarded.
- `tiles.ts` and `placementPreview` use `footprintAt`, which needs a registry frame. A custom item keeps a wrong 1x1 hit box and ghost unless migrated. It is outside the ticket's file list (R4), so either include it explicitly or record it as a follow-up.
- `specsWithSizes` and `catalogSpecs` return null for any key without a registry spec (item-spec.ts:107-110, 174). Custom specs cannot enter the editor or renderer in production before SIM-140.3. This ticket is therefore only testable through injected lookups; say so in the plan.
- Memoisation: a lookup rebuilt on each render breaks `useMemo` dependencies in `EditorCanvas` (:103, :109-125) and re-runs `buildDrawList`. Build it from state, not inline in JSX.
- `palette.ts` `paletteEntries()` seeds from LIBRARY_ITEMS and is registry-only; moving it to a lookup risks changing palette order or content (golden test it first).

## Open questions
1. Keep the ops' `lookup` parameter name and add `ItemSpecLookup` support, or rename (a larger test diff)? Preference: change the type, rename in a single mechanical commit.
2. Is `tiles.ts` (hit boxes) in scope? It is required for correct placement of custom entries, but is not in the ticket's scope list.
3. Should `buildDrawList` take `specs` explicitly or derive it from `art.items` (recommended: optional `specs`, default derived)?
4. A null-library entry: `sub` is false (`tiles === null` is not applicable); is a sub-tile custom item (a footprint under 1 tile) possible? It looks not, because w and h are at least 1.

Files: /home/user/simap/src/lib/sprites/placement.ts, /home/user/simap/src/lib/sprites/item-art.ts, /home/user/simap/src/lib/sprites/item-spec.ts, /home/user/simap/src/lib/sprites/rotations.ts, /home/user/simap/src/lib/layout-editor/{draft,palette,place-tool,tiles,editor-state,floor-options}.ts, /home/user/simap/src/ui/roomlayout/{RoomMap,EditorCanvas,FloorPicker}.tsx, /home/user/simap/src/lib/validate/layout.golden-harness.ts (golden pattern).
