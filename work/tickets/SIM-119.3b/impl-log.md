## Attempt 1 — 2026-12-11

Q1 (D191, Ming accepted defaults): reading (a), leftover protected seats go to the tray with a `too_few_desks` warning.

### Files touched
| File | Required because |
|---|---|
| `src/lib/layout-ai/types.ts` | Slice B shared types: `CompileErrorCode`, `ModelError`, `AiWarning`, `CompileContext` (+ `visibleWalls`), `AiLayoutSeat`, `AiLayoutResult`, `CompileResult` |
| `src/lib/layout-ai/walls.ts` (new) | `WALL_TILES`, `visibleWallKeys`, `wallRing`, `placeOpening` |
| `src/lib/layout-ai/desks.ts` (new) | `deskGeometry`, `expandDeskGroup`, copied `ROTATION_OF`/`OPPOSITE` tables |
| `src/lib/layout-ai/compile.ts` (new) | `buildCompileContext`, `compilePlan`, seat set resolution, hints; re-exports the types |
| `src/lib/layout-ai/compile-gate.ts` (new) | Final gate, seat mapping to `AiLayoutSeat`, soft warnings (the plan allows this split when compile.ts nears 300 lines; compile.ts is 229 lines, gate 189) |
| `src/lib/layout-ai/repair.ts` (new) | `AI_REPAIR_LIMIT`, `startRepair`, `repairStep`, `finishRepair`, `formatErrorsForModel` |
| `src/lib/layout-ai/test-catalog.ts` | Appended `WALL_ROWS`, `COMPILE_CATALOG` (CATALOG + wall rows + rug), `testCtx`, `testPlan`, `group` (CATALOG itself untouched, so brief snapshots are unchanged) |
| `src/lib/layout-ai/{walls,desks,compile,repair}.test.ts` (new) | Tests from the plan |
| `work/tickets/SIM-119.3b/impl-log.md` | This log |

### Tests added / changed
- walls.test.ts: golden ring 6x5 and 12x8; hidden `wall.top` / resized row fallback; all hidden -> no walls + missing roles; no ring without perimeter; `visibleWallKeys`; door on each wall; window on each wall; window.double on e/w -> `opening_too_deep`; door deeper than wall + 1.
- desks.test.ts: facing table (4 facings x desk_chair / desk / chair); rows, cols, aisle and box geometry for n and e; slot keys, set and class; aisle tiles between rows only.
- compile.test.ts (25 tests): valid plan vs `checkLayoutRulesSpec` and `validateLayoutSaveSpec`; visible keys; overlap attribution and hint; `fixture_on_desk`; chair spot on a blocking item; `outside_room`; atomic group drop; `blocks_aisle` (plant, other group, rug fine); `blocks_door`; overlapping / too deep openings; wall-layer decor; limit; reused / new seats; surplus removed; `too_few_desks`; dropped group gets no seats; `no_door`; `unreachable_seat`; `walls_missing`; no perimeter; empty plan; deterministic + deep-frozen inputs.
- repair.test.ts (11 tests): errors x3 -> repair, repair, done; clean first output; errors then clean; `bad_output`; `canRepair:false`; `finishRepair`; `too_few_desks` warning; soft warnings alone; merged parse issues and compile errors; format sorted; 20-line and 2,000-byte caps.

### Checks (actual output summary)
- format:check: "All matched files use the correct format."
- typecheck: exit 0
- check:layers: "check-layers: 2150 files, no violations"
- test: exit 0, "Test Files 842 passed | 1 skipped (843)", "Tests 8659 passed | 7 skipped (8666)"
- build: exit 0
- grep `Date|Math.random|process.env|fetch(|server-only` over non-test `src/lib/layout-ai`: empty

### Deviations from the plan (choices recorded)
1. **Opening offset is absolute.** The plan text says n/s `x = 1 + offset`, e/w `y = interior.y + offset`; slice A's `parsePlan` (accepted in the SIM-119.3 review, and the `PlanOpening` comment in `types.ts`) validates `offset` as the absolute tile (n/s: x, e/w: y, whole grid). The compiler uses `x = offset` / `y = offset`, so the check and the placement agree.
2. **Perimeter source of truth = `RoomFrame.perimeter`** (the plan says nothing explicit; SIM-119.3 review nit 1). The ring is built from the frame. A plan with `walls.perimeter:false` in a frame with a perimeter still gets the ring (the Admin set the room); a plan with `perimeter:true` in a frame without one gets no ring, and its doors/windows are refused with a `no_perimeter` error (hint "the room has no perimeter wall"). A frame with a perimeter but no interior builds no ring.
3. **Final gate uses placeholder UUIDs for every seat**, not just new ones. `validateLayoutSaveSpec` requires canonical UUID seat ids; reused ids in tests (`seat-1`) are not UUIDs, and the gate checks geometry, not identity. Reused seats still carry their own set's shape in the `shapes` map.
4. **`too_few_desks` error** has ref `deskGroups` and the hint `desk:<n> chair:<n> more needed for seats with devices or requests`; `repair.ts` reads the counts back from the hint (ModelError has no extra field) to build `detail: "desk:<n> chair:<n>"`.
5. **Atomic group test name**: the plan says "one desk on a plant drops the whole group", but in the fixed order furniture comes after desk groups, so a plant cannot precede a group. The test uses a second group that overlaps the first on one desk (`g2:overlap`, none of g2's seats placed).
6. **A group whose aisle crosses an earlier placed blocking tile or seat spot** gets `blocks_aisle` (the plan only names the reverse direction: items on a group's aisle). Same invariant, symmetric.
7. **Soft lines in `formatErrorsForModel`** read `<ref or "plan">: <code> <detail>`.
8. `ROTATION_OF` is exported from `desks.ts` (used by `compile.ts` for furniture rotation) instead of a second copy.
9. Windows are aligned to the wall's inner edge generically (`y = WALL_RING.n - fh` for n; `h - thickness` for s; `w - thickness` for e; `thickness - fw` for w); for 1-thick walls this equals the plan's table.

### Out-of-plan files
`src/lib/layout-ai/compile-gate.ts`: the plan allows moving the gate and soft warnings to a private `compile-gate.ts` in the same PR when compile.ts grows; it is a new file in the same folder.

### Follow-ups (noticed, not done)
- `ModelError` could carry the `too_few_desks` counts as a field instead of the hint regex (contract change, SIM-119.4 decision).
- The note from the plan stays open for SIM-119.4/119.5: a stored-unplaced seat of a hidden set placed anew is refused by the normal save (`layout_item_hidden`).
- Wall-hung registry items (`picture.wall`, layer furniture) still cannot go on the ring (slice A follow-up).

### Scope self-check
- Could the diff be smaller? No: every file is in the plan; the gate split is the plan's own escape hatch.
- Diff size: about +1,900 lines (product ~700, tests ~1,000, impl-log).
