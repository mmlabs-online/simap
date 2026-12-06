Status: READY

# Plan — BUG-014: "My seat" tint shows as separate translucent teal boxes, one per desk tile

## Scope summary
Scope reference is the bug report in ticket.md. Quoted:
- Expected: "Style guide §6 (`docs/art/style-guide.md`), spec LAY-06: 'My seat — teal tint over the desk': one continuous tint that follows the desk, no seams or gaps between tiles."
- Scope: "Draw the `mine` highlight as one continuous tint that covers the desk (whole footprint, no inter-tile gaps), aligned with the desk art, at every zoom." and "Update the tests that assert one tint frame per tile."
- Out of scope: real art for `state.cannot` / `state.pending`; the selected-seat outline.

Root cause confirmed with file:line:
- `src/lib/sprites/overlay.ts:36-44`: `mine` loops over `w*d` and pushes one `state.mine.tint` item per tile.
- `src/lib/sprites/placement.ts:668-671`: each item becomes a 30x22 frame op anchored `[1, 10]` (placeholder block with a 1 px transparent border), so tiles do not touch and the block sits in the lower part of the tile.
- `src/ui/roomlayout/paint.ts:168-172`: each `*.tint` frame is drawn at `TINT_ALPHA` 0.3, so every tile shows as its own box.
- Locked in by tests `placement.test.ts:247`, `:838`, `overlay.test.ts:14-32`, `paint.test.ts:656-687`.

Fix (option 1 from the ticket, no atlas change): the `mine` seat emits ONE rect op over the whole seat box (`footprint` tiles x TILE, no inset), like the existing `screen` op, painted with the teal at `TINT_ALPHA`. No repack of `public/sprites/office.*`; the `state.mine.tint` atlas key stays registered but unused (removing it is a follow-up).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug: fails on `main` before the fix, passes after (2-tile `mine` seat yields one tint area covering the whole footprint, no uncovered column between tiles) | `pnpm test src/lib/sprites/placement.test.ts -t "mine tint"`: run it on `main` (fails: 2 frame ops, no `tint` op) and on the branch (passes). |
| 2 | One teal tint over the desk, no seam/gap, for 1x1, 2x1 and deeper desks, at every zoom | Tests: `placement.test.ts` table over footprints 1x1, 2x1, 1x2, 2x2 asserts exactly one `tint` op equal to `{x: seat.x*32, y: seat.y*32, w: w*32, h: d*32}`; `paint.test.ts` asserts one `fillRect` at several zooms (1, 2, 3.5) from the rounded screen rect. |
| 3 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all green. |

## Ming verification after merge
Open `/checkin` (or any room map) as a user holding a 2-tile-desk seat: one continuous faint teal rectangle over the whole seat area, no gap in the middle, at several zoom levels.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.ts` | Add `({ type: "tint"; layer: "overlay" } & Rect)` to `DrawOp` (line ~39). In the seat loop (lines 668-671) emit `{ type: "tint", layer: "overlay", x: s.x*TILE, y: s.y*TILE, w: s.footprint[0]*TILE, h: s.footprint[1]*TILE }` when `view.state === "mine"`; keep the `overlayFor` loop for the other states. | Root cause: per-tile frame ops. | No |
| `src/lib/sprites/overlay.ts` | `overlayFor("mine", ...)` returns `[]` (tint is no longer a sprite overlay); update doc comment; export `MINE_TINT = STATUS_DOT.mine` is not needed (reuse `STATUS_DOT.mine` in paint). | Per-tile items removed. | No |
| `src/ui/roomlayout/paint.ts` | In `paintRoom` op loop (line 107) add a `tint` branch: `ctx.save(); globalAlpha = TINT_ALPHA; fillStyle = MINE_FILL ("#14b8a6"); fillRect(screenRect(op, bounds, zoom)); restore()`. Keep `TINT_ALPHA` export. Remove the now-dead `op.key.endsWith(".tint")` branch in `drawFrameOp` (168-172) and update the `TINT_ALPHA` doc comment (150-153). | Paints the single rect without seams. | No |
| `src/lib/sprites/placement.test.ts` | Add regression test first; update lines 247 and 838. | Tests locked per-tile behaviour. | No |
| `src/lib/sprites/overlay.test.ts` | Update lines 14, 17-27, 32 (mine returns `[]`). | Same. | No |
| `src/ui/roomlayout/paint.test.ts` | Replace the `paintRoom mine highlight` test (656-687). | Same. | No |

Not touched: `scripts/sprites/placeholders.mjs`, `public/sprites/office.*`, `src/lib/sprites/keys.json` (atlas stays as is; `state.mine.tint` remains a registered unused key).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/placement.test.ts` › `mine tint is one continuous rect over the whole seat box` (FIRST; fails on `main`) | For footprints from a `desk.single` seat (2x1 box incl. standard shape) and 1x1 chair-only/desk shapes: exactly one op with `type: "tint"`, rect equals seat box in px, and zero `state.mine.tint` frame ops. On `main` there are no `tint` ops and two frames, so it fails. Also check the rect covers x from `seat.x*32` to `(seat.x+w)*32` with no gap (single op, so no uncovered column). |
| `src/lib/sprites/placement.test.ts` › existing `avatar is drawn ... including a mine seat` (update line 247) | Expects one `tint` op instead of 2 `state.mine.tint` frames. |
| `src/lib/sprites/placement.test.ts` › `overlays per mode` (update 838) | `mine` yields no `state.*` frame keys; one `tint` op per seat; `cannot`/`pending`/`empty` unchanged. |
| `src/lib/sprites/placement.test.ts` › non-mine states emit no `tint` op | `occupied`, `empty`, `cannot`, `pending`. |
| `src/lib/sprites/overlay.test.ts` › `overlayFor("mine", ...)` is `[]` for 1x1, 2x1, 1x2 | Pure mapper. |
| `src/ui/roomlayout/paint.test.ts` › `paints the mine tint as one see-through fill` | One `fillRect` call between `save` / `set globalAlpha TINT_ALPHA` / `restore` with the teal fillStyle, size `w*zoom x h*zoom` rounded as `screenRect` does, at zoom 1, 2, 3.5; `globalAlpha` restored; no drawImage of `state.mine.tint`. Reuse the fake canvas `Call[]` log in the existing test. |

## Approach
1. Write the regression test in `placement.test.ts` first, run it, confirm it fails on the unmodified code.
2. Add the `tint` DrawOp type and emit it from the seat loop in `placement.ts`; empty out the `mine` case in `overlay.ts`.
3. Add the paint branch in `paint.ts`; remove the dead `.tint` frame branch.
4. Update the other tests listed above.
5. Run format, typecheck, check:layers, test, build.

Rules: R1 (lib `placement.ts`/`overlay.ts` stay pure, ui imports lib via `@/`), R4 (no atlas or art changes), R5 (tests with the logic). Domain focus does not apply (pure rendering). Check whether any other `switch`/consumer on `DrawOp["type"]` (for example `eraseMask` in paint.ts, which ignores unknown types, and `bounds` code) needs the new type; typecheck will flag exhaustive ones.

## Specialist input used
None (fast lane: size S, Gate none).

## Assumptions
- "The desk" = the seat box (`parts.box`, the same tiles the old per-tile overlay used and the seat button covers), so the tint covers the desk and, for `desk_chair` seats, the chair tile; no seam. This matches "whole footprint" in the ticket scope. If Ming wants desk tiles only, restrict the rect to the desk part (follow-up).
- A single rect is exactly aligned to tile edges, so it also follows the desk art at every zoom (rounded through `screenRect`, no per-tile rounding gaps).
- Hotspots: `placement.ts` and `placement.test.ts` are large shared files; other open tickets on them would need a rebase (none known from this plan).
- Layer `overlay` keeps the tint above furniture and avatars as before (op order is unchanged: emitted in the same place).

## Blocking questions
None

## Split proposal
None
