# SIM-118: Deep link to a room and seat for a member who has not checked in today

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-114 |
| Needs Ming | M-125 |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

## Goal
A link to `/checkin?room=&seat=` still reaches the linked room and seat for a member whose welcome card shows first.

## Scope reference
`docs/spec-v1.md` D108 sections: PRE-02, PRE-01 URL parameters; OQ-89 (answer pending, M-125).

## Scope
- Implement Ming's answer to OQ-89.

## Out of scope
- Anything else in PRE-02.

## Acceptance criteria
- [ ] Follows the OQ-89 answer. Default: the welcome card still shows; after "Check in & enter room" the view opens the linked room with that seat's detail open.
- [ ] Members who already checked in today, and members with no seat, are unaffected.
- [ ] The link parameters survive the check-in.

## Technical notes
- Files: `src/ui/checkin/{CheckinPage,CheckinWelcome}.tsx`.
- Risks / open questions: OQ-89 (M-125).

## Test plan
- Unit: welcome → linked room flow.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.

## Handoff
