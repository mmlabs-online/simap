# SIM-279: Xì dách rules library and banker simulation (GAM-14)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/604 |

## Goal
The rules of xì dách exist once, as pure code that the server and the sheets share, and Ming can see whether being the banker is an advantage.

## Scope reference
`docs/spec-v1.md` §6 GAM-14. OQ-360 to OQ-363, OQ-372. D254, D255.

## Scope
- Hands, ace values, ranking, result and payout in both directions, minimum 16 to stand, what a hand may still do.
- A repeatable simulation of the banker's average result.

## Out of scope
- Shuffling, database, API, UI.

## Acceptance criteria
- [x] An ace counts 1, 10 or 11 with 2 or 3 cards and 1 with 4 or 5; tests cover every ace case by hand size.
- [x] Hands rank xì bàng, xì dách, ngũ linh, points, quắc; tests cover every pair of hand kinds in both directions, and ties move nothing.
- [x] A win pays 1 × the bet with points and 2 × with ngũ linh, xì dách or xì bàng, for players and for the banker.
- [x] A hand under 16 cannot stand; a hand with five cards, over 21 or a special hand cannot draw.
- [x] The timeout rule (draw to 16 or more, then stand) is a pure function of the hand and the deck.
- [x] The simulation is seeded, reports the banker's average result per bet for several player strategies, and its result is in the PR.

## Technical notes
- Pattern: `src/lib/pet-battle/rules.ts`. Layer `src/lib/**` (R1).
- A quick simulation on 2026-12-29 (100,000 hands per case, simple stand-at-N strategies, banker standing at 17, double in both directions for all special hands) gave a player about +0.6% ± 0.4% per bet, so close to even. Repeat it with a player who counts the known cards.
- Keep the simulation out of `pnpm test` or small enough to stay fast.

## Test plan
- Unit: ace cases, ranking matrix, payouts, allowed actions, timeout.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

- 2026-12-29 — Ming: "Duyệt hết, cho merge" (the five plans, both questions with their defaults, merge of SIM-279, SIM-282 and SIM-283).
- Plan approved (2026-12-29, batch 2026-12-29-1)
- Merge approved (2026-12-29, batch 2026-12-29-1)

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens as reported: planner 70k, implementer 69k, reviewer 59k
- Done: rules library and simulation; review PASS on attempt 1, the text issue of the review is corrected.
- In progress / next: merge when CI is green (Ming approved), then SIM-280.
- Gotchas: `--rounds` of `pnpm xidach:sim` is not validated. Follow-up: list the command in CLAUDE.md.
