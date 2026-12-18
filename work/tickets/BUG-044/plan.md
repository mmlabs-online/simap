Status: READY

# Plan — BUG-044: A member sitting on the top tile of a vertical sofa is hidden behind the sofa

## Scope summary
Ticket Scope: "Fix the cause above so sitters on every sit spot of a sofa draw in front of it; nothing else."
Out of scope: "Other multi-row furniture that is not sittable; new art."

Root cause confirmed by reading the code on the current branch (SIM-252 code, not on main):
- `placement.ts:747-749` `sortRow` returns `i.y + i.d - 1` (bottom row); `placement.ts:924-929` pushes every non-floor/shadow/overlay op of the item as an occluder with `baseY: (row + 1) * TILE`.
- `depth.ts:61-62` `masksFor` keeps occluders with `o.baseY > feetY`. A sitter on a sit spot is a character painter with `baseY = (spot.y + 1) * TILE` (`depth.ts:75`, from `characterPainter`; sit spots come from `sitSpotsOf`, `sit-spots.ts:24-44`, which gives one spot per tile of the facing edge, so a 1 x 2 `sofa.e`/`sofa.w` has two spots, rows y and y+1).
- Sofa at (5,5) rotation 90: occluder line 7*32 = 224. Top-tile sitter feet = 6*32 = 192 < 224, so the whole sofa masks the sitter. Bottom tile: 224 > 224 is false, so no mask. Horizontal sofa: one row, always equal, never masked. Confirmed; no correction.

Chosen fix (smallest): the depth line of a sittable item is the line under its FIRST sit-spot row (the topmost spot), not under its bottom row. Only the occluder `baseY` changes; the paint sort row (`sortRow`) is unchanged, so static draw order is unchanged.
- Sitter on either tile: feet >= top line, so not masked. Both tiles fixed.
- Walker passing behind (any row above the sofa's top row): feet < top line, still masked. Walkers cannot stand on sofa tiles (blocked, `walk-path.ts:76-79`); a walker beside the sofa has no box overlap with the 1-wide art, as before.
- Horizontal sofa and `chair.public` (1 row): top sit row = bottom row, so identical values; no behaviour change.
- Rejected alternative: exempting a sitter from the occluders of its own sofa; `masksFor` has no identity of occluders or sitters, so it needs more plumbing.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A regression test reproduces the bug, fails before the fix, passes after | `placement.test.ts` "BUG-044" test (below) fails on branch HEAD without the `placement.ts` change (baseY 224 instead of 192), passes with it; also `masksFor(list.occluders, 6*32, rect)` returns no sofa op |
| 2 | Sitter on either tile of a vertical sofa (east and west) drawn in front; bottom tile and horizontal sofa unchanged; a walker passing behind still masked | Tests "top and bottom tile sitters get no sofa mask (rotation 90 and 270)", "horizontal sofa baseY unchanged", "walker one row above the sofa is masked"; run `pnpm test src/lib/sprites/placement.test.ts src/lib/sprites/depth.test.ts` |
| 3 | The lobby demo seats a member on the top tile and the PR shows it | Run `next dev`, open `/dev/roommap-lobby`: member at (5,5) sits fully visible on the east-facing sofa; screenshot committed under `work/tickets/BUG-044/screenshots/` and linked in the PR (CLAUDE.md UI PR rule) |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/placement.ts` | In the occluder loop (~924-929) use `lineRow = sitLineRow.get(item.id) ?? row` for `baseY`. Build `sitLineRow` (item id -> min row of `sitSpotsOf(...)`) from the layout fixtures with their spec and rotated footprint, as `walkGrid` does (`walk-path.ts:70-80`), before the `entries` loop. Do not touch `sortRow`/`entries` order | The fix | check `.github/risk-tiers.yml`; not expected |
| `src/lib/sprites/placement.test.ts` | Add tests (below), next to the "SIM-252 vertical sofa" describe (~line 90) | Regression + guards | no |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | Move `ids[3]` from `{x: 5, y: 6}` to the top tile `{x: 5, y: 5}` (and `ids[4]` to `{x: 8, y: 5}` if the west sofa should show it too; keep one bottom-tile sitter if desired), update the comment at 92-94 | Acceptance 3 | no |
| `work/tickets/BUG-044/screenshots/*.png` | Playwright screenshot of the lobby | UI PR rule | no |

The implementer should check that a fixture at (5,5) is not also where `ids[0]`'s pet rest or label lands (comment at 92-93); adjust only if the demo breaks.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `placement.test.ts` › "BUG-044: a sofa at (5,5) rotation 90 has its occluder line under the top sit row (6*32), not 7*32" (FIRST; `buildDrawList(..., { depth: true })`, filter occluders by `key.startsWith("sofa")`) | Regression; fails before fix |
| `placement.test.ts` › "BUG-044: masksFor of a character with feet on the top tile (6*32) and on the bottom tile (7*32) returns no sofa op, rotations 90 and 270" | Both sit tiles, east and west (rect from the sofa column) |
| `placement.test.ts` › "BUG-044: a walker one row above the vertical sofa (feet 5*32) is still masked by the sofa op" | Walkers behind stay masked |
| `placement.test.ts` › "BUG-044: horizontal sofa (rotation 0) and a non-sittable 2-deep item keep baseY at their bottom row" | Unchanged cases; the non-sittable item guards scope |

## Approach
1. Write the regression test first; confirm it fails on HEAD.
2. Add the `sitLineRow` map in `placement.ts` (pure, uses existing `sitSpotsOf`, `footprintOfSpec`; use the same `specs` lookup `placement.ts` already has at ~line 281 / `walkGrid` args at 781). Apply only to occluders.
3. Add the remaining tests; move the demo sitter; screenshot.
4. Rules: R1 respected (`src/lib` only imports lib; demo is a page); R4: only the files above.

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Fixture ids equal `Item.id` for fixture items (check at `addItem`, ~line 330-366); if a fixture can expand to several items, key the map by the same id the occluder loop sees.
- Hotspot: `placement.ts` and `placement.test.ts` are also edited by SIM-252 (same branch, PR #548, not merged); this ticket goes on the same branch, so expect a rebase only if SIM-252 changes before merge.
- Static seated characters at desks (`occludeSeated`) are unaffected; they do not sit on sofas.

## Blocking questions
None.

## Split proposal
None. Estimated change is well under 100 lines.
