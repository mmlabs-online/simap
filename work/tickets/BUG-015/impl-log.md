## Attempt 1 — 2026-12-06

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/tag-layout.ts | Root cause: tags anchored to the desk rect with a name-less dot fallback. Now anchor-based (`ax/ay`), `TAG_SHORT = 64`, no `DOT`/`kind`, forced least-overlap last resort. |
| src/lib/sprites/tag-layout.test.ts | Regression test and new/rewritten cases. |
| src/lib/sprites/placement.ts | `SeatBox.spotX/headY` (character position); `headY` from the rest-pose ops, also for away seats. |
| src/lib/sprites/placement.test.ts | Test for `spotX`/`headY`. |
| src/ui/roomlayout/SeatOverlay.tsx | Feed anchors via `screenEdge`; dot branch and dot `hoverPos` removed. |
| src/ui/roomlayout/SeatOverlay.test.tsx | Updated the dot test; crowded and anchor-follows-zoom tests. |
| work/decisions.md | D146 (D80 amendment, as the plan asks). |

### Regression test (red first)
- `tag-layout.test.ts › BUG-015 regression › 6x4 grid ... at 1x / 0.75x` was written first, the fixture carrying both the
  old desk rect fields and the new `ax/ay`. Run on the pre-fix `layoutTags`: 2 failed (both zooms), assertion "tag top
  + TAG_H <= ay - GAP" false (the old code places tags below/by the desk, not above the head). Passes after the fix.

### Tests added / changed
- tag-layout.test.ts: regression (1x, 0.75x); lone seat centred at ay - GAP; adjacent seats at zoom 1 and 4; crowded
  tags shrink to TAG_SHORT; edge clamp and top-row y = 0; obstacles; impossible density keeps text tags; determinism;
  openTagRect adapted. Dot cases removed.
- placement.test.ts › seats carry spotX and headY.
- SeatOverlay.test.tsx › desk-only away tag (dot expectations dropped); crowded room at zoom 0.1; anchor follows zoom.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 1544 files, no violations
- test: Test Files 607 passed | 1 skipped; Tests 6099 passed | 7 skipped
- build: exit 0

### Deviations from the plan (needed to make the plan's own regression test pass)
- `TAG_SHORT` is 64, not 76: the grid's top row (anchors 64 px apart, tags clamped to y = 0, nothing to stack above)
  only fits without overlap at 64 px.
- Candidate shifts also include `ax - 8` and `ax - w + 8` (anchor stays inside the tag).
- Truncate-first when a neighbour's anchor on the same row is within reach of the full tag (`crowded`), otherwise
  greedy full-width tags pushed later seats into forced overlap in the 6x4 grid.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Ming visual check: tags over the desks of the row above, bubble (D92) collision with the new tag position.

### Scope self-check
- Could the diff be smaller? No.

## Attempt 2 — 2026-12-06 (REWORK, review attempt 1)

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/tag-layout.ts | Issue 1: `crowded` rule removed; plan try order `[0,full] [1,full] [0,short] [1,short] [2,full] [2,short]`; row-0 minimum slot reserved for every not-yet-placed seat. Pick order: no overlap with placed tags/obstacles/reserved slots, else no overlap with placed tags/obstacles, else forced least-overlap. |
| src/lib/sprites/tag-layout.test.ts | Issue 1: new two-seats-64px-apart full-width test; impossible-density test updated (first seat may keep full width, forced tags are `TAG_SHORT`, area widened to 256 so a full tag fits). Issue 2: dot check (`width < TAG_MIN` ids empty) right after `toHaveLength(24)`; dropped the dead `top + TAG_H === 0` term. |
| work/decisions.md | Issue 3: D146 got its Why cell. |

### Regression evidence (red on old code)
Committed `tag-layout.test.ts` against `git show fe425c92:src/lib/sprites/tag-layout.ts`: both `BUG-015 regression` cases fail on the new dot check, `expected [ Array(5) ] to deeply equal []` (1x, 5 dots) and `Array(6)` (0.75x, 6 dots). Green on the fixed code.

### Checks
- format:check: exit 0
- typecheck: exit 0; check:layers: 1544 files, no violations
- test: Test Files 607 passed | 1 skipped; Tests 6100 passed | 7 skipped
- build: exit 0

### Deviations from the plan
- `TAG_SHORT` is 64, not 76 (unchanged from attempt 1; the plan marks it tunable).
- Extra shift candidates `ax - 8` / `ax - w + 8` (anchor stays inside the tag).
- The attempt-1 `crowded` truncate-first rule is gone; the plan's try order is restored, with the reserved slots added (as the review instructed) so greedy full-width tags do not force later seats into overlap.

### Out-of-plan files
None.

### Follow-ups
- Nits from review (loose spot tolerance in placement.test, O(n^2) `find`) not touched.

### Scope self-check
- Only the three review issues were changed.
