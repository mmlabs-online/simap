## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1597 files, no violations"
- `CI=true pnpm test`: exit 0, "Tests 6474 passed | 7 skipped (6481)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: not run (skipped as instructed; CI runs it)
- Golden guard: `git diff 468b5cb6..HEAD -- src/lib/validate/__snapshots__ src/lib/validate/layout.golden.test.ts` is empty. Between commit 1 and HEAD only `layout.golden-harness.ts` changes in `src/lib/validate/`, apart from `layout.ts`.
- Commit 1 on the old code: I checked out 468b5cb6 in a temporary worktree and ran `CI=true vitest run src/lib/validate/layout.golden.test.ts`. Result: "Tests 6 passed (6)". The snapshot is therefore the old code's output, and HEAD reproduces it with no snapshot writes.

### Acceptance criteria
- [x] AC1: golden over all 77 library rows and the fixtures, identical before and after. Evidence: `layout.golden.test.ts:141-142` asserts 77. Snapshot and test file are unchanged since 468b5cb6. The test is green at 468b5cb6 (old code) and at HEAD with `CI=true`.
- [x] AC2: no registry readers in the validator, resolver or walk grid. Evidence: `item-spec.test.ts:141-157` (import guard over 3 files) passes. The diff confirms that `layout.ts`, `resolve-layout.ts` and `walk-path.ts` import only `ROTATION_TO_DIR` (a constant table) and `item-spec`. The registry names in `layout.ts` are re-exports only.
- [x] AC3: a `libraryKey: null` entry validates, resolves and walks by its own spec. Evidence: `item-spec.test.ts:174-305` covers validate, resolveLayout, walkGrid and parseStoredFloors, and uses group `"custom"`. It passes.
- [x] AC4: all checks pass (see above). test:db is left to CI.

Recorded deviations, all accepted:
1. G3 walks raw layouts only for scenes that are valid. This follows the plan's exclusion of unvalidated layouts from `walkGrid`. Resolved layouts are still walked for every scene.
2. `DEMO_LAYOUT` is copied locally in the test. This is required by R1/check:layers.
3. The desk-tile test uses non-blocking `custom.2`, because overlap is checked before the desk rule. The rule order is unchanged from the old code.
4. The unused `ROTATION_TO_DIR` import in `item-spec.ts` was dropped.

### Issues
None.

Reviewer probes (temporary test, removed afterwards; worktree clean):
- Every directional base in the registry has art for all of its `allowedDirs`.
- Every base in `SPRITES` gets a `registrySpecs` entry, so the `continue` in `REGISTRY_SPECS` never drops a key. This means replacing the frame checks with `spec.rotations.includes(r)` and dropping `REGISTRY[key].dir` are equivalent for base keys (consult finding 3).
- `save.ts` puts floor keys in the catalog query (`save.ts:148-154`), so A3 holds.

### Rules (CLAUDE.md)
No violations found.
- R1: `item-spec.ts` is pure lib and imports only `./registry`, `./frame-key`, `./rotations` and types. UI (`RoomMap.tsx`) imports only lib. check:layers is green.
- R2/R6/R7: no schema, query-scope or route change. `orgQuery` calls are unchanged.
- R4: every changed file is in the plan. The three changed test files (call-site arguments only, no assertion changed) are justified under Out-of-plan files.
- R5: there are tests for the new logic.
- No High path is touched.

### Blockers from review agents
None

### Nits (do not block)
- `src/lib/sprites/item-spec.ts:156`: the map `bySize` holds specs, not sizes. `byKey` would read better.
- impl-log.md names commit 2 "add catalog-driven item spec ...". The actual subject is "drive layout validator, resolver and walk grid from catalog item specs".

### Follow-ups (out of scope)
- The orchestrator should open the plan's debt issues:
  - A2: the `parseLayoutSave` route pre-check for custom keys.
  - A3: `refuseNewHidden`/`parseStoredFloors` need to see custom floor keys.
  - A4: move the editor to `ItemSpecLookup` and delete the `FootprintLookup` wrappers.
