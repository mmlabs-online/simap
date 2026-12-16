Status: READY

# Plan — SIM-217: Buy SiLoteri tickets at the kiosk (GAM-03)

> **Amended 2026-12-16 after the approval round** (batch 2026-12-16-2; ticket.md Notes; spec GAM-03, §4 Lottery rows,
> OQ-257, OQ-261, changelog 2026-12-16; D210 (g)–(k)). (1) No Admin ticket cap and no per-draw total: the only limit is
> a fixed 500 tickets per member per draw, `LOTTERY_MAX_TICKETS_PER_MEMBER = 500` from SIM-215's
> `src/lib/lottery/types.ts`; SIM-214 drops `ticket_cap` from settings and draws, so this plan no longer reads, returns
> or tests a per-draw cap; one request buys 1–500 numbers. (2) Sales close 1 minute (not 5) before the draw (SIM-215
> schedule). (3) `price_changed` is kept (Ming: "giữ"); it is no longer an assumption. Everything else unchanged.

## Scope summary
Sources: `docs/spec-v1.md` GAM constraints (3109-3124), GAM-02 *Schedule* (3157-3160), GAM-03 (3201-3225), §4
LotteryTicket (174), OQ-257, OQ-261, OQ-264, OQ-269, OQ-270, OQ-272, OQ-275 (4479-4570), changelog 2026-12-16 (4589);
`work/decisions.md` D210 (amended 2026-12-16, items (b), (e), (g)–(k)); ticket.md Notes 2026-12-16 (approval round).
The spec wins over the ticket text and the consults (CLAUDE.md); every deviation is listed under *Specialist input used*.

- GAM-03 *Where* (3202-3206): "A member buys only at the kiosk: they need an active check-in in the kiosk's room (PRE-03)
  and their own character within **2 tiles** of the kiosk (OQ-275), measured from their PRE-09 position, else their
  checked-in seat spot, to the kiosk's tile, as the server sees it (in-memory positions, PRE-09). … the server checks
  again on every buy. Refusals in order: no placed kiosk or kiosk room disabled 409 `no_kiosk`; no active check-in 409
  `not_checked_in`; another room 422 `not_checked_in_here`; too far 422 `too_far`."
- GAM-03 *What* (3207-3210): "One request buys 1 to 500 tickets for the open draw: a list of three-digit numbers
  (000–999) … A number the member already holds in this draw is refused (422 `number_taken`); more than the member's
  remaining allowance of 500 tickets per draw 422 `ticket_cap` with the remaining count (OQ-257). No limit on the draw's
  total. Other members may hold the same number."
- OQ-257 (4482-4484): "no limit on the tickets a draw sells and no Admin cap setting; a fixed limit of 500 tickets per
  member per draw, and a member holds each number at most once per draw."
- GAM-03 *Pay* (3211-3214): "Price × tickets is spent in one transaction that locks the member's row (PTS-01): one
  `lottery_ticket` ledger row (−price paid, ref = ticket id) and one ticket row per number. A short balance is 422
  `not_enough_points`. SiLoteri off 409 `lottery_off`; points off 409 `points_off`; sales closed for the draw named in
  the request 409 `draw_closed` with the next draw (the browser re-asks for the next draw; nothing is charged)."
- GAM-03 *Idempotent* (3215-3216): "The request carries a browser request id; a re-send with the same id writes nothing
  new and returns the first result."
- GAM-03 *Who* (3220-3221): "Every active member of every tier, Admins included (OQ-264). Super-admin grant accounts
  cannot buy (422 `not_allowed`)." *Privacy* (3222-3223): "A member sees only their own tickets."
- GAM-03 *Tests* (3224-3225): "Unit and DB tests: proximity in and out, every refusal above, cap and duplicate number,
  parallel buys not overspending, request-id re-send charging once, the R6 rule (another org's draw 404)."
- GAM-02 *Schedule* (3159-3160): "Sales close **1 minute** before the draw time (OQ-261); at that moment the next draw
  opens for sales, so a purchase after the close goes to the next draw."
- §4 LotteryTicket (174): "org, draw, member, number (0–999, shown as three digits), price paid, purchase request id
  (D168) … Unique (org, draw, member, number): a member holds a number at most once per draw, and at most 500 tickets
  per draw (OQ-257). Each ticket has one `lottery_ticket` ledger row (ref = ticket id). Visible only to its member".
- Constraints (3114-3116): "Another org's draw, ticket or room answers 404." "R7. Auth refusals only from the auth
  wrapper, before any ledger or ticket write; domain refusals 409/422." OQ-268: a draw copies its price when it opens and
  keeps it (the cap was removed from OQ-268, changelog 4589). OQ-275: "Chebyshev distance ≤ 2, a 5 × 5 area around the
  kiosk".
- OQ-270: "A disabled room keeps its kiosk placed but nobody can buy (409 `no_kiosk` …)".
- D210 (e): "SiLoteri ledger sources are `lottery_ticket` (−price, ref = ticket id) and `lottery_prize` (+, ref = draw id)."
- Ticket Notes 2026-12-16: "sales close 1 minute before the draw (OQ-261); no Admin cap, fixed 500 tickets per member per
  draw (OQ-257); `price_changed` kept".
- Ticket scope: "settle if due, lock order (lottery lock, member row), gates …, proximity via a pure `near` helper …, cap,
  distinct numbers, expected price, balance"; "a replay returns the same tickets; `lottery` room signal". Out of scope:
  "The panel UI (SIM-219)" — so **no UI** in this ticket (no Buy button; SIM-219 builds it on this API).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Buying away from the kiosk (Chebyshev > 2 from the kiosk tile, measured from a live PRE-09 position or else the seat spot) is 422 `too_far`; not checked in is 409 `not_checked_in`; checked in to another room is 422 `not_checked_in_here`; no placed kiosk or its room disabled is 409 `no_kiosk`. Nothing is written (ticket AC 1). | `near.test.ts` (pure); `buy.db.test.ts › where (db)` (6 tests). |
| 2 | A retried request (same `requestId`) never charges twice: sequential and parallel re-sends return the first result (same ticket ids, numbers, `charged`), status 200, no new ledger/ticket rows, no signal; also after the draw closed, SiLoteri was switched off or the member walked away (ticket AC 2). | `buy.db.test.ts › replay (db)`; `buy.test.ts › conflictKind`. |
| 3 | The 500-per-member limit and distinct numbers hold under concurrency: same member, parallel requests with an overlapping number → one 201, one 422 `number_taken`; parallel requests that together exceed 500 tickets in the draw → one 201, one 422 `ticket_cap` with `remaining`; two members with the same number both succeed; there is no per-draw total limit (ticket AC 2, OQ-257). | `buy.db.test.ts › concurrency (db)`. |
| 4 | Balance never goes negative: parallel buys of one member whose balance covers only one → one 201, one 422 `not_enough_points`; `spend` ≥ 0 after; a short balance writes nothing (ticket AC 3). | `buy.db.test.ts › concurrency (db) › balance race`; `› refusals (db) › not_enough_points`. |
| 5 | R6: another org's draw id is 404 `not_found`; another org's kiosk never counts (org A without a kiosk → `no_kiosk` while org B has one); every query scoped by the token's org; positions read only under the token's org key (ticket AC 3). | `buy.db.test.ts › R6 (db)`; reading `buy.ts`/`near.ts` (every statement through `orgQuery`, `org_id = $1`). |
| 6 | Pay: one `lottery_ticket` ledger row per ticket (amount −price of the draw row, ref = ticket id, actor = caller's sub) and one ticket row per number (`price_paid` = the draw's `ticket_price`, `request_id`, `ledger_id`, status active), all in one transaction; the price comes from the selling draw row, never the client. | `buy.db.test.ts › purchase (db)`. |
| 7 | Every refusal of GAM-03 with its status and body, decided before any write: `not_allowed` 422 (super-admin, no query), `points_off` 409, `lottery_off` 409, `no_kiosk` 409, `not_found` 404 (unknown draw id), `draw_closed` 409 with `next` (the selling draw or null), `not_checked_in` 409, `not_checked_in_here` 422, `too_far` 422, `number_taken` 422, `ticket_cap` 422 with `cap` (= 500) and `remaining`, `price_changed` 409, `not_enough_points` 422; never 401/403 from the handler (R7). | `buy-plan.test.ts`; `buy.db.test.ts › refusals (db)` (ledger and ticket counts unchanged after each); `route.test.ts`. |
| 8 | Sales close (1 minute before the draw, OQ-261): a buy naming a draw whose `sales_close_at` has passed (or a settled draw) is 409 `draw_closed` with `next` = the draw opened for sales (opened by the in-transaction settle when due); a buy naming `next.id` succeeds. | `buy.db.test.ts › sales close (db)`. |
| 9 | Lock order is lottery advisory lock (wait) → `settleLocked` → member row `for no key update`; a buy waiting on a settle's lock proceeds after it against the settled state; a due draw is settled by the buy's own transaction. | `buy.db.test.ts › settle and lock order (db)`; reading `buy.ts`. |
| 10 | A successful first buy sends one data-free `lottery` signal on the kiosk's room (D93) in the transaction; refusals and replays send none. | `buy.db.test.ts › signal (db)` (LISTEN client on `simap_room_events`). |
| 11 | Body validation: exact keys `requestId`, `drawId`, `numbers`, optional `expectedPrice`; canonical lowercase UUIDs; `numbers` 1..500 (`LOTTERY_MAX_TICKETS_PER_MEMBER`) distinct strings `/^\d{3}$/`; `expectedPrice` integer 1..1000; anything else 400 `invalid_request` before `getPool`. | `lottery-buy.test.ts`; `route.test.ts › 400`. |
| 12 | No log line contains numbers, request ids or bodies; only `withAuth`'s existing 500 log on an unexpected error (R3, PTS-10). | Reading `buy.ts`, `near.ts`, `route.ts` (no `console.*`). |
| 13 | All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. | Run them; paste results in impl-log. |

## Ming verification after merge
None for this ticket on its own: there is no Buy UI until SIM-219, and SiLoteri can only be switched on from SIM-216.
The end-to-end check (walk to the kiosk, buy, see the cookies drop and the ticket in the panel) belongs to SIM-219.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/near.ts` | **New**, pure. `KIOSK_REACH = 2`; `chebyshevToRect(t: {x,y}, r: {x,y,w,h}) → number` (0 inside the rect; `max(dx, dy)` to the nearest rect tile); `isNearKiosk(t, kiosk, reach = KIOSK_REACH)`; `memberTile({entry, active, layoutVersion, seatSpot})` → the entry tile when `entry` matches the active check-in (`presenceId`, `seatId`, `checkedInAt`) and `entry.layoutVersion === layoutVersion`, else `seatSpot`, else `null`. Structural input types only (no server import). | Ticket "pure `near` helper"; OQ-275; R1 (lib is pure). | No |
| `src/lib/lottery/near.test.ts` | **New.** Cases under Tests. | R5; ticket test plan "Unit: near helper". | No |
| `src/lib/lottery/buy-plan.ts` | **New**, pure. `planPurchase({numbers, held, price, expectedPrice, spend})` → `{ok: true, total}` or the first refusal in this order: `number_taken` (any requested number in `held`) → `ticket_cap` (`held.length + numbers.length > LOTTERY_MAX_TICKETS_PER_MEMBER`; `remaining = max(0, 500 − held.length)`; returns `cap: LOTTERY_MAX_TICKETS_PER_MEMBER`) → `price_changed` (`expectedPrice !== null && expectedPrice !== price`) → `not_enough_points` (`spend < price × n`). The limit is imported from `@/lib/lottery/types` (SIM-215), never redefined and never read from settings or the draw. Also `toNumber("007") = 7`, `formatTicket(7) = "007"` (or reuse SIM-215's `formatNumber` from `commit.ts` if present at implementation; do not duplicate). | Rule 6 (pure business rules first); GAM-03 *What*/*Pay*; OQ-257. | No |
| `src/lib/lottery/buy-plan.test.ts` | **New.** | R5. | No |
| `src/lib/lottery/types.ts` | Append (SIM-215 owns the file and says "SIM-217 appends its buy types here"; it also exports `LOTTERY_MAX_TICKETS_PER_MEMBER = 500`, which this ticket imports, not redefines): `BuyTicketsInput = {requestId, drawId, numbers: string[], expectedPrice: number \| null}`; `BuyTicketsResponse = {drawId, drawNo, tickets: {id, number: string, pricePaid}[], charged, balance}`; `NextDrawDto = {id, drawNo, salesCloseAt, drawAt, ticketPrice}` (no `ticketCap`: SIM-214 dropped the column). | One shape for the route, the service and SIM-219. | No |
| `src/lib/validate/lottery-buy.ts` | **New.** `validateBuyTicketsBody(body) → {ok: true, value: BuyTicketsInput} \| {ok: false}`; local `isRecord`/`hasExactKeys` as `src/lib/validate/points.ts:26-35`; `isCanonicalUuid` from `@/lib/validate/uuid`; `numbers`: array, length 1..`LOTTERY_MAX_TICKETS_PER_MEMBER` (500, GAM-03 *What*), each `typeof === "string"` and `/^\d{3}$/`, no duplicates; `expectedPrice` optional, integer 1..1000 (OQ-277 price range). Numbers keep their string form (leading zeros). | Ticket scope; caller-assigned file name. | No |
| `src/lib/validate/lottery-buy.test.ts` | **New.** | R5. | No |
| `src/lib/api/error.ts` | Add to `API_ERROR_CODES` (after `"price_changed"`, line 151): `"lottery_off"`, `"no_kiosk"`, `"too_far"`, `"number_taken"`, `"ticket_cap"`, `"draw_closed"`. `ApiErrorBody.error` (178-195) gains `/** draw_closed: the draw now open for sales, or null. */ next?: { id: string; drawNo: number; salesCloseAt: string; drawAt: string; ticketPrice: number } \| null;` and the `cap`/`remaining` doc line mentions `ticket_cap` (cap = the fixed 500). | Spec refusal codes; extras for `ticket_cap` and `draw_closed`. | No |
| `src/ui/copy/api.ts` | Six strings (forced by `satisfies Record<ApiErrorCode, string>`, line 189): `lottery_off` "SiLoteri is closed.", `no_kiosk` "The SiLoteri kiosk is closed.", `too_far` "Walk up to the kiosk to buy.", `number_taken` "You already hold that number in this draw.", `ticket_cap` "You can hold at most 500 tickets in one draw.", `draw_closed` "Sales for this draw have closed. Tickets now go to the next draw." (wording from GAM-04/GAM-05/OQ-270 where it exists). | Typecheck; D36. | No |
| `src/server/lottery/near.ts` | **New** (`import "server-only"`). `checkKioskReach(c, scope, sub, tier, memberId, kiosk, now, deps = getPositions())` → `{ok: true}` or `{ok: false, status: 409, code: "not_checked_in"} \| {ok: false, status: 422, code: "not_checked_in_here" \| "too_far"}`. Steps in Approach 3. | GAM-03 *Where*; caller ownership. | No |
| `src/server/lottery/buy.ts` | **New** (`import "server-only"`). `buyTickets(pool, scope, caller: {sub, access, tier}, input, deps?)` and the exported pure helper `conflictKind(err) → "replay" \| "number_taken" \| null`. Flow in Approach 4. | Ticket scope. | No |
| `src/server/lottery/buy.test.ts` | **New** (unit, no DB): `conflictKind`; super-admin returns 422 `not_allowed` without touching the pool. | R5 (23505 mapping not reachable in a DB test under the member lock). | No |
| `src/server/lottery/buy.db.test.ts` | **New.** DB tests below. Uses SIM-215's `src/test/db/lottery.ts` (`enablePoints`, `lotterySettings`, `insertDraw`, `buyTicket`, `placeKiosk`) and `src/test/db/fixtures.ts`; local helpers `checkIn(pool, org, member, seat)` (today's work date, as `lounge-upload.db.test.ts:47-51`), `grant(pool, org, member, amount)` (a `grant` ledger row), `standAt(deps, org, room, member, x, y)` (reads the active presence with `CHECKED_IN_AT` and the room's `layout_version`, then `deps.store.set`), and `holdTickets(pool, org, draw, member, count)` — two set-based inserts (one `lottery_ticket` ledger row per ticket, then the tickets with numbers `0..count−1`, ledger id matched by ref = ticket id) over `generate_series`/`unnest`, so 498 held tickets cost two statements, not 498 `buyTicket` calls. | Ticket test plan; GAM-03 *Tests*. | No |
| `src/app/api/lottery/tickets/route.ts` | **New.** `POST` only, `withAuth(…, {tier: "user"})`, `dynamic = "force-dynamic"`. Contract below. | Ticket scope. | No |
| `src/app/api/lottery/tickets/route.test.ts` | **New** (mocks as `src/app/api/kudos/kudos-routes.test.ts`). | R5, R7. | No |

No High path: `src/server/http/**` (incl. `respond.ts`, `with-auth.ts`) is **not** touched — `ticket_cap` and
`draw_closed` bodies are built in the route as `src/app/api/kudos/route.ts:27-33` does. No migration, no config, no
`.env.example`. Not touched: `src/server/lottery/{settle,kiosk,state}.ts`, `src/test/db/lottery.ts` (SIM-215),
`src/lib/realtime/signal.ts` (SIM-215 adds `lottery`), `src/server/positions/positions.ts`, any UI component (SIM-219).

## Data model / migration
None. SIM-214 owns all lottery schema (see Assumption A1 for the objects relied on).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/lottery/tickets` | JSON `{requestId: uuid, drawId: uuid, numbers: string[] /* 1..500 distinct "000".."999" */, expectedPrice?: int 1..1000 /* per ticket */}` | `BuyTicketsResponse` `{drawId, drawNo, tickets: [{id, number: "007", pricePaid}], charged, balance}`; 201 first write, 200 replay (same `drawId`, `drawNo`, `tickets`, `charged`; `balance` = current spend balance); `Cache-Control: no-store` | 201; 200; 400 `invalid_request`; 404 `not_found`; 409 `points_off`, `lottery_off`, `no_kiosk`, `draw_closed` (+`next`), `not_checked_in`, `price_changed`; 422 `not_allowed`, `not_checked_in_here`, `too_far`, `number_taken`, `ticket_cap` (+`cap` = 500, `remaining`); 503 `unavailable`; 500 `internal` (from `withAuth`); 401/403 only from `withAuth` | `withAuth({tier: "user"})`: every active member of every tier (OQ-264); D86 super-admin → 422 `not_allowed` |

Error bodies: `{error: {code}}` via `apiError`, except `{error: {code: "ticket_cap", cap: 500, remaining}}` and
`{error: {code: "draw_closed", next: NextDrawDto | null}}` built with `Response.json(body satisfies ApiErrorBody,
{status, headers: NO_STORE})`. `next` carries no number, salt or commitment (GAM-07).

## Tests to write
Unit (`pnpm test`):
| Test (file › name) | Covers |
|---|---|
| `near.test.ts › chebyshevToRect: same tile 0; (2,2) from a kiosk at (0,0) 2; (3,0) 3; (−1,−1)… negative/edge coordinates; a 2×2 rect measures to the nearest tile, inside = 0` | OQ-275 metric. |
| `› isNearKiosk: the 5 × 5 area around a 1×1 kiosk is near (all 24 tiles), every tile at distance 3 is not` | "within 2 tiles in both axes". |
| `› memberTile: a matching live entry gives its tile; a different presence id, seat id or checked-in time gives the seat spot; another layout version gives the seat spot; no entry gives the seat spot; no entry and no seat spot gives null` | PRE-09 position else seat spot; stale entries ignored. |
| `buy-plan.test.ts › number_taken when any requested number is held (other members' numbers are not passed in)` | GAM-03 *What*. |
| `› ticket_cap (limit 500): held 498 + 3 → remaining 2, cap 500; held 500 + 1 → remaining 0; held 499 + 1 = 500 ok and held 0 + 500 ok (boundaries)` | OQ-257. |
| `› price_changed only when expectedPrice is given and differs; null skips it` | Ticket "expected price" (kept, Ming 2026-12-16). |
| `› not_enough_points: spend 29 for 3 × 10 refused, 30 ok (boundary, spend after = 0)`; `total = price × n` | Balance never negative. |
| `› order: number_taken before ticket_cap before price_changed before not_enough_points` | Deterministic refusal order. |
| `lottery-buy.test.ts › accepts {requestId, drawId, numbers:["000","007","999"]}, 500 distinct numbers, and with expectedPrice 1 / 1000; numbers keep leading zeros` | Validator. |
| `› refuses: missing/extra keys; uppercase or non-canonical uuids; numbers not an array, empty, 501 items, "7", "1000", "-01", 7, " 07", duplicates ["007","007"]; expectedPrice 0, 1001, 1.5, "10", null` | Strict body. |
| `buy.test.ts › conflictKind: 23505 + lottery_tickets_org_member_request_number_key → replay; 23505 + lottery_tickets_org_draw_member_number_key → number_taken; other 23505, other codes, non-objects → null` | 23505 mapping. |
| `› super-admin access returns 422 not_allowed and never calls pool.connect or pool.query` | GAM-03 *Who*; no side effect. |
| `route.test.ts › 400 invalid_request on bad JSON and on a validator refusal; getPool and buyTickets not called` | Contract. |
| `› 503 unavailable without a pool` | Contract. |
| `› 201 on a first buy, 200 on a replay, body = service value, Cache-Control no-store; called with ctx.scope and {sub, access, tier} from ctx` | Contract, R6 (scope from token). |
| `› ticket_cap body {code, cap: 500, remaining}; draw_closed body {code, next} (object and null); other refusals {code} with their status; never 401/403` | Extras; R7. |

DB (`pnpm test:db`), `src/server/lottery/buy.db.test.ts`. World: org with points on, SiLoteri on (price 10; no cap
setting exists), a selling draw from `insertDraw` (sales close ≥ 1 h ahead of `clock_timestamp()`), kiosk placed with
`placeKiosk` in room K, members checked in to seats in K with a `grant` balance, an injected `Positions`
(`createPositionStore`/`createMoveLimiter`/`createGridCache`, as `positions.db.test.ts:27-33`). Counts compared
before/after = `points_ledger` and `lottery_tickets` rows of the org.
| Test (file › name) | Covers |
|---|---|
| `purchase (db) › 3 numbers at price 10: 201; 3 tickets (status active, price_paid 10, request_id, ledger_id), 3 lottery_ticket rows (−10, ref = ticket id, actor = sub); charged 30; balance = grant − 30` | AC 6. |
| `› the price comes from the draw row: settings price changed to 50 after opening → still 10 per ticket` | OQ-268 snapshot. |
| `› an Admin-tier member can buy` | OQ-264. |
| `› no per-draw total: a second member buys after the first already holds 500 tickets in the draw (holdTickets) → 201` | OQ-257 "no limit on the draw's total". |
| `where (db) › standing at Chebyshev 2 from the kiosk (live entry) → 201; at 3 → 422 too_far, nothing written` | AC 1, OQ-275. |
| `› no position entry: seat spot within 2 → 201; seat spot at 3 → 422 too_far` (kiosk placed relative to the seat spot computed with `getRoomLayout` + `walkGrid`, as `positions.db.test.ts:81-86`) | "else their checked-in seat spot". |
| `› a stale entry (other presence id) near the kiosk while the seat spot is far → 422 too_far` | Stale positions ignored. |
| `› not checked in → 409 not_checked_in; checked in to another room → 422 not_checked_in_here; nothing written` | AC 1. |
| `› no kiosk placed → 409 no_kiosk; kiosk room disabled → 409 no_kiosk` | OQ-270. |
| `refusals (db) › points off → 409 points_off; SiLoteri off → 409 lottery_off (both with a selling draw)` | GAM-03 *Pay*. |
| `› unknown draw id → 404 not_found` | Contract. |
| `› number_taken (a held number); ticket_cap with cap 500 and remaining (holdTickets 499, then 2 numbers → remaining 1); price_changed (expectedPrice 11); not_enough_points (balance 29 for 3)` | AC 7. |
| `› super-admin access → 422 not_allowed` | GAM-03 *Who*. |
| `› every refusal above leaves ledger and ticket counts unchanged` | R7 "before any write". |
| `sales close (db) › draw past its sales close (1 minute before its draw time), before its draw time: the buy's settle opens the next draw; 409 draw_closed with next = that draw (id, drawNo, salesCloseAt, drawAt, ticketPrice; no number/salt/commitment/cap keys); a buy naming next.id → 201` (the fixture sets `sales_close_at` in the past and `draw_at` within the 1-minute window; no test assumes a 5-minute gap) | AC 8, GAM-02 sales close (OQ-261). |
| `› a settled draw id → 409 draw_closed` | AC 8. |
| `replay (db) › same requestId twice: second is 200 with the same ticket ids, numbers and charged; counts unchanged` | AC 2. |
| `› same requestId with different numbers or drawId → 200 with the first result` | "returns the first result". |
| `› replay after SiLoteri was switched off, after the draw's sales close, and after the member moved out of reach → 200 first result` | Replay before gates. |
| `› parallel: the same requestId sent twice at once → one 201, one 200, identical tickets; one set of rows` | AC 2. |
| `concurrency (db) › two members buy the same number in parallel → both 201` | "Other members may hold the same number". |
| `› one member, two parallel requests sharing a number → one 201, one 422 number_taken; rows of one request only` | AC 3. |
| `› cap race: holdTickets 498 (numbers 000–497), two parallel requests of 2 distinct numbers each from 498–999 → one 201, one 422 ticket_cap cap 500 remaining 0; held = 500; grant large enough for both` | AC 3, OQ-257. |
| `› balance race: balance 20, two parallel requests of 2 × 10 → one 201, one 422 not_enough_points; spend = 0, never < 0` | AC 4. |
| `settle and lock order (db) › a transaction holding the lottery advisory lock blocks the buy (waitForLockWait); after it commits the buy completes` | AC 9 (wait mode). |
| `› a due draw (draw time passed) with tickets is settled inside the buy's transaction (status settled, prize rows) and the buy goes to the selling draw named in the request` | Settle on buy. |
| `› a buy and a settleDue in parallel on a due draw: one settlement, the buy succeeds, no deadlock` | Lock order. |
| `signal (db) › a LISTEN client gets exactly {org, room: kiosk room, kind: "lottery"} after a first buy; none after a refusal or a replay` (a settle in the same call may add its own `lottery` signal; the test draw is not due) | AC 10. |
| `R6 (db) › org B's draw id from an org A member → 404 not_found; org A without a kiosk while org B has one → 409 no_kiosk; org B's tickets, ledger and draws unchanged` | AC 5. |

## Approach
1. **Lib first** (pure, with tests): `src/lib/lottery/near.ts`, `src/lib/lottery/buy-plan.ts`,
   `src/lib/validate/lottery-buy.ts`, the types appended to `src/lib/lottery/types.ts`, error codes + `next` field in
   `src/lib/api/error.ts`, copy in `src/ui/copy/api.ts`.
2. **Facts and time.** One `t = select clock_timestamp()` read after the locks (as SIM-215's `settleLocked`) for every
   draw comparison (`sales_close_at > t`; SIM-215 sets `sales_close_at = draw_at − 1 minute`, this ticket never
   computes the gap itself). The check-in work date uses `workDateUtc7(new Date())` like `setOwnPosition`
   (`positions.ts:151`).
3. **`src/server/lottery/near.ts`** `checkKioskReach(c, scope, sub, tier, memberId, kiosk, now, deps)`:
   1. Active check-in, the same rule as `setOwnPosition` (`positions.ts:147-150`): `select p.id, p.seat_id, s.room_id,
      r.layout_version, ${CHECKED_IN_AT} as checked_in_at from ${PRESENCE_FROM} where p.org_id = $1 and p.member_id =
      $2 and ${activeWhere("$3")} order by p.checked_in_at desc limit 1`. None → 409 `not_checked_in`; `room_id !==
      kiosk.roomId` → 422 `not_checked_in_here`.
   2. `entry = deps.store.get(scope.orgId, kiosk.roomId, memberId)`; if `memberTile` accepts it (same presence, same
      layout version) use its tile, with no further query.
   3. Otherwise the seat spot: `readLayoutRows(c, scope, sub, kiosk.roomId, tier)` (`src/server/layout/layout.ts:65`,
      takes the transaction client), `walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes).spots
      [seatId]` (as `positions.ts:74-77`). Null layout or no spot → 422 `too_far` (no position the server can see).
   4. `isNearKiosk(tile, {x: kiosk.tileX, y: kiosk.tileY, w: 1, h: 1})` (kiosk is 1 × 1, LAY-07 / SIM-218) else 422
      `too_far`. Never logs tiles.
4. **`src/server/lottery/buy.ts`** `buyTickets(pool, scope, {sub, access, tier}, input, deps = getPositions())`:
   1. `access === "super_admin"` → 422 `not_allowed` (no query).
   2. `withTx(pool, async (c) => …)` (`src/server/db/tx.ts:10`):
      a. Member: `select id from members where org_id = $1 and sub = $2 and status = 'active'`; none → 409
         `not_checked_in` (a member who cannot be checked in; `positions.ts:131-138`).
      b. **Lock order (SIM-215 A5, repeated here as the rule):** `lockLottery(c, scope, "wait")` → `settleLocked(c,
         scope)` → `lockMemberForCharge(c, scope, memberId)` (`music-charge.ts:37-44`). Never take the member row
         before the lottery lock (a concurrent settle would deadlock).
      c. `t = clock_timestamp()`.
      d. **Replay first** (before any gate): `select t.id, t.number, t.price_paid, t.draw_id, d.draw_no from
         lottery_tickets t join lottery_draws d on d.org_id = t.org_id and d.id = t.draw_id where t.org_id = $1 and
         t.member_id = $2 and t.request_id = $3 order by t.number`. Rows → return `{replay: true, value}` (status 200;
         `charged = Σ price_paid`, `balance` from `readMemberBalance`); write nothing, no signal.
      e. Gates, in this order, each a read only: `points_settings.enabled` (no row = off) → 409 `points_off`;
         `lottery_settings.enabled` (no row = off) → 409 `lottery_off`; `findKiosk(c, scope)` null or
         `roomDisabled` → 409 `no_kiosk`; the named draw `select id, draw_no, status, sales_close_at, ticket_price
         from lottery_draws where org_id = $1 and id = $2` (explicit columns; never `number`/`salt`; no `ticket_cap`,
         which no longer exists) none → 404 `not_found`; `status <> 'open' or sales_close_at <= t` → 409
         `draw_closed` with `next` = `select id, draw_no, sales_close_at, draw_at, ticket_price … where org_id = $1 and
         status = 'open' and sales_close_at > $t order by draw_at limit 1` (or null); `checkKioskReach(...)`; then held
         numbers `select number from lottery_tickets where org_id = $1 and draw_id = $2 and member_id = $3` (at most
         500 rows) and `spend = readMemberBalance(c, scope, memberId).spend` (`balance.ts:22`) → `planPurchase(...)`
         (the 500 limit lives there, from `LOTTERY_MAX_TICKETS_PER_MEMBER`; nothing counts the draw's total).
      f. **Writes** (only after every gate passed): `ids = numbers.map(() => randomUUID())`; one set-based ledger
         insert (`insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor) select $1, $2,
         -$3::int, 'lottery_ticket', x.id::text, null, $4 from unnest($5::uuid[]) as x(id) returning id, ref`, modelled
         on `writeMusicRefunds` `music-charge.ts:129-139`, **without** `on conflict` so a conflict throws); then one
         ticket insert `insert into lottery_tickets (org_id, id, draw_id, member_id, number, price_paid, request_id,
         ledger_id) select … from unnest($ids::uuid[], $numbers::smallint[], $ledgerIds::uuid[])` (ledger id matched
         by ref = ticket id); both stay set-based so a 500-ticket buy is two statements; `notifyRoom(c, scope,
         kiosk.roomId, "lottery")` (`notify.ts:11-23`, delivered on commit). Return 201 with `balance = spend − total`.
   3. Around `withTx`: `catch (e)`: `conflictKind(e) === "replay"` (23505 on
      `lottery_tickets_org_member_request_number_key`; the transaction already rolled back, nothing charged) → re-run
      the replay read (step d) on the pool and return 200; `=== "number_taken"` (23505 on
      `lottery_tickets_org_draw_member_number_key`) → 422 `number_taken`; else rethrow (→ 500 from `withAuth`). Both
      are belt-and-braces: the org lottery lock and the member row lock already serialise the same member's buys.
5. **Route** `src/app/api/lottery/tickets/route.ts`: `readJson` (`src/server/request/read-json`) → 400
   `invalid_request`; `validateBuyTicketsBody` → 400; `getPool()` or 503; `buyTickets(pool, ctx.scope, {sub: ctx.sub,
   access: ctx.access, tier: ctx.tier}, v.value)`; ok → `Response.json(value, {status: replay ? 200 : 201, headers:
   NO_STORE})`; `ticket_cap` / `draw_closed` → hand-built `ApiErrorBody`; else `apiError(status, code)`. A 500-number
   body is about 4 KB; check `readJson`'s size limit accepts it (if it is smaller, record it as a follow-up rather than
   touching `src/server/request/**`).
6. Format, then the checks; `pnpm test:db` against the local Postgres with SIM-214's migration applied.

Rules: **R1** route → `@/server/lottery/*` → `@/server/{layout,presence,points,realtime,db}`, `@/lib/*`; lib files
import only lib; every new server file starts with `import "server-only"`. **R3** no logging of numbers, request ids or
positions; no secret read (the draw's `number`/`salt` are never selected by this ticket). **R4** only the listed files.
**R5** tests above. **R6** every statement through `orgQuery` with `org_id = $1` and joins on `org_id`; the advisory key
(SIM-215) contains the org; the position store is read with `scope.orgId`; `members.tier` is never read. **R7** the
handler never returns 401/403; all refusals are 404/409/422 and decided before the first write; the only post-write
failure path is a thrown error that rolls back (500 or the 23505 mappings, which charge nothing). **R2** not applicable.

## Specialist input used
- `consult-architecture.md` §1 *Buy* lock order (lottery lock → settle → member row), gates before writes, `lottery`
  room signal: **adopted**. "One ledger row per buy request covering N tickets, ref = request id" and
  `findLedgerRowByKey` replay: **rejected** — spec §4 (174), GAM-03 *Pay* and D210 (e) say one row per ticket, ref =
  ticket id; SIM-214 enforces it (`lottery_tickets_org_ledger_key`). Replay uses `request_id` on tickets instead.
- §2 proximity: server-side Chebyshev from the PRE-09 entry, else the seat tile, check-in in the kiosk room: **adopted**;
  measured to the 1 × 1 kiosk tile (OQ-275). Code name `not_near_kiosk`: **rejected** (spec: `too_far`). Single-instance
  and "destination tile, not walked path" trust risks: **accepted** as stated in the ticket (Assumption A6).
- §4 refusal names `lottery_disabled`, `insufficient_cookies`, `draw_cap_reached`: **rejected** (spec names). Any
  consult wording about an Admin or per-draw cap: **superseded** by OQ-257 (fixed 500 per member per draw, 2026-12-16).
- `consult-api.md` spec-vs-ticket table (spec refusal codes, ticket row per ticket, distinct numbers): **adopted**.
  Replay check first, before gates; never throw on a replay; 23505 → `number_taken` with rollback first: **adopted**
  (plus 23505 on the request key → read back, per the caller's rule). Route-file shape, `no-store`, `force-dynamic`:
  **adopted**. Extras via hand-built body (not extending `apiError`, which is in the High path `src/server/http/**`):
  **adopted**.
- `consult-api.md` "body errors 422 `invalid_request`" and "duplicates inside the request 422 `number_taken`":
  **rejected** — the codebase answers malformed bodies 400 `invalid_request` (`src/app/api/kudos/route.ts:16`), and a
  duplicate inside one request is a malformed body (the UI's Random never produces one); `number_taken` keeps its spec
  meaning "already held in this draw".
- `consult-api.md` `BuyRequest`/`BuyResponse` shape: **adopted** with `drawNo` added and per-ticket `pricePaid`;
  validator file named `lottery-buy.ts` (caller assignment) instead of `lottery.ts`; `src/server/lottery/proximity.ts`
  named `near.ts` (caller assignment).

## Assumptions
- **A1 SIM-214 schema (no migration here).** `lottery_settings (org_id, enabled, …)` with no cap column;
  `lottery_draws (org_id, id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, status open|settled, …)` with
  no `ticket_cap` column (dropped per OQ-257 / D210 amended); `lottery_tickets (org_id, id, draw_id, member_id, number
  smallint, price_paid 1..1000, request_id uuid, ledger_id, status active|won|lost, created_at)` with
  `lottery_tickets_org_draw_member_number_key unique (org_id, draw_id, member_id, number)`,
  `lottery_tickets_org_member_request_number_key unique (org_id, member_id, request_id, number)`,
  `lottery_tickets_org_ledger_key unique (org_id, ledger_id)`, FK `lottery_tickets_ledger_fkey (org_id, ledger_id) →
  points_ledger (org_id, id)`, the append-only guard `lottery_tickets_guard`; ledger source `lottery_ticket` (negative
  sign check, in `SPEND_SOURCES`/`NOT_EARNED_SOURCES`, not reversible); `map_items` row `kiosk.lottery` and
  `layout_fixtures_org_kiosk_lottery_key`. Ledger rows are inserted before tickets (FK order, SIM-214 test "insert order
  ledger → ticket"). The 500 limit is enforced in code under the locks, not by a DB constraint.
- **A2 SIM-215 relied on.** `lockLottery(c, scope, "wait")`, `settleLocked(c, scope)`, `findKiosk(c, scope) →
  {roomId, roomCode, roomName, tileX, tileY, roomDisabled} | null` (`src/server/lottery/{settle,kiosk}.ts`); the
  `lottery` room signal kind in `src/lib/realtime/signal.ts`; `src/lib/lottery/types.ts` (append only) exporting
  `LOTTERY_MAX_TICKETS_PER_MEMBER = 500`; the schedule with sales close 1 minute before `draw_at` (OQ-261);
  `src/test/db/lottery.ts` fixtures (`enablePoints`, `lotterySettings`, `insertDraw`, `buyTicket`, `placeKiosk`, none
  taking a cap); `formatNumber` in `src/lib/lottery/commit.ts` if present. SIM-215's A5 is this plan's lock rule:
  **lottery advisory lock (wait) → `settleLocked` → member row `for no key update`**. If SIM-215 lands with other
  names, adapt the calls, not the order. SIM-217 must be rebased onto SIM-215's merge (Depends on).
- **A3 SIM-218 relied on / hotspots.** SIM-218 adds `"kiosk_limit"` to `src/lib/api/error.ts:31` and
  `src/ui/copy/api.ts:33`, and `KIOSK_KEY = "kiosk.lottery"` in `src/lib/sprites/kiosk.ts`; SIM-215 also defines
  `LOTTERY_KIOSK_KEY` in `types.ts`. This ticket uses neither key directly (it goes through `findKiosk`). The six new
  codes are inserted after `"price_changed"` (line 151), away from SIM-218's line, to keep the rebase conflict trivial;
  SIM-216 may add `invalid_settings` in the same file. The kiosk footprint is 1 × 1 (SIM-218 / LAY-07).
- **A4 Refusal order.** `not_allowed` → (replay) → `points_off` → `lottery_off` → `no_kiosk` → `not_found` →
  `draw_closed` → `not_checked_in` → `not_checked_in_here` → `too_far` → `number_taken` → `ticket_cap` →
  `price_changed` → `not_enough_points`. The spec fixes only the *Where* order; `points_off` comes before `lottery_off`
  because points off implies SiLoteri off and names the actual cause.
- **A5 `expectedPrice` / `price_changed` (decided).** Kept by Ming at the 2026-12-16 approval round ("giữ", ticket.md
  Notes): optional per-ticket `expectedPrice`, 409 `price_changed` on mismatch (as the music flow
  `lounge.ts:433-436`). A draw's price never changes (OQ-268), so it only fires for a stale client.
- **A6 Position trust** (ticket technical note, consult §2): positions are per process (single instance, §8); a restart
  falls back to the seat spot; the server trusts the destination tile, not the walked path. Accepted; the PR
  description states it.
- **A7 Ticket text vs spec (flagged).** The ticket's codes `lottery_disabled`, `not_near_kiosk`, `draw_cap_reached` and
  "one `lottery_ticket` ledger row per request (ref = request id)" conflict with GAM-03 and §4; the spec wins. No spec
  edit is needed.
- **A8 Replay response.** The replay body repeats the first result's tickets and `charged`; `balance` is the current
  spend balance (it may have changed since). Replay ignores the new body's numbers and draw (GAM-03 "returns the first
  result").
- **A9 Throughput.** The org-wide advisory lock serialises every buy and settle of one org for the length of a buy
  transaction (a few short queries, plus a layout read when the member has no live position; a 500-ticket buy is still
  two set-based inserts). Acceptable for office-size orgs; no change.

## Blocking questions
None.

## Split proposal
None required. Estimate ~1,400 changed lines, about two thirds tests; production code ~550 (lib ~170, validator ~60,
`near.ts` ~90, `buy.ts` ~200, route ~50). If the reviewer wants smaller diffs, the safe split is (a) lib (`near`,
`buy-plan`, types), validator, error codes + copy, `src/server/lottery/near.ts` and their tests; (b) `buy.ts`, the
route and the DB tests. This plan covers both.
