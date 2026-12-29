# SIM-292: Tug-of-war settings and placing several machines (GAM-18)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | SIM-290, SIM-291 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/611 |

## Goal
An Admin can place several machines in a room, and the on/off switch exists but stays hidden until the game is ready.

## Scope reference
`docs/spec-v1.md`: GAM-18; LAY-07 *Tug-of-war machine*. OQ-379, OQ-385, OQ-387. D256, D257.

## Scope
- Settings read and write with audit; the Gaming section with switch, fixed fee and rewards, and rooms with machines.
- The limit of 10 machines per room in the layout editor and on save.

## Out of scope
- Starting plays, the map button, showing the switch (SIM-296).

## Acceptance criteria
- [x] A room accepts up to 10 machines; the 11th is refused with 422 `tug_machine_limit`, in the editor and by the server.
- [x] Only an Admin changes the switch, any member may read it, and every change writes one audit row with old and new value.
- [x] The section names the rooms and how many machines each has, or says that none is placed.
- [x] While points are off the switch is disabled with "Turn cookies on first"; while the event ranking is on the section says that nobody can play.
- [x] The fee and the five rewards are shown and cannot be edited.
- [x] The section stays hidden until SIM-296; it works by keyboard and at 390 px.
- [x] Until SIM-296 the server refuses to switch the game on: 409 `not_allowed` while `TUG_AVAILABLE` is false. Switching off always works (D258).

## Technical notes
- Other game fixtures are limited to one per room; do not copy that limit. See `src/lib/validate/layout.ts`.
- Edits the same files as SIM-282 (xì dách settings): do not build both at once.

## Test plan
- Unit: validators, limit. DB: settings, audit, org scope. Manual: screenshots of the section and a room with several machines.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 4, tokens as reported: planner (sonnet) 150k, implementer 133k, reviewer 111k, security 88k
- Done: limit of 10 machines per room, settings API, hidden Gaming card; review and security review PASS on attempt 1.
- In progress / next: Ming merges, then SIM-293 (plan approval).
- Gotchas: `TUG_AVAILABLE` guards only the switch from off to on, so SIM-293 must check it when a play starts.
