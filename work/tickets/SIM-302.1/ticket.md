# SIM-302.1: Draw the bigger xì dách table, its chairs and seven places for cards and names (GAM-13, GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-302 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/632 |

## Goal
The bigger table looks finished, and a round played at it shows each person's cards and name at their place.

## Scope reference
`docs/spec-v1.md`: GAM-13 *Fixture*, *Chairs*; GAM-16 *Cards and names*; style guide §8. D138, D269.

## Scope
- Art of the table top and the chairs as separate parts, with their draw order, so later sitters are drawn right without new art.
- Card, name, board and button places for the banker and six players, before and at the reveal.
- The old 3 × 2 table keeps its art and places.

## Out of scope
- The item, migration, placement and lookups (SIM-302). Anyone sitting (SIM-303, SIM-304).

## Acceptance criteria
- [ ] The table top and the seven chairs are drawn where the GAM-13 table says; upper and side sitters will be drawn behind the table top, lower sitters in front of it.
- [ ] Cards of seven people, up to five each, lie in front of their chairs and do not cover each other, before and at the reveal, at every zoom.
- [ ] The name of each participant shows at their place; long Vietnamese names are shortened, in full on hover or focus.
- [ ] The board and its button cover no card, at desktop and 390 px.
- [ ] The old table looks as before.
- [x] Ming has seen the art in the PR.

## Technical notes
- See `work/tickets/SIM-302/consult-frontend-developer.md`, *Parts and depth* and *Places*.

## Test plan
- Unit: part depth lines, card and name boxes of seven five-card hands, old geometry unchanged, every frame in the atlas. Manual: screenshots at three zooms, desktop and 390 px.

## Notes / answers from Ming
Split from SIM-302 at the plan stage (2026-12-29), as that ticket's technical notes allow; no new scope. Ming approved SIM-302 with "Duyệt & tạo 3 ticket".

2026-12-29, Ming, before the plan was written: "Duyệt hết, cho merge". Merge approved (2026-12-29, batch 2026-12-29-3), if the PR is Medium and the merge rule holds.

2026-12-29, Ming, after reading the plans: "Duyệt 2 plan, mặc định". Plan approved (2026-12-29, batch 2026-12-29-3). Choice 1 (names hidden on the map below zoom 0.5) at its default. Merge approved (2026-12-29, batch 2026-12-29-3); show Ming the art before merging.

2026-12-29, Ming, after seeing the art (seven-seated-2x.png, large-reveal-2x.png): "Hình được, cho merge". Merge approved (2026-12-29, batch 2026-12-29-3).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3 (implementer 271k plus one small fix, reviewer 126k tokens; the plan was shared with SIM-302).
- Done: built, PASS at the first attempt; the name hit area fixed after the review; Ming approved the art.
- For SIM-304: a name button must not take the owner's click on their chair; check hats and pets on the chairs; walkers' tags can cover a place name.
