Status: READY

# Plan — BUG-046: A seated character behind a tall item is painted over it

## Scope summary
- `docs/spec-v1.md:2327-2330` (PRE-09 *Drawing*; the ticket's `:2277` is stale): "Characters (own and others', standing,
  walking or sitting) are drawn depth-sorted with the furniture by their tile row, so a character behind a desk, sofa or
  wall top is partly hidden by it and one in front covers it ... Name tags, chat bubbles, seat-state overlays and the
  VIS-05 tint stay above. A busy room (VIS-05 performance bar: 8 walkers plus ambient animation) stays smooth."
- Ticket Scope: "Make furniture in front of a seated character hide it, with idle animation on and off." Out of scope:
  "Name tags, bubbles and seat-state overlays" and "New art or anchor changes".
- `work/decisions.md` D263 (G4): "BUG-046 is fixed before Admins place the scene."

### Root cause (re-verified in the current code, confirmed)
- Idle on: `src/lib/sprites/placement.ts:986` sets `mask: s.dir === "s" && s.desk ? (groupOps.get(s.id) ?? []) : []`.
  `idlePainters` (`src/lib/sprites/idle.ts:56-76`) passes it through, so no other furniture hides the sitter. Walkers get
  `masksFor` over all occluders (`src/lib/sprites/depth.ts:63-85`).
- Idle off: `placement.ts:988-990` emits the sitter's `avatar` ops after all furniture, and the layer sort at
  `placement.ts:1054-1060` keeps them on top. Only a south-facing sitter with a desk is moved into the furniture rank
  (`pendingBehind`, `placement.ts:842`, `946-954`), and that one is already hidden correctly by later rows.
- Not affected: walking, standing, and sofa or public-chair sitters. They are overlay painters that already use
  `masksFor` (`depth.ts:341-354`). `depth.ts` and `idle.ts` need no change (unlike the ticket's technical note).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "A regression test reproduces the bug: it fails on `main` before the fix and passes after" | `placement.test.ts` › `BUG-046: a tall item in front of a seated character covers it (idle off and on)`. impl-log records the failing run before the fix. |
| 2 | "A seated character is partly hidden by a tall item in front of it, with idle animation on and off, in all four facings; an item behind it still does not cover it." | The four-facing tests below (static op order and `idle[].mask`), plus the "behind" test. |
| 3 | "A character's own chair and desk, a vertical sofa (BUG-045) and side-by-side seats look as before." | The "own items", "sofa" and "side by side" tests; existing BUG-045 and VIS-02 draw-order tests and `placement.golden.test.ts` pass with the snapshot unchanged. |
| 4 | "The VIS-05 performance bar still holds." | Masks are built once in `buildDrawList`, not per frame (test: an open-floor room has empty masks). Open `/dev/roommap-busy` and confirm walking and idle stay smooth; record in impl-log. |
| 5 | "All checks pass; the PR shows before and after screenshots of `/dev/tet-decor`." | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `work/tickets/BUG-046/screenshots/` holds before and after of `/dev/tet-decor` and `/dev/tet-scene`. |

## Ming verification after merge
None. (Optional: look at a live room with a tall item in front of a desk, with and without reduced motion; the signed-in map is not viewed by the agent.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/seated-cover.ts` (new) | Pure helpers: "is this item the seat's own", "which ops are in front of this sitter", "which of them overlap its box". Type-only imports from `placement`/`depth` (a runtime import of `depth.ts` would make a cycle, since `depth.ts` imports `TILE` from `placement`). | One rule for both paths | No |
| `src/lib/sprites/placement.ts` (lines 338-346, 844-1060) | Record each furniture and static-pet op's depth line; build the idle mask from it; place static sitters in furniture order when one is covered. | The fix | No |
| `src/lib/sprites/placement.test.ts` | Tests below | R5 | No |
| `src/app/dev/tet-scene/TetSceneDemo.tsx` (lines 39-40) | Remove "the seated one is painted over it, BUG-046" from the comment. Check the screenshot: the hand-spliced standing people must still look right. | Comment becomes false | No |

`src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` should not change. If it does, see Assumptions.

## Data model / migration
None.

## API contract
None.

## Tests to write
All in `src/lib/sprites/placement.test.ts`, `describe("BUG-046 seated characters behind tall items")`. Rotation to facing of the sitter: 0 = n, 180 = s, 90 = w (desk on its left), 270 = e (desk on its right). The tall item sits below the chair row (below the desk row for 180).

| Test (file › name) | Covers |
|---|---|
| `BUG-046: a tall item in front of a seated character covers it (idle off and on)` (write first, see it fail) | Ticket layout: desk at (1,1), seated member, `decor.tet.mai` at (1,3). Idle off: the first avatar op index is lower than the mai op index. Idle on (`presence`, `idle: true`, no `depth`): `idle[0].mask` contains the mai op. |
| `... all four facings, decor.tet.mai, decor.tet.dao, decor.xmas.tree, plant.tall` | Criterion 2, table-driven, both paths |
| `... scene.tet one row in front hides the seated member` | SIM-297 3-wide backdrop: desk (5,3) rotation 0, scene at (5,5) |
| `... two rows behind a tall tree is still covered` | Ticket step 2 |
| `... an item behind the sitter does not cover it` | Item's bottom row above the chair row: drawn before the sitter; absent from the mask |
| `... own chair, desk, devices and desk goods never cover the owner` | All four facings and chair-only seat, with Monitor, PC, Laptop and a `prop.mug` fixture on the desk, plus a tall item in front of a second seat to switch on the reorder. Sideways desks have a lower row than the chair, so this is the main regression risk. |
| `... an east-facing sitter is over its desk and under a tall item below its chair` | The one tie-order conflict (item at smaller x on the own desk's row) |
| `... vertical sofa beside a seat does not cover it; side-by-side seats keep their order` | BUG-045, side by side |
| `... a sitter behind another sitter stays behind when one of them is covered` | Character order by row after the reorder |
| `... a resting pet: behind its owner on the same row, over it on the row in front` | Static pets (`pets: true`, idle off) |
| `... walls and a door below a seat` | A wall-layer op in front that overlaps the sitter is drawn over it (use a custom wall-layer item with a tall image, since library wall art does not rise above its tile); library walls and doors leave the order unchanged |
| `... a custom image item in front is in the mask and after the sitter` | `image` and placeholder ops |
| `... a room with nothing in front keeps the old order and empty masks` | No visual change, performance |

## Approach
1. Write the first test and record the failure (R5, bug rule).
2. In `placement.ts`, inside the existing `for (const { item, row } of entries)` loop, record for every op of layer `furniture` or `wall` (and images or placeholders of those layers): the item and `baseY = ((sitLineRow.get(item.id) ?? row) + 1) * TILE`. This does **not** depend on `art.depth` (`/dev/tet-scene` and the export path draw without it). Record static pet ops with `(p.row + 1) * TILE` in `emitPets`. Reusing `sitLineRow` keeps BUG-045 fixed.
3. In `seated-cover.ts`:
   - **Own items** of seat `s`: item id `s.id` or starting `${s.id}:` (desk, chair, devices), and any `sub` item standing inside the seat's desk footprint (mug, papers).
   - **In front** of `s`: recorded ops with `baseY > (chairY + 1) * TILE` and not own (the same strict rule as `masksFor`).
   - **Covers**: an in-front op whose box meets the sitter's box.
4. Idle on: `mask = [...(south with desk ? groupOps : []), ...covering ops]`, with no duplicates. The box is the union of the rest-pose ops grown by 8 px on each side, so type and wave frames stay inside. The existing south-facing desk mask stays as it is.
5. Idle off: after the seat loop knows the static sitters, do nothing unless at least one non-south (not `pendingBehind`) sitter is covered. This keeps every other room byte-identical. If one is covered, give **all** those sitters furniture rank (`furnitureRank`) and a fractional order key, so the existing sort at `placement.ts:1054-1060` becomes `(rank, key ?? index, chairRow, index)`:
   - key = just before the first in-front op of that seat (all in-front ops, not only overlapping ones, so sitters stay ordered by row), or the end if none;
   - never before the seat's last own op. If in-front ops then sit before the key (east-facing sitter: item left of its desk on the same row), give the overlapping ones a key just after the sitter.
   - South sitters keep their place before their desk.
6. In-front `wall`-layer ops that cover a static sitter (south ones included) also get `furnitureRank`, so walls behave as they do for walkers.
7. `occludeSeated`, `top`, screens, outlines and seat-state frames stay unchanged, so tags, bubbles and overlays remain above (PRE-09). No change to `paint.ts`, `idle.ts`, `depth.ts`, `WalkLayer.tsx` or any art.
8. Screenshots: take "before" on `main`, "after" on the branch (`next dev`, Playwright).

Rules: R1 (all logic in `src/lib`, pure), R4, R5. No R2/R6/R7 impact.

### Consumers of the draw list checked
| Consumer | Effect |
|---|---|
| `RoomMap.tsx:600-620` (static canvas and `WalkLayer`) | Both paths fixed; `idle[].mask` flows through unchanged |
| `paint.ts` `paintRoom` / `paintExport` (PNG export) | Follows the new op order, no code change |
| `paint.ts` `eraseMask` (overlay) | Already handles frame, image and placeholder mask ops |
| `EditorCanvas.tsx:102` | No seat views, so no characters; unchanged |
| Sign-in scene and small-world scenes | Same op order unless a sitter is covered |
| Dev demos (`tet-decor`, `tet-scene`, `roommap-busy`, `arena`, `xidach`, `tug-art`) | Follow the list; `tet-scene` splices people before the scene op, so check it |

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- "In front" uses the walkers' rule (item's depth line strictly below the chair row), so a neighbour's chair, desk or monitor on a lower row may now hide a few pixels of a sitter. That is what PRE-09 asks and what walkers already do; it is not treated as a change to "side-by-side seats look as before".
- A two-deep sideways desk of a neighbour can clip a few pixels of overhang from a sitter beside it, for the same reason.
- `erase` on the overlay also clears earlier (farther) painters under the mask, which is correct for depth. A later neighbour's mask can clear a few pixels of an earlier sitter on the same row where it overlaps that sitter's own sideways desk; walkers have the same limit today.
- If the golden snapshot changes (the sign-in scene or a demo layout has a covered sitter), the implementer may update it only after checking that each changed block has the same ops in a different order, and records the case in impl-log.
- Draw order between sitters in rooms where nothing is covered stays as today, even where it is layout order rather than row order (out of scope; follow-up if seen).
- Hotspot: `placement.ts` and `TetSceneDemo.tsx` may be edited by SIM-298, SIM-299 or SIM-300 (BACKLOG now); no rebase expected.

## Blocking questions
None

## Split proposal
None (about 100 lines of code plus tests).
