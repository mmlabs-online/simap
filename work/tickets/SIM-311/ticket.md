# SIM-311: Decline button on the mute vote

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | db, api, ui, ux, security |
| Gate | plan-approval |
| Depends on | SIM-309 |
| Needs Ming | M-311 |
| Attempts | 0 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | — |

## Goal
Members who think a mute is unfair can say so: three declines end the vote before it mutes anyone.

## Scope reference
`docs/spec-v1.md` PRE-08 *Vote to mute* (D275). Declining is new; Ming asked for it on 2026-12-30.

## Scope
- A Decline button beside Agree on the vote card, the count of declines, and the end of the vote at 3 declines.

## Out of scope
- Any other change of the vote, the mute or the 10-minute pause.

## Acceptance criteria
- [ ] Every member who may agree may decline instead; each person counts once, on one side. The person voted on can do neither.
- [ ] Whichever side reaches 3 first decides: 3 agree mutes, 3 decline end the vote at once with no mute, also when votes
      arrive at the same time.
- [ ] The card shows both counts and what the member chose; everyone in the room sees the vote end and why.
- [ ] Declining is refused like agreeing (muted member, closed vote, other org, disabled room).
- [ ] Works by keyboard, screen reader and at 320 px. Members see counts, never names.

## Test plan
- DB tests with parallel votes on both sides, route, unit and render tests; screenshots of the card.

## Notes / answers from Ming
- 2026-12-30 — Ming: "thêm 1 nút từ chối mute". Asked what declining does (3 declines cancel the vote / each decline takes one
  agreement off / only hides the card): "3 từ chối thì hủy vote".
- 2026-12-30 — Ming: "Duyệt plan SIM-311", with both defaults (no changing sides; those who agreed wait 10 minutes).

## Handoff
