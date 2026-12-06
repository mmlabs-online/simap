# BUG-014: "My seat" tint shows as separate translucent teal boxes, one per desk tile, instead of one tint over the desk

| Field | Value |
|---|---|
| Type | bug |
| State | DONE |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | unknown (Ming, 2026-12-06) |
| Introduced in | SIM-024.1 (room map renderer: per-tile `state.mine.tint` overlay with placeholder art) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/302 |

## Report
Ming, 2026-12-06: "chỗ seat của user lúc nào cũng có 2 ô mờ xanh" (the user's seat always shows two faint teal boxes).
Screenshot: a 2-tile desk with a seated avatar facing south and its name tag; over the desk top/front sit two
separate see-through teal rectangles side by side, with a visible gap between them, not aligned to the desk art.

## Environment
- Room map (`/checkin` and other maps that show seat states), any browser; a seat whose state is `mine` with a desk
  wider than one tile.

## Steps to reproduce
1. Sign in as a user who holds a seat with a 2-tile desk.
2. Open the room map for that room.

## Expected
- Style guide §6 (`docs/art/style-guide.md`), spec LAY-06: "My seat — teal tint over the desk": one continuous tint that
  follows the desk, no seams or gaps between tiles.

## Actual
- One separate 28×20 px teal block per desk tile at 30 % opacity, with a transparent gap between blocks, so a 2×1
  desk shows two boxes; the blocks sit in the lower part of each tile (anchor `[1, 10]`), not on the drawn desk shape.

## Root cause
**Confirmed** (code read + atlas pixels dumped):
- `src/lib/sprites/overlay.ts:36-44`: state `mine` emits one `state.mine.tint` frame per footprint tile.
- `public/sprites/office.json` (`"state.mine.tint": "placeholder"`; frame 30×22, anchor `[1, 10]`): the frame is still
  the generated placeholder from `scripts/sprites/placeholders.mjs:39` — a solid `#14b8a6` block with a 1 px
  transparent border on every side.
- `src/ui/roomlayout/paint.ts:168-172`: every `*.tint` frame is drawn at `TINT_ALPHA` 0.3, so each tile's block shows as
  its own faint box; the borders become gaps between neighbouring tiles.
- Covered by the existing test `src/lib/sprites/placement.test.ts:247` (expects 2 tint frames for a 2-tile seat), so
  the per-tile behaviour is locked in by tests.

## Scope
- Draw the `mine` highlight as one continuous tint that covers the desk (whole footprint, no inter-tile gaps), aligned
  with the desk art, at every zoom.
- Update the tests that assert one tint frame per tile.

## Out of scope
- Real (non-placeholder) overlay art for `state.cannot` / `state.pending`; the selected-seat outline.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. in
      `placement.test.ts` / `paint.test.ts`: a 2-tile `mine` seat yields one tint area covering the whole footprint
      with no uncovered column between tiles).
- [ ] The expected behaviour above holds (one teal tint over the desk, no seam/gap, for 1×1, 2×1 and deeper desks).
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/sprites/overlay.ts`, `src/lib/sprites/placement.ts`, `src/ui/roomlayout/paint.ts`, possibly
  `scripts/sprites/placeholders.mjs` + repacked `public/sprites/office.*` (style guide §8b), tests.
- Options for the planner: emit one rect op over the desk footprint (like `screen`) instead of per-tile frames, or a
  seamless tile frame (full-tile, no border, anchor matching the desk top).
- Test level: Vitest unit test.

## Notes / answers from Ming

## Handoff

### 2026-12-06 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 41k, implementer×1 default 39k, reviewer×1 default 31k; totals as reported by the Agent tool)
- Done: one `tint` rect op per mine seat over the seat box, painted once at 0.3 alpha; per-tile frames removed; regression test failed before / passes after; all checks green. PR https://github.com/mmlabs-online/simap/pull/302.
- In progress / next: Ming reviews and merges the PR.
- Gotchas: `state.mine.tint` atlas key is now unused (repack follow-up). BUG-015 also edits `placement.ts`; implement it on top of this change.
