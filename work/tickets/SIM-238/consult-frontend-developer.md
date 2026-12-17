# Consult: frontend-developer (SIM-238)

## SIM-238 consult (frontend, read-only)

### Findings

**Surfaces and where they live**
- Types and DTOs: `src/lib/lottery/types.ts`. It already has `MatchRule`, `ticketCapFor`, `TicketResult` (`won`, `won_2`, `lost`), and the optional `matchRule`, `twoDigitPrize`, `twoDigitTicketCount`, `jackpotShare` and `twoDigitCount` fields. `canonicalDigits` and `matchCount` are in `src/lib/lottery/match.ts`. `TWO_DIGIT_EXPECTED_PER_COOKIE` is in `src/lib/lottery/two-digit.ts` (it feeds the odds). Nothing in the UI uses any of these yet.
- Buy sheet: `src/ui/gaming/LotteryBuySheet.tsx` (view) and `src/ui/gaming/useLotteryBuy.ts` (state). Pure helpers are in `src/lib/lottery/picker.ts`: `addToSlip`, `draftIssues`, `buyBlock`, `randomFree`. Row labels are `copy.sheet.digits` in `src/ui/copy/lottery.ts` ("Hundreds / Tens / Units" now). Balls are in `src/ui/gaming/BallPicker.tsx`.
- Kiosk panel: `src/ui/gaming/LotteryPanel.tsx`, `LotteryPanelParts.tsx` (`PanelHero`, `TicketBalls`) and `LotteryParts.tsx` (`ResultsList` / `ResultRow`). The result row shows only `winningTicketCount` and `prizePerTicket`.
- My Portal card: `src/ui/gaming/SiLoteriCard.tsx` (`MyResults`). It shows `r.prize > 0 ? won(prize) : lost` and the ticket numbers. There is no rule line, no jackpot/2-digit split and no badges. `MyTickets` in `LotteryParts.tsx` is its ticket list.
- Kiosk bubble and digit stops: `src/lib/lottery/kiosk-view.ts` (`ROLL_STOPS_MS`, `digitsAt`, `kioskView`) and `src/ui/roomlayout/KioskDisplay.tsx` ~l.161-165, which calls `lotteryCopy.kiosk.result(drawNo, number, winners, winningTicketCount)`. The digits already stop one at a time, index 0, 1, 2, so x, then y, then z needs no code change. Reduced motion is already handled by `momentPhase` and `kioskView`.
- Winner effect: `src/lib/lottery/winner-moment.ts` (`winnerSeats`, `winnerEffects`), used in `src/ui/checkin/CheckinPage.tsx` ~l.505. It reads only `winners` and `prizePerTicket`, which are jackpot-only, so there is no 2-digit leak. A unit test should pin this (OQ-300).
- Notification text: `src/ui/copy/notifications.ts` l.87-92 (`lottery_result`), the payload type in `src/lib/notifications/types.ts` l.71-76, and the builder in `src/lib/notifications/build.ts` l.196-211. The read mapper `toNotificationDto` (build.ts l.293+) whitelists keys and has no `twoDigitCount` / `twoDigitAmount`. This is the known gap.
- Cookie history: `src/ui/points/history-format.ts` l.59-66 and `pointsCopy.history.lotteryPrize(drawNo)` in `src/ui/copy/points.ts` l.117. The history item carries only `lottery: {drawNo, number}`. The server join is in `src/server/points/history.ts` l.41-45, with a mapper in `src/lib/points/history.ts`. It has no jackpot share and no 2-digit count per row.
- Celebration: `src/lib/points/celebration.ts` l.102-103 builds `{kind:"lottery", amount, drawNo}`. `src/ui/points/celebration-lines.ts` l.41 and `cookieCelebrationCopy.lottery` in `src/ui/copy/cookie-celebration.ts` l.21 render it. The same missing per-row count blocks "SiLoteri draw #12: 2 digits × 3 tickets +300".
- Cookie rules: `src/ui/copy/cookie-rules.ts` l.73-77 (`costs.lottery`) and `src/ui/points/cookie-rules-rows.ts` l.33 and l.148-153. `LotteryRule` is only `{intervalMinutes, ticketPrice}`. `readLotteryRule` in `src/ui/points/points-member-api.ts` l.180+ must also read `twoDigitPrize` from `/api/lottery` settings.
- Gaming prize field: `src/ui/gaming/SiLoteriSection.tsx` l.134-160.

**Known gaps, confirmed**
1. `toNotificationDto` drops the 2-digit fields. Add whitelisted positive safe integers `twoDigitCount` and `twoDigitAmount`, plus a test in `notifications.test.ts`. Do this before any copy change.
2. `readState` (`lottery-api.ts` l.60-95) only validates `settings.twoDigitPrize` as optional and never defaults it. It also does not default `matchRule` or `twoDigitPrize` on `selling` / `closing`, and `matchRule`, `twoDigitPrize` and `twoDigitTicketCount` on results. It also leaves `myResults[*].twoDigitCount` and `jackpotShare` alone. Normalise them: `settings.twoDigitPrize ?? 0`, `matchRule ?? "exact"`, counts `?? 0`, `jackpotShare ?? prize - twoDigitCount*twoDigitPrize`. Keep rejecting wrong types. Extend `lottery-api.test.ts`.
3. The per-draw cap is wrong on any-order draws. `state.maxTicketsPerMember` is the constant 500 (`src/server/lottery/state.ts` l.264). `useLotteryBuy` uses `selling.myRemaining` (correct, 80 on `any_order`) except after `draw_closed`, where `override` falls back to `o.maxTickets` = 500. `NextDrawDto` has no `matchRule`. Either use `ticketCapFor("any_order")` for the override, or add `matchRule` and `twoDigitPrize` to `NextDrawDto` (small server change in `src/app/api/lottery/tickets/route.ts`). Also hard-coded "500" appears in `lotteryCopy.buy.capRemaining` (lottery.ts l.100-103) and `src/ui/copy/api.ts` l.169 (`ticket_cap`). Both need a cap parameter. `buy-plan.ts` l.12 has a stale comment ("500 per member").
4. Dangling `aria-describedby`: `SiLoteriSection.tsx` passes `describedBy={prizeHintId}` always, but the `<p id={prizeHintId}>` renders only when `!all.twoDigitPrize`. Pass `describedBy` only when the hint is rendered. Add a test.

**Buy sheet logic gaps**
- `addToSlip`, `draftIssues` and `buyBlock` compare raw strings. Add a rule parameter. On `any_order`, canonicalise with `canonicalDigits` and compare against the held and slip sets. The refusal reason becomes `{reason:"same", as:"158"}`, shown as "Same as 1 5 8" (OQ-303). The same applies to the `draftIssues` row issue for a reordered duplicate. A new slip entry stores the sorted form ("158") and is shown sorted. The wire `numbers` are then sorted, which is safe because the server canonicalises.
- `randomFree` should pick over canonical sets: build the free list from the 220 sets minus held and slip. Pick uniformly over sets, or weight by multiplicity (6/3/1) to match the odds line. State the choice and add a unit test. `digitSetMatches` shows how to enumerate the 220 sets.
- Odds line and rule line need new copy, per spec l.3652-3653. Labels become "1st / 2nd / 3rd digit". The sheet also needs the "Any order wins" copy, and the "This draw: exact order" label and the 500 limit for an `exact` draw. The limit line comes from `matchRule`; show `myRemaining` and the cap.
- An `exact` draw must keep the old behaviour. Thread `matchRule` from `state.selling.matchRule ?? "exact"` into `useLotteryBuy` via a new `rule` option.

**Panel, card, results**
- Rule line: on `any_order`, "Match all 3 digits in any order: share the jackpot. Match 2: +N cookies." with N from `selling.twoDigitPrize` (draw's own, not settings), and the 2-digit part only if N > 0. On `exact` it reads "This draw: exact order". Show it in `PanelHero` and in `SiLoteriCard` (`headlineDraw`). It also applies to `closing` draws.
- `ResultRow`: add the 2-digit count and per-ticket prize only when `matchRule === "any_order"` and `twoDigitPrize > 0` (the drawn digits as three separate balls, per spec). `exact` results get an "exact order" label (GAM-07). Never list names for 2-digit winners.
- Card `MyResults`: `MyResultDto.myTickets[].result` ("won" / "won_2" / "lost") and `digitsMatched` give the badges ("Jackpot", "2 digits"). Sort jackpot, then 2-digit, then rest. Use `jackpotShare` and `twoDigitCount` for the prize line. Badges must be text, not colour only. If a result's `myTickets` come back without `result`, fall back on `won`.
- Bubble copy `kiosk.result` (lottery.ts l.32): add the draw's `matchRule` and `twoDigitTicketCount`. Spec: "Any order wins" plus "8 tickets matched 2 digits", a count only, shown when prize > 0 on an any-order draw. Check `bubbleText` and `bubbleWidth` (KioskDisplay) still fit the longer text, or wrap to two lines.

### Recommendations (each tied to an AC or rule)
1. AC1: picker canonical duplicate with a rule parameter, plus `randomFree` over sets, with unit tests (`picker.test.ts`) and a sheet test showing "Same as 1 5 8" for 581 when 158 is held or already on the slip.
2. AC2: rule lines and the `exact` label in the panel and card; result rows show the 2-digit count.
3. AC3: badges plus the notification line, using exactly the NTF-01 spec strings. Write one pure helper (e.g. `formatLotteryResult`) shared by the notification, history and celebration, with tests. The wording is: "2 digits on 3 tickets: +300 cookies." / "Jackpot +1,234, 2 digits on 3 tickets +300" / "No win this time."
4. AC4: unit test that `winnerSeats` / `winnerEffects` ignore `twoDigitTicketCount`, and that no 2-digit text names anyone. Add a ticket-level test that the bubble never lists 2-digit winners.
5. AC5: the kiosk reduced-motion path already shows the bubble at once. Add a test that the bubble text with the 2-digit count shows under `reduced`.
6. R4/R5: fix the four known gaps first (`toNotificationDto`, `readState`, cap, `aria-describedby`), each with a test. Keep the copy in `src/ui/copy/lottery.ts`, `notifications.ts`, `points.ts`, `cookie-celebration.ts` and `cookie-rules.ts` (D36).
7. Cookie rules: extend `LotteryRule` with `twoDigitPrize` and read it in `readLotteryRule`. Text: "A draw every 4 hours; match all 3 digits in any order to share the jackpot; match exactly 2 to win N cookies" (2-digit part only when N > 0).

### Dev demo pages for screenshots
- `/dev/kiosk` (`src/app/dev/kiosk/page.tsx`, `KioskDemo.tsx`): kiosk LED, rolling digits and the result bubble, with `?interval=&left=&moment=&reduced=1`. Needs a param to inject `matchRule` and `twoDigitTicketCount` (via `result()` in `src/ui/gaming/lottery-fixtures.ts`). Useful for the bubble and the reduced-motion shot.
- `/dev/gaming` shows the Admin settings (prize field and its `aria-describedby`).
- `/dev/roommap`, `/dev/roommap-busy`, `/dev/shell` and `/dev/lobby-entry` exist, but none renders the Buy sheet, panel or My Portal card. Recommend adding one dev page, e.g. `/dev/siloteri`, that renders `LotteryBuySheetView`, `LotteryPanelView` and `SiLoteriCardView` from `lottery-fixtures.ts`. They are pure views taking props, so this is cheap, and it covers every UI-PR screenshot (CLAUDE.md requirement). Fixtures need `matchRule`, `twoDigitPrize` and `myResults` with `won_2` tickets.

### Split recommendation
Yes, split. As scoped it spans about 14 files and 8+ surfaces, and the history and celebration part needs server data that does not exist yet.
- **SIM-238a (M, UI only):** the four gap fixes, `readState` normalising, Buy sheet (canonical duplicate, Random, labels, odds line, cap), panel and card rule lines, result rows, My Portal badges and prize split, kiosk bubble, and the notification text plus `toNotificationDto`. Add the dev page for screenshots. This covers all five ACs.
- **SIM-238b (S/M):** cookie history labels, the PTS-14 celebration and the Cookie rules lines. History and celebration need per-row data, for example `jackpotShare` and `twoDigitCount` on `PointsHistoryItem.lottery`. That means a change to `src/server/points/history.ts` (a join or aggregate on `lottery_tickets` won_2 by draw, R6-scoped by org and member) plus `src/lib/points/history.ts`. It is a server and R7 tier question, not pure UI. If the notification payload is acceptable as a source, the celebration could instead read `twoDigitCount` from the notification, but the celebration reads the history today (`celebration.ts`), so a server field is the clean path. Cookie rules alone is trivial and can go in 238a.

### Risks
- `exact` draws stay open after the deploy (OQ-298): every new branch needs the `exact` path tested, and a missing `matchRule` must default to `exact` in the client.
- Sending sorted numbers changes the display of an added ticket. Held tickets already arrive canonical ascending from the server (`myTickets` per types.ts), so compare canonical against canonical.
- Draw hash/salt must stay out of the UI (D213); do not add them to the new result row.
- Longer bubble text may overflow the kiosk bubble width; check `bubbleWidth`.
- `ticket_cap` copy in `src/ui/copy/api.ts` is global ("at most 500"). Parameterising it touches the shared API message map; a wrong cap on an any-order draw would be misleading (80).
- The per-row history count is a server query on the history route (each page up to 50 rows); keep it bounded and org-scoped.

### Open questions
1. Random on `any_order`: uniform over the 220 sets, or over the 1,000 numbers mapped to sets (so pairs and triples are rarer)? Spec says only "a set the member does not hold" (OQ-301). Recommend uniform over free sets and say so in the plan.
2. Should `NextDrawDto` (the `draw_closed` response) carry `matchRule` and `twoDigitPrize`, or may the client assume `any_order` and the cap of 80? The first is a small server change; the second is a client-only default.
3. For history and celebration, may the 238b server field be added under this ticket (High tier? check `.claude/loop.config.md` paths), or should 238b be its own ticket with its own approval?
4. Should the "2 digits" ticket badge and the rule line show when the draw's `twoDigitPrize` is 0 (spec says the 2-digit part appears only while the prize is above 0)? Recommend hide, with `won_2` impossible at 0.
5. Ticket list order on the card: "sorted with jackpot / 2-digit badges" means badge group first, then ascending number within each. Confirm.
