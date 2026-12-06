Status: READY

# Plan — BUG-019: "My seat" is shown as a teal fill over the desk; it should be a faint teal outline (~20 % opacity), no fill

## Scope summary
Bug report (ticket.md): "nền màu xanh biểu hiện chỗ ngồi đó thuộc về mình, k tô nền xanh, chỉ viền xanh mờ tầm 20% opacity."
Expected: "The 'mine' seat is marked by a teal (`#14b8a6`, `STATUS_DOT.mine`) **outline** around the seat box at about 20 %
opacity; the desk inside is not tinted. The outline is crisp at every zoom (whole device pixels, like other ops)."
Scope: "Paint the `mine` highlight as an outline only (no fill), teal at ~20 % opacity, around the seat box, at every zoom.
Decision row + style guide §6 line." Out of scope: the selected / hover / focus HTML outline, name tags, other seat states.

Root cause confirmed (code read):
- `src/lib/sprites/placement.ts:734-743`: a `mine` seat emits one `tint` op over the whole seat box.
- `src/ui/roomlayout/paint.ts:108-116`: the `tint` op is painted with `fillRect` at `TINT_ALPHA = 0.3` (`paint.ts:163`).
- Spec conflict (already decided by Ming, 2026-12-06): `docs/art/style-guide.md:145` (§6) says "teal tint over the desk +
  teal outline when selected"; LAY-06 says "mine (highlight)". Ming's rule replaces the tint with a faint outline. Record
  as D150 and change §6 in this PR.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression test fails on HEAD, passes after (no fill over the seat box; outline in mine teal at alpha 0.2 at zoom 1, 2, 3.5) | `pnpm test src/ui/roomlayout/paint.test.ts`; run it on HEAD (stash the fix) and see `paintRoom mine highlight (LAY-06)` fail |
| 2 | Mine seat is a teal outline around the seat box at ~20 %, desk not tinted, whole device pixels at every zoom | same test: four edge `fillRect`s with integer coords, `globalAlpha` 0.2, `fillStyle` `#14b8a6`, none covers the full box; `placement.test.ts` › mine outline op equals seat box |
| 3 | All checks pass | `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test && pnpm build` |
| 4 | Decision row and style guide §6 updated | read `work/decisions.md` (D150) and `docs/art/style-guide.md` §6 My seat row |

## Ming verification after merge
Look at a room map with your own seat: faint teal outline, no teal fill (visual taste of the 20 % strength and 2 px width).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/paint.ts` | Replace the `tint` branch (lines 108-116) with an `outline` branch: four non-overlapping edge `fillRect`s of width `lw` inside `screenRect` box, `globalAlpha = OUTLINE_ALPHA`, `fillStyle = STATUS_DOT.mine`, in save/restore. Replace `TINT_ALPHA` (l.159-163) with exported `OUTLINE_ALPHA = 0.2` and a helper for the line width. Update imports unaffected. | the fix | no |
| `src/ui/roomlayout/paint.test.ts` | Rewrite `paintRoom mine highlight (LAY-06)` (l.655-697) as the regression test; drop `TINT_ALPHA` import (l.13) | regression test | no |
| `src/lib/sprites/placement.ts` | Rename DrawOp `{type:"tint"}` to `{type:"outline"}` (l.42) and the emit at l.736 (same Rect, layer overlay); fix comments | the op is no longer a tint (the frame `tint` field is unrelated and stays) | no |
| `src/lib/sprites/placement.test.ts` | `"tint"` → `"outline"` at l.250, 312, 327, 332, 973; rename test at l.315 ("mine outline is one rect over the whole seat box") | follows the rename | no |
| `docs/art/style-guide.md` | §6 line 145: "My seat \| faint teal outline (about 20 % opacity) around the seat box, no fill; the desk is not tinted \| teal `#14b8a6`" | spec conflict resolved | no |
| `work/decisions.md` | Append D150 after l.156 (below) | record Ming's decision | no |

D150 row to append:
`| D150 | 2026-12-06 | Amends style guide §6 and LAY-06 "mine (highlight)" (BUG-019, Ming 2026-12-06): the member's own seat is marked by a faint teal (`#14b8a6`) outline around the seat box at about 20 % opacity, with no teal fill or tint over the desk. The selected / hover / focus HTML outline (white 2 px + teal ring) is unchanged. | Ming 2026-12-06: "k tô nền xanh, chỉ viền xanh mờ tầm 20% opacity". |`

(Before writing, re-check the last D number in `work/decisions.md`; if another PR took D150, use the next free one.)

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/roomlayout/paint.test.ts` › `paintRoom mine highlight (LAY-06)` › "paints the mine seat as a faint outline, no fill" — FIRST; fails on HEAD (HEAD does one full-box `fillRect` and no edge rects) | For zoom 1, 2, 3.5: find the `outline` op, `d = dest(op, bounds, zoom)`; assert no `fillRect` equals the full box `d`; assert within a save/restore the log has `set globalAlpha` 0.2 (literal, not the constant), `set fillStyle` `#14b8a6`, and four `fillRect`s whose union is exactly the box border of width `lw = round(2*zoom)` (top, bottom, left, right; integer coords, no overlap, nothing inside the border); no `drawImage` of `state.mine.tint` |
| same file › "small box: line width clamps so the edges never overlap" | box smaller than `2*lw` still gives rects inside the box |
| `src/lib/sprites/placement.test.ts` › existing mine tests renamed | `outline` op count 1 for mine, 0 for other states, equals seat box (desk 0/90, chair), area per seat shape |

## Approach
1. Write the regression test first and run it on HEAD to confirm it fails.
2. Rename the op in `placement.ts` and its tests (type-checked by `pnpm typecheck`).
3. Implement the outline paint in `paint.ts`. Line width `lw = max(1, round(2 * zoom))`, clamped to `min(lw, floor(d.width/2), floor(d.height/2))` (at least 1). Edges: top `(left, top, width, lw)`, bottom `(left, top+height-lw, width, lw)`, left `(left, top+lw, lw, height-2lw)`, right `(left+width-lw, top+lw, lw, height-2lw)`. Rects do not overlap, so the 20 % alpha does not double at corners. Skip zero-height side rects.
4. Update style guide §6 and decisions.
5. Run all checks. Rules: R1 unaffected (ui imports lib only); R4 files above only.

## Specialist input used
None (fast lane: XS, Gate none).

## Assumptions
- Line width is not given by Ming: 2 map px scaled by zoom, rounded to whole device pixels (min 1). At zoom 1 it is 2 px.
- The outline sits inside the seat box (does not grow the bounds). The HTML selected outline (white 2 px + teal ring) is drawn over the canvas; at 20 % the faint outline does not clash with it.
- Renaming the DrawOp `tint` to `outline` is internal (only `placement.ts`, `paint.ts` and their tests use it; grep checked). The frame field `tint` (palette recolour) is unrelated and untouched.
- Hotspots: `placement.ts` / `placement.test.ts` / `paint.ts` may also be edited by other open tickets; none known. Expect a rebase if so.
- Decision number D150 assumes D149 is still the latest at implement time.

## Blocking questions
None.

## Split proposal
None.
