Status: READY

# Plan — SIM-302.1: Draw the bigger xì dách table, its chairs and seven places for cards and names (GAM-13, GAM-16)

## Scope summary
`docs/spec-v1.md`:
- GAM-13 *Fixture* (:4220-4224): "a 5 × 3 table top in the middle and 7 chairs around it [...] Art is drawn by Claude and reviewed by Ming (D138)."
- GAM-13 *Chairs* (:4225-4235): the tile and facing of each chair.
- GAM-16 *Cards and names* (:4380-4384): "Each place's cards lie on the table top in front of its chair, before and at the reveal, with up to five cards. While the participant is not on the chair, their name shows at the place. At rest, no character, pet, name tag, status pill, state label or button covers a card, with 7 people, long Vietnamese names and at every zoom; long names are shortened, in full on hover or focus."
- GAM-16 (:4387-4388): "The chairs are not seven extra tab stops".
- GAM-13 *Old 3 × 2 tables* (:4242-4243): "same size, reach, card places and buttons".

Nobody can sit yet (SIM-303, SIM-304), so every participant's name shows at their place. Tags and pills of people **on** the chairs are SIM-304.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Top and seven chairs drawn per the GAM-13 table; upper and side sitters behind the top, lower in front | `placement.test.ts` (part tiles and depth lines, and `masksFor` with a figure at each chair); screenshots |
| 2 | Cards of seven people, up to five each, in front of their chairs, no overlap, before and at the reveal, every zoom | `table-art.test.ts` (boxes disjoint and inside the top, zoom 0.1 to 4.0 after pixel rounding); `/dev/xidach/map?table=large&cards=5` at zoom 0.5, 1 and 2 |
| 3 | Each participant's name at their place; shortened; full on hover or focus | `name-places.test.ts`, `XidachNames.test.tsx`; screenshots with seven long Vietnamese names. Below zoom 0.5 see choice 1 |
| 4 | Board and button cover no card, desktop and 390 px | `xidach-board.test.ts` (set in the middle, at each wall and corner); screenshots at 390 px |
| 5 | Old table as before | Existing tests for the old geometry pass with unchanged numbers; committed-atlas test: old frames identical; screenshot |
| 6 | Ming has seen the art in the PR | PR screenshots; Ming's reply before the merge |

## Ming verification after merge
None. Ming reviews the art **before** the merge (AC6).

## Choices for Ming
| # | Choice | Default | Alternative |
|---|---|---|---|
| 1 | Names when the map is zoomed far out | Below zoom 0.5 the names on the map are hidden: about three letters would fit. The list beside the map still shows them. The spec says "at every zoom", so this needs one added line in GAM-16 | Always show them, unreadable when small |

The ticket has no plan gate. If Ming has not answered when this is built, use the alternative (what the spec says today): set the threshold constant to 0 and leave the spec line out.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/xidach.mjs` | Draw the top, five chair parts and the composite; `--export` writes seven more PNGs | AC1 | No |
| `assets/art/export/table.xidach.large.png`, `.top.png`, `.chair-s.png`, `.chair-e.png`, `.chair-w.png`, `.chair-n.png`, `.chair-n-back.png` (new) | Exported art | AC1 | No |
| `src/lib/sprites/keys.json` | Six part keys with `variantOf: "table.xidach.large"` (not placeable) | AC1 | No |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas` | AC1 | No |
| `src/lib/sprites/xidach.ts` | `XIDACH_LARGE_PARTS`: frame, tile offset, size, `front` flag, built from `XIDACH_CHAIRS` | One source for tiles | No |
| `src/lib/sprites/placement.ts` (:569-600, :787, :959-985) | Expand the large key into its parts, each with its own row | AC1 depth | No |
| `src/lib/xidach/table-art.ts` (:21-139) | Seven places on the large top; the art box per table; replaces the interim large case of `cardTable` | AC2 | No |
| `src/lib/xidach/name-places.ts` (new) | Where each name goes, its width and the zoom threshold | AC3 | No |
| `src/ui/roomlayout/XidachNames.tsx` (new) | The names on the map | AC3 | No |
| `src/ui/roomlayout/XidachCards.tsx` (:59-74) | Art box from the table variant | AC2 | No |
| `src/lib/sprites/xidach-board.ts` (:26-87) | Accept the table's art box and its card boxes | AC4 | No |
| `src/ui/roomlayout/RoomMap.tsx` (:682-688, :865-890, :994-1005, :1104-1117) | Seven card boxes instead of one; names; board input | AC2 to AC4 | No |
| `src/ui/copy/xidach.ts` | Label of the group of names | AC3 | No |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | Long Vietnamese names; table at a wall or corner | Screenshots | No |
| `scripts/sprites/fixtures/atlas-before-sim-302-1.json` (new) | Atlas frames before this ticket | AC5 | No |
| `docs/art/style-guide.md` (:184, :210) | Inventory row and export note | Style guide §7, §8 | No |
| `docs/spec-v1.md` (:4380-4384, changelog) | Only if choice 1 is accepted: "Below zoom 0.5 the names are hidden on the map; the list beside it shows them." | Spec is the source of truth | No |
| `work/tickets/SIM-302.1/screenshots/*` (new) | See AC1 to AC5 | UI PR rule | No |

Tests: `scripts/sprites/xidach.test.ts`, `scripts/sprites/committed-atlas.test.ts`, `src/lib/sprites/{xidach,placement,xidach-board}.test.ts`, `src/lib/xidach/table-art.test.ts`, `src/lib/xidach/name-places.test.ts` (new), `src/ui/roomlayout/{XidachCards,RoomMap}.test.tsx`, `src/ui/roomlayout/XidachNames.test.tsx` (new).

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scripts/sprites/xidach.test.ts` › each part has its size and palette colours; the composite equals its parts put together and is clear on the 13 open tiles | AC1 |
| `scripts/sprites/committed-atlas.test.ts` › every part frame is present (`pack.mjs:183` leaves out a part without art silently); earlier frames identical | AC1, AC5 |
| `src/lib/sprites/xidach.test.ts` › parts stand on the `XIDACH_CHAIRS` tiles and face as listed | AC1 |
| `src/lib/sprites/placement.test.ts` › lines from the set's top: upper chairs 32, side chairs 96, top 128, lower chairs 160, lower backrests 161; a figure at each chair is hidden by, or hides, the top as AC1 says; the composite is not drawn too; with a part frame missing the composite is drawn; the old table's ops are unchanged | AC1, AC5 |
| `src/lib/xidach/table-art.test.ts` › seven five-card hands, before and at the reveal: boxes disjoint, inside the top, in front of their chair, at every zoom level after rounding; with 1 to 6 players each hand is at its **seat's** place; old numbers unchanged | AC2, AC5 |
| `src/lib/xidach/name-places.test.ts` › no name covers a card or another name at every zoom from 0.5 to 4.0; set at the left and right edge: the name is narrower, still inside the map; threshold | AC3 |
| `src/ui/roomlayout/XidachNames.test.tsx` › shortened, full text on hover and focus, one tab stop, arrow keys move, a click does not walk; nothing for an old table | AC3 |
| `src/lib/sprites/xidach-board.test.ts` › large set in the middle, at each wall and corner, zoom 1 and 2, 390 px canvas: board and button cover no card; old results unchanged | AC4, AC5 |
| `src/ui/roomlayout/RoomMap.test.tsx`, `XidachCards.test.tsx` › obstacles are seven boxes for the large set, one for the old; canvas size and mask line | AC2, AC4 |

## Approach
Numbers are room px from the set's top-left corner; the top covers x 32-192, y 32-128.

1. **Art** (style guide §8). Top: 5 × 3 tiles at (1, 1), canvas 160 × 112. Chairs: 1 × 1, canvas 32 × 48. `chair-n-back` is only the backrest of the two lower chairs, so a later sitter is behind it and SIM-304 needs no new art. The composite (224 × 176) is for the palette and Map items. Parts carry their own shadow.
2. **Parts.** In the fixture loop, `table.xidach.large` becomes ordinary items with ids `<fixture id>:<part>`, each with its own bottom row, so `depth.ts` does not change. `front: true` on the backrest adds 1 px to its line. If a part frame is missing (an old cached atlas), draw the composite.
3. **Card places.** Each hand gets a box of 46 × 19.6 px, before and at the reveal; a stack is centred in it. Places go by **seat number**, not by order as on the old table, because the chair belongs to the seat.

   | Place | Card box x, y |
   |---|---|
   | Banker | 89, 38 |
   | Seat 1 / 2 | 34, 38 / 144, 38 |
   | Seat 3 / 4 | 34, 68 / 144, 68 |
   | Seat 5 / 6 | 57, 90 / 121, 90 |

   I checked the arithmetic: no two boxes overlap and all are inside the top. The cards' depth line is 128, both in `cardOccluders` and in the `XidachCards` mask.
4. **Names** sit on the empty chairs and grow **away** from the cards, so they cannot cover a card at any zoom: upper names end at y 34, lower names start at y 130, side names are centred on y 80 and grow outward from x 32 (left) and x 192 (right). Greatest width 60 px × zoom, less at the map's edge. Hidden below zoom 0.5 (one constant, choice 1).
5. **Full name.** The names are one group with **one** tab stop; arrow keys move between them (`nextTabIndex` in `src/ui/tab-keys.ts`). Hover, focus or a tap shows the full name above everything. Clicks stop there, so they do not start a walk. This keeps "not seven extra tab stops".
6. **Board and button.** `xidachPlaces` gets the art box grown by the upper names, and the lower names in `avoid`. When there is no free place, covering a card costs more than covering an empty chair or a name.
7. **Tags.** `RoomMap` passes seven card boxes, also to `followStore.avoid.over`, instead of one box over the whole set, which would push name tags off all chairs.
8. The old table keeps its geometry as its own variant.

R1: geometry in `src/lib`, no server import. R4: nothing for sitting is added beyond the parts. R5: `pnpm typecheck`, `check:layers`, `test`, `format:check`, `build`.

## Specialist input used
`work/tickets/SIM-302/consult-frontend-developer.md`:
- *Parts and depth*: adopted, with the composite as fallback.
- *Places*: card boxes adopted after checking them; names adopted, with one tab stop added because of GAM-16 :4387.
- Hide threshold 0.5: adopted as the default of choice 1.
- `consult-database-optimizer.md`: not relevant here.

## Assumptions
- **Builds on the SIM-302 plan** (`work/tickets/SIM-302/plan.md`): its key, `XIDACH_CHAIRS`, `cardTable`, the `line` prop and `?table=large`. Start after SIM-302 is merged. Line numbers are from today's `main` and will have moved.
- **Shared with SIM-298**: `RoomMap.tsx` (298: :456-501, :892-913, and an overlay before `SeatOverlay` at :1118, directly below the lines edited here) and the spec changelog. SIM-298 is merged by then, because SIM-302 waits for it. SIM-298 plans no change to `placement.ts`.
- **Shared with SIM-295** (in progress): `placement.ts` and `RoomMap.tsx`. Do not build the two at once.
- The new table still cannot be placed (SIM-304 switches it on), so this can be released at any time.
- **Limit of AC4:** in a room of exactly 7 × 5 tiles at a zoom below about 0.9, the board and button (fixed screen size) do not fit beside the cards. They then cover as little as possible. At zoom 1 they fit above and below the cards.
- A tall hat or pet of a lower sitter could reach the lowest cards. That is for SIM-304 to check, when someone can sit.
- Ming may ask for changes to the art. Those rounds change only the script, the exports and the atlas.

## Blocking questions
None.

## Split proposal
None. About 350 changed lines of product code without the drawing script, art and tests. If review finds it too large, the names (`name-places.ts`, `XidachNames.tsx`) can be a second PR.
