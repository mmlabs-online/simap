# SIM-284: Deal, draw and settle a xì dách round: service and API (GAM-15, GAM-17)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-283 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | |
| PR | — |

## Goal
A round with bets is dealt fairly, always finishes and pays everyone exactly once.

## Scope reference
`docs/spec-v1.md` §6 GAM-15 *Deal* to *Maintenance*, GAM-17 *Server deals*, *Hidden cards*, *Ledger*. OQ-359, OQ-363, OQ-365, OQ-370, OQ-374, OQ-376; GAM-17 *Event hold*, PTS-02. D254, D255.

## Scope
- Shuffle and deal, both drawing phases, reveal, settlement, timeouts resolved on the next request.
- The rule that no event hold starts while a round is open or running.
- The two changes of D260 to the read and the opening limit (SIM-283 code).

## Out of scope
- Any UI, notifications, one-by-one checking of hands.

## Acceptance criteria
- [x] The server shuffles with a cryptographic generator after betting closes, stores the order and never reshuffles.
- [x] Before the reveal an answer holds the caller's own cards and only card counts for everyone else, the banker included; it never tells whether a hand is over 21, special, ended or played by the server. Tests cover banker, player, spectator, Manager and Admin.
- [x] No deck, undealt or hidden card is in a signal, log, error or audit row.
- [x] Players draw together for 40 s, then the banker for 30 s; a banker with xì bàng or xì dách goes straight to the reveal.
- [x] A re-sent draw never gives a second card.
- [x] Settlement pays once under parallel requests, and the ledger rows of every round sum to 0.
- [x] An overdue round gives the same result whenever it is read, also after a restart, during maintenance, with points off or with a deactivated member.
- [x] Starting an event hold first resolves overdue rounds, then is refused with 409 `xidach_running` and a clear message while a round of the org is open or running; returning a hold is never blocked.
- [x] Only a near member who is in no round receives the highest bet still covered; the sixth opened round without a bet in 10 minutes is refused with `too_many_rounds` (D260).

## Technical notes
- From the SIM-283 reviews, to close here or before SIM-288:
  - D260: send `betCap` only to a member near the table (the *Where* rule) who is in no round; the rest is accepted. 422 `bank_limit` keeps its number.
  - D260: at most 5 opened rounds without a bet in 10 minutes (`EMPTY_ROUNDS.max`); test rounds opened 60 s apart.
  - The event hold check also changes the SIM-283 test that pins today's behaviour (`rounds.db.test.ts`, "event hold").
  - `src/server/identity/sync.ts` still has no deadlock retry (SIM-264 follow-up).
- From the SIM-280 reviews (the database does not enforce these): write all hand results and ledger rows before setting `finished`, and throw if a hand has no result; check the round status before writing a hand; validate cards before each write, because a failed check prints the row with the deck in the Postgres log; take the ledger ref from the locked row; test that all dealt cards are distinct across hands and equal the start of the deck.
- The hold check and opening a round can race: the plan names the lock they share (SIM-269, `src/app/api/admin/points/event-hold/`).
- Plan approval for the same reason as SIM-283. SIM-280 and SIM-284 must both be live in production one release before SIM-288 (approved 2026-12-29); until then the server refuses to switch the game on, so no xì dách ledger row can exist.
- Settle in one transaction: lock the round, check its status, write the rows, set it finished. Up to seven member rows: lock in a fixed order and plan the retry.
- A Postgres check error can print the row: log only the SQLSTATE and the id.
- A deadline can also be seen in timing: check that the change signal does not tell the banker which hand ended.

## Test plan
- Unit: viewer filter, phases. DB: parallel settlement, overdue rounds, re-sent draws, sums to 0, deactivated member, event hold during a round and at the same moment as an opening, org scope.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

2026-12-29, Ming: "Duyệt hết, cho merge". Plan approved (2026-12-29, batch 2026-12-29-2), every default accepted. Merge approved (2026-12-29, batch 2026-12-29-2).

## Handoff
- 2026-12-29 05:30 — planned, built and reviewed in batch 2026-12-29-2: review PASS; security findings 1 and 2 fixed; the rest is in SIM-288. Next: release SIM-280 and SIM-284, SIM-285 can start.
- 2026-12-29 05:39 — merged by the agent as [#612](https://github.com/mmlabs-online/simap/pull/612) (CI green, review PASS, Ming: "Duyệt hết, cho merge").
