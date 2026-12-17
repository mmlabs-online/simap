Status: READY

# Plan — SIM-238.1: SiLoteri UI for any-order matching and the 2-digit prize (Buy sheet, panel, card, kiosk bubble, notification, Cookie rules)

This plan covers **slice SIM-238.1** only. SIM-238.2 (cookie history labels and the PTS-14 celebration line) is
described under `## Split proposal`.

## Scope summary
Quoted from `docs/spec-v1.md` (the source of truth) and `work/decisions.md`:

- D219 (decisions.md l.226): "(1) The three drawn digits are drawn one by one ... a ticket wins the jackpot when its
  digits match them in any order. (2) A ticket matching exactly 2 digits wins a fixed 2-digit prize ... (4) One ticket
  per digit set per member per draw (581 = 158). (5) Draws opened before the deploy settle under the old exact-order rule".
- GAM-05 *Buy sheet* (spec l.3646-3655): "three rows of ten balls 0–9 (1st, 2nd and 3rd digit; D219: three separate
  picks whose order does not matter on an `any_order` draw) ... numbers already held or already on the slip refused; on
  an `any_order` draw the same digits in another order count as the same ticket, "Same as 1 5 8", and an added ticket
  shows sorted, OQ-303); under the balls a short odds line reads "Three different digits: 6 in 1,000 for the jackpot. A
  pair: 3 in 1,000. Three of a kind: 1 in 1,000." (OQ-304); ... **Buy** is disabled with a reason when short, over the
  per-member limit of the draw (500 `exact`, 80 `any_order`, OQ-302)".
- GAM-05 *Panel* (l.3638-3643): "the last 10 results (... D219 adds the 2-digit ticket count and the 2-digit prize per
  ticket, and shows the drawn digits as three separate balls). A rule line under the jackpot reads "Match all 3 digits
  in any order: share the jackpot. Match 2: +N cookies." (N = the open draw's 2-digit prize; the 2-digit part only while
  it is above 0; an `exact` draw still open at deploy reads "This draw: exact order", OQ-298). "My tickets this draw"
  marks, once settled, each ticket's matched digits."
- GAM-05 *My Portal* (l.3657-3661): "my last results (jackpot share and 2-digit prize per draw, D219)".
- GAM-04 *Draw moment* (l.3623-3627): "three rolling digits ... stop one by one over 3–5 s (x, then y, then z, D219),
  then a bubble "Draw #12: 4 7 2" ...; on an `any_order` draw the bubble adds "Any order wins" and, when the 2-digit
  prize is on, the count of 2-digit tickets ("8 tickets matched 2 digits", a count only, OQ-300). ... Reduced motion:
  the bubble appears at once without rolling."
- GAM-04 *Winner moment* (l.3633-3634): "2-digit winners (D219) are never named and get no character effect on the map
  (OQ-300)".
- GAM-06 (l.3672-3676): "The result notification (NTF-01) covers both prizes in one message per holder per draw (D219):
  jackpot share, 2-digit tickets and amount, or "No win this time" when neither. ... 2-digit winners are never named
  anywhere, only counted (OQ-300)."
- NTF-01 *SiLoteri result* (l.1615-1618): ""SiLoteri draw #12: 4 7 2. You won 1,234 cookies!" or "SiLoteri draw #12: 4
  7 2. No win this time." With the 2-digit prize (D219) the one notification adds it: "SiLoteri draw #12: 4 7 2. 2
  digits on 3 tickets: +300 cookies." (and "Jackpot +1,234, 2 digits on 3 tickets +300" when both); the payload holds
  the jackpot share, the 2-digit ticket count and amount."
- GAM-07 (l.3682-3683): "an `exact` draw is labelled so wherever its tickets or result appear".
- PTS-13 *SiLoteri* (l.3173-3176): ""a draw every 4 hours; match all 3 digits in any order to share the jackpot; match
  exactly 2 to win N cookies" (the 2-digit part only while the 2-digit prize is above 0, D219 ...). Read from the
  public lottery settings (GAM-01)."
- OQ-298 (l.5078-5083): every draw opened before the deploy stays `exact`; "the panel, Buy sheet and My Portal label it
  "This draw: exact order"".
- OQ-301 (l.5092-5095): "**Random** draws each of the three digits on its own (uniform 0–9, as the draw does) and
  retries when the digit set is already held or on the slip".
- OQ-303 (l.5102-5105): stored canonically sorted ascending "and shown that way (581 bought shows as 1 5 8 everywhere)".
- OQ-304 (l.5106-5109): "the Buy sheet shows one line with the three jackpot odds (GAM-05)" (no 2-digit odds).
- OQ-296 (l.5063-5064): "0 = no 2-digit prize; tickets with 2 matches are then `lost` and the rule line drops the
  2-digit part".
- D36 / CLAUDE.md: all UI copy in `src/ui/copy/<feature>.ts`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Adding 581 when 158 is on the slip or already held shows "Same as 1 5 8" and does not add it. | `picker.test.ts` › "addToSlip any_order: 581 over held 158 / slip 158 refused as same 158; exact keeps 581"; `LotteryBuySheet.test.tsx` › "same-set refusal shows 'Same as 1 5 8' (slip and held) as role=alert"; screenshot `buy-sheet-same-as-390.png`. |
| 2a | Panel and My Portal show the rule line for `any_order` draws and "exact order" for `exact` ones. | `lottery.test.ts` (copy) › "ruleLine any_order with prize, prize 0, exact"; `LotteryPanelParts.test.tsx` › "PanelHero shows the rule line of the headline draw; exact draw reads 'This draw: exact order'"; `SiLoteriCard.test.tsx` › "card shows the same rule line; missing matchRule reads as exact"; screenshots `panel-any-order.png`, `panel-exact.png`, `card-390.png`. |
| 2b | Results show the 2-digit count. | `LotteryPanel.test.tsx` › "result row: three digit balls, '3 tickets matched 2 digits · 100 cookies each' on any_order with prize > 0; none on exact (labelled 'Exact order') or prize 0"; screenshot `panel-results.png`. |
| 3a | A ticket with 2 matches shows the 2-digit badge. | `ticket-outcome.test.ts` (new, lib) › outcome/sort/mask cases; `SiLoteriCard.test.tsx` › "my results: tickets sorted jackpot, 2 digits, rest; text badges 'Jackpot' / '2 digits'; matched digits marked; prize split line"; `LotteryPanel.test.tsx` › "just-settled draw: my tickets with badges"; screenshot `card-badges.png`. |
| 3b | The notification reads as in NTF-01. | `cookie-copy.test.ts` › "lottery_result: jackpot only / 2-digit only / both / none / singular ticket"; `notifications.test.ts` › "toNotificationDto keeps positive safe-integer twoDigitCount / twoDigitAmount, drops bad values". (The PTS-05 **history** line of this AC is SIM-238.2.) |
| 4 | No 2-digit winner name or effect on the map. | `winner-moment.test.ts` › "a result with twoDigitTicketCount > 0 and no jackpot winners gives no seats and no effects"; `lottery.test.ts` › "kiosk.result never contains a name for 2-digit winners (count only)"; `KioskDisplay.test.tsx` › "any_order bubble: 'Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits'". |
| 5 | Reduced motion keeps the static result. | `kiosk-view.test.ts` › "reduced: bubble at once for an any_order result with a 2-digit count, no digits rolling"; screenshot `kiosk-bubble-reduced.png` from `/dev/kiosk?moment=1&reduced=1&rule=any_order&two=8`. (The PTS-14 reduced-motion part is SIM-238.2; that pop-up already has no count-up under reduced motion.) |

Checks (all must be green): `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- Buy reordered sets on a live `any_order` draw (e.g. 158 then 581) and watch a draw with a 2-digit win in a room with the kiosk: the bubble count, the notification text, the badges in My Portal. (Ticket test plan, "Manual (Ming)".)
- If an `exact` draw is still open when this deploys, check that the panel, Buy sheet and card read "This draw: exact order" and the limit text says 500.

## Files to create / modify
No file matches a High path in `.claude/loop.config.md` (no migration, no `src/server/**`, no auth/http/identity/config).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/picker.ts` | `draftIssues`, `buyBlock`, `addToSlip` take `rule: MatchRule` (default `"exact"`); on `any_order` compare `canonicalDigits` keys; `addToSlip` refusal `{ reason: "same", as: "158", held: boolean }` on `any_order`, stores the sorted form; `randomFree(taken, rng, rule)` on `any_order` picks uniformly among the 1,000 numbers whose digit set is free (= per-digit uniform with retry, OQ-301). Fix l.49-52 doc. | AC1, OQ-301, OQ-303 | no |
| `src/lib/lottery/ticket-outcome.ts` (new) | Pure: `ruleOf(x) = x.matchRule ?? "exact"`; `ticketOutcome(t)` = `t.result ?? (t.won ? "won" : "lost")`; `sortByOutcome(tickets)` (won, won_2, lost; then ascending number); `matchedMask(ticket, drawn, rule)` (multiset greedy on `any_order`; all/none on `exact` by `won`); `prizeParts(r: MyResultDto)` → `{ jackpot, twoDigitCount, twoDigitAmount }` with `jackpot = r.jackpotShare ?? r.prize - count*prize`. | AC2, AC3, GAM-05 "marks matched digits", GAM-07 | no |
| `src/lib/lottery/match.ts` | Only if needed: export `digitsOf` for `matchedMask` (no behaviour change). | reuse, not duplicate the multiset rule | no |
| `src/ui/copy/lottery.ts` | `sheet.digits` → "1st digit / 2nd digit / 3rd digit" (l.111); `sheet.refused.same(as, held)` → "Same as 1 5 8." / "Same as 1 5 8, which you already hold."; `buy.issue.same`; `rule.line(rule, twoDigitPrize)` (spec strings above; `exact` → "This draw: exact order"); `sheet.odds` (OQ-304 string); `buy.block.cap(remaining, cap)` and `buy.capRemaining(remaining, cap?)` without the hard-coded 500 (l.89-90, l.100-103); `results.number` → sr text "Number 4 7 2"; `results.twoDigit(n, prize)` "3 tickets matched 2 digits · 100 cookies each"; `results.exact` "Exact order"; `badge.jackpot` "Jackpot", `badge.twoDigits` "2 digits", `ticketSr(number, outcome)`; `card.won(parts)` → "You won 1,234 cookies (jackpot 934 + 2 digits × 3 tickets 300)" / "You won 300 cookies (2 digits × 3 tickets)" / "You won 1,234 cookies"; `kiosk.result(r)` takes the result (rule, `twoDigitTicketCount`) and adds "Any order wins" and "8 tickets matched 2 digits" (only `any_order`, count only when prize > 0 and count > 0), dropping "Any order wins" when the text exceeds `KIOSK_BUBBLE_CHARS`. | AC1, AC2, AC3, AC4, D36 | no |
| `src/ui/copy/api.ts` | l.169 `ticket_cap`: "You have reached the ticket limit for this draw." (no fixed 500). | limit by the draw's rule (80/500) | no |
| `src/ui/copy/notifications.ts` | l.87-92 `lottery_result`: NTF-01 variants (jackpot only, 2-digit only, both, none; "1 ticket" singular). | AC3 | no |
| `src/ui/copy/cookie-rules.ts` | l.73-77 `costs.lottery`: `rule(twoDigitPrize)` → "Match all 3 digits in any order to share the jackpot; match exactly 2 to win N cookies." (2-digit part only when N > 0). | PTS-13 | no |
| `src/lib/notifications/build.ts` | `toNotificationDto` l.313-319: whitelist `twoDigitCount`, `twoDigitAmount` (positive safe integers). | AC3: without it the client never sees the 2-digit part | no |
| `src/lib/chat/bubbles.ts` | `bubbleText(body, max = BUBBLE_CHARS)` optional cap (chat behaviour unchanged). | the kiosk bubble needs ~60 chars; 40 would cut the 2-digit count | no |
| `src/lib/lottery/kiosk-view.ts` | Export `KIOSK_BUBBLE_CHARS = 60`. No logic change (digits already stop index 0, 1, 2 = x, y, z; reduced motion already shows the bubble at once). | AC4, AC5 | no |
| `src/ui/roomlayout/KioskDisplay.tsx` | l.161-164: `bubbleText(lotteryCopy.kiosk.result(r), KIOSK_BUBBLE_CHARS)`. | AC4 | no |
| `src/ui/gaming/useLotteryBuy.ts` | New `rule` (from `selling.matchRule ?? "exact"`); pass to `draftIssues`/`buyBlock`/`addToSlip`/`randomFree`; `addIssue` type widened; `cap = ticketCapFor(rule)`; after `draw_closed` the override uses `ticketCapFor("any_order")` and rule `any_order` (l.94-98) until the refetch replaces it; drop the `maxTickets` option. | AC1, limit by rule | no |
| `src/ui/gaming/LotteryBuySheet.tsx` | Labels via new copy (l.40-44); rule line + odds line under `PickBalls` (`any_order` only for odds; `aria-describedby` from the digit area); same-set refusal text (l.181-185); slip chips show sorted entries (already stored sorted); `blockText(block, remaining, cap)`; `SellingSheet` stops passing `maxTicketsPerMember` (l.231). | AC1, AC2 | no |
| `src/ui/gaming/lottery-buy-flow.ts` | l.79-82: `capRemaining(r.remaining, r.cap)`. | limit by rule | no |
| `src/ui/gaming/lottery-api.ts` | `errorOf` reads `cap` (l.116-117) into `LotteryFailure.cap`; `isDraw`/`isResult` reject a present `matchRule` not in `exact`/`any_order` and present non-number `twoDigitPrize`/`twoDigitTicketCount` (absent stays allowed). | server already sends `cap`; wrong types must not reach the views | no |
| `src/ui/gaming/LotteryPanelParts.tsx` | `PanelHero` renders the rule line under the jackpot (muted, wraps); `TicketBalls` unchanged; new `SettledTicketBalls` (sorted, text badges, matched digits bold+underline, `aria-label` e.g. "1 5 8, 2 digits"), shared with the card. | AC2, AC3 | no |
| `src/ui/gaming/LotteryParts.tsx` | `ResultRow` (l.85-99): three digit balls (sr "Number 4 7 2"), 2-digit line on `any_order` with prize > 0 and count > 0, "Exact order" label on `exact`. No hash/salt (D213), no 2-digit names. | AC2b, AC4, GAM-07 | no |
| `src/ui/gaming/LotteryPanel.tsx` | Under `TicketBalls`, for members, the newest `myResults[0]` when it is the newest result (`results[0].id`): `SettledTicketBalls` "Draw #12" with badges (GAM-05 "marks, once settled"). | AC3a | no |
| `src/ui/gaming/SiLoteriCard.tsx` | Rule line under `JackpotBlock` (headline draw, same copy helper); `MyResults` rows: sorted badged tickets via `SettledTicketBalls`, prize line via `prizeParts` + `card.won(parts)`, "Exact order" on `exact` rows. | AC2a, AC3a | no |
| `src/ui/points/cookie-rules-rows.ts` | `LotteryRule` gains `twoDigitPrize` (l.33); l.148-153 details add `c.lottery.rule(twoDigitPrize)`. | PTS-13 | no |
| `src/ui/points/points-member-api.ts` | `readLotteryRule` (l.180-195) reads `settings.twoDigitPrize` (non-negative integer, absent → 0). | PTS-13 | no |
| `src/ui/gaming/lottery-fixtures.ts` | Add `matchRule: "any_order"`, `twoDigitPrize: 100`, `myRemaining: 80` defaults where sensible; `myResult()` builder with `won` / `won_2` / `lost` tickets. | tests, dev page | no |
| `src/app/dev/siloteri/page.tsx` (new) | Dev-only page (`NODE_ENV === "development"` else `notFound()`, same pattern as `/dev/kiosk`): `?view=sheet|panel|card&rule=any_order|exact&issue=same&prize=100`. | UI-PR screenshots (CLAUDE.md) | no |
| `src/app/dev/siloteri/SiLoteriDemo.tsx` (new) | Renders `LotteryBuySheetView` (static `LotteryBuy` object), `LotteryPanelView`, `SiLoteriCardView` from fixtures. | screenshots | no |
| `src/app/dev/siloteri/page.test.tsx` (new) | notFound outside development (copy of `src/app/dev/lobby-entry/page.test.tsx`). | dev page never ships | no |
| `src/app/dev/kiosk/page.tsx`, `KioskDemo.tsx` | Params `rule=any_order|exact` and `two=<count>` fed into `result({ matchRule, twoDigitPrize: 100, twoDigitTicketCount })`. | bubble screenshots | no |
| Tests: `src/lib/lottery/picker.test.ts`, `src/lib/lottery/ticket-outcome.test.ts` (new), `src/lib/lottery/winner-moment.test.ts`, `src/lib/lottery/kiosk-view.test.ts`, `src/lib/notifications/notifications.test.ts`, `src/ui/copy/lottery.test.ts`, `src/ui/copy/cookie-copy.test.ts`, `src/ui/copy/cookie-rules.test.ts`, `src/ui/gaming/LotteryBuySheet.test.tsx`, `src/ui/gaming/LotteryPanel.test.tsx`, `src/ui/gaming/LotteryPanelParts.test.tsx`, `src/ui/gaming/SiLoteriCard.test.tsx`, `src/ui/gaming/lottery-api.test.ts`, `src/ui/gaming/lottery-buy-flow.test.ts`, `src/ui/roomlayout/KioskDisplay.test.tsx`, `src/ui/points/cookie-rules-rows.test.ts`, `src/ui/points/points-member-api.test.ts` | See *Tests to write*. | R5 | no |
| `work/tickets/SIM-238/screenshots/*.png` | PR evidence. | CLAUDE.md UI-PR rule | no |

`src/ui/copy/gaming.ts` needs no change in this slice (the Gaming prize field and hint were SIM-237).

## Data model / migration
None.

## API contract
None. The client only starts reading fields the server already sends (`ticket_cap.cap`, notification `twoDigitCount` /
`twoDigitAmount`, `matchRule`, `twoDigitPrize`, `twoDigitTicketCount`, `jackpotShare`, `twoDigitCount`, ticket
`result` / `digitsMatched`). `toNotificationDto` is a read-side whitelist in `src/lib`; the route shape is unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `picker.test.ts` › addToSlip any_order: 581 with 158 held → `{reason:"same", as:"158", held:true}`; with 158 on slip → `held:false`; new 581 stored as "158"; exact: 581 added beside 158 | AC1 |
| `picker.test.ts` › draftIssues/buyBlock any_order: slip ["158"] + held ["158"] → "held"; exact unchanged; cap blocks at `remaining` | AC1, cap |
| `picker.test.ts` › randomFree any_order: never returns a number whose set is taken; all 220 sets taken → null; with only "000"–"009"-style sets free, distribution follows numbers (fake rng enumerating 0..65535 hits a pair set 3× as often as a triple) | OQ-301 |
| `ticket-outcome.test.ts` › ticketOutcome fallback on missing `result`; sortByOutcome won, won_2, lost then ascending; matchedMask 155 vs drawn 115 → [true,true,false] (multiset), 158 vs 581 all true, exact won all / lost none; prizeParts with and without `jackpotShare`; ruleOf missing → exact | AC2, AC3 |
| `winner-moment.test.ts` › result with `twoDigitTicketCount: 8`, `winners: []` / `null`, `winningTicketCount: 0` → `winnerSeats` {} and `winnerEffects` empty | AC4 |
| `kiosk-view.test.ts` › reduced: an any_order result with `twoDigitTicketCount` shows `bubble` at t0 with no rolling digits | AC5 |
| `lottery.test.ts` › ruleLine: any_order prize 100 / prize 0 / exact; odds line exact string; kiosk.result: any_order + count (names hidden) = "Draw #12: 4 7 2 · 1 winner · 8 tickets matched 2 digits" or with "Any order wins" when it fits; exact unchanged; prize 0 no count; never a 2-digit name; capRemaining(3, 80) / (3, undefined); card.won parts | AC2, AC3, AC4 |
| `cookie-copy.test.ts` › lottery_result: "…You won 1,234 cookies!", "…2 digits on 3 tickets: +300 cookies.", "…Jackpot +1,234, 2 digits on 3 tickets +300.", "…2 digits on 1 ticket: +100 cookies.", "…No win this time." | AC3b |
| `notifications.test.ts` › toNotificationDto keeps `twoDigitCount: 3`, `twoDigitAmount: 300`; drops 0, negative, 1.5, "3" | AC3b |
| `LotteryBuySheet.test.tsx` › labels "1st digit/2nd digit/3rd digit"; odds line only on any_order; "This draw: exact order" on exact; same-set refusal text (slip/held) role=alert; cap reason "…at most 80…" on any_order and 500 on exact | AC1, AC2 |
| `LotteryPanelParts.test.tsx` › PanelHero rule line (any_order, prize 0, exact, matchRule missing) | AC2a |
| `LotteryPanel.test.tsx` › result row balls, 2-digit line, exact label, no names for 2-digit; just-settled myResults group with badges, hidden for super admin | AC2b, AC3a, AC4 |
| `SiLoteriCard.test.tsx` › rule line; rows sorted with text badges; prize split line; exact row labelled | AC2a, AC3a |
| `lottery-api.test.ts` › ticket_cap carries `cap`; readState rejects `matchRule: "x"` / string `twoDigitPrize`, accepts them absent | robustness |
| `lottery-buy-flow.test.ts` › ticket_cap text uses `cap` | cap |
| `KioskDisplay.test.tsx` › any_order bubble text with count; exact bubble unchanged | AC4 |
| `cookie-rules-rows.test.ts`, `cookie-rules.test.ts`, `points-member-api.test.ts` › 2-digit clause only when prize > 0; readLotteryRule reads `twoDigitPrize` (absent → 0) | PTS-13 |
| `src/app/dev/siloteri/page.test.tsx` › production and test call notFound | dev page safety |

## Approach
1. **Pure logic first (R5, rule 6).** `ticket-outcome.ts` and the picker changes with their unit tests. `canonicalDigits`
   takes a number: call `canonicalDigits(Number(s))` (leading zeros are kept by its `padStart`).
2. **Read side.** `toNotificationDto` whitelist; `lottery-api.ts` `cap` and type checks; `readLotteryRule`.
3. **Copy (D36).** All new strings in `src/ui/copy/lottery.ts`, `notifications.ts`, `cookie-rules.ts`, `api.ts`. One
   `ruleLine` used by the sheet, the panel and the card so they always agree (OQ-298). Numbers formatted with
   `toLocaleString("en-US")` / `cookies()` as today.
4. **Buy sheet.** Thread `rule` through `useLotteryBuy`; labels, rule line, odds line, same-set message, cap text. Wire
   numbers are the stored sorted forms (server canonicalises anyway, OQ-303). The pick balls keep the order picked;
   the slip shows sorted.
5. **Panel, card, results.** Each result row and each my-result uses **its own** `matchRule` (not the open draw's).
   Badges are text ("Jackpot", "2 digits"), never colour only; unsettled tickets get no badge. The 2-digit part (rule
   line, results line, bubble count, badge) shows only while that draw's 2-digit prize is above 0 (OQ-296; `won_2`
   cannot happen at 0).
6. **Kiosk bubble.** `kiosk.result(r)` builds head · jackpot part · "Any order wins" · 2-digit count; over 60 chars it
   drops "Any order wins"; `bubbleText(…, KIOSK_BUBBLE_CHARS)` caps the rest. Names come only from `r.winners`
   (jackpot only); the 2-digit part is a count. Winner effects are untouched (they read only `winners` /
   `prizePerTicket`); the new test pins it.
7. **Cookie rules (PTS-13).** Extra detail line from `twoDigitPrize`.
8. **Dev pages + screenshots.** Add `/dev/siloteri`, extend `/dev/kiosk`. With `pnpm dev`, a Playwright script kept in
   the session scratchpad (not in the repo, as SIM-246 did) saves to `work/tickets/SIM-238/screenshots/`:
   `buy-sheet-any-order-390.png` (390 px), `buy-sheet-same-as-390.png` (`issue=same`), `buy-sheet-exact.png`,
   `panel-any-order.png`, `panel-exact.png`, `panel-results.png`, `card-390.png`, `card-badges.png`,
   `kiosk-bubble-any-order.png` (`/dev/kiosk?moment=5&rule=any_order&two=8`), `kiosk-bubble-reduced.png`
   (`&reduced=1`, `moment=1`). Stop the dev server afterwards. Check at 390 px that Buy and the total stay reachable
   with the odds and rule lines, and that the kiosk cloud does not overflow above the art (if it does, lower
   `KIOSK_BUBBLE_CHARS` so the text fits two lines and record it in impl-log).
9. Run every check.

Rules: R1 (ui → lib only; dev page → ui, lib; `match.ts`/`ticket-outcome.ts` are pure lib), R4 (gap fixes only where
the ticket needs them; others to follow-ups), R5 (tests above), D36 (copy files), D213 (no hash/salt shown). R2, R3,
R6, R7 not touched (no schema, env, server query or route).

## Specialist input used
- frontend-developer
  - Gap 1 `toNotificationDto` whitelist: **adopted** (needed for AC3).
  - Gap 2 `readState` normalising: **partly adopted.** Type checks for present fields go into `isDraw`/`isResult`, and defaults are applied where values are read (`ruleOf`, `?? 0`). Views also get fixtures that never pass through `readState`, so defaults belong where values are read.
  - Gap 3 cap: **adopted, client-only.** Use `ticketCapFor(rule)`, read `cap` from `ticket_cap` (the server already sends it), and remove the hard-coded 500 in two copy files. Adding `matchRule` to `NextDrawDto` is not adopted: every draw opened after SIM-236 is `any_order`, and the `draw_closed` path refetches right away. See Assumption 3.
  - Gap 4 dangling `aria-describedby` in `SiLoteriSection.tsx` l.142/146: **follow-up, not here.** It is a SIM-237 surface outside this ticket's scope (R4).
  - Buy sheet logic, panel/card/results, badges and bubble: **adopted.** Random is **corrected** to OQ-301 (per-digit uniform with retry, so uniform over the free numbers). The consult's recommendation of uniform over the 220 sets is the rejected alternative.
  - Dev page `/dev/siloteri` and the `/dev/kiosk` params: **adopted.**
  - Split: **adopted**, with Cookie rules kept in 238.1 as the consult suggested.
- ux-architect
  - Labels 1st/2nd/3rd for both rules: **adopted.**
  - "Order does not matter." hint: **not adopted.** The spec's rule line and odds line carry this, and the hint is not in the spec.
  - Duplicate message as role=status: **not adopted.** The existing refusals use `role="alert"`; keep them consistent.
  - Odds line placement, whole line always, small text: **adopted.**
  - Rule line helper shared by panel and card: **adopted.**
  - Results row 2-digit text and "exact order" label: **adopted.**
  - Badges as text, sort order, matched digits marked: **adopted.** UX Q2: `digitsMatched` is a count, so `matchedMask` computes the positions from the ticket and the drawn number.
  - Notification variants: **adopted with the NTF-01 strings.** The spec wording wins over the consult's draft wording.
  - Bubble: **adopted.** It drops "Any order wins" when too long.
  - History/celebration: moved to SIM-238.2.
  - Random sorted (UX Q1): the pick shows the digits as drawn, and the slip entry is sorted (OQ-303 "an added ticket shows sorted").

Open questions from the consults, resolved from the spec:
1. Random distribution (FE Q1): OQ-301, per-digit uniform with retry.
2. `NextDrawDto.matchRule` (FE Q2): no server change; client default `any_order` for the override (Assumption 3).
3. 238.2 server field under this ticket (FE Q3): no, its own slice; not a High path either way (`src/server/points/history.ts` matches no High glob).
4. 2-digit text at prize 0 (FE Q4, UX Q4): hidden, per OQ-296 and GAM-05 "only while it is above 0".
5. Ticket order (FE Q5): badge group first (jackpot, 2 digits, rest), then ascending number.
6. Row labels on `exact` (UX Q3): 1st/2nd/3rd for both, per GAM-05.
7. 2-digit odds (UX Q5): left out, per OQ-304.

## Assumptions
1. SIM-234 to SIM-237 and SIM-243 to SIM-246 are merged into the base branch. Their code is present in this checkout: `types.ts` has `MatchRule`, `ticketCapFor`, `won_2`, and `build.ts` `lotteryResult` writes `twoDigitCount`/`twoDigitAmount`. If any of them is still open (DONE, not MERGED), expect a rebase.
   - Hotspots: `src/ui/copy/lottery.ts`, `src/ui/gaming/LotteryPanel.tsx`, `src/ui/copy/cookie-rules.ts`, `src/ui/points/points-member-api.ts` (SIM-245/246), and `src/ui/gaming/lottery-fixtures.ts` / `src/app/dev/kiosk/*` (SIM-246).
2. The panel's "my tickets, once settled" view shows only the just-settled newest draw (`myResults[0]` when it equals `results[0]`). Older settled tickets live on the My Portal card, which already lists "My last results".
3. After `draw_closed`, the override draw is treated as `any_order`, with cap 80, until the immediate refetch.
   - The only `exact` draw that can be "next" is the one selling at deploy, and only if the previous draw was still closing then. Any mistake lasts one state read, and the server enforces the true cap anyway.
4. NTF-01 "both" wording keeps the spec's exact clause "Jackpot +1,234, 2 digits on 3 tickets +300", with a closing period. Singular forms read "1 ticket".
5. With winner names shown and long, the bubble may truncate with "…" inside the 60-char cap. The 2-digit count always fits when names are hidden, and that case is tested.
6. The panel live-region announcement (`announceResult`) stays "Draw #12: 4 7 2", announced once, per GAM-05. It is not extended.
7. Estimated diff for 238.1 is about 450-550 lines including tests and the dev page, which is above the ~400 guide.
   - It stays one slice because most of it is copy, tests and a fixture-only dev page.
   - If it grows past ~650 lines, the implementer moves the Cookie rules (PTS-13) part to SIM-238.2 and records it in impl-log.
8. Follow-ups (not in this ticket): the `SiLoteriSection.tsx` `aria-describedby` points at a hint that is not always rendered (l.142 vs l.146), and the stale comment in `buy-plan.ts` l.12 ("500 per member").

## Blocking questions
None.

## Split proposal
The ticket is above one implement/review cycle: about 20 source files over 8 surfaces. The PTS-05 history label and
the PTS-14 celebration line also need per-row data the server does not send yet.

- **SIM-238.1 (this plan, Size M, UI + read-side lib only).**
  - Covers the Buy sheet (labels, same-set refusal, Random per OQ-301, odds line, rule line, limit 80/500), the panel rule line, the result rows, the settled-ticket badges, the My Portal card (rule line, badges, prize split), the kiosk bubble, the NTF-01 notification text with its `toNotificationDto` whitelist, Cookie rules (PTS-13), and the `/dev/siloteri` and `/dev/kiosk` screenshots.
  - ACs: **1, 2, 3 (badge and notification), 4, 5 (kiosk static result).**
- **SIM-238.2 (Size S/M, ui + api).**
  - Cookie history prize label: "SiLoteri prize · draw #12 (jackpot 1,234 + 2 digits × 3 tickets 300)" / "SiLoteri prize · draw #12 (2 digits × 3 tickets)" (PTS-05 l.2948-2950).
  - PTS-14 celebration line: "SiLoteri draw #12: 2 digits × 3 tickets +300" / "jackpot +1,234, 2 digits × 3 tickets +300" (l.3228-3230, GAM-06 l.3670-3671).
  - Needs a per-row server field: `PointsHistoryItem.lottery` gains `jackpotShare` and `twoDigitCount`, rebuilt from `lottery_tickets` (`won_2`) and the draw's 2-digit prize. The work is in `src/server/points/history.ts` (l.41-45, bounded by the page of at most 50 rows, scoped by org and member under R6) plus the mappers in `src/lib/points/history.ts`, `src/ui/points/history-format.ts` (l.59-66), `src/lib/points/celebration.ts` (l.102-103), `src/ui/points/celebration-lines.ts` (l.41) and the copy in `points.ts` / `cookie-celebration.ts`.
  - Reuses `prizeParts`-style formatting from 238.1. No High path (no migration, no auth/http). The security auditor triggers on `src/server/`.
  - ACs: **3 (history line), 5 (celebration under reduced motion: static, no count-up)**, plus the ticket scope line "cookie history labels ... and celebration (PTS-14) lines show both prize parts".
