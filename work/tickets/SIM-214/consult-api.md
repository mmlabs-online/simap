# SIM-215/SIM-217 API consult

## SiLoteri API consult for SIM-215 and SIM-217 (read-only)

### Findings

**1. The ticket text, the architect consult and the spec disagree. The spec wins (CLAUDE.md), so the planners need to settle this first.**

| Topic | Spec | Ticket / consult | Use |
|---|---|---|---|
| Ledger source for prizes | `lottery_prize` (§GAM-02, spec ~2625, 2720, 2997) | consult says `lottery_win` | `lottery_prize` (SIM-215 ticket scope also says `lottery_prize`) |
| Ticket ledger row | one row per ticket, ref = ticket id (spec:174, GAM-03 "Pay") | SIM-217 and consult: one row per request, ref = request id | See the recommendation under "Idempotency" |
| Duplicate numbers | unique (org, draw, member, number); the same member cannot hold a number twice (OQ-257) | consult open question 1 | Spec. SIM-217 already says "distinct numbers". |
| Refusal codes | `lottery_off`, `points_off`, `no_kiosk`, `not_checked_in`, `not_checked_in_here`, `too_far`, `number_taken`, `ticket_cap` (with `remaining`), `draw_closed` (with next draw), `not_enough_points`, `not_allowed` (super-admin grant account) (GAM-03, spec 3204-3220) | SIM-217 lists `lottery_disabled`, `not_near_kiosk`, `draw_cap_reached`, `price_changed` | Spec names. Add `price_changed` only because the music flow has it and the ticket asks for it. The spec has no `expectedPrice` field, so this needs a planner decision. |
| Commitment | SHA-256(`orgId:drawNo:number3:saltHex`), a random number plus a random salt, both stored (spec 3160-3164) | consult says `sha256(seed‖draw_id)` and HMAC | Spec. Reveal `number` and `salt`. Draw tables hold `number` and `salt`; a "seed" is not in the spec. |
| Sales close | 5 min before the draw; the next draw opens at that moment (GAM-02, OQ-261) | consult's settle step 6 | Spec. This affects the settle design: see "Settle triggering". |

Check that `src/lib/api/error.ts` (lines 8-20, 77, 135, 150-151) already has `invalid_request`, `not_found`, `not_allowed`, `not_checked_in`, `points_off`, `not_enough_points` and `price_changed`. All other SiLoteri codes are new in `API_ERROR_CODES`. The body shape is `{error:{code, ...extras}}` via `apiError(status, code)` (`src/server/http/respond.ts:5`). It sets no-store itself. `ApiErrorBody` (error.ts:178-192) carries extras such as `remaining`. `ticket_cap` needs `remaining` there. `draw_closed` needs a next-draw field, and `apiError` takes only a code. Either extend `apiError` with an optional extras argument or build the `Response.json` by hand.

**2. Auth and R7 evidence**
- `withAuth(handler, {tier})` (`src/server/http/with-auth.ts:49-123`) produces every 401, 403 and `member_deactivated` before the handler runs (lines 68-100). A thrown error becomes 500 `internal` (115-119). The handler never has to return 401 or 403.
- Super-admin grant accounts (D86) have no member row. For non-GET methods the wrapper writes an access-audit row first (101-112).
- Domain refusals inside the handler are 409 or 422 (as in `src/app/api/music/tracks/route.ts:33`). The member check must therefore return 422 `not_allowed`, not 403.
- `src/app/api/points/me/route.ts:11-19`: `dynamic = "force-dynamic"`, `NO_STORE = {"Cache-Control":"no-store"}`, `getPool()`, 503 `unavailable` when there is no pool, `tier: "user"`.

**3. Spend template** (`src/server/points/music-charge.ts`)
- `lockMemberForCharge` (37-44) runs `select 1 from members … for no key update`.
- `planOf` (46-55) reads the balance, then the pure plan returns `price_changed` or `not_enough_points` (`src/lib/points/music-charge.ts:27-28`).
- `insertLedgerRow` returns `{inserted:false}` on a key conflict; `findLedgerRowByKey(db, scope, memberId, source, ref)` (`src/server/points/ledger.ts:41-77`) reads the original. `chargeMusic` throws on a conflict (77). For the lottery, a conflict must be a replay, not an error.
- Prize and refund writers follow `writeMusicRefunds` (122-147): a set-based insert with `actor 'system'` and `on conflict do nothing`. That one joins `members m … status='active'`. The lottery prize writer must NOT filter on `status = 'active'` (D210, OQ-274: deactivated winners are paid).
- Request-id validation: `isCanonicalUuid` (see `src/lib/validate/announcement.ts:43`). The body is validated strictly: exact keys, a lowercase canonical UUID, else 422 `invalid_request`.

**4. Realtime and positions**
- `notifyRoom(c, scope, roomId, kind)` (`src/server/realtime/notify.ts:11-23`) takes a transaction client and `pg_notify` is delivered on commit. `RoomSignalKind` in `src/lib/realtime/signal.ts` needs `'lottery'`. SIM-215 owns this, since it sends the settle signal.
- `getPositions().store.get(org, room, memberId)` (`src/server/realtime/positions.ts:50-56`) returns the entry or null. It lives in memory, is single instance only, is per `org:room:member`, and expires with the work date. A null result means the member is at their seat tile. This is for SIM-217.

### Recommendations

**Endpoints** (all under `src/app/api/lottery/`; each route file is only withAuth, validate, call `src/server/lottery/*`, respond. R1: route → server → lib.)

| Method and path | Ticket | Tier | Purpose |
|---|---|---|---|
| `GET /api/lottery` | SIM-215 | user | State: settings public values, open draw, last 10 results, the caller's own tickets, kiosk location. Settles first. |
| `POST /api/lottery/tickets` | SIM-217 | user (domain `not_allowed` for a super-admin account) | Buy. |
| `GET /api/lottery/draws?before=<seq>` | SIM-215, optional | user | Cursor pagination of settled draws, if the planner wants more than 10. |

No separate verify endpoint. Verification is pure client or lib: `verifyDraw({orgId, drawNo, number, salt, commitHash})` in `src/lib/lottery/` (spec GAM-05 expands number, salt and hash on each result). The 10-result page is `order by seq desc limit 10` (OQ-278). A `before` cursor is optional; the default is the last 10 only. The own-ticket history for My Portal (last 10 draws) can ride the same GET (`myTickets` per result) or a `GET /api/lottery/me`. That belongs with SIM-219/220 UI tickets, not 215/217.

**DTOs** (in `src/lib/lottery/types.ts`, pure, imported by both routes and UI)
- `LotteryStateDto` = `{ serverNow, enabled, pointsOn, settings:{intervalHours, price, cap, showNames}, kiosk:{roomId, tileX, tileY, w, h} | null, draw: {id, seq, opensAt, closesAt (the draw time), salesCloseAt, jackpot, ticketPrice, ticketCap, commitHash, myTickets: string[3-digit], remainingCap} | null, results: ResultDto[≤10], settling?: boolean }`.
- `ResultDto` = `{ seq, drawTime, number, salt, commitHash, winnerCount, prize, winners?: displayName[] (only when showNames), carryOut }`. Number and salt appear only when `status='settled'`; the open draw DTO has no `number` or `salt` field at all (GAM-07: the API never returns an unrevealed number; unit-test this).
- `BuyRequest` = `{ requestId: uuid, drawId: uuid, numbers: string[] (each /^\d{3}$/, 1..cap, distinct), expectedPrice?: number|null }`.
- `BuyResponse` = `{ drawId, tickets: [{id, number, price}], charged, balance }`, 201 on first write, 200 on replay (same body).
- Validator at `src/lib/validate/lottery.ts`. It rejects extra keys and non-canonical uuids with 422 `invalid_request`, and duplicate numbers inside the request with 422 `number_taken`. Do not trust a client price: price comes from the draw row (price and cap are copied onto the draw at opening, OQ-268).

**Idempotency**
- Key: the ledger key is `(org, member, source, ref)`, with no change to the schema. Spec says ref = ticket id and one ledger row per ticket, but a replay must find the first result using the request id. Recommended resolution for the planner: store `request_id` on the ticket rows (spec 174 already lists "purchase request id (D168)"), one ledger row per request or per ticket as spec says, and replay is "select tickets where member and request_id". Put `unique (org_id, member_id, request_id, number)` on tickets. If the SIM-217 planner prefers one ledger row per request with ref = request id (as the ticket says), spec 174 and GAM-03 "Pay" must be amended in the same PR. Do not silently diverge.
- Order inside the transaction: lock, then check replay FIRST (before gates), so a retry after the draw closed still returns the first result, not a refusal. On a replay write nothing and send no signal.
- Never throw on `inserted:false`; return the stored tickets.

**R7 and refusal ordering (SIM-217)**
All refusals are decided inside the transaction after the locks and before any insert. Suggested order, matching spec:
1. Validate body (422 `invalid_request`), before `getPool`. `ctx.access==='super_admin'` gives 422 `not_allowed`.
2. Begin transaction. Take the lottery lock, then settle if due, then the member row `for no key update` (the lock order in SIM-217; always lottery lock before member row, so concurrent buy and settle cannot deadlock).
3. Replay check.
4. Gates: points off 409 `points_off`; lottery off 409 `lottery_off`; no kiosk 409 `no_kiosk`; `drawId` not the open draw or sales closed 409 `draw_closed` (extras: next draw); no active check-in 409 `not_checked_in`; other room 422 `not_checked_in_here`; too far 422 `too_far`; duplicates held 422 `number_taken`; cap 422 `ticket_cap` (extras `remaining`); `price_changed` if used; balance 422 `not_enough_points`.
5. Writes: ledger row(s), ticket rows, `notifyRoom(kioskRoom,'lottery')`, commit.
A unique-violation race (23505 on tickets) means a concurrent same-member insert. This can't normally happen under the member row lock, but map 23505 to 422 `number_taken` rather than letting it become a 500 as a belt-and-braces measure. Roll back first so nothing is charged.

**Settle triggering (SIM-215)**
- `src/server/lottery/settle.ts`, `settleDue(pool, scope, now?)`. Fast path: one unlocked indexed read `select closes_at from lottery_draws where org_id=$1 and status='open'` (primary-key/partial-index read). If not due, return without a transaction. Then `pg_try_advisory_xact_lock(hashtextextended('simap.lottery:'||org,0))` in a transaction; if the lock is busy, return `{settling:true}` (do not wait) from GET paths. POST buy must wait for the lock (blocking `pg_advisory_xact_lock`), because it needs the settled state to decide.
- Due time: the spec says sales close 5 min before the draw and the next draw opens at that moment. That means "due" has two events, (a) sales close (next draw opens, still a draw time in the future) and (b) draw time (settle). Check this against the architect's settle step 6; the consult treats `closes_at` as one boundary. The planner should define in `src/lib/lottery/schedule.ts` exactly: `salesCloseAt = drawTime - 5min`, and buy uses `now < salesCloseAt`. A purchase after sales close, before settle, goes to the next draw that must already exist. Simplest consistent model: at draw time T the draw settles; the "open for sales" draw is the one whose `salesCloseAt` is in the future. So at most two draws are unsettled (one closing, one selling). Partial unique index "one open draw" from the consult must become "one selling" or be dropped. Flag this to the planner.
- Use `clock_timestamp()` after getting the lock. Within the lock, loop over due draws in order (catch-up), one transaction, `where status='open'` guard.
- Settle is a side effect after auth, allowed by R7. Nothing after it returns 401/403. Settle failures must not fail the read: in GET, catch, log `{event:"lottery_settle_failed"}` (no seed, number or salt, R3), and serve the current state.
- `GET /api/lottery` calls `settleDue` first, then reads state.

**`GET /api/points/me` without slowing it**
- Hook the due check after the balance read is computed, or concurrently. Recommended: call `void`-free `await maybeSettle(pool, ctx.scope)` that does only the one cheap read when not due, and when due uses the try-lock and runs bounded work. Do not await the full settle on the balance response path if it is due: start it with `settleDue(...).catch(log)` without awaiting, then return the balance (the balance is read before it, so the response is consistent; the prize shows on the next read). Caveat: a floating promise is fine on a long-lived Node server (`pnpm start` standalone), but any settle must not depend on the request's lifetime. The simpler alternative is to await it behind the try-lock; the risk is added latency at draw time for whoever is first. Recommend the non-awaited variant, with the nuance that the member's own winning prize then appears one refresh later.
- The route file change is three lines in `src/app/api/points/me/route.ts:11-19`; keep the logic in `src/server/lottery/settle.ts` (an exported `settleDueQuietly`). Keep it a no-op when points are off and no pending draw exists. Note spec says settlement keeps working with SiLoteri or points off while a draw with tickets exists, so the cheap read must not be gated on enabled.
- Dependency note: `readOwnBalance` returns early `POINTS_OFF` (history.ts:108). Settle must run before that return, or a pending draw would never settle through this path while points are off.

**Caching**
`export const dynamic = "force-dynamic"` and `Cache-Control: no-store` on every lottery response (success and error; `apiError` already sets it for errors). Never send ETag or public caching, because the state includes `serverNow` and the caller's own tickets.

**Privacy and R6**
- Every query through `orgQuery` with the token-scoped org; the advisory key contains the org id; draw ids in a request are looked up with `org_id = $1`, so another org's draw returns 404 `not_found` (the spec says "another org's draw 404").
- Never return other members' ticket numbers or counts. The only count is the open draw's ticket count for the Gaming page (SIM-216; Admin only).
- Winner names only when `showNames`; no loser lists.
- Seed/number/salt: never log, never in signals (the `lottery` signal is data-free, D93), never in the open-draw DTO. Cache nothing.

**Pagination (history)**
Fixed last 10 on `GET /api/lottery`, `order by seq desc limit 10`, using the `(org_id, closes_at desc)` index. If the planner wants paging, `?before=<seq>&limit<=10`, response `{results, nextBefore|null}`. OQ-278 says 10 and no full history in P1, so recommend not building the cursor.

**Split between the tickets**

SIM-215 (engine, schema, state read):
- Migration(s): `lottery_draws`, `lottery_tickets`, ledger source/sign widen, notification kind widen if the result notification is included. The schema must contain the columns SIM-217 needs (`request_id` on tickets, unique indexes) so 217 does not need its own migration. If 217 needs a migration it will conflict on ordering.
- `src/lib/lottery/`: `schedule.ts`, `draw.ts` (commit/verify, rejection sampling), `jackpot.ts`, `types.ts` (all DTOs including `BuyRequest`/`BuyResponse` types so both agree), plus `near.ts` is better placed with 217.
- `src/server/lottery/settle.ts`, `state.ts` (read model), the `lottery` signal kind, `GET /api/lottery`, and the `/api/points/me` hook.
- Needs from the ticket text: "one result notification per ticket holder (system actor)", with a note that the `lottery_*` notification kind belongs to this PR's migration (architect L6 splits it out; if SIM-215 says it writes notifications, the kind widening migration must be in 215).
- DB tests: concurrent settle once, idempotent payout, off-while-open.

SIM-217 (buy):
- `src/lib/lottery/near.ts` and test, `src/lib/validate/lottery.ts` (buy body only) and test, new error codes in `src/lib/api/error.ts` for the buy refusals (215 adds only codes for its own paths, if any, e.g. none).
- `src/server/lottery/buy.ts` (lock order, gates, ledger and ticket writes, replay), `src/server/lottery/proximity.ts` (kiosk lookup, check-in room via the same query as `setOwnPosition`, positions store read).
- `POST /api/lottery/tickets` route. It depends on 215's `settleDue`, the tables and the signal kind. Strict ordering: 215 merges first (ticket says Depends on).
- DB tests: concurrent buys not overspending, cap and duplicate numbers under concurrency, replay charges once, cross-org 404, refusals before writes.

To avoid overlap: the planner should declare that `src/lib/lottery/types.ts` and the `lottery` signal kind are 215-owned, and that the kiosk-location lookup (`layout_fixtures` with `sprite_key='lottery_kiosk'`, plus the room) is a single shared helper in `src/server/lottery/kiosk.ts` created in 215 (the GET state needs it for `kiosk`) and reused by 217. Also confirm the kiosk fixture (architect L3) is merged or stubbed; neither ticket lists it, and 217 cannot be tested for `no_kiosk` or `too_far` without a way to seed a kiosk row in DB tests.

### Risks
- Ledger shape mismatch between spec and tickets (above); this is the largest source of rework if unresolved.
- Sales-close model (two unsettled draws) conflicts with the architect's "one open draw" partial unique index; decide before the migration is written.
- Positions are in memory and single-instance (`positions.ts:31-34`); the proximity check is only as trustworthy as that (consult accepted this, and it must be stated in the PR description).
- Not awaiting settle in `/api/points/me` means a draw settled that way is invisible on that same response; acceptable, but write it down.
- A settle that fails midway rolls back whole; ensure no `pg_notify` is sent outside the transaction (notifyRoom takes the transaction client).
- `apiError` has no extras parameter; building bodies by hand risks inconsistent error shapes.
- Security review applies to both: seed or number leakage via logs, error bodies, or the state DTO of the open draw.

### Open questions
1. Ledger shape: one ledger row per ticket (spec) or per request (ticket)? Who amends the spec if per request?
2. Is `expectedPrice` / `price_changed` in the buy body at all, since the spec's refusal list omits it but SIM-217 lists it?
3. Does `GET /api/points/me` await a due settle, or fire and forget?
4. Is the result notification (and its kind widening migration) in 215 (ticket text says yes) or in the later L6 ticket (architect plan)?
5. Which ticket seeds or defines the kiosk fixture needed for 217 tests?

Key files: /home/user/simap/src/app/api/points/me/route.ts, /home/user/simap/src/server/http/with-auth.ts, /home/user/simap/src/server/http/respond.ts, /home/user/simap/src/lib/api/error.ts, /home/user/simap/src/server/points/music-charge.ts, /home/user/simap/src/server/points/ledger.ts, /home/user/simap/src/server/points/history.ts, /home/user/simap/src/server/realtime/notify.ts, /home/user/simap/src/server/realtime/positions.ts, /home/user/simap/src/lib/validate/announcement.ts, /home/user/simap/docs/spec-v1.md (GAM-02 at 3155-3198, GAM-03 at 3200-3224, GAM-07 at 3268-3274).
