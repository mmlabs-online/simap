# SIM-236 consult — api-platform-engineer (2026-12-17)

SIM-236 consult (API/DTO focus). I did not read the route handlers or the existing tests. I read the DTO files, state.ts, settle.ts, match.ts, the notification build/types/copy, the lottery-api.ts guards, the migration and the spec.

## Findings

1. **Settle and state are still on the exact rule.** `settle.ts` matches `k.number = d.number` and sets `won` or `lost`. It inserts new draws without `match_rule` or `two_digit_prize` (both default to `exact` and 0). `state.ts` treats only `status='won'` as winning and computes `prize = count(won) * prize_per_ticket`. SIM-234 and SIM-235 only added the schema and the buy side: `ticketCapFor`, `MatchRule` and `match.ts` (`matchCount`, `canonicalDigits`).

2. **Stored ticket numbers on `any_order` draws.** The migration constraint `digit_set = lpad(number::text, 3, '0')` means `lottery_tickets.number` is already the sorted digits (581 is stored as 158). `state.ts` shows `pad(number)`, so `myTickets` would show "158" for a bought 581. The `any_order` ticket list can't recover the buyer's original order. This is acceptable under "one ticket per digit set". SIM-238 should say "digits in any order".

3. **Database guards that shape the settlement write.**
   - An `any_order` draw cannot move open to settled unless `two_digit_ticket_count` and `two_digit_total_paid` are set in the same update.
   - `two_digit_total_paid = count::bigint * two_digit_prize`.
   - `digits_matched` must be set together with the ticket status: 3 with `won`, 2 with `won_2`, 0 to 2 with `lost`.
   - `exact` tickets keep `digits_matched` null.

4. **Current DTO shapes.**
   - `UnsettledDrawDto` has no match rule or 2-digit prize.
   - `ResultDto` has `winningTicketCount`, `prizePerTicket`, `remainder` and `winners`.
   - `MyResultDto.myTickets` is `{number, won}[]` with a single `prize`.
   - `lottery-api.ts` guards: `isDraw` and `isResult` only check the existing fields and allow extra keys. `readState` casts the body without stripping, so additive fields pass through and a missing new field does not fail. The UI would not break if the new fields were absent. Do not make the guards require them yet.

5. **Notification payload.** `lotteryResult(member, drawId, {drawNo, number, amount})` sets `amount` only when it is above 0. `NotificationPayload` is a flat typed object and the DB check is `jsonb_typeof = object` and at most 1024 bytes. `notifications.ts` copy: `amount` truthy gives "You won X!", otherwise "No win this time." Settlement currently sends `amount = won ? prizePerTicket : 0`. `holders` uses `bool_or(number = drawn)`.

6. **bigint.** `two_digit_total_paid` is a pg bigint, so `pg` returns it as a string. Nothing in `src/server/db` registers a type parser. int4 columns (`two_digit_ticket_count`, `two_digit_prize`) return numbers. `two_digit_ticket_count` is null on settled `exact` draws and on open draws.

## Recommendations

**A. DTO changes.** All of them are additive, so the current UI keeps working until SIM-238.
- `UnsettledDrawDto`: add `matchRule: MatchRule` and `twoDigitPrize: number` (0 for `exact`). Change `toUnsettledDraw` to build from the explicit key list, including the new keys.
- `ResultDto`: add `matchRule`, `twoDigitPrize` and `twoDigitTicketCount` (a count only, never names; OQ-300). `toResult` reads null as 0. Select with `coalesce(d.two_digit_ticket_count, 0)`, and keep `winners` limited to `status = 'won'`. `won_2` holders must never reach the winners query.
- `MyResultDto.myTickets` becomes `{number, won, result, digitsMatched}` and gains `jackpotShare` and `twoDigitPrize` or `twoDigitCount`. Keep `won` and `prize` for the old UI.
  - `won` must stay true only for a jackpot ticket, so old UI renders "won" only for jackpot tickets.
  - `result` is `"won" | "won_2" | "lost"`.
  - `digitsMatched` is `number | null`, null for `exact` tickets.
  - `prize` is the member's total: jackpot share plus 2-digit prize times their `won_2` count.
  - Add `jackpotShare` and `twoDigitCount`, so the history line can read "jackpot X + 2 digits N tickets".
  - In state.ts, compute `prize` as `count(won) * prize_per_ticket + count(won_2) * d.two_digit_prize`. Use bigint in SQL, then cap it with `least(..., 2147483647)::int`. That equals the ledger row only because the settlement gives a `won_2` prize of 0 when the prize is 0 and the tickets are `lost`.
  - Prefer reading `prize` from the ledger row (ref = draw id, source = lottery_prize) rather than recomputing, so it matches the history exactly.
- `LotteryStateDto.maxTicketsPerMember` is the hard-coded 500 constant. It is wrong for `any_order` (80). Per-draw `myRemaining` is already correct through `cap`. Expose `matchRule` on the draw, and keep `maxTicketsPerMember` as the 500 default until SIM-238 reads the per-draw cap. Flag this in the follow-ups.
- `lottery-api.ts`: add optional readers (`d.matchRule === undefined || isMatchRule(...)`). Normalize missing values to `exact` and 0 in `readState`, as the existing kiosk footprint fallback does. This also protects a new UI served by an older server during a deploy. Do not require the fields.
- A synthetic `matchRule` default is also needed in `lottery-fixtures.ts` and the tests that build these DTOs.

**B. Notification payload (GAM-06).**
- Extend `lotteryResult` to accept `{drawNo, number, amount, twoDigitTickets?, twoDigitAmount?}`.
  - `amount` stays the member's whole prize-row amount (jackpot share plus 2-digit). The bell and the celebration then agree with the ledger, and old copy still reads "You won X".
  - Add `twoDigitCount?: number` and `twoDigitAmount?: number` to `NotificationPayload`. Write them only when above 0, so the payload for exact draws and plain jackpot wins is unchanged and stays small.
  - Jackpot share = `amount - twoDigitAmount`. Spec text: the payload holds the jackpot share, the 2-digit count and the amount. If you prefer explicit keys, use `jackpot` instead of deriving it. Pick one and write it in the type comment. I recommend `amount` (total) plus `twoDigitCount` plus `twoDigitAmount`.
- The settlement query for `holders` becomes one grouped query of `member_id, count(*) filter (where matches=3) as jackpot_tickets, count(*) filter (where matches=2 and prize>0) as two_digit_tickets` (or the equivalent from the updated ticket rows). Reuse the same per-member numbers for the ledger row, so the notification and the row cannot diverge.
- Copy in `notifications.ts` belongs to SIM-238, but an old UI given a 2-digit-only member still reads "You won 300!" because `amount` is above 0. That is correct and harmless.

**C. Settlement (so the DTO inputs are right).**
- Branch on `match_rule` per draw (overlap at deploy). Select `d.match_rule` and `d.two_digit_prize` in the `due` query. Compute `winners` as `exact`: `number = d.number`; `any_order`: 3 multiset matches.
- Prefer matching in SQL on the sorted `digit_set` against the drawn digits' multiset, or compute in TS from the due rows' tickets with `matchCount`, which also covers the unit test. The unit-tested `matchCount` in `match.ts` should be the single source. Update the tickets by id lists or a `values` join, and write `digits_matched` with the status (guard).
- The 2-digit ticket count is the number of `matchCount == 2` tickets when the prize is above 0, otherwise 0, so the check `total_paid = count * prize` holds. Write both columns in the same update that sets `settled`. `two_digit_total_paid` is `count * prize`, passed as a string parameter or computed in SQL as `$n::int * $m::bigint`.
- Ledger: one insert grouped by member with `(jackpot share * count(3) + prize * count(2))`, using `on conflict do nothing`, and only when the sum is above 0. Cast the sum to bigint and assert at most 2,147,483,647. The spec bound is 104,999,999.
- Opening: copy `ls.two_digit_prize` and set `match_rule = 'any_order'` in the insert. Add `two_digit_prize` to the `settings` query and its `SettingsRow` fallback. The no-settings-row default is 100, matching the migration default; align that fallback.
- `lastWon` (the opening-carry input) must be based on jackpot winners only: `r.winners > 0` where `winners` counts 3-match tickets. Do not feed 2-digit winners into `settleChain`.
- State query: `winners` uses `status='won'`. `winningTicketCount` stays the jackpot ticket count.

**D. Reading old draws and bigint.**
- Settled `exact` draws have null `two_digit_ticket_count`. Read with `coalesce(d.two_digit_ticket_count, 0)` in SQL, plus a defensive `?? 0` in `toResult`.
- Do not expose `two_digit_total_paid` in a DTO (it is derivable). If a read is needed, use `::text` and `BigInt`, or a `Number` after checking `Number.isSafeInteger`. Never select it raw into an `int` typed field.
- Any sum that could exceed int4 (500 tickets × 10,000 = 5,000,000 is fine, but jackpot plus that is near 105M, still inside) should be done in `bigint` and cast with an explicit upper bound. Add the clamp or assertion in one place.

## Risks

- A `myResults` row read by the old UI would show `lost` for a 2-digit-only member if the UI keys on `won`. That is acceptable as a stopgap (the notification and the ledger line show the prize), but this is another reason to ship SIM-238 right after. The old `SiLoteriCard` does use `prize > 0` for "won", so keeping `prize` as the total gives the right hint there.
- `lottery-api.ts` strict guards: do not add required fields. Server-first deploys are safe. UI-first deploys are safe only with the normalization default.
- The ledger and the notification must be computed from the same per-member numbers.
- Public winner list: query must use `status = 'won'` only (OQ-300). Add a DB test that a `won_2` holder's name is never in `winners`, and that `twoDigitTicketCount` is a count only.
- The exact-draw settle path and the any-order path must not diverge in how they set `lastWon` and the carry.
- 1024-byte notification payload and the check on payload shape are not at risk with the extra keys.
- `maxTicketsPerMember` stays 500 for any_order draws until the UI reads the per-draw cap, so the UI may offer more than 80 tickets (the server refuses). Low risk, but note it for SIM-238.

## Open questions

1. Payload keys: confirm `amount` (total) plus `twoDigitCount` plus `twoDigitAmount`, versus an explicit `jackpot` share key. I recommend the former.
2. Should `MyResultDto.prize` stay the total while `jackpotShare` and `twoDigitPrize` are added? I recommend yes, for old-UI compatibility.
3. Should the state expose `twoDigitPrize` on each draw (needed for the spec's rule line "Match 2: +N cookies")? Yes, on unsettled and settled draws. The settings DTO (`settings.twoDigitPrize`) is SIM-237 and should not be added here.
4. Should the `LotteryStateDto.maxTicketsPerMember` constant become per-draw now, or be left for SIM-238? I recommend leaving it and listing it as a follow-up under R4.

Relevant files:
- /home/user/simap/src/lib/lottery/dto.ts
- /home/user/simap/src/lib/lottery/types.ts
- /home/user/simap/src/lib/lottery/match.ts
- /home/user/simap/src/server/lottery/state.ts
- /home/user/simap/src/server/lottery/settle.ts
- /home/user/simap/src/lib/notifications/build.ts
- /home/user/simap/src/lib/notifications/types.ts
- /home/user/simap/src/ui/copy/notifications.ts
- /home/user/simap/src/ui/gaming/lottery-api.ts
- /home/user/simap/src/ui/gaming/lottery-fixtures.ts
- /home/user/simap/db/migrations/20261217160000_lottery_any_order.sql
