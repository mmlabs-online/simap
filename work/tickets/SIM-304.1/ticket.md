# SIM-304.1: Seated people, names and cards at the xì dách table; offer the table to Admins (GAM-13, GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-304 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | [#642](https://github.com/mmlabs-online/simap/pull/642) |

## Goal
With seven people seated every card and name stays readable, and Admins can place the new table.

## Scope reference
`docs/spec-v1.md`: GAM-16 *Cards and names*, *Pets*; GAM-13 *Old 3 × 2 tables*; LAY-07 *Xì dách table*. D269.

## Scope
- One label per person: the place name, or the person's own tag once seated. Tags of people on chairs: width, side, below the character on the two lower chairs.
- Hats, pets, status pills, bubbles and buttons against the cards.
- As the last step the palette offers the new table instead of the old one; hint on old tables; text of the one-table limit.

## Out of scope
- The walk and the chair rules (SIM-303, SIM-304).

## Acceptance criteria
- [ ] With seven people, long Vietnamese names and five cards, no character, pet, tag or button at rest covers a card, at every zoom from 0.5; tall hats and large pets included.
- [ ] The two lower chairs have their tag below the character; side tags grow outwards.
- [ ] A person's name shows once: at the place while they are away, on their tag while seated; in full on hover or focus.
- [ ] The palette offers the new table and no longer the old one; the Xì dách section marks rooms with an old table.
- [ ] Old tables stay as they are and their rooms can be saved.

## Technical notes
- Outline: `work/tickets/SIM-304/plan.md`, *Split proposal*. The planner writes the final plan after SIM-304 is merged.
- Before the release: query 2 of M-302 in `work/ming-todo.md`.

## Test plan
- Unit: box test on the real art against the card boxes, tag sides, one label per person, both table states. Manual: seven seated with hats and pets at three zooms and 390 px.

## Notes / answers from Ming
Split from SIM-304 at the plan stage (2026-12-29); no new scope. Ming approved SIM-304 with "Duyệt & tạo 3 ticket".

Outline approved (2026-12-29, batch 2026-12-29-3). Merge approved (2026-12-29, batch 2026-12-29-3): Ming "Duyệt hết, cho merge". Stop and ask if the final plan differs from the outline or the tier is high.
Default taken: the old-table hint adds "It cannot be placed again once removed."

2026-12-29, Ming, after reading the plan: "Duyệt plan SIM-304.1, mặc định, cho merge". Plan approved (2026-12-29, batch 2026-12-29-3), with its differences from the outline and the three choices at their default. Merge approved (2026-12-29, batch 2026-12-29-3), with green CI.

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 4 agents (planner 282k; implementer 365k, 97k, 140k over three runs; reviewer 167k plus two short runs; security review 110k tokens).
- Done: built, PASS at attempt 1; two fixes after the review (Join on the round's label, an away player's name lost when zoomed out), both looked at again by the reviewer.
- Waits for Ming: the limits players can see (end of `review.md`), then the merge.
- Before the release: query 2 of M-302. Follow-ups: zoom control over the round's label; a walker's tag over a seated name.
