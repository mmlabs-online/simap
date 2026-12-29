# SIM-288: Xì dách history, Cookie rules and showing the switch (GAM-17, PTS-05, PTS-13)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, api, security |
| Gate | none |
| Depends on | SIM-282, SIM-284, SIM-286, SIM-287 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | |
| PR | — |

## Goal
Members and Admins can read what each round did to their cookies, and Admins can turn the finished game on.

## Scope reference
`docs/spec-v1.md` §6 GAM-17 *History*, *Cookie rules*, *Notifications*; PTS-05, PTS-13, PTS-14. OQ-371. D254, D255.

## Scope
- History labels, one Cookie rules row, and showing the switch hidden by SIM-282.

## Out of scope
- Notifications, reports of large results between two members, loss limits: Ming chose the default of OQ-371.

## Acceptance criteria
- [x] A player's rows name the banker and the result; the banker's rows name the players and each result.
- [x] An Admin who opens a member's history sees the same names (PTS-05).
- [x] While the game is on, Cookie rules says who the banker is, what each hand pays, that 2 × the bet is held and that a tie moves nothing.
- [x] Xì dách rows raise no notification and no cookie celebration.
- [x] The switch is visible in Configurations → Gaming.
- [x] (SIM-286 review, attempt 2) "Time was up. simap drew …" is never said about cards the member drew, also when they played on another device or lost the answer (`playedByServer` in `src/lib/xidach/sheet.ts`; the fix is in that review).
- [x] (SIM-287 review) A second tab or device of a member who is in a round shows the chip and the sheet too: `useXidach` reads `/api/xidach/me` again on a signal of its room also when it follows no own round, without one read per viewer for every bet and draw (e.g. only when a new round or phase appears).

## Technical notes
- From the SIM-284 security review, before the switch is shown: (a) each round that fails the table check is logged at most once a minute, with a short repair runbook; (b) add the xì dách deck to the Postgres logging check in `work/ming-todo.md` (bind values must not be logged) and to the release checklist; (c) `GET /api/xidach` for a member without a stored position builds a walk grid each time during betting: limit or cache it. Finding 6 (Admin sees held bets) was accepted by Ming on 2026-12-29.
- Do not switch the game on before the D260 changes and the event hold check of SIM-284 are in.
- From SIM-282: pass `false` explicitly in the "not available" DB test, and change the `GamingSettingsPage` test to expect the section.
- Showing the switch means setting `XIDACH_AVAILABLE` to true (`src/lib/xidach/settings.ts`, SIM-282), which also lifts the server's refusal; the tests that expect the refusal change with it.
- `pnpm dev:prod` writes to production: with this checkout it could switch the game on there before the release.
- SIM-280 and SIM-284 must both be live in production one release before SIM-288 (approved 2026-12-29); until then the server refuses to switch the game on, so no xì dách ledger row can exist. Once rounds exist, never roll back below that release.
- Last ticket: before merging, check that every other xì dách ticket is on `main`.
- The plan checks how the history reads the other member's name without exposing hidden data of a running round.

## Test plan
- Unit: labels, rules row, no celebration. DB: history rows for banker and player, two orgs. Manual: screenshots.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

2026-12-29, Ming: "Duyệt hết, cho merge". Plan approved (2026-12-29, batch 2026-12-29-2), every default accepted. Merge approved (2026-12-29, batch 2026-12-29-2). Condition: merge only after Ming reports that SIM-280 and SIM-284 are live in production.

2026-12-29, Ming: "đã release, merge SIM-288 đi", then "cứ làm luôn k cần đợi deploy". `release/0.7.7` is cut from `711ffb73` (has SIM-280 and SIM-284, not SIM-288), so merging SIM-288 does not change that release. The merge does not wait for the deploy; the release that contains SIM-288 is cut only after 0.7.7 is live, and once rounds exist nobody rolls back below 0.7.7.

## Handoff
- 2026-12-29 10:00 — built and reviewed in batch 2026-12-29-2: PASS at the first attempt; security points fixed. Before the release that contains it: M-288 in work/ming-todo.md and the checklist in plan.md.
- 2026-12-29 10:03 — merged by Ming as [#622](https://github.com/mmlabs-online/simap/pull/622) (review PASS).
