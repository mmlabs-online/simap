## Attempt 1 — 2026-12-07

Two code commits on `claude/epic-clarke-u95zsa` (the session's mandated branch, not `ticket/SIM-140.2`, plan A9), plus this log:
1. `4a0bc40e SIM-140.2: add renderer and editor golden tests on the current API` (harnesses, golden tests and snapshots on the old code; green there).
2. `f110e40b SIM-140.2: draw and edit catalog items through the item spec` (the refactor, new tests, both harnesses switched to the new API).

No rebase was needed: `origin/main` only gained a board-only commit (`7badd950`), `public/sprites/office.json` is unchanged (plan A7 not triggered).

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/placement.golden-harness.ts` (new in commit 1, +2 lines in commit 2) | AC 1: `draw()` adapter; commit 2 adds `specs: catalogSpecs(items ?? [], registrySpecs)` (explicit = default) |
| `src/lib/sprites/placement.golden.test.ts`, `__snapshots__/placement.golden.test.ts.snap` (new, commit 1, never edited after) | AC 1: P1-P5 |
| `src/lib/layout-editor/editor.golden-harness.ts` (new in commit 1, changed in commit 2) | AC 1: `editor(mode)` adapter; commit 2 switches to `registrySpecs` / `catalogSpecs` / `specs:` |
| `src/lib/layout-editor/editor.golden.test.ts`, `__snapshots__/editor.golden.test.ts.snap` (new, commit 1, never edited after) | AC 1: G1-G5 |
| `src/lib/sprites/item-spec.ts` | `footprintAtSpec`, `nextRotationOf`; `@deprecated` on `FootprintLookup`, `registryFootprints`, `footprintAt`, `specsWithSizes` |
| `src/lib/sprites/item-art.ts` | `libraryKey: string \| null` |
| `src/lib/sprites/placement.ts` | `art.specs`, `customSpec`, `addCustomRowItem`, custom branches in the fixture/seat/floor loops, `addItem` extra accepts `blocks`. `libraryOf`, `addRowItem`, `lookup` and the shadow/`:640` code are untouched |
| `src/lib/layout-editor/draft.ts`, `place-tool.ts` | ticket scope bullet 2: read directional, rotations and kind from the `ItemSpecLookup` |
| `src/lib/layout-editor/tiles.ts`, `pointer-gesture.ts`, `editor-state.ts`, `save-run.ts`, `reachability.ts` | in the plan table ("not in the ticket list"): hit box, drag/marquee, the editor's single lookup (`editorSpecs`), pre-save check and walk grid must use the spec lookup for a custom item |
| `src/ui/roomlayout/RoomMap.tsx` | one memoised `catalogSpecs(items, registrySpecs)` for `walkGrid` and `buildDrawList` |
| `src/ui/roomlayout/EditorCanvas.tsx`, `LayoutEditor.tsx` | prop/field rename `footprints` to `specs`; `specs` passed into `buildDrawList` |
| `src/lib/map-items/footprints.ts` + `footprints.test.ts` (deleted) | A4: no production caller left; coverage is `item-spec.test.ts › catalogSpecs` |
| `src/lib/sprites/placement-custom.test.ts` (new) | AC 2: R1-R10 |
| `src/lib/layout-editor/custom-item.test.ts` (new) | AC 3: E1-E10 and the intended edge change |
| `src/lib/sprites/item-art.test.ts`, `item-spec.test.ts` | A1-A3, S1-S2 |
| `src/lib/layout-editor/switch-rotation.test.ts` | `vi.mock` of `rotationAllowed` replaced by an injected lookup (plan Approach 5) |
| `src/lib/layout-editor/editor-state.test.ts` | field rename `footprints`/`editorFootprints` to `specs`/`editorSpecs` (the two intended assertion edits are this and `switch-rotation.test.ts`) |
| `draft.test.ts`, `place-tool.test.ts`, `pointer-gesture.test.ts`, `tiles.test.ts`, `save-run.test.ts`, `seat-sets.test.ts`, `reachability.test.ts` | call site only (see below) |
| `src/lib/sprites/resolve-layout.test.ts`, `walk-path.test.ts` | call site only: `catalogFootprints`/`specsWithSizes` to `catalogSpecs(rows, registrySpecs)` |

### Tests added / changed
- `placement.golden.test.ts › P1-P5`, `editor.golden.test.ts › G1-G5` (commit 1, written on the old code, then unchanged).
- `placement-custom.test.ts › R1-R10`; `custom-item.test.ts › E1-E10` and `intended edge change`.
- `item-art.test.ts › A1-A3`; `item-spec.test.ts › S1-S2`.
- Changed: `editor-state.test.ts` (3 `toEqual([w, h])` asserts to `toMatchObject({ w, h })`, as planned), `switch-rotation.test.ts` (mock to injected lookup, same assertion).
- Call-site-only edits (no `expect` line changes beyond the lookup argument): `draft.test.ts` (import, `wide`), `place-tool.test.ts` (import, `wide`), `pointer-gesture.test.ts` (import, `wide`, `ctx({ specs })` x2, one test title), `tiles.test.ts` (import, `wide`, `:111` `registrySpecs`; `:109` keeps the deprecated `footprintAt`), `save-run.test.ts` (imports, `wide`, `specs: wide`, one title), `seat-sets.test.ts` (`registrySpecs` on `itemAt`/`footprintBox`/`draftWarnings`/`switchSeatSet`; `seatPartsOf` stays legacy), `reachability.test.ts` (import, `warn`).
- AC 1 (b) command (output empty, run on HEAD of commit 2): `git diff 4a0bc40e -- src/lib/sprites/__snapshots__/placement.golden.test.ts.snap src/lib/sprites/placement.golden.test.ts src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap src/lib/layout-editor/editor.golden.test.ts`
- AC 1 (d) command (output empty): `git diff 4a0bc40e -- src/lib/layout-editor/palette.test.ts src/lib/layout-editor/palette-filter.test.ts src/lib/layout-editor/floor-options.test.ts src/lib/sprites/placement.test.ts src/lib/sprites/rotations.test.ts`
- The goldens were first run on the old code (commit 1, `Snapshots 5 written` each, then green with `CI=true`); on commit 2 they pass with no snapshot write and no `-u`.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck: `pnpm typecheck` exit 0 (`next typegen && tsc --noEmit`).
- check:layers: `check-layers: 1603 files, no violations`.
- test: `CI=true pnpm test` exit 0, `Test Files 633 passed | 1 skipped (634)`, `Tests 6524 passed | 7 skipped (6531)` (before the last type-only fix to `placement-custom.test.ts`; that file re-run alone: 10 passed).
- build: `pnpm build` exit 0.
- `pnpm test:db`: skipped as instructed (no DB code touched).

### Deviations from the plan
- **A5(a) cannot be pinned with a real key.** The plan expected a partial wall with `spriteInfo` but no spec. A probe over `PLACEABLE_ENTRIES` found none (every base with `spriteInfo` has a `registrySpecs` entry). The `intended edge change` test therefore cuts the lookup off (`() => null`) for `cabinet.filing`: `rotateItems` now returns `layout_bad_rotation`; with the registry lookup it is `ok`. The edge is only reachable through an injected lookup.
- `resolve-layout.test.ts:300`: `checkLayoutRules(r.layout, big)` became `checkLayoutRulesSpec(r.layout, big)` because `big` is now a spec lookup (import line adds `checkLayoutRulesSpec`; same assertion).
- `walk-path.test.ts`, `draft/place-tool/pointer-gesture/tiles/save-run` tests: `wide` is built as `specsWithSizes((k) => ...)` inline instead of a typed `FootprintLookup` const plus a wrapper at each use (same data, fewer lines).
- Test titles in `pointer-gesture.test.ts` and `save-run.test.ts` and the `editor-state.test.ts` title mention `specs` instead of `footprints` (name only).
- R7 uses `custom.5` (non-blocking furniture) for the negative case, not the wall-layer `custom.3`: the final paint sort is by layer rank, so a wall op always precedes a furniture op and could not show "does not host". R6 asserts the wall-before-furniture order instead.
- R2/R4 assert on the `frame` ops only (a package frame such as `plant.large` also emits a shadow op).
- Golden snapshot sizes: placement 765 KB, editor 399 KB (comparable to `layout.golden.test.ts.snap`, 748 KB).
- No `public/sprites/office.json` change, no rebase.

### Out-of-plan files
None. (`tiles.ts`, `pointer-gesture.ts`, `editor-state.ts`, `save-run.ts`, `reachability.ts`, `EditorCanvas.tsx`, `LayoutEditor.tsx` are in the plan's table as "not in the ticket list" with reasons.)

### Follow-ups (noticed, not done)
- F1 (plan A3): delete `FootprintLookup`, `registryFootprints`, `footprintAt`, `specsWithSizes` and the `checkLayoutRules`/`validateLayoutSave`/`seatPartsOf`/`fixturesOnDesks` wrappers; migrate their tests to the `...Spec` API.
- F2: delete `nextRotation`/`rotationAllowed` from `rotations.ts` (now used only by tests and `item-spec.ts`' registry build and `S2`).
- F3: delete test-only `paletteEntries()`.
- SIM-140.3 must add a DB-to-render test (plan A4): nothing in production produces a `libraryKey: null` spec yet, so `customSpec` is only exercised through injected lookups.

### Scope self-check
- Could the diff be smaller? No: product changes are the plan's file list; the larger part of the diff is the new tests and goldens.
- Diff size (commit 1 to commit 2): 32 files, +884 / -255 lines in total; non-test, non-golden files +226 / -143. Commit 1 adds the 4 golden files and 2 snapshots (about 1.2 MB of snapshot text).
