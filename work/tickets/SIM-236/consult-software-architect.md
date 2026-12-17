# SIM-236 consult — software-architect (2026-12-17)

I read: the ticket; `src/server/lottery/settle.ts`, `state.ts`; `src/lib/lottery/{match,jackpot,types}.ts`; `src/lib/notifications/{build,types}.ts`; `src/lib/lottery/winner-moment.ts`; `src/lib/points/celebration.ts`; `src/server/points/history.ts`; `src/ui/gaming/lottery-api.ts`; the migration `db/migrations/20261217160000_lottery_any_order.sql`; spec GAM-02, GAM-05, GAM-06, GAM-07 and NTF-01 (spec-v1.md l.1614-1620, l.3475-3528, l.3581-3637); and the SIM-234 architect consult, security review and impl-log.

## Findings
1. **The `due` query in settle.ts (l.101-115) counts jackpot winners with `k.number = d.number`. On an `any_order` draw this is wrong.** SIM-235 stores `any_order` ticket numbers sorted (OQ-303), but the drawn number is a raw uniform pick (spec l.3474). Drawn 581 against ticket 158 would count 0 winners. The match must branch on `d.match_rule` before `settleChain` runs, because the chain needs the jackpot-winner count up front.
2. **The order of writes is forced by the guards.**
   - `two_digit_ticket_count` and `two_digit_total_paid` can only be written in the same UPDATE that moves the draw from open to settled. The guard allows them only on that move, and the backstop raises 23514 if they are null on an `any_order` draw.
   - So both the 2-digit count and the jackpot count must be known **before** the draw UPDATE.
   - Every `any_order` ticket needs a non-null `digits_matched` when it settles, including `lost` ones (`lottery_tickets_digits_matched_check`).
3. **The current prize insert cannot carry the 2-digit amount.** It is `$3::int * count(*)::int ... where k.number = $4` (l.147-157), and the notification amount is `h.won ? prizePerTicket : 0` (l.178).
4. **Overflow is not a real risk on the per-member row.**
   - The jackpot share is at most 99,999,999 and the 2-digit part at most 80 × 10,000, so one row fits `integer` (spec l.3494).
   - Only the draw-level `two_digit_total_paid` can pass 2^31, and its column is `bigint`.
   - pg returns `bigint` as a string.
5. **Most read paths already do the right thing.**
   - The winner-names query (state.ts l.153) and `winner-moment.ts` use `status = 'won'` and `prizePerTicket`, so 2-digit winners are already left out of names and map effects (OQ-300).
   - Under `any_order` a member holds at most one jackpot ticket, so the winner-moment amount `count × prizePerTicket` stays correct.
   - The kiosk bubble and `winningTicketCount` stay the jackpot count. The seed-after-win logic (l.224, `winning_ticket_count > 0`) is unchanged.
6. **`myResults` (state.ts l.194-196) understates prizes on `any_order` draws.** It computes `count(won) × prize_per_ticket`, so 2-digit prizes are missing, and its `won` boolean marks `won_2` tickets as not won.
7. **Adding fields will not break the UI validator.** `src/ui/gaming/lottery-api.ts` only checks for required fields and ignores extra ones, and `myResults` items are not checked. New DTO fields are therefore backward-compatible with the current UI.
8. **The notification payload has room for the new fields.** The `notifications_payload_check` only requires an object of at most 1 KB, and `NotificationPayload` already has an optional `count`. The current copy renders "You won {amount}", which stays true if `amount` = the member's ledger row amount.

## Recommendations
- **R-a. Matching stays in lib, settlement stays set-based (spec l.3479 "pure lib function shared by settlement and UI").**
  - Add `classifyAgainst(drawn: number): { sets: string[]; matches: number[] }` in `src/lib/lottery/match.ts`. It returns all 220 canonical digit sets with `matchCount` against the drawn number, plus `jackpotSet = canonicalDigits(drawn)`.
  - SQL then joins `unnest($sets::text[], $matches::int[]) as m(set, n) on m.set = k.digit_set`. There are no per-ticket round trips and no second copy of the multiset logic in SQL.
  - If a set is missing from the table, `digits_matched` stays null, the CHECK fires and the whole transaction rolls back (fail closed).
- **R-b. Per-draw counts before `settleChain`.**
  - Keep the `due` query for revenue only. Then, for each due row, run one count query:
    - `exact`: `count(*) filter (where number = $n)`, 2-digit count 0.
    - `any_order`: `count(*) filter (where digit_set = $jackpotSet)`, and the 2-digit count `filter (where digit_set = any($twoSets))` **only when the draw's `two_digit_prize > 0`**, else 0.
  - At most two draws can be open (closing plus selling), so the loop is tiny.
  - Add `match_rule` and `two_digit_prize` to the `due` select. Never add `salt`, and never use `select *`.
- **R-c. Draw UPDATE.** Also write `two_digit_ticket_count = $c` and `two_digit_total_paid = $c::bigint * $prize`.
  - Pass the total as a decimal string or compute it in SQL. Never compute it as a JS number.
  - Write 0/0 on `exact` draws (SIM-234 follow-up).
  - With prize 0 the count is 0, so it reconciles with the `won_2` rows, of which there are none.
- **R-d. Ticket UPDATE, then ledger, then notifications.** Run all three after the guarded draw UPDATE that returns the row.
  1. Tickets on `any_order` draws: `status = case n when 3 then 'won' when 2 then (case when prize > 0 then 'won_2' else 'lost' end) else 'lost' end`, `digits_matched = n`. On `exact` draws, keep today's statement unchanged.
  2. Ledger: one statement reading the **settled statuses**:
     ```sql
     insert into points_ledger (...)
     select org_id, member_id,
       (count(*) filter (where status='won')::bigint * $share
        + count(*) filter (where status='won_2')::bigint * $prize)::int, 'lottery_prize', draw_id::text, null, 'system'
     from lottery_tickets where org_id=$1 and draw_id=$2 and status in ('won','won_2')
     group by org_id, member_id, draw_id
     having (...bigint sum...) > 0
     on conflict do nothing
     returning member_id, amount
     ```
     The bigint sum is then `::int`: an out-of-range value raises 22003 and rolls back. It never wraps or gets silently clamped. The `having > 0` clause covers the `amount <> 0` check and a share of 0.
  3. Notifications: the holders query returns `member_id`, the jackpot count and the 2-digit count. The amount comes from the `returning` map (default 0), so the "payload amount = the member's row amount" rule holds by construction.
- **R-e. Notification payload.**
  - Extend `lotteryResult` to `{ drawNo, number, amount, jackpot?, twoDigitCount? }`. Name the 2-digit count field explicitly, or reuse `count` and document it.
  - Keys appear only when > 0, so `exact` payloads stay byte-identical to today and the existing settle test at l.390 passes unchanged.
  - Update the doc comments in `types.ts`.
- **R-f. Opening.**
  - Read `two_digit_prize` in the settings `for update` select (fallback 100, the column default).
  - Insert with `match_rule = 'any_order'` and `two_digit_prize = settings.two_digit_prize`.
  - Validate before the INSERT (security follow-up 1): `Number.isInteger(prize) && 0 <= prize <= 10000`, and that the match rule is the constant. Throw a fixed-message Error with no values, so a refused open can never reach a pg CHECK whose DETAIL would contain `number`/`salt`.
  - Test it with a stubbed bad settings value: the open is refused, the error has no `detail`, and no draw row exists.
  - The snapshot AC is met because the guard freezes `two_digit_prize` and the settle path reads it from the draw row, not from settings.
- **R-g. DTOs in state.ts.**
  - Results: add `matchRule`, `twoDigitPrize`, and `twoDigitTicketCount` (`coalesce(...,0)`). Read the count and prize, not the bigint total. If the total is ever exposed, use `::text` and `Number.isSafeInteger`.
  - Open draws: add `matchRule` (already selected) and `twoDigitPrize`.
  - `myResults`: compute `prize = (won::bigint × prize_per_ticket + won_2::bigint × two_digit_prize)::int`, and give each ticket `{ number, won, result: 'won'|'won_2'|'lost', digitsMatched: number|null }`. Keep `won` (= status 'won') for the current UI.
  - Winner names stay `status = 'won'` (AC6).
- **R-h. Tests (settle.db.test.ts).**
  - The two AC examples: 1 5 8 and 1 1 5.
  - One member holding one jackpot ticket and three `won_2` tickets gets one row = share + 3 × prize; a second `settleDue` writes nothing.
  - Only 2-digit winners: the jackpot carries whole, `winning_ticket_count` is 0 and the next draw gets no seed.
  - Prize 0: 2-match tickets are `lost` with `digits_matched` 2, count and total are 0/0, and no 2-digit amount is paid.
  - Overlap: an `exact` closing draw and an `any_order` selling draw due in one pass. The exact draw settles under the exact rule with 0/0, and its carry flows into the `any_order` draw.
  - A settings change while a draw is open leaves the draw's prize unchanged.
  - Reconciliation (security follow-up 2): `two_digit_ticket_count` = count of `won_2`, `two_digit_total_paid` = count × prize, and the sum of `lottery_prize` rows for the draw = `prize_per_ticket × winning_ticket_count + two_digit_total_paid`.
  - State: no `won_2` member in `winners`, and the `myResults` prize includes the 2-digit part.
  - Unit: the match table including repeats, and the exhaustive 1000×1000 odds (0.514% / 12.447%).

## Risks
- **UI gap before SIM-238 (main risk).** Once this merges and deploys, the next draw opens `any_order` while the panel, Buy sheet copy and result marks still describe and show the exact rule.
  - A 2-digit winner gets "You won 300 cookies!" while their ticket list shows no win (`won` = false), and the kiosk shows no "any order" line.
  - Mitigation options:
    - (a) Merge SIM-236 and SIM-238 back-to-back in one deploy window, or as one release. Recommended: Ming holds the SIM-236 PR until SIM-238's PR is ready.
    - (b) Open under an engine constant that SIM-238 flips. This contradicts AC4 and adds a code path, so not recommended.
  - The exposure is bounded by one draw interval (default 4 h) before the first `any_order` result. Purchases made in that window are still settled correctly; only the explanation is missing.
- **Rollback stall (SIM-234 C).** After the first `any_order` draw opens, rolling back to an image without SIM-236 stalls that org's lottery (fail closed, nothing paid wrongly). The Ming step in `work/ming-todo.md` is still owed (SIM-234 impl-log follow-up) and should land with this ticket.
- **Release order.** SIM-235 (the buy path) is already merged, so the "no `any_order` open without the buy path" constraint is satisfied.
- **Minting.** About 12.4 cookies are minted per 10-cookie ticket at prize 100. Ming accepted this (OQ-296); noted only.
- **Log exposure.** A CHECK failure on a `lottery_tickets` UPDATE (for example a classification bug) puts the ticket row in the Postgres server log's DETAIL. This only happens after draw time, so the drawn number is public, but ticket numbers are member-private. The R-a table plus tests make this unreachable; the app still logs only the SQLSTATE.
- **Silent idempotency.** `on conflict do nothing` would hide a double payout attempt. The real guard is the draw UPDATE with `status = 'open' returning`; keep it as the first write.

## Open questions
1. **Payload key names for NTF-01:** `jackpot` and `twoDigitCount`, or reuse the existing `count`? SIM-238's copy depends on this, so fix it in the plan.
2. **PTS-14 celebration and history:** "SiLoteri draw #12: 2 digits × 3 tickets +300" needs the `won_2` count per prize row. `history.ts` joins the draw by ref but not the tickets. Is that SIM-236 (DTO) or SIM-238 (UI)? The ticket's scope lists only the state/results DTOs, so I suggest SIM-238 or a follow-up (R4).
3. **Deploy timing:** does a merge to `main` auto-deploy? If it does, Ming must sequence the SIM-236 and SIM-238 merges (Risk 1). If not, one deploy can carry both.
4. **Jackpot winner with 2-digit tickets:** should the winner-moment bubble (named jackpot winner) show only the jackpot share? The spec implies the share only, since 2-digit prizes have no map effect. Confirm, so SIM-238 does not add the 2-digit part to the bubble.
