# SIM-295: The tug-of-war machine on the room map (GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-291, SIM-293, SIM-294.1 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/627 |

## Goal
Colleagues see on the map who is playing and who won.

## Scope reference
`docs/spec-v1.md`: GAM-21 *Play button*, *On the map*, performance. OQ-384, OQ-385. D256, D257.

## Scope
- Busy machines, the player and opponent on the machine, the win message.

## Out of scope
- The Play button and opening the sheet (SIM-295.1); showing the rope live, spectators' actions, win boards.

## Acceptance criteria
- [x] A busy machine shows who is playing.
- [x] Everyone in the room sees the opponent on the screen and, for a few seconds, a win; a loss is not announced.
- [x] Changes arrive by the `tug` signal, and by the PRE-06 poll when the stream is down.
- [x] The VIS-05 performance bar holds with 10 busy machines.

## Technical notes
- The arena and kiosk code in `src/lib/sprites/placement.ts`, `RoomMap.tsx` and `CheckinPage.tsx` handles one box per room; machines need a list.
- Edits the same map code as SIM-287: do not build both at once.
- From SIM-293 (D261): a win shows for 5 seconds, also when it pays nothing; a match that ends without a win is not shown as a loss (GAM-21). No signal is sent when a match time runs out, so use the end time in the answer.

## Test plan
- Unit: nearest free machine, several machines, signal handling. Manual: screenshots, performance check on the demo map.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

Narrowed to what everyone sees (2026-12-29); the Play button is SIM-295.1 (plan, *Split proposal*).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 5, tokens as reported (highest total of a resumed agent): planner×1 sonnet 235k, implementer×2 321k, reviewer×2 200k
- Done: read, signal, opponent on the screen, facing, name, win, tags off the screen, demo page; review REWORK on attempt 1 (tags hid the opponent at small zoom), PASS on attempt 2.
- In progress / next: Ming merges and decides on the double name; then SIM-295.1.
- Gotchas: conflicts with SIM-298 in `RoomMap.tsx`; SIM-296 only has to flip `TUG_AVAILABLE`.
