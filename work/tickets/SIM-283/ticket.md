# SIM-283: Open a xì dách round and bet: service and API (GAM-15)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-279, SIM-280, SIM-282 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/610 |

## Goal
Through the API a member can open a round as its banker and up to six others can bet, with every possible payout already covered.

## Scope reference
`docs/spec-v1.md` §6 GAM-15 *Where* to *Start*, *Refusals*, *Who*; GAM-17 *Ledger*. OQ-359, OQ-368, OQ-373, OQ-375; D168, R6, R7. D254, D255.

## Scope
- Read a table's state, open with range and bank, bet, cancel, lapse of a round without bets.
- Holds and returns in the ledger; the data-free `xidach` room signal.

## Out of scope
- Dealing and drawing (SIM-284), any UI.

## Acceptance criteria
- [x] Opening holds the bank (at least 2 × the highest bet) and betting holds 2 × the bet, each in one transaction with its row; no balance goes below 0, also under parallel requests.
- [x] A bet outside the range, or one that the bank cannot cover, is refused; 422 `bank_limit` gives the highest bet that still fits.
- [x] A round has at most six players; parallel bets for the last place or the last of the bank accept only what fits.
- [x] The banker can cancel only before the first bet; a round without a bet is cancelled after 60 s. Both return the bank once.
- [x] All GAM-15 refusals of these steps come before any write (R7), including `event_running`, `already_playing` and the limits on requests and opened rounds.
- [x] A re-sent request writes nothing new and returns the first result (D168); another org's table or round is 404 (R6).
- [x] A player's bet is visible only to that player and the banker, the bank only to the banker.

## Technical notes
- From the SIM-282 security review: check points, the switch and the event ranking inside the round transaction. Opening and betting also require `XIDACH_AVAILABLE` (as a parameter for tests, like `saveXidachSettings`), so a stored "on" left by a rollback or by hand opens nothing.
- From the SIM-280 reviews: look the room up by org and id before the insert; nothing in `src/server/**` writes `xidach_participants` or deletes a hand; never pass on a database error detail (it holds the bank and the bet total).
- SIM-280 and SIM-284 must both be live in production one release before SIM-288 (approved 2026-12-29); until then the server refuses to switch the game on, so no xì dách ledger row can exist.
- A round with a bet needs SIM-284 to finish.
- Plan approval although no High path is expected: this moves cookies between members without a cap (SIM-264 precedent).
- Reuse: `src/server/lottery/near.ts`, `src/server/pet-battle/{tx,in-flight,store}.ts`, `src/server/points/`. Lock order: see the SIM-264 notes on `src/server/identity/sync.ts`.

## Test plan
- Unit: validators, refusal order, viewer filter. DB: two openers at one table, last place, last of the bank, two tables, over the balance, re-sends, cancel and lapse, org scope.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

- 2026-12-29 — Ming: "Duyệt hết, cho merge" (the five plans, both questions with their defaults, merge of SIM-279, SIM-282 and SIM-283).
- Plan approved (2026-12-29, batch 2026-12-29-1)
- Merge approved (2026-12-29, batch 2026-12-29-1)

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 5, tokens as reported: api consult (counted in SIM-282), planner 194k, implementer 221k, reviewer 139k, security 148k
- Done: read, open, bet, cancel and lapse; review PASS on attempt 1 with a parallel attack run, security without blockers.
- In progress / next: merge when CI is green (Ming approved), then SIM-284 in the next batch.
- Gotchas: a round with a bet cannot finish before SIM-284. Security findings 1 (the bet cap reveals exact bets) and 2 (one member can hold a table with empty rounds) need Ming's answer before SIM-288; noted in SIM-284.
