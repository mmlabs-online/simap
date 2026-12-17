Status: READY

# Plan — SIM-236: SiLoteri any-order settlement and 2-digit prize; new draws open as any-order (GAM-02, GAM-06, D219)

## Scope summary
Spec `docs/spec-v1.md` (source of truth), decisions D219 / D210, OQ-296 to OQ-304 accepted ("Duyệt mặc định", 2026-12-17).

- GAM-02 *Matching* (l.3475-3479): "On an `any_order` draw a ticket's matches = the size of the multiset intersection of
  its three digits and the drawn three digits (each digit counts once: drawn 1 1 5, ticket 1 5 5 → 2). 3 matches =
  jackpot ticket (status `won`), exactly 2 = 2-digit ticket (`won_2`), 0 or 1 = `lost`. On an `exact` draw (opened
  before the deploy, OQ-298) only a ticket whose number equals the drawn number wins the jackpot; there is no 2-digit
  prize. The match rule is a pure lib function shared by settlement and the UI result marks."
- GAM-02 *Jackpot* (l.3480-3487): "… the seed added (… the draw after a jackpot win; a 2-digit win never resets it) …
  With no jackpot ticket the whole jackpot carries into the next draw."
- GAM-02 *2-digit prize* (l.3488-3494): "Each 2-digit ticket wins the draw's 2-digit prize (copied from the settings at
  opening). It is paid by the system, never from the jackpot: it does not lower the jackpot, the carry or the seed, and
  the jackpot ceiling does not apply to it. A member's winnings in one draw are paid as **one** `lottery_prize` row
  (amount = their jackpot share + prize × their 2-digit tickets, ref = draw id as today) … With the prize at 0 no
  2-digit amount is added and tickets with 2 matches are `lost`. … Largest row: 99,999,999 + 500 × 10,000 =
  104,999,999 …, inside the 32-bit `integer`."
- GAM-02 *Settlement* (l.3506-3508): "… in one transaction with its prize rows (jackpot and 2-digit), ticket statuses and
  matches, notifications (GAM-06) and the next draw's opening (with match rule `any_order`, D219)".
- GAM-02 *Tests* (l.3523-3526): "matching for distinct, pair and triple tickets against distinct, pair and triple draws
  (drawn 1 1 5 / ticket 1 5 5 → 2; 1 1 5 vs 5 1 1 → 3), 3 matches paying only the jackpot share, one prize row per
  member summing jackpot share and 2-digit prizes, prize 0 adding nothing, an `exact` draw settling under the old rule
  with no 2-digit prize, and a check that the matching odds over all 1,000 × 1,000 pairs give 0.514% / 12.447%."
- NTF-01 *SiLoteri result* (l.1616-1618): "… the payload holds the jackpot share, the 2-digit ticket count and amount."
- GAM-06 (l.3625-3629): "The result notification (NTF-01) covers both prizes in one message per holder per draw …
  2-digit winners are never named anywhere, only counted (OQ-300)."
- GAM-07 (l.3633-3634): "Settings changes never touch an open draw's price, 2-digit prize, match rule or time."
- Ticket scope: state/results DTOs carry match rule, 2-digit prize, 2-digit count and per-ticket result; the NTF-01
  payload amount is the member's row amount including the 2-digit part.
- SIM-234 follow-ups (security-review.md "Follow-ups" 1 and 2; impl-log "Follow-ups"): validate the open-draw values
  before the INSERT; reconciliation tests; write 0/0 on `exact` draws; total as bigint; Ming step for the rollback stall.

### Decision fixed by this plan: NTF-01 `lottery_result` payload key scheme (SIM-238 depends on it)
`{ drawNo, number, amount?, twoDigitCount?, twoDigitAmount? }`
- `drawNo`, `number`: unchanged.
- `amount`: the member's whole `lottery_prize` row amount for the draw (jackpot share + 2-digit prize × 2-digit
  tickets). Present only when > 0 (as today).
- `twoDigitCount`: the member's `won_2` ticket count. Present only when > 0.
- `twoDigitAmount`: `twoDigitCount × draw's two_digit_prize`. Present only when > 0.
- Jackpot share is **derived**: `amount - (twoDigitAmount ?? 0)`. No `jackpot` key; the existing `count` key is **not**
  reused.
- Effect: `exact` draws and plain jackpot wins produce byte-identical payloads to today; the current copy ("You won X")
  stays correct for every case (2-digit-only members read "You won 300 cookies!"). Documented in the
  `NotificationPayload` and `lotteryResult` doc comments.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Drawn 1 5 8: 581 → jackpot, 501 → 2-digit, 123 → lost; drawn 1 1 5: 155 → 2-digit, 151 → jackpot (DB tests). | `settle.db.test.ts › any-order settlement (db) › drawn 158: 581 won (3), 501 won_2 (2), 123 lost (1)` and `› drawn 115: 155 won_2 (2), 151 won (3)` — assert `status`, `digits_matched`, prize rows. Unit: `match.test.ts › digitSetMatches`. |
| 2 | One jackpot ticket + three 2-digit tickets → one prize row = share + 3 × prize; re-running settlement writes nothing new. | `settle.db.test.ts › any-order settlement (db) › one member with a jackpot ticket and three 2-digit tickets gets one row = share + 3 × prize; a second settleDue writes nothing` (compares `counts()` before/after). |
| 3 | Jackpot, carry and ceiling unaffected by 2-digit prizes; a draw with only 2-digit winners carries the whole jackpot. | `› only 2-digit winners: winning_ticket_count 0, carried = jackpot, successor seed 0, 2-digit rows paid` and `› ceiling: jackpot capped at 99,999,999 while a 2-digit row is paid on top` and `› reconciliation: two_digit_ticket_count = won_2 count, total = count × prize, sum of prize rows = prize_per_ticket × winning_ticket_count + total`. |
| 4 | An `exact` draw open at deploy settles under the exact rule; the next draw opens `any_order` with the prize copied. | `› overlap: exact draw N and any_order draw N+1 due in one pass: N settles exact (581 vs drawn 158 lost, digits_matched null, 2-digit 0/0), its carry flows into N+1, N+1 settles any-order` and `opening (db) › opens any_order with two_digit_prize copied from settings` (extend existing opening test or add one). |
| 5 | A settings change while a draw is open does not change that draw's prize. | `› settings prize changed while the draw is open: draw keeps its prize and settlement pays the draw's prize` (insert due draw prize 100, set settings 500, settle → rows use 100; also a settleDue-opened draw keeps its copied prize after a settings update). |
| 6 | 2-digit winners are never named in public results (OQ-300). | `state.db.test.ts › any-order results › a won_2-only member is not in winners; twoDigitTicketCount is a count; myResults prize includes the 2-digit part and each ticket has result/digitsMatched`. |
| — | Prize 0 → 2-match tickets `lost`; open validation; payload scheme; odds. | `settle.db.test.ts › prize 0: 2-match tickets lost with digits_matched 2, count/total 0/0, no 2-digit amount`; `› refused open: a bad two_digit_prize from settings throws a fixed message, no draw row, error has no detail`; `› notifications: any-order payload {drawNo, number, amount, twoDigitCount, twoDigitAmount}; exact payloads unchanged` ; `notifications.test.ts › lotteryResult 2-digit keys only when > 0`; `match.test.ts › exhaustive odds 0.514% / 12.447%`. All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db src/server/lottery src/server/points` (full `pnpm test:db` because `src/test/db/lottery.ts` changes). |

## Ming verification after merge
- **Release pairing (recommendation, not blocking):** merge and deploy SIM-236 together with SIM-238 (or SIM-238
  immediately after, in the same deploy window). Once SIM-236 is live, the next draw opens `any_order` while the panel,
  Buy sheet and result marks still describe the exact rule until SIM-238 ships: a 2-digit-only winner reads "You won
  300 cookies!" but their ticket list shows no win. Purchases and payouts are correct in the meantime; only the
  explanation is missing. Exposure ≤ one draw interval (default 4 h) per org before the first `any_order` result.
- **Rollback stall (SIM-234 Q1 / impl-log follow-up):** after the release with SIM-236 is live and an org's first
  `any_order` draw has opened, **do not roll back** to an image without SIM-236. The old image's settle is refused by
  the DB guard (23514 `lottery_draws_any_order_settled`), so that org's SiLoteri stops settling (fail closed: nothing
  is paid wrongly, tickets stay active, draws stay open). Fix is to roll forward to an image with SIM-236; the stalled
  draws then settle in order on the next request. The orchestrator records this as an M-item in
  `work/ming-todo.md` on `main` (it is not in the implementer's file list).
- After deploy: on a test org, check that the next opened draw shows in the DB as `match_rule = 'any_order'` with
  `two_digit_prize` = the settings value (100 by default), and that after its draw time the result settles (prize rows
  and the bell notification appear).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/match.ts` (l.1-29) | Add `digitSetMatches(drawn: number): { sets: string[]; matches: number[] }` — all 220 canonical digit sets with `matchCount` vs the drawn number; the single source of the multiset rule for SQL (no second copy of matching in SQL). | GAM-02 *Matching* "pure lib function shared by settlement and the UI" | no |
| `src/lib/lottery/match.test.ts` | Matching table incl. repeats (distinct/pair/triple × distinct/pair/triple), `digitSetMatches` length 220 and spot values, exhaustive 1000×1000 odds. | GAM-02 *Tests*, R5 | no |
| `src/lib/lottery/types.ts` (l.24-65) | Add `TWO_DIGIT_PRIZE_MAX = 10_000`, `TicketResult = "won" \| "won_2" \| "lost"`, and **optional** DTO fields (see API contract). | Ticket scope (DTOs); OQ-296 bound for the open check | no |
| `src/lib/lottery/dto.ts` (l.11-63) | `toUnsettledDraw` / `toResult` / `toMyResult` copy the new keys from explicit key lists; `toMyResult` gains an optional 4th arg and optional per-ticket `result`/`digitsMatched` (existing call shape still compiles). `toResult` reads a missing/null 2-digit count as 0. | Additive DTOs; GAM-07 explicit key lists | no |
| `src/lib/lottery/dto.test.ts` | Cases for the new keys, null count → 0, `won` true only for `result = 'won'`. | R5 | no |
| `src/lib/lottery/open-values.ts` (new) + `open-values.test.ts` (new) | `checkOpenValues(prize: unknown): number` — returns the prize when `Number.isInteger` and 0..`TWO_DIGIT_PRIZE_MAX`, else throws `new Error("lottery_open_invalid_values")` (fixed message, no values). Alternatively place it in `match.ts`; one pure place either way. | SIM-234 security follow-up 1 (never reach a pg CHECK whose DETAIL holds number/salt) | no |
| `src/lib/notifications/types.ts` (l.53-70) | Add `twoDigitCount?: number`, `twoDigitAmount?: number` with the doc comment stating the scheme (amount = total row amount; jackpot share = amount − twoDigitAmount). | NTF-01 payload; scheme decision above | no |
| `src/lib/notifications/build.ts` (l.191-200) | `lotteryResult(…, { drawNo, number, amount, twoDigitCount?, twoDigitAmount? })`; write each 2-digit key only when > 0. | NTF-01 / GAM-06 | no |
| `src/lib/notifications/notifications.test.ts` (near l.426) | Payload with/without 2-digit keys; existing exact expectations unchanged. | R5 | no |
| `src/server/lottery/settle.ts` (l.45-61, 76-90, 100-182, 239-258) | Settings select + fallback `two_digit_prize` (100); `due` select adds `match_rule`, `two_digit_prize`, drops the `winners` subquery; per-draw count step; draw UPDATE writes `two_digit_ticket_count`/`two_digit_total_paid`; ticket UPDATE classifies `any_order`; ledger + holders from settled statuses with one shared amount SQL fragment; notification 2-digit keys; opening inserts `match_rule = 'any_order'` + validated prize. Imports `@/server/http/org-scope` (unchanged, not edited). | Core of the ticket | no |
| `src/server/lottery/settle.db.test.ts` | New `describe("any-order settlement (db)")` and opening/notification cases (see Tests). Adjust existing tests only where a settle-opened draw is now `any_order` (tickets bought on it need a `digitSet`); record each adjustment in impl-log. | AC 1-5, R5 | no |
| `src/server/lottery/state.ts` (l.61-117, 121-178, 180-211) | Unsettled: `two_digit_prize` select, pass `matchRule`/`twoDigitPrize`. Settled: select `match_rule`, `two_digit_prize`, `coalesce(two_digit_ticket_count, 0)`. `myResults`: statuses, `digits_matched`, jackpot share, 2-digit count, prize as `(…bigint…)::int`. Winners query stays `status = 'won'`. | DTO scope, OQ-300 | no |
| `src/server/lottery/state.db.test.ts` | `describe("any-order results (db)")` (AC 6). | AC 6, R5 | no |
| `src/test/db/lottery.ts` (l.15-64, 68-104) | `lotterySettings` gains optional `twoDigitPrize` (column sent only when set, like `matchRule`); `insertDraw` gains optional `twoDigitPrize` (sent only when set). Existing defaults unchanged. | Test setup for any-order due draws and prize snapshot | no |

No High path is touched: no `db/migrations/**` or `*.sql`, nothing under `src/server/http/**` (only imported), no
`**/config.*`. Gate stays `none`.

Not touched on purpose (R4): `src/ui/**` (incl. `lottery-api.ts`, `lottery-fixtures.ts`, `src/ui/copy/notifications.ts`),
`src/server/points/history.ts`, `src/lib/lottery/winner-moment.ts`, settings API (SIM-237).

## Data model / migration
None. Uses the SIM-234 columns as they are: `lottery_settings.two_digit_prize int not null default 100`;
`lottery_draws.match_rule text default 'exact'`, `two_digit_prize int default 0`, `two_digit_ticket_count int null`,
`two_digit_total_paid bigint null`; `lottery_tickets.digit_set text null`, `digits_matched smallint null`.
DB guards to respect (SIM-234 migration):
- `any_order` open → settled must set `two_digit_ticket_count` and `two_digit_total_paid` in the **same** UPDATE;
  `total = count::bigint * two_digit_prize`.
- `exact` draws: prize 0, count 0 or null — write **0/0** when settling.
- Tickets: `digits_matched` set together with the status change from `active`; 3 ↔ `won`, 2 ↔ `won_2`, 0..2 ↔ `lost`
  on `any_order`; null on `exact`.
- `match_rule` and `two_digit_prize` are frozen after insert.

## API contract
No new endpoint, method, code or permission. `GET /api/lottery` response gains **optional, additive** fields (the
current UI ignores extra keys; `lottery-api.ts` guards are not changed and must not require them):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery` | unchanged | `selling` / `closing` (`UnsettledDrawDto`): `+ matchRule?: MatchRule`, `+ twoDigitPrize?: number` (0 on `exact`). `results[]` (`ResultDto`): `+ matchRule?`, `+ twoDigitPrize?`, `+ twoDigitTicketCount?: number` (count only, 0 for `exact`/null; never names). `myResults[]` (`MyResultDto`): `+ matchRule?`, `+ jackpotShare?: number`, `+ twoDigitCount?: number`, `+ twoDigitPrize?: number`; `myTickets[i]`: `+ result?: "won" \| "won_2" \| "lost"`, `+ digitsMatched?: number \| null`. Unchanged meaning: `myTickets[i].won` = jackpot ticket only; `prize` = the member's total (jackpot share + 2-digit), equal to the ledger row; `winners` = jackpot holders only; `winningTicketCount` = jackpot tickets; `maxTicketsPerMember` stays 500. | unchanged | unchanged |

The fields are optional in the TS types so older payloads and the many UI test fixtures still type-check; this server
always sends them. SIM-238 decides whether to normalise defaults in `readState` (`exact` / 0) and tighten the types.
`two_digit_total_paid` is never exposed.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/match.test.ts › matchCount table: distinct/pair/triple tickets vs distinct/pair/triple draws (115/155 → 2, 115/511 → 3, 111/112 → 2, 111/122 → 1, 000/000 → 3, 158/581 → 3, 158/501 → 2, 158/123 → 1)` | GAM-02 *Matching*, repeats |
| `match.test.ts › digitSetMatches: 220 unique ascending sets, leading zeros kept ("005"), matches equal matchCount, exactly one 3 for any drawn number` | lib table used by SQL |
| `match.test.ts › exhaustive 1000 × 1000: 3 matches 5,140 pairs (0.514%), exactly 2 matches 124,470 pairs (12.447%)` | odds sanity |
| `src/lib/lottery/open-values.test.ts › accepts 0, 100, 10000; rejects -1, 10001, 1.5, NaN, null, "100" with message "lottery_open_invalid_values" and no value in the message` | SIM-234 security follow-up 1 |
| `src/lib/notifications/notifications.test.ts › lotteryResult: twoDigitCount/twoDigitAmount only when > 0; exact payload unchanged` | NTF-01 scheme |
| `src/lib/lottery/dto.test.ts › new keys copied from explicit lists; null 2-digit count → 0; stray keys dropped` | DTOs, GAM-07 |
| `src/server/lottery/settle.db.test.ts › any-order settlement (db) › drawn 158: 581 won (3), 501 won_2 (2), 123 lost (1)` | AC 1 |
| `› drawn 115: 155 won_2 (2), 151 won (3), 999 lost (0)` | AC 1, repeats |
| `› one member: jackpot ticket + three 2-digit tickets → one row = share + 3 × prize; second settleDue writes nothing` | AC 2, idempotency |
| `› only 2-digit winners: winning_ticket_count 0, whole jackpot carried, successor seed 0, rows paid` | AC 3 |
| `› ceiling: carry near 99,999,999 — jackpot capped; a 2-digit row is paid on top; carried value capped` | AC 3 |
| `› reconciliation: two_digit_ticket_count = count(won_2); total = count × prize (read as text); sum(prize rows) = prize_per_ticket × winning_ticket_count + total` | SIM-234 security follow-up 2 |
| `› prize 0: 2-match tickets lost with digits_matched 2; count/total 0/0; no 2-digit amount; jackpot share still paid` | GAM-02 prize 0 |
| `› overlap: exact N + any_order N+1 due in one pass; N exact rule (581 vs 158 lost, digits_matched null, 0/0); carry flows into N+1` | AC 4, OQ-298 |
| `› settings prize changed while the draw is open: settlement pays the draw's prize` | AC 5, GAM-07 |
| `› notifications: any-order holder payloads {drawNo, number, amount, twoDigitCount, twoDigitAmount}; loser {drawNo, number}; amount = ledger row amount` | NTF-01, GAM-06 |
| `opening (db) › opens any_order with two_digit_prize copied from settings (and 100 with no settings column override); a later settings change leaves the draw unchanged` | AC 4, AC 5 |
| `opening (db) › refused open: a settings read wrapped to return two_digit_prize 10001 throws "lottery_open_invalid_values", the error has no detail, no draw row` (wrap the pg client's `query` to rewrite that one row) | SIM-234 security follow-up 1 |
| existing `settle.db.test.ts` exact tests (settlement, catch-up, off, notifications l.390, concurrency, idempotency, R6) | unchanged exact path (`insertDraw` default stays `exact`) |
| `src/server/lottery/state.db.test.ts › any-order results (db) › won_2-only member not in winners; twoDigitTicketCount count only; unsettled draw has matchRule/twoDigitPrize; myResults prize = share + 2-digit part, tickets carry result/digitsMatched, won only for 'won'` | AC 6, DTOs |

## Approach
1. **Lib (pure, R1).** `match.ts`: add `digitSetMatches(drawn)` by enumerating `a ≤ b ≤ c` digits (220 sets) and
   `matchCount(Number(set), drawn)`. `types.ts`: constants, `TicketResult`, optional DTO fields. `open-values.ts`:
   `checkOpenValues`. `dto.ts`: copy new keys. `build.ts`/`types.ts` (notifications): scheme above.
2. **Settle — opening.** Settings select adds `two_digit_prize` (fallback row: 100, matching the column default).
   Before the INSERT: `const prize = checkOpenValues(settings.two_digit_prize)` (throws a fixed Error inside the tx →
   rollback; `logSettleFailure` logs only `code`). INSERT adds `match_rule, two_digit_prize` with `'any_order'` as a
   constant SQL literal and `$12 = prize`.
3. **Settle — due + counts.** `due` selects `d.match_rule, d.two_digit_prize` (never `salt`, never `select *`) and
   revenue; drop the `winners` subquery. For each due row, before `settleChain`, one count query:
   - `exact`: `count(*) filter (where k.number = $3)` as jackpot, 0 as two.
   - `any_order`: with `t = digitSetMatches(row.number)`, `select count(*) filter (where m.n = 3)::int,
     count(*) filter (where m.n = 2)::int from lottery_tickets k join unnest($3::text[], $4::int[]) as m(set, n)
     on m.set = k.digit_set where k.org_id = $1 and k.draw_id = $2 and k.status = 'active'`.
   - 2-digit count for the draw = `two_digit_prize > 0 ? two : 0`. Feed only the jackpot count as `winners` into
     `settleChain` (jackpot, carry, seed, ceiling untouched by 2-digit; `lastWon = r.winners > 0` unchanged).
4. **Draw UPDATE (first write, unchanged guard `status = 'open' returning id`)** also sets
   `two_digit_ticket_count = $10, two_digit_total_paid = $10::bigint * two_digit_prize` (SQL uses the draw's own frozen
   prize; never a JS product). `exact`: 0 → 0/0.
5. **Ticket UPDATE.** `exact`: today's statement (l.170) unchanged. `any_order`: one statement setting
   `digits_matched = n` and `status = case when n = 3 then 'won' when n = 2 and two_digit_prize > 0 then 'won_2' else
   'lost' end`, where `n` comes from a scalar subquery on `unnest($3::text[], $4::int[])` keyed by `k.digit_set`, for
   every `active` ticket of the draw. A set missing from the table gives `n = null` → the SIM-234 CHECK fails → whole
   tx rolls back (fail closed).
6. **Ledger + holders from settled statuses (after step 5), one shared SQL fragment** e.g.
   `const PRIZE_SQL = "(count(*) filter (where k.status = 'won')::bigint * $3 + count(*) filter (where k.status = 'won_2')::bigint * $4)"`
   with `$3 = r.prizePerTicket`, `$4 = row.two_digit_prize` (0 on `exact`).
   - Ledger: `insert … select k.org_id, k.member_id, ${PRIZE_SQL}::int, 'lottery_prize', k.draw_id::text, null,
     'system' … where status in ('won','won_2') group by … having ${PRIZE_SQL} > 0 on conflict do nothing`. Drop the
     `r.winners > 0 && r.prizePerTicket > 0` JS guard (the `having` covers it). `::int` on an out-of-range bigint
     raises 22003 and rolls back (spec max 104,999,999); never clamp.
   - Holders: `select k.member_id, count(*) filter (where status='won_2')::int as two, ${PRIZE_SQL}::int as amount …
     where k.draw_id = $2 group by k.member_id` (all tickets of the draw, every status). Notification:
     `lotteryResult(member, drawId, { drawNo, number, amount, twoDigitCount: two, twoDigitAmount: two * prize })`.
     Ledger amount and payload amount come from the same expression, so they cannot diverge.
   - No `members.status` filter (OQ-274 unchanged).
7. **State.** Add the selects and DTO fields per *API contract*. `myResults`: `array_agg(k.status order by k.number)`,
   `array_agg(k.digits_matched order by k.number)`, `count(*) filter (where status='won')::int * d.prize_per_ticket`
   as share, `count(*) filter (where status='won_2')::int` as two, `prize = (share::bigint + two::bigint *
   d.two_digit_prize)::int`; `won = status === 'won'`. Winners query stays `status = 'won'` (OQ-300).
8. **Tests** per the table; extend `src/test/db/lottery.ts` helpers; fix existing tests that buy on a settle-opened
   draw (now `any_order`) by passing a `digitSet`.

Rules: R1 (lib pure, server imports lib; `check:layers`), R6 (every query via `orgQuery`, `org_id = $1`; no cross-org
sums), R7 (no route change; no auth codes), R3 (fixed error message, SQLSTATE-only logging, no number/salt in logs or
tests output), R2 (no schema change), R4 (UI, history, settings API out), R5 (unit + DB tests).

## Specialist input used
- api-platform-engineer A (additive DTOs, `won` = jackpot only, `prize` = total, `jackpotShare` + `twoDigitCount`):
  adopted, but fields are **optional** in the TS types rather than required + `readState` normalisation — keeps every
  UI file untouched; normalisation moves to SIM-238.
- api-platform-engineer A, `maxTicketsPerMember`: adopted — stays 500; SIM-238 reads per-draw `myRemaining` (also
  SIM-235 review nit).
- api-platform-engineer A, "prefer reading `prize` from the ledger row": rejected — recompute with the same formula
  (cheaper, one query, and equal to the row by construction).
- api-platform-engineer B / Q1 (payload `amount` total + `twoDigitCount` + `twoDigitAmount`): adopted as the scheme.
- software-architect R-e (`jackpot` key or reuse `count`): rejected in favour of the above (exact payloads stay
  identical; share is derivable).
- software-architect R-a (lib table + `unnest` join), R-b (counts before `settleChain`), R-c (0/0 on exact, bigint in
  SQL), R-d (tickets → ledger → notifications from settled statuses), R-f (validate before INSERT, fixed message),
  R-g, R-h: adopted. R-d's "amount from `returning`" changed to the shared SQL fragment so a pre-existing row (existing
  idempotency test l.528) still gets the right notification amount.
- software-architect Q2 (PTS-14 history count per row): out of scope → SIM-238 / follow-up.
- software-architect Q4 (winner-moment bubble): unchanged here; jackpot share only (spec l.3589: 2-digit winners get no
  map effect). Note for SIM-238.
- Both consults: rollback stall Ming item and SIM-238 pairing: in *Ming verification after merge*.

## Assumptions
- `orgQuery` accepts extra parameters after the org id (`$3`, `$4` arrays) as other lottery queries do.
- `lottery_settings.two_digit_prize` has a DB range check (SIM-234), so the invalid-open path is reachable only via a
  bug; the DB test simulates it by wrapping the client's `query`.
- Ticket statuses are only `active | won | won_2 | lost`; after step 5 a draw has no `active` tickets.
- Existing tests that call `settleDue` and then buy on the opened draw may need `digitSet`; they are adjusted, not
  weakened, and listed in impl-log (other db test files that do this, e.g. under `src/server/points/`, count as in-plan
  adjustments).
- Hotspots: SIM-237 (BACKLOG, settings API) will likely touch `src/lib/lottery/types.ts` and maybe `state.ts`
  (`settings.twoDigitPrize`); SIM-238 (BACKLOG) builds on these DTOs. Expect a rebase for whichever lands second.
- Diff estimate: ~250 lines of code + ~450 lines of tests; one cycle (tests dominate).

## Blocking questions
None.

## Split proposal
None.
