# SIM-304: Walk to the chair and sit at the xì dách table (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-302.1, SIM-303 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | [#638](https://github.com/mmlabs-online/simap/pull/638) |

## Goal
Opening a round or betting walks the member's character to its own chair, so everyone sees who is playing around the table.

## Scope reference
`docs/spec-v1.md`: GAM-16 *Sitting at the table* (all but the server rule); PRE-06 tags, PRE-09, VIS-08 *Resting*. D269.

## Scope
- The automatic walk, sitting poses in three directions, walking away and coming back.
- Reduced motion, keyboard, screen reader and phone.

## Out of scope
- Names, tags, hats and pets against the cards, and offering the table to Admins: SIM-304.1.
- Choosing or swapping chairs; chairs for spectators.
- The old 3 × 2 table: no chairs and no walk.

## Acceptance criteria
- [ ] After an accepted open or bet the character walks to its own chair by the shortest path and sits; a refused one does not move it.
- [ ] Only the tab that sent the request starts the walk, once per round; never a reload or another tab. The round never waits for it, also with no path or a closed page.
- [ ] A participant who walked away returns by clicking their chair, stepping onto it with an arrow key, or with **Back to my chair**; nobody is pulled back.
- [ ] Clicking a chair that is not theirs moves nobody and shows the GAM-16 text.
- [ ] Reduced motion puts the character on its chair without a walk; the live region says once "You are at the xì dách table".
- [ ] At 390 px the whole set can be panned into view and both Back buttons fit.

## Technical notes
- Consult: the browser moves the character through the existing sit intent (`src/ui/roomlayout/ownMove.ts`); chairs that are not the viewer's count as taken (`src/ui/checkin/CheckinPage.tsx`).
- SIM-295, SIM-298 and SIM-299 edit the same map code: never build them at once.

## Test plan
- Unit: once per round, re-send, refused bet, no path, second tab, tag and card boxes.
- Manual: screenshots and a GIF of the walk, a seven-person table, phone and desktop, two browsers at the first release.

## Notes / answers from Ming
2026-12-29, Ming: "tôi muốn bàn xì dách to hơn để chacter của người tham gia có thể ngồi xung quanh", then "Theo đề xuất, viết spec" (D269), then "Duyệt & tạo 3 ticket": OQ-394 to OQ-397 at their defaults and these tickets approved.

Split at the plan stage (2026-12-29), larger than M: names, cards and offering the table are SIM-304.1.

Plan approved (2026-12-29, batch 2026-12-29-3). Merge approved (2026-12-29, batch 2026-12-29-3): Ming "Duyệt hết, cho merge".
Defaults taken: a displaced member reads "A player in the new round has this chair, so you stood up."; a player who clicks another player's chair reads "That chair is another player's."; the sheet stays open after a bet; two PRs (SIM-304.1).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 6 (consults 178k and 65k, implementer 293k over two runs, reviewer 155k plus a second run; the plan was shared with SIM-303).
- Done: built; REWORK for missing tests at attempt 1 (one defect found and fixed while writing them), PASS at attempt 2.
- For SIM-304.1: names and tags cover seated characters; the zoom control covers the table label at 390 px.
- Follow-ups, not started: duplicate React key between `MoveMarker` and `MoveCue` (older).
