# SIM-264: Pet battle service and API: challenge, stakes, rounds, payout (GAM-09, GAM-10)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | L |
| Areas | api, db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-260, SIM-261, SIM-263 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/581 |

## Goal
Two members near an arena can fight a full match through the API, with both stakes taken and paid out exactly once.

## Scope reference
`docs/spec-v1.md` §6 GAM-09, GAM-10, GAM-11 *Updates*, GAM-12 *Collusion*, *Records*, *Secrecy*. D236, D93, D168, R6, R7; OQ-344 to OQ-346, OQ-348 to OQ-351, OQ-353, OQ-356.

## Scope
- Endpoints: read the arena's state, open, cancel, accept, choose a move, give up.
- Stakes, payouts and refunds in the ledger; overdue rounds resolved on the next request; data-free `battle` room signal.

## Out of scope
- Any UI (SIM-265, SIM-266), notifications, spectator bets, challenging a chosen member.

## Acceptance criteria
- [ ] Opening and accepting are refused with the GAM-09 409/422 codes before any write (R7); the server checks check-in, distance, pet, balance, daily cap and active member, and rechecks the challenger at acceptance.
- [ ] Accepting writes both `battle_stake` rows or none; parallel acceptances start one match, a member is never in two, and no balance goes below 0 through a stake.
- [ ] A finished match pays once: `battle_payout` of 2 × stake to the winner, or one `battle_refund` each for a draw or void match; its ledger rows sum to 0, also under parallel resolution.
- [ ] A move not yet resolved is never in an answer to anyone but its owner, nor in a signal, log or audit row; tests cover the opponent and a spectator. The stake is hidden from spectators during and after the match.
- [ ] Overdue rounds resolve on any battle request in the org or a fighter's own balance read, so a restart or two closed tabs lose no stake.
- [ ] Turning battles or points off, or removing the arena, stops new challenges and acceptances; the running match finishes and pays.
- [ ] Re-sent requests write nothing new and return the first result (D168); every endpoint is scoped by the token's org (R6).

## Technical notes
- Plan approval although no High path is expected: this moves cookies between members.
- Do not release before SIM-260 is live in production (one release apart).
- Reuse: `src/server/lottery/near.ts` (distance), `src/server/lottery/settle.ts` (lazy settlement), `src/server/points/gifts.ts` (two-member ledger write), `src/server/realtime/notify.ts`.
- Risk: `src/server/identity/sync.ts` locks member rows without an order, so a two-member lock can deadlock with it; lock in a fixed order and plan a retry.
- From the SIM-260 reviews (the database does not enforce these):
  - Never update `stake`, the pets or `room_id` once a match runs; take payout amounts from the locked match row. The planner may add a database guard in a later migration.
  - Settle in one transaction: lock the match, check it is still `running`, write the ledger rows, set `finished`. The ledger key does not stop a payout plus a refund, or a payout to each fighter.
  - The pet foreign key accepts any wardrobe item of the org: read the pet from the member's saved look, or check slot and unlock. `room_id` has no foreign key: check the room's org.
  - Settle overdue rows before opening or accepting: an expired challenge holds its slots until its status changes.
  - Only the trigger writes `pet_battle_fighters`.
- Size L: the planner may propose a split, but acceptance must never ship without settlement.

## Test plan
- Unit: validators, refusal order, what each viewer may see.
- DB: parallel acceptances, one match per member, single payout, refunds, daily cap, switch-off during a match, org scope.

## Notes / answers from Ming
Ming 2026-12-23 (D236): tactical rock-paper-scissors, arena on the map, both sides stake cookies, all pets equally
strong. Same day: OQ-343 to OQ-356 accepted with their defaults and the eight tickets approved ("Duyệt và tạo 8 ticket").

- 2026-12-23 — Ming: "Duyệt hết, cho merge".
- Plan approved (2026-12-23, batch 2026-12-23-2)
- Merge approved (2026-12-23, batch 2026-12-23-2)

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 10, tokens as reported (last total of each resumed agent): consults 102k + 108k, planner 229k, implementer×2 288k, reviewer×2 about 165k after the first run, security×2 181k
- Done: service and API; review PASS on attempt 1. Attempt 2 is not a rework: it closes security findings 3 and 8, parts of 1 and 7, and a test gap before the PR; reviewed again, PASS.
- In progress / next: merge when CI is green (Ming approved), then SIM-265.
- Gotchas: before any org turns battles on, Ming decides on a rate limit for opening challenges and an index for recent results by room.
