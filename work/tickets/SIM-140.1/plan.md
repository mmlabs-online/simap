Status: READY

# Plan — SIM-140.1: Catalog-driven item spec for the validator, layout read and walk grid (no behaviour change)

## Scope summary
- Ticket goal: "Replace the sprite-registry reads in the layout validator, `resolveLayout` and the walk grid with one
  catalog-driven item spec lookup, so a catalog row without a library entry (LAY-07 phase 3) can later be validated,
  read and walked. Behaviour for every existing layout stays identical."
- Ticket scope: "A pure `src/lib` `ItemSpec` lookup `{ w, h, kind, group, directional, rotations, blocks, layer,
  libraryKey | null }`; library rows built from the library + registry exactly as today (extends/replaces
  `FootprintLookup`)." / "Thread it through `src/lib/validate/layout.ts` (sprite ok, rotation, unknown sprite,
  blocking, seat parts), `src/lib/sprites/resolve-layout.ts` and `src/lib/sprites/walk-path.ts`; `resolveFrameKey`
  stays only as the library-art resolver." / "Server callers (`src/server/layout/layout.ts`, `save.ts`) build the
  lookup from the catalog rows they already read."
- Out of scope (ticket): "Renderer and editor (SIM-140.2)"; "Any custom row, column or migration (SIM-140.3)".
- `docs/spec-v1.md` LAY-07 Phase 3 (:783-785): "Placed fixtures reference it exactly as they reference a library item
  (D67), so saved layouts, the validator, `resolveLayout` and the editor treat it like any catalog row." (:802-804):
  "placement, rotation (directional items only, else rotation 0), bounds, overlap and 'no fixture on a desk tile'
  follow its catalog size, kind and blocks." (:800-801, OQ-112): "A new item ... is never a desk or chair ... whatever
  group name the Admin types." (:810-811): "library rows keep their behaviour from the sprite library, new rows store
  kind, blocks and directional; no saved layout changes."
- `work/decisions.md` D151: "the Admin picks kind (furniture / wall / floor), blocks (default yes; floors never block)
  and directional (default no) at creation, fixed afterwards; ... new items are never desks or chairs". D66 (7): "size
  is for rotation 0 and 90°/270° swap w and h; ... the validator, `resolveLayout`, placement and editor take footprints
  from the catalog." D67 (3): "items placed on a saved room layout reference their catalog row".
- `CLAUDE.md` R1 (pure lib), R4 (stay inside the plan). No R2/R6/R7 surface changes in this ticket (no migration, no
  query or route change).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Golden tests over the real library (all 77 rows) and the existing layout fixtures: validator results, `resolveLayout` output and walk grids are identical before and after. | `src/lib/validate/layout.golden.test.ts` and its committed `__snapshots__/layout.golden.test.ts.snap` land in **commit 1 on the old code** (green there). In commit 2 (the refactor) `git diff <commit1>..HEAD -- src/lib/validate/__snapshots__ src/lib/validate/layout.golden.test.ts` is **empty**; only `src/lib/validate/layout.golden-harness.ts` changes. `pnpm test` green with `CI=true` (no snapshot writes). The test asserts `LIBRARY_ITEMS.length === 77`. |
| 2 | No module in the validator, resolver or walk grid reads `REGISTRY` / `spriteInfo` for behaviour except through the lookup (library rows). | `src/lib/sprites/item-spec.test.ts › "validator, resolver and walk grid import no registry readers"` reads the three source files and fails if any non-re-export line names `REGISTRY`, `PLACEABLE_ENTRIES`, `resolveFrameKey`, `spriteInfo`, `SPRITES`, `rotationAllowed` or imports `@/lib/sprites/registry` / `./registry`. Reviewer also reads the diff. |
| 3 | A lookup entry with `libraryKey: null` validates, resolves and walks by its own `w/h/blocks/directional` (unit tests with a synthetic entry). | `src/lib/sprites/item-spec.test.ts › describe("synthetic libraryKey: null entry")` (cases listed in *Tests to write*), group `"custom"` so group-based checks would fail it. |
| 4 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` green (existing `src/server/layout/layout.db.test.ts` unchanged, incl. `:529` clock.wall 90° → `layout_bad_rotation`). |

## Ming verification after merge
None. The ticket is a no-behaviour-change refactor; nothing an Admin or member sees changes.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/item-spec.ts` (new) | Leaf module: `ItemKind`, `ItemSpec`, `ItemSpecLookup`, `registrySpecs`, `catalogSpecs`, `specsWithSizes`, `footprintOfSpec`; moved from `validate/layout.ts`: `FIXTURE_GROUPS`, the `SPRITES` builder, `spriteInfo`, `footprintOf`, `FootprintLookup`, `registryFootprints`, legacy `footprintAt` (body unchanged). Imports only `./registry`, `./rotations`, `./frame-key`, `./layout` (type), `./types` (type). Doc comment with the phase-3 kind mapping (see Approach 1). | Scope bullet 1; leaf module per ticket note (`item-art.ts:6` cycle) | no |
| `src/lib/sprites/item-spec.test.ts` (new) | Unit tests: registry invariants, library equivalence, `catalogSpecs`/`specsWithSizes`, AC 2 import guard, AC 3 synthetic entry. | AC 2, AC 3, R5 | no |
| `src/lib/validate/layout.ts` | `:55-125` moved out and re-exported unchanged; `spriteOk` (:138-144), rotation checks (:196-202), frame checks (:211, :227, :257), `dir` (:234), `blocks` (:270) go through the spec; new spec functions + legacy wrappers (Approach 3-4); `checkLayoutBasics`/`parseLayoutSave` take an optional spec lookup (default `registrySpecs`). | Scope bullet 2 | no |
| `src/lib/sprites/resolve-layout.ts` | `parseStoredFloors(raw, w, h, specs = registrySpecs)` (:32, :49); `resolveLayout(..., specs: ItemSpecLookup = registrySpecs)` (:60-64); grid check (:72), `take` (:99-114) through the spec; `parseStoredFloors` call (:186) passes `specs`. Drop `REGISTRY`/`resolveFrameKey` imports (:12-14). | Scope bullet 2 | no |
| `src/lib/sprites/walk-path.ts` | `walkGrid(layout, specs: ItemSpecLookup, shapes)`; :65-79 through the spec; doors stay `fx.sprite === "door"`. Drop `REGISTRY`/`resolveFrameKey` imports (:4-5). | Scope bullet 2 | no |
| `src/server/layout/layout.ts` | :5, :15, :212-215 → `catalogSpecs(rows, registrySpecs)`. | Scope bullet 3 | no |
| `src/server/layout/save.ts` | :2, :6, :168-171 → `checkLayoutRulesSpec(..., catalogSpecs(rows))` (no fallback, keeps "No registry fallback" :167). :331 unchanged (default `registrySpecs`). | Scope bullet 3 | no |
| `src/lib/layout-editor/reachability.ts` | :19 one-line wrap `walkGrid(..., specsWithSizes(lookup), ...)`; import. | `walkGrid` signature change (consult Q3 default) | no |
| `src/ui/roomlayout/RoomMap.tsx` | :144 one-line wrap `walkGrid(layout, specsWithSizes(catalogFootprints(items ?? [], registryFootprints)), seatShapes)`; import. | same | no |
| `src/lib/validate/layout.golden.test.ts` (new, commit 1) | Golden corpus (Tests to write G1-G4) via the harness; `toMatchSnapshot`. | AC 1 | no |
| `src/lib/validate/layout.golden-harness.ts` (new, commit 1; the only golden file changed in commit 2) | Adapters `rules/basics/save/resolve/walk/floors` for lookup modes `registry`, `read(rows)`, `saveMode(rows)`. Commit 1: old API (`registryFootprints`, `catalogFootprints(rows, registryFootprints)`, `catalogFootprints(rows)`). Commit 2: new API (`registrySpecs`, `catalogSpecs(rows, registrySpecs)`, `catalogSpecs(rows)`, spec functions). | AC 1 (lets the snapshot stay untouched) | no |
| `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` (new, commit 1, never edited after) | Generated by Vitest in commit 1. | AC 1 | no |

No file matches a High path in `loop.config.md`. `src/server/http/org-scope` is only imported, not edited.
Files not touched: `src/lib/map-items/footprints.ts`, `library.ts` (keep importing `FIXTURE_GROUPS`, `footprintOf`,
`spriteInfo` from `@/lib/validate/layout` via the re-exports; switching `library.ts` to import from the leaf is allowed
but not required), all editor files (`draft.ts`, `editor-state.ts`, `save-run.ts`, `tiles.ts`, `place-tool.ts`,
`pointer-gesture.ts`, `palette.ts`), `src/app/api/rooms/[id]/layout/route.ts`.

## Data model / migration
None. No schema change (SIM-140.3 owns custom rows/columns).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
None. `PUT/POST` layout routes keep their contract. One accepted internal edge (Assumption A1): an invalid save that
contains a registry-only key without a catalog row (e.g. `desk.pair`) and also a bad rotation is refused with 422
`layout_unknown_sprite` instead of 422 `layout_bad_rotation`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| **Commit 1 (old code, must be green before the refactor)** | |
| `layout.golden.test.ts › G1 library × rotation × position` | Every `LIBRARY_ITEMS` key (assert 77) × rotations {0, 90, 180, 270, 45} × positions {(0,0), (5,5), (w-1,h-1) out of bounds} in a 10×8 room, as a fixture and as a seat (standard shape; `chair.office` also with a chair-only shape): `checkLayoutBasics`, `checkLayoutRules` with `registry`, `read(LIB)` and `saveMode(LIB)` lookups, `validateLayoutSave` (registry default), `resolveLayout` (single item, `read(LIB)`) output. One compact line per case. |
| `layout.golden.test.ts › G2 overlap blocking vs non-blocking` | Each library fixture placed on the same tile as `cabinet.filing` (blocking) and as `clock.wall` (non-blocking), and next to a `desk.single` seat (fixture-on-desk), through `checkLayoutRules` (`registry`, `saveMode(LIB)`) and `resolveLayout` (`read(LIB)`: which items are kept). |
| `layout.golden.test.ts › G3 scenes` | `defaultLayout(...)` (a few seat counts), `SIGNIN_SCENE`, every `WORLD_LAYOUTS` room, `DEMO_LAYOUT` (`src/app/dev/roommap/fixture.ts`): fed back as stored rows through `resolveLayout` (`registry` and `read(LIB)`), and through `walkGrid` (`read(LIB)`; `blocked` serialized as an array, plus `entries`, `chairs`, `spots`). |
| `layout.golden.test.ts › G4 invalid edges` | `desk.pair` seat/fixture at rotation 0 (all modes), `"wall.t.e"` at 90, `clock.wall` and `screen.projector` at 90 and 270, a variant key, `"nope"`, `"__proto__"`, `"constructor"`, a directional frame key `"desk.single.s"` as a sprite through the validator and `resolveLayout`, `parseStoredFloors` with a valid floor, a non-floor sprite, a directional key, a zone out of bounds, and a malformed zone. **Excluded on purpose** (they change by design, covered in commit 2 below): `desk.pair` at rotation 45 through `saveMode`; any layout fed to `walkGrid` with a sprite that is not a base key or a rotation the validator refuses. |
| `layout.golden.test.ts › G5 resized catalog` | `LIB` with `prop.mug` 3×1, `screen.projector` 3×1 (NS-only directional) and `bin.trash` 2×1 (four-way directional; every library fixture is resizable, `library.ts:41`): G1 subset for those keys at all rotations through `read` and `saveMode`, plus one `resolveLayout` and one `walkGrid` scene using them. |
| **Commit 2 (refactor)** | |
| `item-spec.test.ts › registry invariant: every base has a frame, blocks and layer equal across its allowed rotations` | For every key with `registrySpecs(k) !== null` and every `r` in `spec.rotations`: `resolveFrameKey(k, r) !== null`, `REGISTRY[frame].blocks === spec.blocks`, `REGISTRY[frame].layer === spec.layer`; for directional bases also for all four rotations (consult finding 4/5). |
| `item-spec.test.ts › registrySpecs matches the library for all 77 rows` | `w`, `h`, `group`, `directional`, `kind` equal `libraryItem(k)` (kind seat/chair/fixture/floor). |
| `item-spec.test.ts › kind mapping` | `desk.single`/`desk.pair` → seat, `chair.office` → chair, each `FIXTURE_GROUPS` group → fixture, `floor.wood` → floor, an avatar/device key → `null`; `rotations` is `[0]` for non-directional, `[0, 180]` for `clock.wall`/`screen.projector`, four otherwise; `libraryKey === k`. Variant keys and `"desk.single.s"` → `null`. |
| `item-spec.test.ts › catalogSpecs` | Row size overrides `w/h`, everything else from the registry; a key without a row → fallback or `null`; a row whose key has no registry spec → `null`; `"__proto__"`/`"constructor"` → `null`. |
| `item-spec.test.ts › specsWithSizes` | `null` when the size lookup or the base is `null`; otherwise the registry spec with the lookup's size. |
| `item-spec.test.ts › ItemKind equals MapItemKind` | `expectTypeOf<ItemKind>().toEqualTypeOf<MapItemKind>()`. |
| `item-spec.test.ts › validator, resolver and walk grid import no registry readers` | AC 2 guard (see AC table). |
| `item-spec.test.ts › synthetic libraryKey: null entry` | Lookup = `registrySpecs` plus `custom.1` `{w:3,h:2,kind:"fixture",group:"custom",directional:false,rotations:[0],blocks:true,layer:"furniture",libraryKey:null}`, `custom.2` (same, `blocks:false`), `custom.3` (directional, rotations all four, blocks true), `custom.4` floor kind. Cases: **validate** — `custom.1` at 0 ok; at 90 `layout_bad_rotation`; `custom.3` at 90 ok with swapped 2×3 bounds (`layout_out_of_bounds` at the edge where 3×2 would fit); `custom.1` overlapping `cabinet.filing` → `layout_overlap`, `custom.2` overlapping → ok; `custom.1` on a desk tile → `layout_fixture_on_desk`; `custom.1` as a seat → `layout_unknown_sprite` (basics and rules); `custom.4` as a floor zone ok, `custom.1` as a floor → `layout_unknown_sprite`. **resolveLayout** — `custom.1` kept; a second overlapping `custom.1` dropped; `custom.2` overlapping kept. **walkGrid** — `custom.1` blocks its 3×2 cells, `custom.3` at 90 blocks 2×3, `custom.2` blocks none. **parseStoredFloors** — a zone with `custom.4` kept with the lookup, default floor without it. |
| `item-spec.test.ts › intended edge changes` | `checkLayoutRulesSpec` with `catalogSpecs(LIB_ROWS)` (no fallback): `desk.pair` at rotation 45 → `layout_unknown_sprite` (was `layout_bad_rotation`; comment names the old code and Assumption A1). |

Existing tests that must stay green unchanged: `src/lib/validate/layout.test.ts`, `src/lib/sprites/resolve-layout.test.ts`,
`walk-path.test.ts`, `src/lib/map-items/library.test.ts`, `footprints.test.ts`, `src/server/layout/save.test.ts`,
`src/app/api/rooms/[id]/layout/route.test.ts`, all `src/lib/layout-editor/*.test.ts`.

## Approach
1. **Commit 1 — goldens on the old code.** Add `layout.golden-harness.ts` (old API) and `layout.golden.test.ts`
   (G1-G5); run `pnpm test` once to write `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`; commit both
   plus the snapshot. Serialize compactly (one string per case, e.g. `fixture plant.large r90 @5,5 rules/save → ok`)
   so the snapshot stays reviewable. LIB rows = `LIBRARY_ITEMS.map(({builtinKey,w,h}) => ({builtinKey,w,h}))`.
2. **Create `src/lib/sprites/item-spec.ts`** (consult R-a, R-b):
   - `type ItemKind = "seat" | "chair" | "fixture" | "floor"` (same values as `MapItemKind`; no import from
     `map-items` to keep the leaf a leaf; the type test pins equality).
   - `type ItemSpec = { w; h; kind: ItemKind | null; group: string; directional: boolean; rotations: readonly Rotation[];
     blocks: boolean; layer: Layer; libraryKey: string | null }`; `type ItemSpecLookup = (baseKey: string) => ItemSpec | null`.
   - Move `FIXTURE_GROUPS`, `SPRITES`, `spriteInfo`, `footprintOf`, `FootprintLookup`, `registryFootprints`,
     `footprintAt` here verbatim.
   - `registrySpecs`: a `Map` over every `SPRITES` base (same set as today, incl. `desk.pair`, avatar/device keys):
     `w/h = registryFootprints(k)`; `kind` = desk→seat, chair→chair, group in `FIXTURE_GROUPS`→fixture,
     floor && !directional→floor, else `null`; `group` = registry group (information only); `rotations =
     directional ? allowedRotations(k) : [0]`; `blocks`, `layer` from `resolveFrameKey(k, 0)` (fall back to the first
     allowed rotation's frame); `libraryKey = k`. Lookup uses `Map.get` (no prototype keys).
   - `catalogSpecs(rows: readonly { builtinKey: string; w: number; h: number; custom?: { kind; blocks; directional;
     layer } }[], fallback?: ItemSpecLookup)`: a row with a registry spec → `{ ...spec, w, h }`; a row without one →
     `null` in 140.1 (`custom` is typed but ignored; a doc comment says 140.3 fills it); no row → `fallback?.(k) ?? null`.
   - `specsWithSizes(sizes: FootprintLookup, base = registrySpecs)`: `base(k)` and `sizes(k)` both non-null →
     `{ ...spec, w, h }`, else `null`.
   - `footprintOfSpec(spec, r)`: `[w,h]`, swapped for 90/270.
   - Doc comment: phase-3 "kind (furniture/wall/floor)" maps to `layer` (`furniture`/`wall`/`floor`) plus
     `kind: "fixture" | "floor"`, never to `ItemSpec.kind` values `seat`/`chair` (OQ-110, OQ-112). `group` never
     drives behaviour and is never filled from the catalog `group_name`.
3. **`validate/layout.ts`** (consult R-c, R-d, R-e):
   - Re-export the moved names: `export { FIXTURE_GROUPS, spriteInfo, footprintOf, registryFootprints, footprintAt,
     type FootprintLookup } from "@/lib/sprites/item-spec"`.
   - `spriteOk(kind, sprite, seatRule, spec)`: `spec === null` → false; seat → `seatRule(item, spec)` where
     `anyDeskOrChair = spec.kind === "seat" || spec.kind === "chair"` and `shapeAnchor` unchanged (sprite equals the
     anchor key, spec non-null); floor → `spec.kind === "floor"`; fixture → `spec.kind === "fixture"`.
   - Rotation checks, same order and codes: not in {0,90,180,270} → bad; `r !== 0 && !spec.directional` → bad;
     `!spec.rotations.includes(r)` → bad.
   - Frame checks (:211, :227, :257) → `spec === null || !spec.rotations.includes(r)` → `layout_unknown_sprite`.
   - `seatParts` dir → `ROTATION_TO_DIR[r]` (consult finding 3; `ROTATION_TO_DIR` is a constant table, import allowed).
   - `blocks` → `spec.blocks`. Footprints → `footprintOfSpec`.
   - New spec functions: `checkLayoutRulesSpec(layout, specs)`, `checkLayoutBasics(layout, specs = registrySpecs)`,
     `validateLayoutSaveSpec(body, specs, shapes)`, `seatPartsOfSpec`, `fixturesOnDesksSpec`,
     `parseLayoutSave(body, specs = registrySpecs)`.
   - Legacy names keep their exact signatures and delegate: `checkLayoutRules(layout, lookup = registryFootprints)` →
     `checkLayoutRulesSpec(layout, specsWithSizes(lookup))`; same for `validateLayoutSave`, `seatPartsOf`,
     `fixturesOnDesks`. Update the doc comment at :239-240 ("blocking, direction and chairs stay on the registry").
4. **`resolve-layout.ts`**: lookup param becomes `specs: ItemSpecLookup = registrySpecs`; `take` uses
   `checkLayoutRulesSpec(..., specs)`, `spec = specs(p.sprite)`, `footprintOfSpec`, `ROTATION_TO_DIR[rot]`,
   `spec.blocks`; the grid check (:72) and `parseStoredFloors` use `checkLayoutRulesSpec` with `specs`.
5. **`walk-path.ts`**: `walkGrid(layout, specs: ItemSpecLookup, shapes)`; skip an item when `spec === null ||
   !spec.rotations.includes(rotation)`; `spec.blocks || isDoor`; seat dir `ROTATION_TO_DIR[seat.rotation]`. Update
   the doc comment at :40-43.
6. **Callers**: `reachability.ts:19`, `RoomMap.tsx:144` wrap with `specsWithSizes(...)`; `server/layout/layout.ts:212`
   → `catalogSpecs(rows, registrySpecs)`; `save.ts:168-171` → `checkLayoutRulesSpec(..., catalogSpecs(rows))`;
   `save.ts:331` unchanged (default `registrySpecs`, identical to today; see A3).
7. **Commit 2 harness switch**: change only `layout.golden-harness.ts` to the new API. Run `pnpm test` with `CI=true`
   (no snapshot writes); never `-u`. Add `item-spec.test.ts`.
8. Run all Checks. Record in `impl-log` the diff check of step 7.

Rules applied: R1 (all new logic in `src/lib`, no server import; UI imports only `src/lib`); R4 (editor files and
the route untouched; two one-line `walkGrid` wraps are the only renderer/editor edits); R5 (tests above).

## Specialist input used
`consult-software-architect.md`:
- Adopted: findings 1-9; R-a (leaf `src/lib/sprites/item-spec.ts`, moved helpers re-exported); R-b (`catalogSpecs`,
  `w/h` from the row, optional `custom` field typed for 140.3); R-c (spec functions + legacy wrappers); R-d (spec
  param on `checkLayoutBasics`, `parseLayoutSave`, `parseStoredFloors`, defaults `registrySpecs`); R-e; R-f (goldens
  in commit 1, snapshots untouched after); R-g (synthetic entry with group `"custom"`); equivalence test.
- Adapted: R-f corpus (c) — the two inputs that change by design (save-mode `desk.pair` at 45; `walkGrid` with
  non-base sprites or refused rotations) are excluded from the snapshot and pinned with explicit tests in commit 2,
  otherwise commit 2 would have to edit the snapshot. Added a harness file so the golden test file itself does not
  change between commits. Added rotations to the registry invariant test (frame exists for each allowed rotation),
  which makes `rotations` replace the frame check safely.
- Rejected: R-b "save.ts:331 pass the same lookup into `resolveLayout`". The save lookup holds only the submitted
  keys; with it, `parseStoredFloors` would fall back to the default floor whenever the stored floors contain a key not
  in this save, and `refuseNewHidden` would refuse a valid save with `layout_item_hidden`. Keeping the default
  `registrySpecs` is identical to today. Custom floors there are 140.3's concern (debt item D2 below).
- Open questions: Q1-Q4 taken at their defaults (A1, A2, A4, A5).

## Assumptions
- **A1 (consult Q1, default).** At save, a registry-only key without a catalog row (only `desk.pair` and
  non-library keys today) is refused as `layout_unknown_sprite` at the sprite step, so an invalid save that also has a
  bad rotation changes its 422 code from `layout_bad_rotation` to `layout_unknown_sprite`. Valid layouts and stored
  data are unaffected. Pinned by `item-spec.test.ts › intended edge changes`.
- **A2 (consult Q2, default).** `parseLayoutSave` in `route.ts` stays registry-only (default `registrySpecs`). The
  orchestrator opens a `debt` issue (labels `debt`, `project:simap`) in the spaceM workspace repo: "SIM-140.3:
  decide whether the layout route pre-check (`parseLayoutSave`) gets the catalog or stops checking sprites before the
  DB; otherwise `custom.<n>` keys are refused at the route."
- **A3.** Floors at save: with `catalogSpecs(rows)` a floor sprite needs a catalog row. Every key that passes the floor
  check today (non-directional `floor` group base) is a `LIBRARY_ITEMS` row (`library.ts:60`), the seed SQL is kept in
  sync with `LIBRARY_ITEMS` (`src/server/map-items/sql-sync.test.ts`), and `save.ts:142-146` runs `map_items_seed`
  before the catalog read, so the row exists. Same reasoning for seats and fixtures, which already needed a catalog
  size. `save.ts:331` keeps `registrySpecs`; the orchestrator adds to the A2 debt issue (or a second one): "SIM-140.3:
  `refuseNewHidden`/`parseStoredFloors` must see custom floor keys (a catalog-backed lookup over the room's stored
  floor keys)."
- **A4 (consult Q3, default).** `walkGrid` callers change now with two one-line wraps (`reachability.ts:19`,
  `RoomMap.tsx:144`); renderer behaviour is unchanged. The legacy `FootprintLookup` wrappers (`checkLayoutRules`,
  `validateLayoutSave`, `seatPartsOf`, `fixturesOnDesks`, `footprintAt`, `specsWithSizes`) stay until SIM-140.2; the
  orchestrator opens a `debt` issue "SIM-140.2: move the editor to `ItemSpecLookup` and delete the FootprintLookup
  wrappers" unless SIM-140.2's ticket already lists it (it does not today).
- **A5 (consult Q4, default).** Name and place: `src/lib/sprites/item-spec.ts`; `kind` uses the `MapItemKind`
  values; `layer` is the registry `Layer`.
- **A6.** `walkGrid`, `seatPartsOf` and `fixturesOnDesks` now skip an item whose rotation the validator refuses
  (e.g. a non-directional item at 90) and an item whose sprite is not a base key; before, such an item could be counted
  when a frame existed. Neither is reachable from `resolveLayout` output (validated) or from editor drafts (the editor
  refuses those rotations, `draft.ts:251`, and places palette bases only). With the real lookups (registry or
  catalog + registry fallback) a non-base key already had no size and was skipped.
- **A7.** `registrySpecs.blocks`/`layer` per base are uniform across the frames of that base in today's
  `keys.json` (consult finding 4); the invariant test turns a future non-uniform frame into a failing test instead of a
  silent move.
- **A8. Hotspot.** `src/server/layout/layout.ts` is also edited by GAME-020 (state DONE, PR #290) at `:46`, `:89`,
  `:239-253`; this ticket edits `:5`, `:15`, `:212-215`. Expect a rebase, no logical conflict.
- **A9. Size.** Product code is roughly 250-300 changed lines (mostly moves and mechanical replacements); tests and
  the generated snapshot add more. One implement/review cycle.

## Blocking questions
None.

## Split proposal
None.
