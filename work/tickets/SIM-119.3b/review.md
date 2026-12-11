## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0
- `pnpm test` — exit 0, "Tests 8659 passed | 7 skipped (8666)" (matches impl-log)
- `pnpm build` — exit 0
- `grep -rnE "Date|Math.random|process.env|fetch\(|server-only"` over non-test `src/lib/layout-ai` — empty
- Reviewer's own scratch property check (outside the repo, not committed): 400 seeded random plans (0–3 desk groups of
  every set/facing/size, 0–7 plants/tables, optional door on any wall, 0–9 existing seats of all three modes with
  random device/request flags) on a 16×14 room. For every plan: compiling twice is deep-equal; seat ids in
  `seats ∪ removedSeatIds ∪ unplacedSeatIds` equal the input seat ids exactly once; no protected seat is in
  `removedSeatIds`; the result, turned into a save body with each reused seat's own shape and each new seat's group
  shape, passes `validateLayoutSaveSpec(body, ctx.specs, shapes)`. All passed (335 of 400 plans had errors, so the
  failing paths were exercised). A second probe placed a plant on every tile next to a single-desk group of a
  different set than the reused seat (desk_chair seat on a Bench group, desk seat on a Standard group, chair
  seat on Stools): only the expected `overlap` errors appeared, so the gate's drop-and-retry fallback did not fire.

### Acceptance criteria
- [x] B1 the compiled result passes `checkLayoutRulesSpec` and `validateLayoutSaveSpec` (org catalog, no fallback) —
  `compile.test.ts:54-68` calls both validators directly on the result with `c.specs` = `catalogSpecs` via
  `buildCompileContext` (`compile.ts:35-49`, `test-catalog.ts` `testCtx`). Internal gate `compile-gate.ts:152-155`
  (`validateLayoutSaveSpec` + visible-key check), loop `compile.ts:217-228`. Visible keys: `compile.test.ts:70-77`.
  Every other test that asserts `errors == []` also shows that the internal gate passed (a gate failure adds an
  error). Also confirmed by the property check above.
- [x] B2 overlap / fixture on desk / chair spot / outside_room, error on the later item, hint ≤ 80 —
  `compile.test.ts:117-143`; attribution `compile.ts:120-121`; truncation `compile.ts:99-100`.
- [x] B3 openings replace wall tiles, `opening_too_deep`, door reservations, aisles — `walls.ts:96-140`;
  `walls.test.ts:98-150`; `compile.test.ts:106-113, 161-219`.
- [x] B4 deterministic expansion, facing table, slot order, atomic group — `desks.ts:12-13, 33-65, 91-137`;
  `desks.test.ts:16-116`; atomic drop `compile.test.ts:145-154` (the whole group is a single entry, `compile.ts:193-200`).
- [x] B5 seats via `mapSeats` over placed slots only: reused keep id, code and own set; new are null with the group set;
  removed / unplaced / `too_few_desks` — `compile-gate.ts:101-137`; `compile.test.ts:249-296`. D113 invariant:
  every existing seat appears exactly once and no protected seat is removed (`seat-map.ts:46-70` + property check).
- [x] B6 repair rounds, limit 2, dropped_item, too_few_desks (D191 option a), bad_output — `repair.ts:6, 66-72, 89-107`;
  `repair.test.ts:48-60, 70-74, 76-84, 101-118`. Round 0 → repair (1) → repair (2) → done, so at most two repair
  messages go back to the model.
- [x] B7 early finish — `canRepair:false` `repair.ts:99`, `finishRepair` `repair.ts:81-82`; `repair.test.ts:86-99`.
  `bad_output` returns before any state is built (`repair.ts:94-95`); the state is frozen in the test and unchanged
  (`repair.test.ts:76-84`), and the reviewer re-checked it.
- [x] B8 `formatErrorsForModel` ordering and caps — `repair.ts:39-63`; `repair.test.ts:146-177`.
- [x] B9 soft warnings only (`no_door`, `unreachable_seat`, `walls_missing`) — `compile-gate.ts:159-188`,
  `compile.ts:160-162`; `compile.test.ts:300-325`; `repair.test.ts:120-123` (soft only → done at round 0).
- [x] B10 deterministic and pure — `compile.test.ts:329-336` (deep-frozen inputs, deep-equal twice); grep empty;
  `check:layers` green; imports only `@/lib/*` and relative files.
- [x] B11 checks green — above.

### Deviations (impl-log) judged
1. Absolute opening offset — accepted. It matches `parsePlan` (`validate/layout-ai.ts:146-148`, range starts at the
   first inner tile) and the `PlanOpening` doc comment (`types.ts:11`), so the check and the placement agree. The
   plan's `1 + offset` text was wrong relative to slice A.
2. `RoomFrame.perimeter` is the source of truth — accepted; it settles slice A review nit 1. Together with `parsePlan`
   (openings refused when the plan says `perimeter:false`, hint tells the model to fix it), the two layers stay
   consistent: the frame decides the ring, and the model's flag only decides whether openings are accepted.
3. Placeholder UUIDs for every seat in the gate — accepted. `validateLayoutSaveSpec` needs canonical UUIDs, and the
   gate checks geometry, not identity; the real ids are carried in `seatId`. Shapes are keyed per placeholder with
   the reused seat's own set (`compile-gate.ts:113-114`).
4. `too_few_desks` counts round-tripped through the hint — accepted for now (tested at `repair.test.ts:101-118`); a
   structured field is the right follow-up (already listed).
5. Atomic-group test using a second group — accepted; the fixed order makes the plan's literal example impossible.
6. Symmetric `blocks_aisle` (a group's aisle crossing an earlier blocking tile) — accepted; it holds the same
   invariant (`compile.ts:188-192`, tested `compile.test.ts:171-188`).
7. Soft-line format — accepted.
8. `ROTATION_OF` exported from `desks.ts` — accepted (avoids a second copy).
9. Generic window inner-edge alignment — accepted; it equals the plan table for the current `WALL_RING`.
- New file `compile-gate.ts` — accepted. The plan names this exact escape hatch (`## Split proposal`), it is private
  to the folder and keeps `compile.ts` under 300 lines.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: everything is in `src/lib/layout-ai`, lib-only imports, no `server-only`, check:layers green.
R3: no env. R4: every changed file is in the plan's list or is the plan's own `compile-gate.ts` split. R5: each module
has tests. R6: no queries; org-scoped inputs come from the caller. R2/R7: not applicable. No High path touched.

### Blockers from review agents
None.

### Nits (do not block)
- 🟢 The final gate's drop-and-retry path (`compile.ts:218-223`) has no direct unit test. The plan only asked for tests
  showing that it never fires on the fixtures, and that holds. If a gate failure ever happens, the fallback drops
  the last-placed entries one at a time, which may be unrelated to the cause. That is acceptable for a
  should-not-happen path, but SIM-119.4 should log a `CompileResult` whose errors come from the gate if it can tell
  them apart.
- 🟢 `test-catalog.ts` (a test-only helper) now imports production `compile.ts`/`frame.ts` to build `testCtx`; fine,
  but it is no longer a pure data fixture.
- 🟢 If the gate ever fails with zero entries left (`compile.ts:220`), the loop returns the failing result silently.
  This cannot happen with an empty layout; noted for completeness.

### Follow-ups (out of scope)
- Structured `too_few_desks` counts on `ModelError` instead of parsing the hint (impl-log follow-up; SIM-119.4 contract).
- Stored-unplaced seat of a hidden set placed anew → save answers `layout_item_hidden` (plan note, SIM-119.4/119.5).
- Wall-hung registry items on the ring (carried from slice A).
