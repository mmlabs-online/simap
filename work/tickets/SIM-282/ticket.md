# SIM-282: Xì dách settings and table placement (GAM-13)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | SIM-280, SIM-281 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/608 |

## Goal
An Admin can place a table and switch the game on or off.

## Scope reference
`docs/spec-v1.md` §6 GAM-13, PTS-02; SHL-05. OQ-358, OQ-371. D254, D255.

## Scope
- Settings read and write, the Xì dách section in Configurations → Gaming, one table per room.

## Out of scope
- Opening rounds (SIM-283); bet limits: there are none (D254); refusing an event hold during a round (SIM-284).

## Acceptance criteria
- [x] The switch is off by default, only an Admin changes it, each change writes one audit row, and any member may read it (R6).
- [x] A second table in a room is refused with 422 `xidach_table_limit`; rooms may each have one.
- [x] The section names the rooms with a table or says none is placed, is disabled while points are off, and says so while the event ranking is on.
- [x] The switch stays hidden until SIM-286, SIM-287 and SIM-288 are on `main`, so no Admin turns on an unfinished game.
- [x] The section works by keyboard, with a screen reader and at 390 px.

## Technical notes
- Patterns: SIM-263 (pet battle settings, arena limit).
- SIM-288 removes the hiding as the last ticket.

## Test plan
- Unit: validation, view states. DB: settings, audit, table limit, two orgs.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

- 2026-12-29 — Ming: "Duyệt hết, cho merge" (the five plans, both questions with their defaults, merge of SIM-279, SIM-282 and SIM-283).
- Plan approved (2026-12-29, batch 2026-12-29-1)
- Merge approved (2026-12-29, batch 2026-12-29-1)

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 5, tokens as reported: api consult 127k (shared with SIM-283), planner 157k, implementer 111k, reviewer 116k, security 90k
- Done: settings, section (hidden until SIM-288), one table per room; review PASS on attempt 1, security without blockers.
- In progress / next: merge when CI is green (Ming approved), then SIM-283.
- Gotchas: `readXidachEnabled` returns the stored value and does not check `XIDACH_AVAILABLE`. For SIM-288: flip the constant, pass `false` in the "not available" DB test, change the `GamingSettingsPage` test.
