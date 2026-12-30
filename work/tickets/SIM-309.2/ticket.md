# SIM-309.2: An Admin ends a chat mute early

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-309, SIM-309.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | — |

## Goal
An Admin can lift a wrong or abusive chat mute, and the audit log reads clearly for votes and mutes.

## Scope reference
`docs/spec-v1.md` PRE-08 *Vote to mute* (D275 G3). Slice 3 of `work/tickets/SIM-309/plan.md`, approved by Ming 2026-12-30.

## Scope
- An Admin ends a running mute from the chat, also their own; labels and readable details in the audit screen.

## Out of scope
- Muting by an Admin alone; undoing votes; a pause after a mute ends.

## Acceptance criteria
- [ ] An Admin ends any running mute of their org; the person can post again without a reload. Others get 403 (R7) and see no button.
- [ ] Ending a mute that is already over answers 200 and writes nothing; another org's member answers 404.
- [ ] Ending writes one audit row; the audit screen names the vote, mute and end actions and the people in them.
- [ ] The spec says an Admin can end a mute early, without "comes with SIM-309.2".

## Test plan
- Unit, DB and render tests; screenshots of the button and the audit rows.

## Notes / answers from Ming
- 2026-12-30 — see SIM-309 (G1 to G6), all three slices approved.

## Handoff
