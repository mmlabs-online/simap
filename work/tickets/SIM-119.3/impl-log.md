## Attempt 1 — 2026-12-11 (slice A; Q1 reading (a), D191)

### Files touched
| File | Required because |
|---|---|
| `src/lib/layout-ai/types.ts` | Shared types of the plan, brief, frame and seat mapping (plan section 1, 3, 5) |
| `src/lib/layout-ai/frame.ts` | `WALL_RING`, `roomFrame` |
| `src/lib/layout-ai/brief.ts` | `itemRole`, `buildBrief`, `briefText` |
| `src/lib/layout-ai/schema.ts` | `PLAN_LIMITS`, `buildPlanJsonSchema`, `SIZE_JSON_SCHEMA`, `JsonSchemaNode` |
| `src/lib/validate/layout-ai.ts` | `parsePlan`, `parseSizeSuggestion` |
| `src/lib/layout-ai/seat-map.ts` | `seatClassOf`, `isProtected`, `minimumDeskCount`, `mapSeats` (D113, reading a) |
| `src/lib/layout-ai/test-catalog.ts` | Shared test fixture |
| `src/lib/layout-ai/{frame,brief,schema,seat-map}.test.ts`, `src/lib/validate/layout-ai.test.ts` | Tests listed in the plan |

### Tests added / changed
- All tests listed in the plan's "Tests to write" table, under the same names (44 tests in 5 files).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0 (next typegen + tsc)
- check:layers: 2141 files, no violations
- test: Test Files 838 passed | 1 skipped; Tests 8609 passed | 7 skipped
- build: exit 0
- A10 grep (`Date|Math.random|process.env|fetch(` over layout-ai and validate/layout-ai.ts): empty

### Deviations / decisions where the plan was ambiguous
- Opening `offset` is absolute from x=0 / y=0 (as the interface comment says). `outside_wall` therefore holds when
  offset < first inner tile (n/s: 1; e/w: 2, below the 2-row north wall) or offset + extent > end of the inner span
  (n/s: w-1; e/w: h-1). The plan's "inner length counted from x=1" is the same span. Along-wall extent: a door is
  `w` wide always (its depth is `h`, may reach into the interior, so no depth check); a window is `w` on n/s walls,
  `h` on e/w walls.
- A wall-layer item for the bounds rule is `layer === "wall"` (custom wall kind). Registry `picture.wall` has layer
  `furniture`, so it is bounded by the interior, not the wall ring.
- Id format errors give `bad_field`; the `ref` for an unusable id (bad format, duplicate, missing) is `<array>[<index>]`.
- Entries with `rows`/`cols`/`aisle` out of range (rows or cols < 1, aisle outside 1..4) give `bad_field`.
- Empty `seatSet` with no visible default set gives `unknown_seat_set`. The parsed plan stores the canonical set name.
- Non-directional furniture/decor gets `facing: "s"` in the parsed plan.
- `room_too_small`: floorZones, deskGroups and furniture are skipped (one issue on `"plan"`); decor is still checked
  (wall-layer decor can sit on the ring).
- `no_perimeter` uses the plan's `walls.perimeter` (anything but `true` counts as false).
- `buildBrief` does not read `MapItemDto.kind`; roles come only from the spec (so seat/chair rows are left out).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Registry `picture.wall` (and other wall-hung registry items) is layer `furniture`, so the model cannot place it on
  the wall ring in v1; revisit in SIM-119.3b if pictures should hang on walls.

### Scope self-check
- Could the diff be smaller? No: contracts, validator and tests listed by the plan; no slice B code.
