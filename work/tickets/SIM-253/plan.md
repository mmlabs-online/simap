Status: READY

# Plan — SIM-253: Keep SiLoteri ticket digits in the order the member picked

## Scope summary
Ming, 2026-12-18 (ticket.md, Notes): "không đảo vị trí các số khi user đã chọn mua"; "Tạo ticket và chạy".

This ticket overrides OQ-303 with the alternative OQ-303 already lists (`docs/spec-v1.md:5124-5127`):
> **OQ-303 Stored and shown order.** **Accepted 2026-12-17** … Default: on `any_order` draws a ticket is stored
> canonically sorted ascending and shown that way (581 bought shows as 1 5 8 everywhere) … Alternative: keep and show
> the digits as entered, with the sorted digit set only for uniqueness.

Spec lines that change (they currently say "sorted"):
- §4 LotteryTicket (`docs/spec-v1.md:180`): "number (0–999, shown as three digits; on `any_order` draws stored and
  shown sorted ascending, 581 → 158, OQ-303), digit set (D219: the three digits sorted, e.g. 581 → "158" …)".
- GAM-03 *What* (`:3599-3602`): "holding 581, buying 158 … is 422 `number_taken` with the held ticket ("You already
  hold 1 5 8 in this draw") … The ticket is stored and shown sorted (581 → 1 5 8, OQ-303)."
- GAM-03 *Tests* (`:3624`): "tickets stored sorted."
- GAM-05 *Buy sheet* (`:3671-3673`): "on an `any_order` draw the same digits in another order count as the same ticket,
  "Same as 1 5 8", and an added ticket shows sorted, OQ-303".

Unchanged and still in force: D219 decision 17 (581 and 158 are the same ticket on an `any_order` draw; matching by
digit set), the per-member caps (80 / 500, OQ-302 / OQ-257), and `exact` draws. Out of scope (ticket): rewriting
tickets already stored sorted; any change to matching, prizes, caps or `exact` draws.

New decision to record: **D228** (2026-12-18). On `any_order` draws a ticket's `number` is stored and shown as the
member entered it. `digit_set` (the sorted digits) stays the uniqueness and settlement key. This supersedes the OQ-303
default. D219 is unchanged.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Buying 581 on an `any_order` draw stores `number = 581`, `digit_set = '158'`, and the buy response, "My tickets" and the results show 5 8 1 | `buy.db.test.ts › any_order purchase › stored as entered with sorted digit_set: 581 -> 581 / '158'; 105 -> 105 / '015'; 51 -> 51 / '015' refused as same` (response `tickets[].number` = `["105","581"]`; rows `{105,'015'},{581,'158'}`). `buy.db.test.ts › replay returns the entered numbers`. `state.db.test.ts › any_order ticket stored as 581 reads "581" in myTickets and in my results`. The UI only formats the stored number (`formatNumber`), so "My tickets" and the results follow. |
| 2 | Holding 581, buying 158 (or listing 581 and 158 in one request) is still 422 `number_taken`; settlement of `any_order` draws is unchanged | Existing `buy.db.test.ts` cases at lines 636-651 and 695-702 stay green (now with 581 stored unsorted). New `settle.db.test.ts › any-order settlement › ticket stored as entered (581, '158') wins 3 against drawn 158; 105 ('015') matches 2 against 158` passes. Existing `buy-plan.test.ts:47-58` stay green. |
| 3 | The DB refuses an `any_order` ticket whose `digit_set` is not the sorted digits of its `number`; existing sorted rows stay valid | `schema.db.test.ts › tickets on any_order: digit_set must be the sorted digits of number` (accepts `[581,'158']`, `[185,'158']`, `[158,'158']`, `[15,'015']`, `[105,'015']`, `[0,'000']`, `[500,'005']`, `[50,'005']`, `[5,'005']`, `[990,'099']`; refuses `[581,'581']`, `[581,'159']`, `[158,'185']`, `[15,'15']`, `[15,'abc']`, `[500,'500']` with 23514 `lottery_tickets_digit_set_check`). Same-member duplicate test adds 581 then 158 → 23505 `lottery_tickets_org_draw_member_digit_set_key`. `pnpm schema:check` stage 47 new checks pass. `pnpm migrate:smoke` passes. |
| 4 | On the Buy sheet an added any-order ticket stays in the picked order on the slip; adding 158 when 581 is held or on the slip is refused with a message naming 5 8 1 | `picker.test.ts › addToSlip any_order: keeps the picked order; 158 over held 581 / slip 581 refused as same 581; exact unchanged`. `LotteryBuySheet.test.tsx › same-set refusal shows 'Same as 5 8 1'`. Screenshot of `/dev/siloteri?view=sheet&rule=any_order&issue=same` (slip shows 5 8 1, the refusal "Same as 5 8 1.") under `work/tickets/SIM-253/screenshots/`. |
| 5 | Spec §4, GAM-03, GAM-05 and OQ-303 updated; D228 recorded | Diff review of `docs/spec-v1.md` (lines 180, 3599-3602, 3624, 3671-3673, 5124-5127, a new change-log row at the top of §12) and `work/decisions.md` (new D228 row after D227). |

All checks green: `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm test:db`,
`pnpm migrate:smoke`, `pnpm schema:check`.

## Ming verification after merge
- After deploy, buy a ticket such as 581 on the live `any_order` draw. The slip, "My tickets" and the result after the
  draw should show 5 8 1. Tickets bought before the deploy keep showing sorted, which is expected.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261218090000_lottery_ticket_entered_order.sql` | New. Drop and re-add `lottery_tickets_digit_set_check` under the same name. The last clause becomes "digit_set = sorted digits of number". Uses `set local lock_timeout = '5s'` | AC3; R2 expand | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Append an entry for the new migration (what changes, previous image, rollback note) after the SIM-250 entry (line 519) | Repo convention for every migration | No (README, not `.sql`) |
| `src/server/lottery/buy.ts` | Lines 249-253 and 279/293: store the numbers as entered, with `digit_set` = `canonicalDigits(n)`; rows sorted by entered number; drop the `canonicalNumber` import (line 6); update the comment | AC1, AC2 | No |
| `src/lib/lottery/picker.ts` | `addToSlip` (lines 110-130): push `n`, not `key`; the `same` refusal returns `as` = the held ticket (`inHeld`) or the slip ticket as entered; docstring drops "stored sorted" | AC4 | No |
| `src/ui/copy/lottery.ts` | Line 170 comment only: "names the matching ticket as entered (D228)" | Keep the comment true | No |
| `src/app/dev/siloteri/SiLoteriDemo.tsx` | `buyState` lines 93-95: when `same`, use slip `["581"]`, pick `[1,5,8]`, `addIssue.as = "581"` | Screenshot for the UI PR | No |
| `src/server/lottery/buy.db.test.ts` | Update test at 653-663 and add replay and leading-zero cases (see Tests) | AC1, AC2 | No |
| `src/server/lottery/schema.db.test.ts` | Rewrite test at 1235-1252, extend 1254-1271 | AC3 | No |
| `src/server/lottery/settle.db.test.ts` | Add one test in the any-order block (after line 651); fix the comment at line 615 | AC2 | No |
| `src/server/lottery/state.db.test.ts` | Add one test (near lines 243-295) | AC1 | No |
| `src/lib/lottery/picker.test.ts` | Rewrite the test at 117-133 | AC4 | No |
| `src/ui/gaming/LotteryBuySheet.test.tsx` | Lines 105-116: fixtures `as: "581"`, expectations "Same as 5 8 1" | AC4 | No |
| `scripts/schema-check.mjs` | Stage 47 (after line 7429): two checks (581/'158' accepted; 581/'581' → 23514 `lottery_tickets_digit_set_check`) | AC3; schema check stays in step with the schema | No |
| `docs/spec-v1.md` | Lines 180, 3599-3602, 3624, 3671-3673, 5124-5127; new change-log row at line 5229 | AC5 | No |
| `work/decisions.md` | Append the D228 row after line 234 | AC5 | No |
| `work/tickets/SIM-253/screenshots/*.png` | Buy-sheet screenshot | UI PR rule (CLAUDE.md) | No |

Not changed (checked): `src/lib/lottery/buy-plan.ts` (it re-canonicalises `numbers` and `held` with `canonicalNumber`,
line 23), `src/lib/lottery/match.ts` (`matchedDigitMask` overlaps multisets per position, so it works for any order),
`src/server/lottery/settle.ts` (joins on `k.digit_set`, lines 147-153 and 212-219), `src/server/lottery/state.ts` and
`src/server/points/history.ts` (they only format the stored `number`), `src/ui/gaming/useLotteryBuy.ts` (stores
`r.slip` as returned), and `db/migrations/20261217160000_lottery_any_order.sql` (applied, never edited).

## Data model / migration
`db/migrations/20261218090000_lottery_ticket_entered_order.sql`. The timestamp comes after the latest
`20261217200100`. Forward-only and expand-only. One transaction (the runner wraps it).

```sql
set local lock_timeout = '5s';
alter table lottery_tickets drop constraint lottery_tickets_digit_set_check;
alter table lottery_tickets add constraint lottery_tickets_digit_set_check check (digit_set is null or (
  digit_set ~ '^[0-9]{3}$'
  and substr(digit_set, 1, 1) collate "C" <= substr(digit_set, 2, 1) collate "C"
  and substr(digit_set, 2, 1) collate "C" <= substr(digit_set, 3, 1) collate "C"
  and digit_set =
        least(number / 100, number / 10 % 10, number % 10)::text
     || (number / 100 + number / 10 % 10 + number % 10
         - least(number / 100, number / 10 % 10, number % 10)
         - greatest(number / 100, number / 10 % 10, number % 10))::text
     || greatest(number / 100, number / 10 % 10, number % 10)::text));
```
- `number` is a smallint in 0..999 (`lottery_tickets_number_check`), so `/` and `%` are integer operations and every
  digit is 0..9. The implementer may write `number::int` in place of `number` if it reads better. The result is the
  same.
- The shape and ascending clauses stay as cheap guards that keep `digit_set` canonical.
- Header comment must say:
  - The migration supersedes the "number stored sorted" rule (OQ-303 → D228, SIM-253).
  - No backfill is needed. For a sorted `number`, the sorted digits equal `lpad(number)`, so every existing row
    validates.
  - Previous image (R2): it writes sorted numbers with a matching set, which passes both the old and the new check.
    Its dedupe re-canonicalises held rows (`planPurchase`), and the digit-set unique key backs it up.
  - Any later redefinition must keep the sorted-digits relation.
  - Rollback note: forward-only. Rolling the app back needs nothing; the older image only shows new tickets in the
    entered order. To undo, write a new migration that restores `digit_set = lpad(number::text, 3, '0')`. That needs
    unsorted rows rewritten first, which is out of scope here.
- Lock: dropping the constraint takes ACCESS EXCLUSIVE on `lottery_tickets` until commit. The re-add scans the small
  table, and `lock_timeout` bounds the wait. Plain `ADD CONSTRAINT`, not `NOT VALID` + `VALIDATE` (database-optimizer:
  it gains nothing in the same transaction as the drop).
- Unique keys are unchanged. `lottery_tickets_org_draw_member_digit_set_key` enforces 581 = 158.
  `..._member_number_key` stays and is harmless.
- Triggers are unchanged. `lottery_tickets_before_insert` only tests whether `digit_set` is null. The ticket guard
  forbids changing `number` / `digit_set`.

Deploy order: the migration runs before the new image (the standard one-shot migrate container). A new image whose
writes hit the old check would get 23514 on every unsorted buy.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/lottery/tickets` (existing GAM-03 buy route, unchanged shape) | unchanged | `tickets[].number` is now the number as entered (three digits, leading zeros kept). Tickets stay ordered ascending by number, the same order as the replay | unchanged (422 `number_taken` for a held set in any order) | unchanged |

No new endpoint or field. `GET` lottery state and points history return the stored `number`, which is now the entered
one for new `any_order` tickets.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/lottery/schema.db.test.ts` › replace the 1235 test with "tickets on any_order: digit_set must be the sorted digits of number; wrong set or shape -> lottery_tickets_digit_set_check". It accepts the AC3 list, including leading zeros 000/005/050/500/015/105 and repeats 990. Put each accepted row in its own draw or under its own member so the digit-set key does not interfere. It refuses `[581,'581']`, `[581,'159']`, `[158,'185']`, `[500,'500']`, `[15,'15']`, `[15,'abc']` | AC3; consultants' leading-zero risk |
| `src/server/lottery/schema.db.test.ts` › extend the 1254 test: after 158, the same member inserting `{number: 581, digitSet: '158'}` → 23505 `lottery_tickets_org_draw_member_digit_set_key` (exact constraint) | AC2 / AC3 |
| `src/server/lottery/buy.db.test.ts` › replace the 653 test with "stored as entered with sorted digit_set: 581 -> 581 / '158'; 105 -> 105 / '015'". The response numbers are `["105","581"]` and the rows are `[{105,'015'},{581,'158'}]` | AC1 |
| `src/server/lottery/buy.db.test.ts` › "051 after 105 is number_taken (leading zeros, same set '015')" | AC2 |
| `src/server/lottery/buy.db.test.ts` › "replay of an any_order buy returns the entered numbers". Re-send the same `requestId` with 581 → `replay: true`, `tickets[0].number === "581"`, charged once | AC1 |
| `src/server/lottery/buy.db.test.ts` › existing 636, 646 and 695 tests stay unchanged and must pass (581 now stored unsorted; the parallel case is now decided by the digit-set key) | AC2 |
| `src/server/lottery/settle.db.test.ts` › "ticket stored as entered (581 / '158') wins 3 against drawn 158; 105 / '015' is won_2". Use `buyTicket(pool, orgId, m, d.id, 581, 10, "158")` | AC2 |
| `src/server/lottery/state.db.test.ts` › "any_order ticket stored as 581 reads "581" in myTickets and in my results" | AC1 |
| `scripts/schema-check.mjs` stage 47 › "47 any_order ticket keeps the entered number (581, '158') accepted" and "47 digit_set must be the sorted digits of number (581, '581') -> 23514 lottery_tickets_digit_set_check" | AC3 |
| `src/lib/lottery/picker.test.ts` › rewrite 117-133 as "addToSlip any_order: keeps the picked order; 158 over held 581 / slip 581 refused as same 581; exact unchanged". Expected: `addToSlip(["001"], "581", [], "any_order")` → slip `["001","581"]`; `addToSlip([], "158", ["581"], "any_order")` → `{same, as: "581", held: true}`; `addToSlip(["581"], "158", [], "any_order")` → `{same, as: "581", held: false}`; same-string duplicate stays `duplicate`; exact keeps both | AC4 |
| `src/ui/gaming/LotteryBuySheet.test.tsx` › 105 test with `as: "581"` → "Same as 5 8 1." / "Same as 5 8 1, which you already hold." | AC4 |

## Approach
1. **Decision and spec** (AC5).
   - Append D228 to `work/decisions.md`: date 2026-12-18; the decision as in *Scope summary*, stating it supersedes
     the OQ-303 default and leaves D219 unchanged; why: Ming's quote.
   - In `docs/spec-v1.md`:
     - §4 line 180: "number (0–999, shown as three digits; stored and shown as entered, also on `any_order` draws,
       D228)". Keep the digit-set wording.
     - GAM-03 3601: change the example to "You already hold 5 8 1 in this draw".
     - GAM-03 3602: "The ticket is stored and shown as entered (581 stays 5 8 1); the digit set is only the
       uniqueness and matching key (D228, OQ-303)."
     - GAM-03 3624: "tickets stored as entered with the sorted digit set".
     - GAM-05 3672: ""Same as 5 8 1" names the matching ticket as entered, and an added ticket keeps the picked order
       (D228)".
     - OQ-303: add "**Superseded 2026-12-18 (D228, Ming: "không đảo vị trí các số khi user đã chọn mua"): the
       alternative is taken.**" Keep the original text.
     - New change-log row at the top of §12 (line 5229), dated 2026-12-18, naming SIM-253.
2. **Migration** (High path, R2). Write the SQL above with the header comment, then add the README entry.
3. **Server.** In `buy.ts`, build
   `rows = numbers.map((n) => ({ n, set: anyOrder ? canonicalDigits(n) : null })).sort((a, b) => a.n - b.n)`.
   Derive `sorted`, `digitSets` and `ids` from `rows` so they stay aligned. Insert and respond as today. Remove the
   `canonicalNumber` import. Do not change the duplicate and held checks; they stay in `planPurchase` (digit set). R7
   is unaffected because no new refusal paths are added. R6 is unaffected because the queries are unchanged.
4. **Picker.** In `addToSlip`, return `as: inHeld` for a held match and `as: <slip entry>` for a slip match (use
   `slip.find`), and append `n`. Update the docstring. Update the copy comment and the dev demo state.
5. **Tests.** Write the tests above. Run every check in *Acceptance criteria*, then take the screenshot of the dev
   page with Playwright.
6. CLAUDE.md rules:
   - R1: `picker.ts` stays pure lib; no new imports cross layers.
   - R2: forward-only and expand-only, previous image compatible.
   - R4: only the files listed above.
   - R5: new logic is covered by tests.
   - The UI copy text is unchanged (D36). The PR carries a screenshot.

Estimated diff: about 250 lines, including tests and spec.

## Specialist input used
- **database-optimizer.** Adopted:
  - Only the last clause changes; the check keeps its name (so schema-check line 6301 and line 7376 stay valid).
  - Least/middle/greatest arithmetic.
  - No backfill; the previous image is compatible.
  - `lock_timeout`, and no `NOT VALID`.
  - Rewrite of the schema test, flipping `[581,'158']` to accepted.
  - Duplicate test with 581 then 158.
  - schema-check stage 47 cases.
  - Settle DB test with an unsorted number.
  - Header comment with the later-widening and rollback notes.
  - Leading-zero samples, which also answer the "SQL vs JS sort" risk. The plan tests a sample of 16 numbers covering
    every digit-shape class instead of all 1000.

  The "keep the sorted-shape clause" open question: adopted, keep it.
- **api-platform-engineer.** Adopted:
  - Exact locations in `buy.ts` and `picker.ts`.
  - Aligned row derivation.
  - Keep `canonicalNumber` (still used by `buy-plan.ts`).
  - No change to `buy-plan.ts`, `match.ts`, `settle.ts`, the read paths or the copy text.
  - Updated `LotteryBuySheet.test.tsx` fixtures.
  - Replay test.
  - Leading-zero cases (005/050/500/105).
  - Migration before image.

  Open questions answered with the recommended defaults (non-blocking):
  - Response order stays ascending by number, which matches the replay and "My tickets".
  - "My tickets" keeps `order by number`. Ordering by purchase time would be a visible change outside this ticket.

## Assumptions
- No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board (`work/backlog.md` lists only SIM-253 as
  PLANNING), so no hotspot rebase is expected.
- Ticket lists keep numeric ordering by the entered number ("My tickets", results, buy response, replay). For example,
  581 and 123 bought together are listed 123, 581. The spec does not set a list order, and the caller confirmed the
  consultants' recommendation.
- Tickets already stored sorted stay sorted (ticket: out of scope). A member who held 158 before the deploy still sees
  1 5 8.
- The GAM-03 example "You already hold 1 5 8 in this draw" is spec wording only. The server `number_taken` carries no
  ticket and the UI uses the `same` copy, so only the spec example changes.
- `/dev/siloteri?view=sheet&rule=any_order&issue=same` renders `buyState(rule, true)`, as the page header comment at
  `src/app/dev/siloteri/page.tsx:4` describes. The implementer confirms the exact query when taking the screenshot.

## Blocking questions
None. Ming decided the scope change on 2026-12-18 (ticket.md, Scope reference).

## Split proposal
None. About 250 changed lines fits in one cycle.
