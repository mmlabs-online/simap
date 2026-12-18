# Consult — api-platform-engineer (SIM-253)

**SIM-253 consult: lottery buy route, read paths and picker**

**Findings**

Sorting happens in only two places, and everything downstream already keys on `digit_set`.

1. `src/server/lottery/buy.ts` lines 249-253 do the canonicalising.
   - `stored = anyOrder ? numbers.map(canonicalNumber) : numbers` is the sort-on-store.
   - `sorted = [...stored].sort((a,b)=>a-b)` then orders the rows by number. `ids` and `digitSets` are derived from `sorted`, so they stay aligned.
   - The insert (line 279) passes `sorted` as `number` and `digitSets` as `digit_set`.
   - The response (line 293) uses `formatNumber(sorted[i])`.
2. `src/lib/lottery/picker.ts` `addToSlip` (line 129) pushes `key` (the sorted digits) onto the slip instead of `n`.
   - The "same" refusal returns `as: key` at lines 126 and 128. That is the sorted form, not the form the member entered.
   - `keyOf` and `draftIssues` compare by sorted key, so they are fine.
   - The `same` copy in `src/ui/copy/lottery.ts` line 171 just spaces whatever `as` it gets.

Things that already work with entered-order numbers:
- `planPurchase` in `src/lib/lottery/buy-plan.ts` maps both `numbers` and `held` through `canonicalNumber`. Held rows are re-canonicalised, so unsorted stored numbers still give `number_taken`, including 581 then 158 and a duplicate pair inside one request. No change is needed.
- Settlement in `src/server/lottery/settle.ts` (lines 147-153 and 212-219) joins on `k.digit_set` for `any_order` draws. `d.number` there is the drawn number, not a ticket. No change.
- `matchedDigitMask` in `src/lib/lottery/match.ts` computes a multiset overlap per digit position, so it takes the ticket in any order. It also fixes the display: the mask marks digits of 581 against drawn 158 as all true, in the order shown. It is used only in `LotteryPanelParts.tsx` line 121. No change.
- The read paths only pad and format the stored `number`:
  - `src/server/lottery/state.ts` line 96 (`myTickets` per open draw) and lines 218-221 (`array_agg(k.number order by k.number)` for my results).
  - `src/server/points/history.ts` line 46 (`k.number as lottery_number`), formatted in `src/lib/points/history.ts` line 88.
  - `src/server/lottery/admin-settings.ts` only sums and counts.
  - `src/server/lottery/kiosk.ts` does not read tickets.
  So once the stored number is the entered one, "My tickets", results and history show it with no further changes.
- Every `order by number` (`state.ts` lines 97 and 218-221, `buy.ts` line 80) is now an ordering by entered number. That is deterministic and harmless. The `array_agg`s all share the same order, so `tickets`, `won`, `results` and `matched` stay aligned.
- Idempotent replay (`readReplay` in `buy.ts`) reads stored rows by `request_id`. It never compares request numbers with stored numbers, so it returns the entered numbers after the change. Replay output is ordered by `number`, the same as the first-response order. Nothing breaks.
- The client success view uses `r.value.tickets.map(t => t.number)` (`src/ui/gaming/lottery-buy-flow.ts` line 58) and never compares it with the request. The slip is cleared on success.
- The DB trigger (`db/migrations/20261217160000_lottery_any_order.sql` line 106) only checks that `digit_set` is non-null exactly when the rule is `any_order`.

DB constraint:
- `lottery_tickets_digit_set_check` (migration lines 121-125) requires `digit_set ~ '^[0-9]{3}$'`, ascending digits, and `digit_set = lpad(number::text,3,'0')`.
- Only that last clause needs replacing.
- The `lottery_tickets_org_draw_member_digit_set_key` unique key stays and is what enforces uniqueness. The old `_member_number_key` is still valid.
- `conflictKind` in `buy.ts` already maps both unique keys to `number_taken`.

**Recommendations**

1. In `buy.ts`, replace lines 249-253:
   - `stored = numbers`, with no canonicalisation.
   - `digitSets = anyOrder ? numbers.map(canonicalDigits) : null`.
   - Drop the `canonicalNumber` import.
   - Keep the rows sorted by number (or keep request order) only if `ids` and `digitSets` are derived from the same ordering. The simplest approach is to build `rows = numbers.map((n) => ({ n, set }))`, optionally sort by `n`, then map to ids and digit sets. This covers AC1 and AC2.
2. Migration:
   - Name: `db/migrations/<ts>_lottery_ticket_entered_order.sql`. Use a timestamp later than `20261217160000`.
   - Drop and re-add `lottery_tickets_digit_set_check` with the same format and ascending clauses.
   - Replace the last clause with an equality on the sorted digits of `number`: `d1 = (number/100)%10`, `d2 = (number/10)%10`, `d3 = number%10`. Build `least(d1,d2,d3)::text || (d1+d2+d3-least(...)-greatest(...))::text || greatest(...)::text`.
   - Keep the `digit_set is null or (...)` wrapper.
   - Use a plain `ALTER ... ADD CONSTRAINT`. If a lock-friendly version is wanted, add it `NOT VALID` and then `VALIDATE`. The migrator cannot run `CONCURRENTLY`.
   - Old rows are sorted, so they still validate. The previous image writes sorted numbers and still passes. This is expand-only and satisfies R2.
   - `number` is smallint. Cast to int before dividing.
3. `addToSlip`: push `n`, not `key`. For the held match, return `as: inHeld`, which is the held ticket as entered, and for a slip match return `as: slip.find(...)`. The copy then renders "Same as 5 8 1" with no change to `copy/lottery.ts`; only its comment (OQ-303) needs updating. Update the docstring ("stored sorted") and the `LotteryBuySheet.test.tsx` fixtures at lines 108 and 113, where `as: "158"` should name the entered form.
4. `buy-plan.ts` and `match.ts` need no change. Do not remove `canonicalNumber`, because `buy-plan.ts` still uses it.
5. Tests:
   - `buy.db.test.ts`: entered number stored, `digit_set` sorted, response in entered order, 581 then 158 refused, a duplicate pair in one request refused, replay returns the entered numbers.
   - `schema.db.test.ts`: number 581 with `digit_set` '158' accepted; '581' and '159' refused; old sorted rows accepted. The helper `insertTicket(..., digitSet)` in `src/test/db/lottery.ts` line 126 takes `digit_set` as an argument.
   - Picker unit test: entered order kept, `as` names the held or slip ticket as entered.
   - `settle.db.test.ts`: one case with unsorted stored numbers to prove `digit_set`-based settlement is unchanged.
6. Docs: spec §4 LotteryTicket, GAM-03, GAM-05 and OQ-303; add D228 to `work/decisions.md`. Update the stale comment in the migration `...lottery_any_order.sql` only via a new note, not by editing the applied file. Do not edit the applied migration.
7. UI PR needs screenshots under `work/tickets/SIM-253/screenshots/` using a dev demo page.

**Risks**
- Response ordering: when the rows are sorted by number, the order of the response differs from the request order (e.g. request 581, 123 returns 123, 581). It is still the entered digits, but a member may expect their request order. Decide whether to preserve the request order in the first response only. Replay would still be ordered by `number`, so the two could differ. Sorting by number everywhere keeps first response and replay consistent.
- Rolling deploy: a new image writing 581 while an old pod is still running is safe. The old pod re-canonicalises held rows in `planPurchase`, so it will not double-sell. Its `myTickets` display just shows 581. The ordering only matters if the constraint is not deployed before the new image. Order must be migration, then image (the expand step).
- The new check cannot use a subquery, as the ticket says. The least/middle/greatest arithmetic is easy to get wrong for numbers below 100 (leading zeros), so test with 005, 050, 500, 000 and 105.
- Unique `(org_id, draw_id, member_id, number)`: after the change a member could hold 158 as a stored row only if `digit_set` collides, which it cannot, so the digit-set key still protects. This is harmless as the ticket notes.
- No client code assumes sorted numbers: grep of `src/ui` shows no sort of ticket numbers. The only `sort` calls in `src/ui/gaming` are in tests that sort object keys.

**Open questions**
- Should the buy response keep the request order or the numeric order? I recommend numeric order, to match replay and "My tickets".
- Should the "My tickets" list keep `order by number` (entered numbers sorted ascending) or order by purchase time? That would be a visible behaviour change and is probably out of scope.
