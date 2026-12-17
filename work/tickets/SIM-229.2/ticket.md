# SIM-229.2: Lobby entry points: cards, switcher, room edit, editor, dashboard

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | plan-approval |
| Depends on | SIM-229.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T14:08Z |
| PR | — |

## Goal
Give members and Admins every way into the lobby: the welcome and request-a-seat cards, the room switcher, the Check in / Move here button, the Admin lobby switch and the dashboard count.

## Scope reference
docs/spec-v1.md PRE-16 *Entry points*, *Setting*; PRE-01, PRE-02, ROO-01, LAY-02, DSH-01; D216; OQ-288, OQ-289.

## Scope
- Welcome card lists lobbies after seat rooms as "<name> (Lobby)"; request-a-seat card adds "Check in to lobby" (default lobby preselected).
- `src/lib/checkin-room.ts`: a seatless member falls back to the default lobby.
- Room switcher "Lobby" label; Check in button in every open lobby for every tier; "Move here" where a move applies.
- Room edit dialog: Lobby switch for Admins with the `room_has_seats` message.
- Layout editor: seat sets hidden for a lobby; warning (never blocking) when a lobby has no door.
- Dashboard: lobbies out of seat capacity; one org-wide "In lobbies now" count, not in CSV.

## Out of scope
- Map rendering (SIM-229.1).

## Acceptance criteria
- [ ] A member with no seat sees "Check in to lobby" and lands in the default lobby after clicking it.
- [ ] A member with a seat can pick a lobby on the welcome card and check in there.
- [ ] In a seat room while checked in to a lobby, the button reads "Move here" and moves the check-in.
- [ ] An Admin toggles Lobby in room edit; a Manager does not see the switch.
- [ ] The dashboard capacity excludes lobbies and shows the "In lobbies now" count.
- [ ] Keyboard-operable, screen-reader labelled (lobby label is text, never colour alone), works at 390 px.

## Technical notes
- Copy in `src/ui/copy/<feature>.ts` (D36).

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-10): Q1 no secondary "Look for a seat instead" button; Q2 lobbies stay in the dashboard rooms count with a "Lobby" card (no ring); Q3 a seatless member already checked in today skips the request card (PRE-02).
- Merge approved (2026-12-17, batch 2026-12-17-10).

## Handoff
