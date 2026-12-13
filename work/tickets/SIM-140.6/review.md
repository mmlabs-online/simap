# Review — SIM-140.6

## Attempt 1 — 2026-12-13
Verdict: PASS

### Checks (run by reviewer)
Full outputs in `/tmp/claude-0/s/530852725506/scratchpad/review-SIM-140.6-*.log`; I read the exit codes directly.
- `pnpm format:check`: exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0
- `pnpm test`: exit 0. Result: 893 test files passed, 1 skipped; 9276 tests passed, 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db`: runs only in CI; this diff is test-only under `src/lib` and touches no DB code.

These results match the claims in impl-log Attempt 1.

### Acceptance criteria
- [x] "A generated layout may contain a shown custom item and passes the validator; hidden custom items are never offered."
  - Shown item compiles and validates: `src/lib/layout-ai/compile.test.ts:345`. The test builds its context with the real `buildCompileContext` (`test-catalog.ts:150`, `compile.ts:35-49`). It asserts `errors` is `[]`, that `custom.1` appears in the fixtures and `custom.2` in the floors, and it runs the real `checkLayoutRulesSpec` and `validateLayoutSaveSpec` from `@/lib/validate/layout` (`compile.test.ts:3`) on the save body.
  - Facing rotation is used: `compile.test.ts:360`. The directional custom item gets 90 for facing e and the non-directional one gets 0. This matches `compile.ts:206-211`.
  - Hidden item is never offered (prompt catalog): `brief.test.ts:99`. The test uses the same valid custom row twice, once hidden and once shown, and asserts the hidden copy is absent and the shown copy is present. If `buildBrief` dropped its `row.hidden` skip (`brief.ts:56`), the hidden case would fail.
  - Hidden item is not in the JSON schema: `schema.test.ts:90`. The enums for furniture, decor and floorZones all leave out the hidden `custom.4`.
  - Hidden item is refused at parse time: `src/lib/validate/layout-ai.test.ts:398`. The hidden key `custom.4` and the unknown key `custom.99` both give `not_in_palette` through the real `parsePlan` / `findItem` (`layout-ai.ts:99-110`). The shown key is accepted (`:394`). A custom floor in furniture gives `wrong_kind` (`:403`).
  - Hidden item is refused at compile time: `compile.test.ts:374`. The hidden row is in `specs` (`catalogSpecs` keeps every row, `compile.ts:44`) but is not in the brief. The final gate catches it (`compile-gate.ts:153-155`, hidden key gives `not_in_palette`, then `compile.ts:218-222` pops the entry), so the refusal is real and is not caused by a missing spec.
- [x] "Unit tests for the prompt catalog and the compiler with a custom row."
  - Prompt catalog tests: `brief.test.ts:106` checks name, Admin group, size and role. `:118` checks that a row with no `custom` columns is not offered and nothing throws. `:130` compares the full `briefText` line for exact equality, which shows no purpose text is emitted. `:141` checks that library items are unchanged.
  - Compiler tests: the three cases in `compile.test.ts:338-386` listed above.
- [x] "All checks pass." See Checks above.

Is the claim "the code already implements it" true? Yes. I checked it against the production code:
- `buildBrief` (`brief.ts:49-76`) builds the catalog with `catalogSpecs` and no fallback, skips hidden rows, and emits only key, name, group, role, size, layer, blocks and facings.
- `itemRole` (`brief.ts:25-34`) together with `customItemSpec` (`item-spec.ts:178-201`, which never returns kind seat or chair) means a custom row can only get the role furniture or floor.
- `loadAiRoomContext` loads hidden rows too (`src/server/layout-ai/context.ts:59`, `includeHidden: true`). They stay in `specs` so saved layouts still validate (D67), and `buildBrief` drops them from the offer.
- `repair.ts:94-96` runs `parsePlan` against the brief and then `compilePlan`.

No production change was needed, and none was made.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the tests import only `src/lib` code (relative imports and `@/lib/...`), and `check:layers` is green.
- R4: the only changed files are the 4 test files named in the plan plus the ticket's work files.
- R5: the checks are green and the new tests cover the criteria.
- The diff touches no High path.

### Blockers from review agents
None.

### Nits (do not block)
- `brief.test.ts:123-128` ("a custom row keyed like a seat never gets a desk or chair role") is vacuous. `ItemRole` (`types.ts:68`) has no `desk` or `chair` member, and the test also passes when the row is not offered at all (`got?.role` is `undefined`). A stronger assertion would be `expect(got?.role).toBe("furniture")`: the `custom.kind` wins over the row's `kind: "seat"`.

### Follow-ups (out of scope)
- None.
