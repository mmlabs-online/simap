# SIM-140.1 architect consult: catalog-driven ItemSpec lookup

## Findings

1. **Where the registry is read today (verified against current code).** `src/lib/validate/layout.ts`:
   - `spriteOk` reads `SPRITES` (the registry) at :138-144.
   - The rotation checks read `SPRITES.directional` and `rotationAllowed` (NS_ONLY) at :196-202.
   - Frame-exists checks via `resolveFrameKey` are at :211, :227, :257.
   - `REGISTRY[key].dir` is read at :234 and `REGISTRY[key].blocks` at :270.
   - `footprintAt` (:121) checks frame existence before it looks up the size.

   `src/lib/sprites/resolve-layout.ts` reads `REGISTRY[key].dir` at :111 and `.blocks` at :114. Two more spots have no lookup parameter today and always use the registry default:
   - `parseStoredFloors` at :49
   - the grid check at :72

   `src/lib/sprites/walk-path.ts` reads `REGISTRY[key].blocks` at :70/:79 and `.dir` at :77. The `seat-parts.ts` and `chairFor` calls to `resolveFrameKey` only build art keys, so they can stay.

2. **Two more gates are not in the ticket scope.** Both would refuse or drop a `libraryKey: null` item:
   - **`parseLayoutSave` → `checkLayoutBasics` (`layout.ts:207-219`, called from `src/app/api/rooms/[id]/layout/route.ts:35`).** It is registry-only and takes no lookup. A `custom.<n>` key is refused before `save.ts` ever runs.
   - **`parseStoredFloors` (`resolve-layout.ts:49`) and `save.ts:331` (`refuseNewHidden` → `resolveLayout` with defaults).** A custom floor item would make all of a room's stored floors fall back to the default floor. It would also wrongly trigger `layout_item_hidden`.

3. **`dir` does not need to be in the spec.** For any item that passes `spriteOk`, `REGISTRY[resolveFrameKey(s, r)].dir ?? ROTATION_TO_DIR[r]` always equals `ROTATION_TO_DIR[r]`:
   - Stored sprites are bases.
   - A directional frame is only picked when its `dir` matches.
   - Plain keys have `dir: null`.

   The only exception is unvalidated input such as a seat sprite `"desk.single.s"` going into `walkGrid`. Today that gets dir `s` at any rotation; with the spec lookup it would be skipped.

4. **`blocks` is stored per frame, but the spec stores it per base.** In `keys.json` every directional base I checked has the same `blocks` value in all four frames. That covers bin, cabinet, chair, chart, clock, cooler, desk.pair, desk.single, door, lamp, screen.projector and table.meeting. Per-frame `tiles` already do not matter, because sizes come from the rotation-0 lookup plus the 90/270 swap (`footprintAt`). This one assumption is what makes the change safe ("partial-wall `blocks`" in the ticket risk). In today's data the walls are all plain keys with `blocks: true` (`wall.t.e` is a plain key, not a direction).

5. **Rotations.** The current order is: `ROTATIONS.includes` → non-zero and not directional → `rotationAllowed` → frame exists. The first three all fail as `layout_bad_rotation`, the last as `layout_unknown_sprite`. Every directional base has all four frames (including the NS_ONLY `clock.wall` and `screen.projector`), so for library bases "allowed rotation ⇒ frame exists". The tests at `library.test.ts:133` partly check this. So `rotations = directional ? allowedRotations(base) : [0]` reproduces both codes.

6. **Group cannot drive behaviour for new items.** The spec (OQ-110, OQ-112, LAY-07 phase 3) says:
   - Custom items get a free-text group ("whatever group name the Admin types").
   - They are never desks or chairs.

   Today's checks key on group: `spriteOk` uses `FIXTURE_GROUPS.includes(group)`, and `anyDeskOrChair` uses `group === "desk" | "chair"`. If those stay group-based:
   - a custom item in a new group would fail validation;
   - a custom item in a group the Admin names "desk" would pass `checkLayoutBasics` as a seat.

   Also, the catalog's `group_name` column is the Admin's display group and can be renamed. It must never feed behaviour.

7. **Save and read use different fallbacks.** `save.ts:170` builds sizes from the catalog only, with no registry fallback. `layout.ts:212-215` and `RoomMap.tsx:144` use the catalog with a registry fallback. This difference has to survive the change. One subtle point: at save, a registry-only base without a catalog row (e.g. `desk.pair`) passes `spriteOk` and the rotation checks today, and only fails later on size. So `desk.pair` at rotation 45 is refused as `layout_bad_rotation` today. With a catalog-only spec lookup it becomes `layout_unknown_sprite`. Both are 422 refusals of an invalid save, but the code changes.

8. **Import cycle.** `map-items/library.ts` imports `validate/layout` (`spriteInfo`, `footprintOf`, `FIXTURE_GROUPS`). If the default lookup is built from `LIBRARY_ITEMS` and `validate/layout` imports it, that is a load-order cycle. The comment at `item-art.ts:6` names an older form of this cycle.

9. **Editor call sites need an adapter.** The editor and renderer (SIM-140.2 scope) pass `FootprintLookup` into exported validator functions:
   - `draft.ts` → `checkLayoutRules`, `seatPartsOf`, `fixturesOnDesks`
   - `editor-state.ts:162` and `save-run.ts:115` → `validateLayoutSave`
   - `reachability.ts:19` and `RoomMap.tsx:144` → `walkGrid`
   - `tiles.ts`, `place-tool.ts` and `pointer-gesture.ts` → `footprintAt`

   Changing these signatures outright would pull editor files into this ticket.

## Recommendations

**R-a. Put the type and the registry spec in a new leaf module, e.g. `src/lib/sprites/item-spec.ts`** (R1 pure lib; ticket note about a leaf module).
- It may import only `registry`, `rotations`, `frame-key` and `types`.
- Move `FIXTURE_GROUPS` and the `SPRITES` builder there. `validate/layout.ts` re-exports `FIXTURE_GROUPS`, `spriteInfo`, `footprintOf` and `registryFootprints` unchanged, so the editor and `library.ts` keep compiling.
- `library.ts` can import from the leaf. Neither `validate/layout` nor the leaf may import `library.ts`.

Proposed shape:
```ts
type ItemKind = "seat" | "chair" | "fixture" | "floor"; // same values as MapItemKind
type ItemSpec = { w: number; h: number; kind: ItemKind | null; group: string; directional: boolean;
  rotations: readonly Rotation[]; blocks: boolean; layer: Layer; libraryKey: string | null };
type ItemSpecLookup = (baseKey: string) => ItemSpec | null;
export const registrySpecs: ItemSpecLookup; // every PLACEABLE base, like SPRITES today
export function catalogSpecs(rows: {builtinKey; w; h}[], fallback?: ItemSpecLookup): ItemSpecLookup;
export function specsWithSizes(sizes: FootprintLookup, base = registrySpecs): ItemSpecLookup; // adapter
```

How `registrySpecs` is built:
- **`kind` comes from the registry group, applied the same way the current checks apply it** (finding 6):
  - `desk` → `seat`
  - `chair` → `chair`
  - group in `FIXTURE_GROUPS` → `fixture`
  - `floor` and not directional → `floor`
  - anything else → `null`
  - Then `spriteOk` becomes:
    - seat: `kind ∈ {seat, chair}` (basics) or `sprite === anchorKey` (rules)
    - fixture: `kind === "fixture"`
    - floor: `kind === "floor"`
  - This gives the same results for all registry bases, including `desk.pair` and the avatar and device keys. It also makes custom group names harmless.
- **`group`** is the registry group, kept for information only. Use `kind` and the door key check for behaviour. Never fill it from `group_name`.
- **`rotations`** is `directional ? allowedRotations(base) : [0]`. NS_ONLY stays in `rotations.ts` and applies to library rows only.
- **`blocks`, `layer`** come from the base's frames. Add a test that asserts they are the same across the frames of each base (finding 4).
- **`libraryKey`** is the base key. A future custom row has `null`.

**R-b. `catalogSpecs` takes only `w/h` from the catalog row and everything else from the registry spec.** A row with no registry spec returns `null` in 140.1. Give the row type an optional field for 140.3 now (`custom?: {kind, blocks, directional, layer}`), so 140.3 only fills it in. Call sites:
- `layout.ts:212`: `catalogSpecs(rows, registrySpecs)`.
- `save.ts:170`: `catalogSpecs(rows)` with no fallback (keep D67 / "no registry fallback").
- `save.ts:331`: pass the same lookup into `resolveLayout`.

**R-c. Use thin wrappers so the editor does not change in 140.1 (R4 scope).**
- Spec-based functions do the work: `checkLayoutRulesSpec`, `validateLayoutSaveSpec`, `footprintOfSpec(spec, rotation)`, `seatPartsOf`, `fixturesOnDesks`.
- The existing exported names keep their `FootprintLookup` signatures and delegate through `specsWithSizes(lookup)`. Their results are the same by construction.
- `resolveLayout` takes `ItemSpecLookup`.
- `walkGrid` takes `ItemSpecLookup`. Its two callers (`reachability.ts:19`, `RoomMap.tsx:144`) wrap with `specsWithSizes(...)`. That is two one-line edits; otherwise keep a wrapper.
- SIM-140.2 then moves the editor over and deletes the wrappers. Open a `debt` issue for that if 140.2 does not already list it.

**R-d. Add a spec lookup parameter to `checkLayoutBasics`, `parseLayoutSave` and `parseStoredFloors`** (finding 2):
- `checkLayoutBasics` and `parseLayoutSave`: default `registrySpecs`, so `route.ts` behaves the same. SIM-140.3 then has to decide whether the route pre-check uses the catalog or drops sprite checks before the DB. Record this in the ticket Handoff or a `debt` issue.
- `parseStoredFloors`: `resolveLayout` passes its lookup down.

**R-e. Inside the three modules, after R-c and R-d:**
- Replace the frame-exists checks (`resolveFrameKey(...) === null`) with `spec === null || !spec.rotations.includes(r)`.
- Replace `REGISTRY[key].dir ?? ROTATION_TO_DIR[r]` with `ROTATION_TO_DIR[r]`.
- Replace `REGISTRY[key].blocks` with `spec.blocks`.
- `footprintAt(spec, r)` swaps `w/h` for 90/270.
- Doors stay `fx.sprite === "door"`.

Then `validate/layout.ts` (outside the re-exported registry helpers), `resolve-layout.ts` and `walk-path.ts` no longer import `REGISTRY` or `resolveFrameKey` (AC 2). Add a small test that greps these three files' imports so AC 2 stays true.

**R-f. Golden tests (AC 1). Commit them before the refactor.**
- **Commit 1, on the old code:** snapshot tests whose snapshot files are committed.
- **Commit 2, the refactor:** must not touch `__snapshots__`. The reviewer checks this with the diff.

Corpus:
- (a) every one of the 77 `LIBRARY_ITEMS` × rotations {0, 90, 180, 270, 45} × a few positions, including edges and out of bounds, run through `checkLayoutRules`, `checkLayoutBasics`, `validateLayoutSave` and `resolveLayout` (single-item and pairwise overlap for blocking against non-blocking);
- (b) the existing scenes: `default-layout`, `signin-scene`, `small-world-scenes`, `app/dev/roommap/fixture`, through `resolveLayout` and `walkGrid` (serialize `blocked` as an array);
- (c) invalid edge inputs: `desk.pair` with no catalog row at rotations 0 and 45 (finding 7), `"desk.single.s"` as a sprite, `"wall.t.e"` at 90, `clock.wall` at 90, a variant key, an unknown key, a hidden floor in `parseStoredFloors`;
- (d) a catalog lookup with resized rows, e.g. `prop.mug` 3×1, through the `catalogSpecs` path, so size overrides are covered.

Also add one equivalence test: for each library row, `registrySpecs(k)` has the same `w`, `h`, `group`, `directional` and `kind` as `libraryItem(k)`.

**R-g. AC 3 synthetic tests use a fixture spec** (`libraryKey: null`, kind `fixture`, e.g. 3×2, `blocks` true and false, directional true and false). They should cover:
- validate: ok, bad rotation, overlap, on desk;
- `resolveLayout`: kept or dropped;
- `walkGrid`: blocked cells, swapped at 90.

Add one floor-kind entry through `parseStoredFloors`. No seat-kind synthetic test is needed, because OQ-112 means custom items are never anchors.

## Risks

- **Error code at save (finding 7).** A catalog-only spec lookup changes the 422 code for registry-only keys combined with a bad rotation. This is not user-visible on valid layouts. Golden (c) pins it, so the planner has to choose on purpose; see Q1.
- **Uniform `blocks` per base is an assumption about the data.** A later sprite pack could add a frame whose `blocks` differs. Without the uniformity test, that would silently move seats or fixtures.
- **Group versus kind.** If the implementer keeps the `FIXTURE_GROUPS` and group checks and just reads `spec.group`, the goldens still pass but 140.3 breaks. R-g only catches this if the synthetic entry uses a non-library group name, e.g. `"custom"`. Make it do so.
- **Snapshot regeneration hides regressions.** If commit 2 runs `-u`, the golden tests prove nothing (see R-f).
- **The adapter pattern (R-c) leaves two API surfaces for one ticket's time.** That is acceptable only if SIM-140.2 removes them; otherwise it becomes long-lived debt.
- **`walkGrid` on an unvalidated draft** (finding 3) behaves slightly differently for full frame keys used as sprites. The editor only places palette bases, so the risk is low; golden (c) records it.

## Open questions (planner can default)

1. **Save error-code edge (finding 7).** Should `layout_bad_rotation` be kept for registry-only, non-catalog keys at save?
   - Default: accept `layout_unknown_sprite` and pin it in golden (c). It is a 422 on an invalid save, no stored layout changes, and keeping the old code would need a second, size-less spec tier.
   - Alternative: `catalogSpecs(rows, registrySpecs, { sizes: "catalog-only" })`, returning the spec with `w/h` unknown.
2. **Route pre-check (`parseLayoutSave`).** In 140.1, keep it registry-only (default: yes, no behaviour change). Then 140.3 decides whether it gets the catalog or stops checking sprites before the DB. Should this be a `debt` issue now? Default: yes, label `project:simap`.
3. **Do `walkGrid` callers change in 140.1 (two one-line wraps) or keep a `FootprintLookup` overload until 140.2?** Default: the two one-line wraps. They are mechanical, and the renderer's behaviour does not change.
4. **Name and location.** Default: `src/lib/sprites/item-spec.ts`, with `kind` using the `MapItemKind` values and `layer` the registry `Layer`. The custom item "kind (furniture/wall/floor)" in the spec maps to `layer` plus `kind: fixture | floor`, not to `kind`. Write that mapping in the module's doc comment so 140.3 does not mix the two meanings.

