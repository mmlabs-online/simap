# SIM-285: Open and bet sheets for xì dách (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-283, SIM-284 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-29 |
| Claimed by | |
| PR | — |

## Goal
A member can open a round as banker, or join one with a bet, knowing the most they can lose.

## Scope reference
`docs/spec-v1.md` §6 GAM-16 *Open and join*; GAM-15 *Open*, *Bet*, *Start*. OQ-369, D36 exception. D254, D255.

## Scope
- Open sheet (range and bank), bet sheet, waiting state with cancel and deal.

## Out of scope
- Playing and the reveal (SIM-286), the button on the map (SIM-287).

## Acceptance criteria
- [x] The open sheet asks for the lowest and highest bet and the bank, shows the balance and says how much the banker can lose.
- [x] The bet sheet shows the banker, the range, the highest bet still covered, the balance and the most the player can lose.
- [x] Both say that it is just for fun and that cookies have no cash value.
- [x] Every refusal has a clear message; a lost answer never leads to a second hold.
- [x] The banker can deal once there is a bet, or cancel before the first bet; closing the waiting sheet cancels too.
- [x] The sheets work by keyboard, with a screen reader and at 390 px.

## Technical notes
- Patterns: the challenge sheets of SIM-265. Until SIM-287 use a dev demo page for the screenshots.

## Test plan
- Unit: states, messages, amounts, re-send. Manual: screenshots.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

2026-12-29, Ming: "Duyệt hết, cho merge". Plan approved (2026-12-29, batch 2026-12-29-2), every default accepted. Merge approved (2026-12-29, batch 2026-12-29-2).

## Handoff
- 2026-12-29 06:27 — built and reviewed in batch 2026-12-29-2: REWORK twice, then PASS. Two should-fix items are acceptance criteria of SIM-286. Next: SIM-286.
- 2026-12-29 06:36 — merged by the agent as [#613](https://github.com/mmlabs-online/simap/pull/613) (CI green, review PASS, Ming: "Duyệt hết, cho merge").
