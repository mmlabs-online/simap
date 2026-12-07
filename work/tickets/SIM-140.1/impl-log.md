## Attempt 1 — 2026-12-07

Two commits on `claude/epic-clarke-u95zsa` (the session's mandated branch, not `ticket/SIM-140.1`):
1. `SIM-140.1: add layout golden test and snapshot on the registry API` (golden harness, test and snapshot on the old code; green there).
2. `SIM-140.1: add catalog-driven item spec ...` (the refactor, `item-spec.test.ts`, harness switched to the new API).

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/layout.golden.test.ts` (new, commit 1) | AC 1: golden corpus G1-G5 (plus a 77-row assertion) |
| `src/lib/validate/layout.golden-harness.ts` (new in commit 1, changed in commit 2) | AC 1: adapters; the only golden file that differs between the commits |
| `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` (new, commit 1) | AC 1: generated on the old code, never edited after |
| `src/lib/sprites/item-spec.ts` (new) | Scope bullet 1: `ItemSpec`, `registrySpecs`, `catalogSpecs`, `specsWithSizes`, `footprintOfSpec`; moved `FIXTURE_GROUPS`, `SPRITES`, `spriteInfo`, `footprintOf`, `FootprintLookup`, `registryFootprints`, `footprintAt` |
| `src/lib/sprites/item-spec.test.ts` (new) | AC 2, AC 3, R5 |
| `src/lib/validate/layout.ts` | Scope bullet 2: spec-based sprite, rotation, frame, blocking, seat-part checks; `...Spec` functions plus legacy wrappers; re-exports of the moved names |
| `src/lib/sprites/resolve-layout.ts` | Scope bullet 2: `specs` param, no registry reads |
| `src/lib/sprites/walk-path.ts` | Scope bullet 2: `walkGrid(layout, specs, shapes)`, no registry reads |
| `src/server/layout/layout.ts` | Scope bullet 3: `catalogSpecs(rows, registrySpecs)` |
| `src/server/layout/save.ts` | Scope bullet 3: `checkLayoutRulesSpec(..., catalogSpecs(rows))`, no fallback |
| `src/lib/layout-editor/reachability.ts` | `walkGrid` signature: one-line `specsWithSizes(lookup)` wrap |
| `src/ui/roomlayout/RoomMap.tsx` | `walkGrid` signature: `specsWithSizes(...)` wrap |
| `src/lib/sprites/walk-path.test.ts`, `walk.test.ts`, `resolve-layout.test.ts` | Call-site only: `walkGrid`/`resolveLayout` now take a spec lookup (`registrySpecs`, `specsWithSizes(...)`); no assertion changed (see Out-of-plan files) |

### Tests added / changed
- `layout.golden.test.ts` › library has 77 rows, G1 library x rotation x position, G2 overlap blocking vs non-blocking, G3 scenes, G4 invalid edges, G5 resized catalog (commit 1; green on the old code).
- `item-spec.test.ts` › registry invariant; registrySpecs matches the library for all 77 rows; kind mapping; ItemKind equals MapItemKind; catalogSpecs (4 cases); specsWithSizes; footprintOfSpec; import guard (3 files); synthetic libraryKey: null entry (validate, resolveLayout, walkGrid, parseStoredFloors); intended edge changes (desk.pair at 45 in save mode).
- Golden diff check: `git diff 468b5cb6..HEAD -- src/lib/validate/__snapshots__ src/lib/validate/layout.golden.test.ts` is empty (468b5cb6 = commit 1). `CI=true pnpm test` ran with no snapshot writes.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck: `pnpm typecheck` exit 0
- check:layers: `check-layers: 1597 files, no violations`
- test (`CI=true pnpm test`): `Test Files 629 passed | 1 skipped (630)`, `Tests 6474 passed | 7 skipped (6481)`
- build: `pnpm build` exit 0
- test:db: not run (skipped as instructed; CI runs it)

### Out-of-plan files
- `src/lib/sprites/walk-path.test.ts`, `src/lib/sprites/walk.test.ts`, `src/lib/sprites/resolve-layout.test.ts`: the plan lists them as "stay green unchanged", but they pass a `FootprintLookup` to `walkGrid`/`resolveLayout`, whose parameter type is now `ItemSpecLookup`, so `tsc` fails. Only the call arguments changed (`registryFootprints` -> `registrySpecs`, `lookup`/`rows`/`big` -> `specsWithSizes(...)`); every assertion is untouched.

### Deviations from the plan
- Golden G3 (commit 1, amended before commit 2): the plan excludes unvalidated layouts from `walkGrid`, and the sign-in and world scenes are unvalidated (`world:cafe` seats use `table.coffee` at 180, a non-directional item; the registry rules refuse several scenes). G3 walks the resolved layout of every scene, and the raw layout only for the scenes that are valid as they are (defaults, demo, demo-shapes). The snapshot was regenerated on the old code before commit 2, so commit 1 is the reference.
- Golden G3 (same amend): `DEMO_LAYOUT` is a local copy in the test, because `pnpm check:layers` forbids a `src/lib` test from importing `src/app/dev/roommap/fixture.ts`.
- `item-spec.test.ts` › "a fixture on a desk tile": a blocking fixture (`custom.1`) on a desk tile is refused as `layout_overlap` (overlap is checked before the desk rule), so the test pins that and uses the non-blocking `custom.2` for `layout_fixture_on_desk`. Same rule order as the old code.
- The ROTATION_TO_DIR import in `item-spec.ts` was not needed and was dropped.

### Follow-ups (noticed, not done)
- The plan's debt issues (A2: layout route pre-check `parseLayoutSave` and `refuseNewHidden`/`parseStoredFloors` for custom keys; A4: move the editor to `ItemSpecLookup` and delete the `FootprintLookup` wrappers) are for the orchestrator to open.

### Scope self-check
- Could the diff be smaller? No: product code is the moved block plus mechanical replacements; the rest is tests.
- Diff size (commit 2): +692 / -192 lines (item-spec.test.ts is 323 of the additions).
