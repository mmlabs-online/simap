# SIM-296: Tug-of-war history, Cookie rules and showing the switch (GAM-22, PTS-05, PTS-13)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-292, SIM-293, SIM-294.1, SIM-295.1, SIM-301 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T13:39:55Z |
| PR | — |

## Goal
Members can read what a play cost and paid, and an Admin can turn the game on.

## Scope reference
`docs/spec-v1.md`: GAM-22 *History*; PTS-05, PTS-13; GAM-18 *Settings*. D256, D257.

## Scope
- History text with the opponent, the Cookie rules row, showing the settings section.

## Out of scope
- Notifications, pop-ups, play lists, win boards.

## Acceptance criteria
- [ ] History shows "Tug-of-war play · Buffalo" and "Tug-of-war won · Buffalo" with the right opponent.
- [ ] While the game is on, Cookie rules shows the fee, the five rewards and "each opponent pays once a week"; while it is off, nothing.
- [ ] The Tug-of-war section on Configurations → Gaming is visible, and the game is still off in every org.
- [ ] No notification and no pop-up is sent for a play or a win.

## Technical notes
- Set `TUG_AVAILABLE` to true (SIM-292). SIM-290 and SIM-293 must already be live in production, one release earlier (D258).
- Last ticket: merge only when SIM-292 to SIM-295 are merged and Ming has tried the match.
- Edits the same files as SIM-288.
- From SIM-292: when `TUG_AVAILABLE` becomes true, pass `false` explicitly in the "not available" DB tests, and check saving by keyboard on the real Gaming page.

## Test plan
- Unit: history text for all opponents, Cookie rules on and off. Manual: turn the game on in a local org and play once from start to history.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff
