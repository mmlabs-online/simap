# SIM-267: Pet battle history labels and Cookie rules (GAM-12, PTS-13)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-263, SIM-264, SIM-265, SIM-265.1, SIM-266 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | claude@2026-12-23T13:52Z |
| PR | — |

## Goal
Members can see where their battle cookies went and read the battle rules.

## Scope reference
`docs/spec-v1.md` §6 GAM-12 *History*, *Notifications*, PTS-05, PTS-13 *Pet battles*. D236; OQ-355.

## Scope
- History labels for the three battle sources, with the opponent's name; a Pet battles entry on the Cookie rules page.
- Show the **Pet battles** settings section in production: remove the development-only condition SIM-263 adds.

## Out of scope
- Public match list, win counts, notifications, PTS-14 pop-up.

## Acceptance criteria
- [ ] My Portal → Cookies shows "Pet battle stake · vs Lan", "Pet battle won · vs Lan" and "Pet battle returned · vs Lan" with the opponent's name.
- [ ] An Admin sees the same rows in a member's history; no screen offers to reverse them.
- [ ] While battles are on, the Cookie rules page lists them with the current highest stake and daily cap; while off, it does not.
- [ ] The **Pet battles** section on Configurations → Gaming shows in production.
- [ ] A battle causes no notification and no PTS-14 pop-up.
- [ ] The opponent's name is read within the token's org only (R6).

## Technical notes
- Files: `src/server/points/history.ts`, `src/ui/points/history-format.ts`, the Cookie rules page. Pattern: gift rows (SIM-258).

## Test plan
- Unit: labels, rules entry on and off, no pop-up.
- DB: the opponent's name in history, org scope.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

- 2026-12-23 — Ming: "Duyệt hết, cho merge".
- Plan approved (2026-12-23, batch 2026-12-23-2)
- Merge approved (2026-12-23, batch 2026-12-23-2)

## Handoff
