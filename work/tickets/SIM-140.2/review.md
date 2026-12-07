## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1603 files, no violations".
- `CI=true pnpm test` — exit 0, "Test Files 633 passed | 1 skipped (634)", "Tests 6524 passed | 7 skipped (6531)" (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — skipped as instructed (CI-only; no DB, route or server file touched).
- Goldens on the old code: `git archive 4a0bc40e` extracted to a scratch dir, `CI=true vitest run src/lib/sprites/placement.golden.test.ts src/lib/layout-editor/editor.golden.test.ts` — exit 0, "Test Files 2 passed (2)", "Tests 11 passed (11)", no snapshot written.

### Acceptance criteria
- [x] 1 Golden tests unchanged — evidence: commit `4a0bc40e` adds only the 6 golden files (2 harnesses, 2 tests, 2 snapshots), and the goldens are green on that commit's code (above). `git diff 4a0bc40e..HEAD` on the two golden tests and both snapshots is empty (AC 1 b). Only the two `*.golden-harness.ts` files change after it, and only to the new API (`registrySpecs`/`catalogSpecs`, `specs:`). `git diff 4a0bc40e..HEAD` on `palette.test.ts`, `palette-filter.test.ts`, `floor-options.test.ts`, `placement.test.ts` and `rotations.test.ts` is empty (AC 1 d). In the call-site-only test files (draft, place-tool, tiles, pointer-gesture, save-run, seat-sets, reachability, resolve-layout, walk-path), the edited lines are imports, the `wide`/lookup construction and the lookup argument; no expected value changes (AC 1 e). The deviation `resolve-layout.test.ts:300` `checkLayoutRules` → `checkLayoutRulesSpec` is in the impl-log. The intended assertion edits are `editor-state.test.ts:597-623` (tuple → `toMatchObject({w,h})`, field rename) and `switch-rotation.test.ts` (`vi.mock` → injected `southChair` lookup, same assertion), both as planned. `CI=true pnpm test` is green.
- [x] 2 `libraryKey: null` drawing — evidence: `placement-custom.test.ts` R1-R10 pass. Image 1:1 bottom-left (R1), package frame bottom-aligned (R2), placeholder at footprint size (R3, R4), never rotated art (R5), layer by kind (R6), hosting by blocks (R7), custom floor (R8), seat and wrong-kind refusal (R9), `unknown` holds strings only and library rows ignore injected specs (R10). `item-art.test.ts` A1-A3 pass. Code: `item-art.ts:96-99`, `placement.ts` `customSpec`, `addCustomRowItem`, and the custom branches in the floor, fixture and seat loops. The custom image/placeholder `Item` returns in `emitItem` before the `REGISTRY[item.key].shadow` read (`placement.ts:711-720`).
- [x] 3 Editor places/rotates by `directional` — evidence: `custom-item.test.ts` E1-E10 and "intended edge change" pass. `draft.ts` `rotateItems` reads `lookup(i.sprite)?.directional` and `nextRotationOf`. `place-tool.ts` refuses with `lookup(tool.sprite)?.kind !== "fixture"`. `tiles.ts` uses `footprintAtSpec`. The E10 import guard covers the 7 editor modules.
- [x] 4 All checks pass — evidence: Checks above.

Ming verification after merge (from plan, not verified here): none required. Optional smoke check: open one room map and the layout editor (place, rotate, drag, save one fixture) on the next deploy.

### Scope
Every changed product and test file is in the plan's file table (the files listed as "not in the ticket list" each have a reason there). `footprints.ts` and `footprints.test.ts` are deleted as planned. No High path is touched (no `db/`, `src/server/**`, `src/proxy.*`, config, Docker or workflow file). The impl-log records these deviations: the A5(a) edge pinned with a cut-off lookup because no real key exists, inline `specsWithSizes(...)` for `wide`, test titles renamed, and R7's negative case using `custom.5`. Each is justified and none changes behaviour.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new logic is in `src/lib`, and the UI imports only `@/lib/...` (`check:layers` clean). R2/R3/R6/R7: not touched. R4: within the plan. R5: green checks, new logic has tests (R1-R10, E1-E10, A1-A3, S1-S2).

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `placement.golden-harness.ts` passes `specs: catalogSpecs(items ?? [], registrySpecs)` explicitly. So the golden pins the explicit lookup, not the `art.specs ?? …` default path. Both production callers (`RoomMap.tsx`, `EditorCanvas.tsx`) pass `specs`, and R10 compares the default with `registrySpecs` for library rows, so the risk is small.
- `draft.ts` `rotateItems` calls `lookup(i.sprite)` twice per turnable item (once in `turnable`, once for `nextRotationOf`). This is cheap but could reuse one value.

### Follow-ups (out of scope)
- F1/F2/F3 as in plan A3 and impl-log: delete the legacy `FootprintLookup` wrappers and the `validate/layout.ts` legacy rule wrappers, `nextRotation`/`rotationAllowed`, and test-only `paletteEntries()`.
- SIM-140.3 must add a DB-to-render test (plan A4): no production path yields `libraryKey: null` yet.
