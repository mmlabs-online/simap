# Consult: ux-architect (SIM-238)

**SIM-238 consult (ArchitectUX): player flows for any-order matching and the 2-digit prize**

I read the ticket, spec GAM-04/05/06, `src/ui/copy/lottery.ts`, the `types.ts` DTO fields and the notification builder header. I did not read the notification text builder, the picker bodies, the buy-sheet layout, the results components, the celebration or the history labels. Items marked "check" below depend on that code.

**Findings**
1. Copy is still 3-digit-exact. `sheet.digits` is Hundreds/Tens/Units and `yourNumber` says "Your number". `buy.capRemaining` hard-codes "500". There is no rule line, no odds line, no "Same as" message and no 2-digit text. The `results`, `card` and `kiosk.result` copy has no 2-digit part.
2. The DTOs already carry what the UI needs:
   - `matchRule?: "exact" | "any_order"` is optional in the types, so an absent value must be treated as `exact`.
   - `twoDigitPrize`, `twoDigitTicketCount` and `twoDigitCount` exist.
   - A ticket outcome `won_2` exists.
   - The cap helper for each rule exists in `types.ts` (80 for `any_order`, 500 for `exact`).
3. `picker.ts` has `draftIssues` with `"incomplete" | "duplicate" | "held"` and `randomFree(taken, rng)`. Duplicate and held checks compare raw strings. They must compare the sorted (canonical) form when the rule is `any_order`.
4. The spec says winner names appear only in the kiosk bubble, the panel results and the winner's own notification. 2-digit winners are never named anywhere (OQ-300).

**Recommendations**
- **Buy sheet rows.** Change the labels to "1st digit / 2nd digit / 3rd digit". Add one hint line, "Order does not matter.", shown only on `any_order`. On `exact`, keep the old behaviour and labels so a draw still open at deploy stays correct. Keep "Hundreds/Tens/Units" only if `exact` needs it; the spec says the rows are 1st/2nd/3rd, so I would use those for both rules. Give the rows an accessible name such as "1st digit" in a `role="group"` or `radiogroup`.
- **Duplicate.**
  - Add a canonical helper in `src/lib/lottery`: sort the digits ascending, and apply it only when `matchRule === "any_order"`. Use it in `draftIssues`, `addToSlip` and the held check.
  - Add `issue.sameAs: (sorted: string) => \`Same as ${sorted.split("").join(" ")}\``, so adding 581 over 158 reads "Same as 1 5 8".
  - Show it as a visible inline message, `role="status"` or `aria-live="polite"`, next to the Add button. Do not add the ticket.
  - The "held" case uses the same text when the matching ticket is already held. Optionally write "Same as 1 5 8 (you hold it)".
  - On `exact`, keep the existing duplicate/held texts.
- **Random.** On `any_order`, pick from the free canonical sets (disjoint from the held and slip sets). The spec is silent on whether Random picks a set and then sorts it. Give the picker the canonical taken set and keep `randomNone` ("Every number is already taken.").
- **Sorted display.** After adding, show the slip ticket sorted, per OQ-303. Draft balls stay in the order the user picked.
- **Odds line (OQ-304).** Put it under the three balls, in small secondary text, `any_order` only: "Three different digits: 6 in 1,000 for the jackpot. A pair: 3 in 1,000. Three of a kind: 1 in 1,000." Add a 2-digit part ("2 digits: +N cookies") only while the prize is above 0.
  - At 390 px the line wraps to 2-3 lines. Use `text-xs` or `text-sm`, `leading-snug`, and no truncation.
  - Link it with `aria-describedby` from the ball group.
  - The odds depend on the digit pattern of the draft (different, pair, triple). Either show the whole line always, or highlight only the matching clause once the draft is complete. Showing the whole line is simpler and safer.
- **Limit text.** Make `capRemaining` take a max: `You can hold at most ${max} tickets in one draw…`. Take `max` from the cap helper for the draw's rule. `buyBlock.cap` already reports the remaining count, so check that its input uses the rule's cap.
- **Panel rule line.**
  - `any_order`: "Match all 3 digits in any order: share the jackpot. Match 2: +N cookies." Show the 2-digit part only while N > 0. When N is 0 the line reads "Match all 3 digits in any order: share the jackpot."
  - `exact`: "This draw: exact order".
  - Put the line directly under the jackpot in muted text, wrapping. At 390 px it takes two lines, so reserve the height or let it flow. Do not add it to the sticky header.
  - Per the spec, the line shows N for the open draw.
  - The spec's pre-deploy default reads "exact order". Use the same helper for the panel and My Portal so the two agree, with one `ruleLine(matchRule, twoDigitPrize)` in `lottery.ts`.
- **Drawn digits.** Show three separate balls in results and in the draw moment (x, then y, then z on the map). Update `announceResult` to say "Draw #12: 4 7 2" once. It already does, so no change beyond making sure it announces once.
- **Results row.** Extend `results` with `twoDigitCount(n, prize)`, for example "3 tickets matched 2 digits · 100 cookies each". Show it only on `any_order` with a prize above 0 or a count above 0. Keep "winning ticket" for the jackpot count, and rename it to "jackpot winning tickets" only if the row is ambiguous. Show an `exact` result without the 2-digit part. Label an `exact` draw's result row "exact order" (GAM-07).
- **My tickets.**
  - Sort jackpot first, then 2-digit, then others.
  - Badges: "Jackpot" and "2 digits".
  - The 2-digit badge must not rely on colour alone. Pair an icon or text with it, and keep contrast to AA in both themes.
  - Unsettled tickets show no badge.
  - Optionally highlight the matched digits, as the spec says "marks, once settled, each ticket's matched digits". Use bold or underline and an `aria-label` such as "1 5 8, 2 digits matched". This matching needs the drawn digits and `won_2` to say which digits matched (check the DTO).
- **Map bubble.** Extend `kiosk.result(drawNo, number, winners, count, twoDigitCount?)`:
  - The text is "Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits".
  - The 2-digit count is a count only. Never pass 2-digit winners into the names list. The prize bubble ("+N cookies!") and confetti stay jackpot-only.
  - Check the bubble builder so that `won_2` rows do not trigger the character effect (OQ-300).
  - At a narrow width, wrap the bubble and cap it with `max-w` so it does not overflow the room. The bubble stays for a few seconds, so keep the text short: drop "Any order wins" if the bubble is too long on a small screen.
  - With reduced motion, the bubble appears at once and the digits do not roll.
- **My Portal card.** Add the rule line, my tickets, and last results showing the jackpot share and the 2-digit prize per draw. Extend `card.won` into parts: "You won 1,234 cookies (jackpot) + 300 (2 digits × 3)", or two lines. Keep "Just for fun. Cookies have no cash value." there only. Read-only, no Buy control.
- **Notification (NTF-01, one message).** Variants:
  - jackpot only: "You won 1,234 cookies!"
  - 2-digit only: "2 digits × 3 tickets +300."
  - both: "Jackpot 1,234 + 2 digits × 3 tickets +300."
  - none: "No win this time."
  Check `lotteryResult` in `src/lib/notifications/build.ts` and the payload shape. Notification text belongs in `lib`/`ui/copy`, so keep the formatter pure and unit-tested.
- **Cookie history labels (PTS-05).** The spec gives "SiLoteri prize · draw #12 (jackpot 1,234 + 2 digits…)" and "SiLoteri draw #12: 2 digits × 3 tickets +300". Share one pure formatter between the history and the celebration (PTS-14).
- **Cookie rules (PTS-13).** Show both prize parts, with the 2-digit part only while the prize is above 0.
- **Celebration (PTS-14).** One per member per draw, including a 2-digit-only row. The line is "SiLoteri draw #12: 2 digits × 3 tickets +300". Reduced motion keeps the static result and has no count-up.
- **Fixtures and tests.** Extend `lottery-fixtures.ts` with `any_order`, `exact`, jackpot, `won_2` and a 2-digit count of 0. Update `LotteryBuySheet.test.tsx` and `lottery.test.ts` for the same-digits-different-order add, and add unit tests for the notification, history and bubble formatters. Cover the acceptance criterion "adding 581 when 158 is on the slip or already held shows 'Same as 1 5 8' and does not add it".
- **Screenshots.** CLAUDE.md requires screenshots of the changed screens in the PR, from a dev demo page in Playwright. They should cover the Buy sheet at 390 px, the panel with the rule line, the results with the 2-digit count, and the ticket badges.

**Risks**
- `matchRule` is optional in the types. A missing value must read as `exact`, not `any_order`. Check the places that assume `any_order`.
- Mixed rules in the panel: the open draw's rule and the results of older `exact` draws differ. Each result row must use its own rule, not the open draw's.
- The 80-ticket cap means "remaining" differs by draw. A slip of reordered duplicates must not count toward the cap, because duplicates are not added.
- Leaking the 2-digit winners: the result `winners` array must come only from jackpot winners. The map and panel must never receive `won_2` names. Add a test (OQ-300).
- Odds text length and the rule line at 390 px can push the Buy and Add buttons below the fold. Check that the sticky total/balance bar and the Buy button stay reachable.
- Colour-only badges, and an aria-live message that repeats on every re-render (announce once).
- Short-interval draws (D222) can reopen the panel mid-bubble. The bubble ends when the next draw moment starts.

**Open questions**
1. Should Random produce a sorted set or leave the picked order? I recommend sorted, matching OQ-303.
2. Does the DTO say which digits of a ticket matched? Without it the "marks matched digits" line can only show a badge.
3. On `exact` draws, keep the Hundreds/Tens/Units row labels, or use 1st/2nd/3rd for both? I recommend 1st/2nd/3rd for both.
4. When the 2-digit prize is 0, hide the 2-digit text everywhere, including the "2 digits × N" history line? The spec says yes for the rule line, the odds line and the bubble. The history only lists wins, so it needs no change.
5. Is the odds line's 2-digit clause wanted, or only the three-digit odds from OQ-304? The spec text lists only the jackpot odds, so I would leave the 2-digit odds out.

Files to touch: `/home/user/simap/src/ui/copy/lottery.ts`, `/home/user/simap/src/ui/copy/gaming.ts`, `/home/user/simap/src/lib/lottery/picker.ts`, `/home/user/simap/src/ui/gaming/LotteryBuySheet.tsx`, `/home/user/simap/src/ui/gaming/LotteryPanel.tsx`, `/home/user/simap/src/ui/gaming/LotteryPanelParts.tsx`, `/home/user/simap/src/ui/gaming/LotteryParts.tsx`, `/home/user/simap/src/ui/gaming/lottery-fixtures.ts`, `/home/user/simap/src/lib/notifications/build.ts`.
