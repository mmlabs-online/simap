# BUG-019: "My seat" is shown as a teal fill over the desk; it should be a faint teal outline (~20 % opacity), no fill

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | unknown (Ming, 2026-12-06, after BUG-014) |
| Introduced in | SIM-024.1 (teal tint per style guide §6); reshaped to one fill by BUG-014 (#302) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/309 |

## Report
Ming, 2026-12-06: "nền màu xanh biểu hiện chỗ ngồi đó thuộc về mình, k tô nền xanh, chỉ viền xanh mờ tầm 20% opacity."
The teal background shows that the seat is mine. Do not fill it teal; draw only a faint teal outline at about 20 %
opacity.

## Environment
- Every room map that shows seat states (presence view and others), any browser, any zoom.

## Steps to reproduce
1. Sign in as a member who holds a seat.
2. Open the room map.

## Expected
- The "mine" seat is marked by a teal (`#14b8a6`, `STATUS_DOT.mine`) **outline** around the seat box at about 20 %
  opacity; the desk inside is not tinted. The outline is crisp at every zoom (whole device pixels, like other ops).

## Actual
- One teal rect filled over the whole seat box at 30 % opacity (`TINT_ALPHA = 0.3`).

## Root cause
**Confirmed** (code read): this is the behaviour the style guide asks for, so it is a design change by Ming.
- `src/lib/sprites/placement.ts:734-742`: a `mine` seat emits one `tint` op over the seat box (BUG-014).
- `src/ui/roomlayout/paint.ts:108-115`: the `tint` op is painted with `fillRect` at `TINT_ALPHA` (0.3,
  `paint.ts:163`).
- **Spec conflict:** `docs/art/style-guide.md:145` (§6) says "My seat: teal tint over the desk + teal outline when
  selected", and spec LAY-06 says "mine (highlight)". Ming's rule replaces the tint with a faint outline; the planner
  records a decision row and updates style guide §6 in the same PR.

## Scope
- Paint the `mine` highlight as an outline only (no fill), teal at ~20 % opacity, around the seat box, at every zoom.
- Decision row + style guide §6 line.

## Out of scope
- The selected / hover / focus HTML outline (white 2 px + teal ring, §6), name tags, other seat states.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. in
      `paint.test.ts`: a `mine` seat makes no `fillRect` over the seat box; it strokes (or draws edge rects of) the
      seat box outline in the mine teal at alpha 0.2, at zoom 1, 2 and 3.5).
- [ ] The expected behaviour above holds.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/roomlayout/paint.ts` (+ test), maybe `src/lib/sprites/placement.ts` naming (`tint` → outline), style
  guide §6, `work/decisions.md`.
- Line width is not given by Ming: planner picks one that reads at 1.0× (e.g. 2 px scaled by zoom, whole device pixels)
  and states it as an assumption. Check the outline does not clash with the selected-seat HTML outline.
- Test level: Vitest unit test.

## Notes / answers from Ming

## Handoff

### 2026-12-06 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 36k, implementer×1 default 36k, reviewer×1 default 34k; totals as reported by the Agent tool)
- Done: mine highlight painted as four edge rects (teal, alpha 0.2, 2 px × zoom), no fill; DrawOp `tint` → `outline`; D150 + style guide §6; regression test failed on 671c030e and passes now. PR https://github.com/mmlabs-online/simap/pull/309.
- In progress / next: Ming reviews and merges; confirms 20 % / 2 px look.
- Gotchas: the 2 `scripts/ci-workflows.test.ts` failures come from `main` (#305).
