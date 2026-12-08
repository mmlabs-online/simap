# SIM-091: Find a colleague on the room map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-110 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/357 |

## Goal
From the check-in view, a member searches a colleague by name and the map switches to their room, pans to their seat and highlights it, showing whether they are checked in today.

## Scope reference
`docs/spec-v1.md` PRE-12 Find a colleague (D158; Ming 2026-12-08, M-110). Extends PRE-06 and DSH-02 (diacritics-insensitive matching); camera easing per VIS-05.

## Scope
- A search box on the check-in view (member display names of the org).
- Results: name, pixel head, room and seat code of each seat, or "No seat".
- Selecting a result switches room if needed, centres the camera on the seat and highlights it briefly.
- Shows "Checked in today" or "Not in today" from existing presence data.

## Out of scope
- Directions or paths between seats; following a PRE-09 position ("fly to a colleague by position", §10).

## Acceptance criteria
- [ ] Typing part of a name (diacritics-insensitive) lists matching members of the org from existing org-scoped APIs.
- [ ] Choosing a member with a seat opens their room, centres the map on the seat (eased; instant with reduced motion) and highlights it, not by colour alone.
- [ ] A member with several seats lists each, checked-in seat first; a member with no seat shows "No seat".
- [ ] Shows "Checked in today" / "Not in today" from PRE-06 presence.
- [ ] Users see nothing beyond what the member directory and PRE-06 already show them (no other members' email, SIM-050).
- [ ] Keyboard-operable (combobox pattern) and works at 390 px.

## Technical notes
- Check whether the existing members/seats/presence reads are enough; if a new read is needed it is org-scoped and returns only display fields.

## Test plan
- Unit: name matching (diacritics), result ordering, room switch + focus logic.
- Manual: find a present and an absent colleague in another room; keyboard only; 390 px.

## Notes / answers from Ming
- 2026-12-08 Ming (M-110): "Làm theo scope nháp" → D158; scope written as spec PRE-12. Ticket refined from the parked idea.

- Plan approved (2026-12-08, batch 2026-12-08-2)
- Merge approved (2026-12-08, batch 2026-12-08-2)

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-110.
- 2026-12-08 — claude — scope decided (M-110, D158); spec PRE-12 added; ticket refined, unparked, runnable.

### 2026-12-08 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 84k, implementer×2 63k+36k, reviewer×2 76k+38k).
- Done: find-a-colleague combobox, room switch + eased centring + highlight; REWORK once (no easing, false "No seat"); PASS on attempt 2; PR #357.
- In progress / next: CI, then merge under batch 2026-12-08-2 rule (Merge approved).
- Gotchas: full page flow at 390 px not run (needs Identity token + Postgres); leftover doc comment RoomMap.tsx:103 (nit).
