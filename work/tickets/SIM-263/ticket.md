# SIM-263: Pet battle settings and arena placement (GAM-08)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | SIM-260 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/573 |

## Goal
An Admin can place arenas in rooms, turn pet battles on or off and limit the stakes.

## Scope reference
`docs/spec-v1.md` §6 GAM-08, LAY-07 *Pet arena*, GAM-01, SHL-05, SYS-03. D236; OQ-344, OQ-347, OQ-350.

## Scope
- Settings API and a **Pet battles** section on Configurations → Gaming.
- Layout save rule: at most one arena per room.

## Out of scope
- Battle service (SIM-264); final art (SIM-262).

## Acceptance criteria
- [ ] The section has an on/off switch (default off), highest stake (default 20, 1–1000) and daily stake cap (default 50, 1–10,000, not below the highest stake); anything else is 422 `invalid_settings` with the field.
- [ ] Only an Admin of the token's org can change them; any member can read them; every save writes one audit row with old and new values.
- [ ] While points are off the switch is disabled with "Turn cookies on first".
- [ ] The section lists the rooms that have an arena, or says none is placed and nobody can battle.
- [ ] A layout save with a second arena in one room is refused with 422 `arena_limit`; other rooms may each have one; the LAY-08 generator never places one.
- [ ] Keyboard-operable, labelled for screen readers, works at 390 px.

## Technical notes
- Pattern: the SiLoteri settings section and API, and the kiosk limit in `src/server/layout/`. Copy in `src/ui/copy/pet-battle.ts` (D36).
- Keep battles off in every org until SIM-265, SIM-266 and SIM-267 are live.

## Test plan
- Unit: settings validator, section states.
- DB: settings save, audit, org scope, `arena_limit`.
- Manual: place arenas in two rooms, change the settings.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

Plan approved (2026-12-23, batch 2026-12-23-1, Ming: "Duyệt hết, cho merge"). Pet battles section hidden in production until SIM-267: accepted.
Merge approved (2026-12-23, batch 2026-12-23-1).

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls in BUILD: 6 (implementer, reviewer and security, two attempts each)
- Done: settings API and section (development only), one-arena limit; attempt 1 REWORK (disabled rooms visible to Users, ROO-03), attempt 2 PASS; PR opened
- In progress / next: agent merges when CI is green (approved by Ming in the batch round); then SIM-262
- Gotchas: `listArenas` needs the caller's tier; SIM-267 removes the development-only condition
