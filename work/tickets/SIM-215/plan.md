Status: READY

# Plan — SIM-215: SiLoteri draw engine: settle on request, split, ceiling, commit-reveal

> **Amended 2026-12-16 after the approval round** (batch 2026-12-16-2; ticket.md Notes, D210 (g)–(k), spec GAM-01,
> GAM-02, §4 Lottery rows, OQ-257, OQ-261, changelog 2026-12-16). (1) Sales close **1 minute** before the draw, and on
> enable/re-enable the first draw is the first slot **more than 1 minute** away (was 5): constant
> `LOTTERY_SALES_CLOSE_MS = 60_000`, schedule logic, boundary tests at exactly 1 minute, `jackpotPending` wording.
> (2) No ticket cap setting: SIM-214 drops `ticket_cap` from `lottery_settings` and `lottery_draws`; the cap is removed
> from draw opening, the settle/state SQL, the DTOs and `GET /api/lottery`. A fixed
> `LOTTERY_MAX_TICKETS_PER_MEMBER = 500` (per member per draw) is exported from `src/lib/lottery/types.ts` and exposed
> as `maxTicketsPerMember` plus the caller's `myRemaining` for the selling draw; SIM-217 enforces it. Everything else is
> unchanged.

## Scope summary
Sources: `docs/spec-v1.md` §4 rows 172-174, GAM-01 (3130-3154), GAM-02 (3156-3199), GAM-03 *Pay* and *What* (3207-3218),
GAM-05 (3247-3258), GAM-06 (3262-3266), GAM-07 (3268-3274), NTF-01 *SiLoteri result* (1500-1504), PTS amendments (2625,
2720-2723, 2997), OQ-257…OQ-279 (4477-4575), changelog 2026-12-16 (4589); `work/decisions.md` D210 (amended twice on
2026-12-16, (a)–(k)). The spec wins over the ticket and the consults (CLAUDE.md); deviations are listed under Specialist
input.

- GAM-02 *Schedule* (3157-3160): "While enabled, the org has one draw open for sales. Draw times are aligned slots of the
  draw interval counted from 00:00 UTC+7 … On enable the first draw time is the first slot more than 1 minute away
  (OQ-261). Sales close **1 minute** before the draw time (OQ-261); at that moment the next draw opens for sales, so a
  purchase after the close goes to the next draw."
- OQ-261 (4502-4503): "sales close 1 minute before the draw (fixed); at that moment the next draw opens; on enable the
  first draw is the first slot more than 1 minute away." D210 (g) same.
- GAM-02 *Commit-reveal* (3161-3165): "When a draw opens the server picks its number with a cryptographic random generator
  (uniform 000–999) and a random salt, stores both, and publishes only the commitment SHA-256(`<org id>:<draw no.>:<number
  as 3 digits>:<salt hex>`). At draw time the number and salt are revealed with the result … Nobody, Admins included, can
  read the number before draw time through simap; the drawn number never depends on the tickets sold."
- GAM-02 *Jackpot* (3166-3171): "jackpot = carry in + the seed added (starting jackpot, only for the first draw after
  enabling and the draw after a win) + every active ticket's price paid in the draw. With no winning ticket the whole
  jackpot carries into the next draw. With winning tickets … each gets floor(jackpot ÷ winning tickets) as one
  `lottery_prize` ledger row per winner (ref = draw id), the remainder carries into the next draw, and the next draw adds
  the seed again (OQ-259, OQ-260)."
- GAM-02 *Ceiling* (3172-3177): "every jackpot value (carry in, seed plus remainder, the draw's jackpot and the carried
  jackpot) is capped there [99,999,999]. Once the jackpot is at the ceiling, ticket revenue no longer adds to it … the part
  of the revenue above the ceiling is not carried anywhere … The ceiling is a constant in code."
- GAM-02 *Settlement without a scheduler* (3178-3185): "settled lazily by the first request that sees it past its draw
  time: any SiLoteri read or write, the Gaming page, and the own balance read (`GET /api/points/me`, BUG-024) … Missed
  draws settle in order in one pass (a draw with no tickets settles with no winner). Settlement runs under a per-org lock
  in one transaction with its prize rows, ticket statuses, notifications (GAM-06) and the next draw's opening; it is
  idempotent (a draw settles once) and sends a data-free `lottery` signal (D93) so viewers re-read."
- GAM-02 *Off* (3186-3192): "Disabling SiLoteri or points stops new purchases only. Draws that already have tickets settle
  at their draw time and pay out normally; settlement keeps working while off … and writes prize rows even while points
  are off … After the last such draw no new draw opens until SiLoteri is on again; re-enabling opens a draw at the first
  slot more than 1 minute away, with the carried jackpot and no new seed unless the last draw was won. Nothing is ever
  cancelled or refunded."
- GAM-02 *Deactivated members* (3193-3195): "Tickets of a member deactivated after buying still play; a winning one is
  paid to their ledger like any other."
- GAM-02 *Tests* (3196-3199): "Unit tests … slot alignment per interval and across UTC+7 midnight, the sales-close boundary,
  the commitment format, jackpot carry, seed after a win and on first enable, the split floor and remainder, the
  99,999,999 ceiling (revenue above it dropped, seed plus remainder capped), catch-up of several missed draws, and
  settlement after SiLoteri or points were switched off. DB tests for one settlement under two parallel requests."
- GAM-01 (3135-3136): "There is no ticket-cap setting: the only limit is a fixed 500 tickets per member per draw
  (OQ-257)." GAM-01 (3139-3142): "each draw copies the price when it opens … A new interval sets the time of the next
  draw to open (the first aligned slot of the new interval after the current draw time); the open draw keeps its time. A
  new starting jackpot applies at the next reset". GAM-01 (3152-3153): "Any member may read the public values (on/off,
  interval, price, show names)".
- OQ-257 (4482-4483) / D210 (i): "no limit on the tickets a draw sells and no Admin cap setting; a fixed limit of 500
  tickets per member per draw". §4 LotteryTicket (174): "a member holds a number at most once per draw, and at most 500
  tickets per draw (OQ-257)". GAM-03 (3209-3210): "more than the member's remaining allowance of 500 tickets per draw 422
  `ticket_cap` with the remaining count" (enforced by SIM-217). GAM-05 (3254): the panel's Buy is "disabled with a reason
  when … over the 500-ticket limit" (so the state exposes the limit and the caller's remaining count).
- D210 (h): "One selling draw per org, with up to two unsettled draws at once (the closing one and the selling one); the
  database enforces unique (org, draw no.) and (org, draw time), the engine enforces one selling draw".
- §4 LotterySettings (172): "carried jackpot (cookies rolled over into the next draw; at most 99,999,999)". §4 LotteryDraw
  (173): "seed added (the starting jackpot when this draw follows a win or the first enable; else 0) … The drawn number
  and salt never leave the server before `draw at` (no API, log or audit returns them)."
- NTF-01 (1500-1504): "each member who held a ticket in it gets one notification for that draw … written in the settlement
  transaction: "SiLoteri draw #12: 4 7 2. You won 1,234 cookies!" or "SiLoteri draw #12: 4 7 2. No win this time." It
  links to My Portal → Cookies (SiLoteri section). It never names other winners or players."
- GAM-05 (3248-3251, 3255-3257) and OQ-278: panel = jackpot, draw no., draw time, countdown, price, commitment, my tickets
  this draw, last 10 results with number, salt, hash, winning count, prize, names when shown; My Portal = my tickets of the
  open draw and my last 10 draws. GAM-03 *Privacy* (3221-3222): "A member sees only their own tickets."
- GAM-07 (3271, 3274): "The drawn number and salt are never in logs, audit, API answers or signals before draw time."
  "Unit tests cover that the API never returns an unrevealed number, and the R6 rule on every endpoint."
- OQ-270 (4545-4546): "A disabled room keeps its kiosk placed but nobody can buy … a deleted room loses it; draws go on in
  both cases." OQ-279: draws, tickets and prizes are not audited one by one.
- D210 (b) "a draw that already has tickets still settles … (prize rows are written even while points are off)", (d)
  "a deactivated member's tickets still play and a winning one is paid", (f) ceiling 99,999,999.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Concurrent requests settle a draw exactly once: one result write, one `lottery_prize` row per winner, one notification per holder, one next draw; no double payout (ticket AC 1). | `settle.db.test.ts › concurrency (db)` (3 tests below). |
| 2 | Split (floor, equal shares), remainder carried, reset to the starting jackpot after a win, rollover without a winner, the 99,999,999 ceiling (revenue above dropped; seed + remainder capped) are unit-tested (ticket AC 2). | `src/lib/lottery/jackpot.test.ts` (all cases below). |
| 3 | A published commitment verifies against the revealed number and salt; number and salt are never selected for a draw before its draw time outside the settle query, never in a DTO of an unsettled draw, a log line, a signal or an error body (ticket AC 3, GAM-07, R3). | `commit.test.ts › verifyDraw …`; `secret.test.ts`; `dto.test.ts › unsettled draw DTOs have no number or salt key`; `state.db.test.ts › no secret of an unsettled draw in the state JSON`; `settle.test.ts › failures log only {event, code}`; reading the SQL of `state.ts` (no `select *`, no `number`/`salt` in the unsettled-draw query). |
| 4 | Missed periods settle in order in one pass; empty periods collapse without changing the jackpot; no back-dated rows (ticket AC 4). | `jackpot.test.ts › settleChain …`; `schedule.test.ts › nextDrawAt skips missed slots`; `settle.db.test.ts › catch-up (db)`. |
| 5 | Schedule: draw times are aligned slots from 00:00 UTC+7; first draw = first slot **more than 1 minute** away (a slot exactly 1 minute away is skipped); sales close **1 minute** before; the next draw opens (lazily, first request after) at sales close; at most two unsettled draws and at most one selling per org; a new interval applies to the next draw after the latest draw time; the price is copied at opening (no cap column). | `schedule.test.ts` (incl. the exact-1-minute boundary); `settle.db.test.ts › opening (db)`, `› sales close (db)`, `› interval change (db)`. |
| 6 | Off: with SiLoteri off or points off, due draws still settle and pay (prize rows written while points are off); no new draw opens; re-enable opens at the first slot more than 1 minute away with the carried jackpot and a seed only after a win or on first enable. No refund path. | `settle.db.test.ts › off (db)`; `jackpot.test.ts › openingCarry …`. |
| 7 | A deactivated member's winning ticket is paid and the member is notified (no `status = 'active'` filter). | `settle.db.test.ts › deactivated winner (db)`. |
| 8 | One `lottery_result` notification per ticket holder (win with `amount`, no win without), written in the settlement transaction with a non-member system actor, so a winner whose own request settles is notified too. TS kind list = DB list (SIM-214 exemption removed). | `settle.db.test.ts › notifications (db)`; `notifications.test.ts › kinds and entity types equal …` (exemption removed), `› lotteryResult …`; `cookie-copy.test.ts › lottery_result …`; `notifications-state.test.ts › lottery_result links to the Cookies tab`. |
| 9 | A data-free `lottery` room signal is sent on the kiosk's room in the same transaction when a settle or an opening wrote anything; nothing when nothing changed or no kiosk is placed; a `lottery` signal never calls the music handler. | `settle.db.test.ts › signal (db)` (LISTEN client); `signal.test.ts › accepts lottery`; `useRoomEvents.test.ts › lottery calls only onLottery`. |
| 10 | `GET /api/lottery` (tier user) settles first (try-lock; busy → `settling: true`), then returns the state DTO below (no ticket cap anywhere; `maxTicketsPerMember = 500`; the caller's `myRemaining` for each unsettled draw); 200 while SiLoteri or points are off; `Cache-Control: no-store`; only the caller's own tickets; winner names only while "show winner names" is on; another org's draws never appear (R6); super-admin grant account gets the state with no tickets; a settle failure is logged (event and SQLSTATE only) and the state is still served. | `src/app/api/lottery/route.test.ts`; `state.db.test.ts`; `dto.test.ts`; `routes-guarded.test.ts` (automatic). |
| 11 | `GET /api/points/me` starts a settle before `readOwnBalance` (so also while points are off), without awaiting it; a settle failure or a hanging settle never changes or delays the balance response. | `points-routes.test.ts › /api/points/me starts the lottery settle …` (2 tests). |
| 12 | R7: no handler returns 401/403; auth refusals only from `withAuth`; no new error code; no `apiError` extras. R1: route → `src/server/lottery/*` → lib; `pnpm check:layers` green. R6: every query through `orgQuery`; the lock key contains the org. | Read the route files; `pnpm check:layers`; `settle.db.test.ts › R6 (db)`. |
| 13 | All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. | Run them; paste results in impl-log. |

## Ming verification after merge
None for this ticket on its own (no UI; SiLoteri can only be switched on from SIM-216). The end-to-end check (enable,
wait for a draw, see the prize and the notification) belongs to SIM-216/217/219.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/types.ts` | **New.** Constants `JACKPOT_CEILING = 99_999_999`, `LOTTERY_SALES_CLOSE_MS = 60_000` (1 minute, OQ-261), `LOTTERY_MAX_TICKETS_PER_MEMBER = 500` (per member per draw, OQ-257; enforced by SIM-217), `LOTTERY_INTERVALS = [1,2,3,4,6,8,12,24]`, `LOTTERY_KIOSK_KEY = "kiosk.lottery"`, `LOTTERY_RESULTS_LIMIT = 10`; the DTO types of the API contract below. SIM-217 appends its buy types here. | Ownership split; one shape for routes and UI; fixed limits are code constants (D210 (g), (i)). | No |
| `src/lib/lottery/schedule.ts` | **New.** `nextDrawAt(now, intervalHours, after)`, `salesCloseAt(drawAt)`, `isAlignedSlot(t, intervalHours)` (all on `LOTTERY_SALES_CLOSE_MS`). | GAM-02 *Schedule*, OQ-261, OQ-267, OQ-268. | No |
| `src/lib/lottery/schedule.test.ts` | **New.** Cases below. | R5, GAM-02 *Tests*. | No |
| `src/lib/lottery/commit.ts` | **New.** `formatNumber(n)` ("007"), `commitmentInput({orgId, drawNo, number, saltHex})`, `pickNumber(nextUint16)` (rejection sampling), `verifyDraw({...}) → Promise<boolean>` via `globalThis.crypto.subtle` (no import; works in Node 22 and browsers, so SIM-219 can reuse it). | GAM-02 commit-reveal, OQ-262. | No |
| `src/lib/lottery/commit.test.ts` | **New.** | R5, ticket AC 3. | No |
| `src/lib/lottery/jackpot.ts` | **New.** `drawJackpot`, `splitJackpot`, `carryAfter`, `openingCarry`, `settleChain` (signatures in Approach). | GAM-02 *Jackpot*, *Ceiling*, OQ-259, OQ-260. | No |
| `src/lib/lottery/jackpot.test.ts` | **New.** | R5, ticket AC 2 and 4. | No |
| `src/lib/lottery/dto.ts` | **New.** Pure mappers from SQL rows (hex already encoded in SQL, timestamps as ISO strings) to `UnsettledDrawDto` / `ResultDto` / `MyResultDto`; each builds its object from an explicit key list, so a stray `number`/`salt` on a row never reaches a client. `myRemaining = max(0, LOTTERY_MAX_TICKETS_PER_MEMBER − myTickets.length)` (0 for the super-admin account). | GAM-07; GAM-05 500-ticket limit display. | No |
| `src/lib/lottery/dto.test.ts` | **New.** | GAM-07 "Unit tests cover that the API never returns an unrevealed number". | No |
| `src/lib/realtime/signal.ts` | Line 4: append `"lottery"` to `ROOM_SIGNAL_KINDS`. | GAM-02 `lottery` signal; ownership split. | No |
| `src/lib/realtime/signal.test.ts` | Add "accepts lottery: exactly {org, room, kind}" after the music test (26-33). | R5. | No |
| `src/ui/checkin/useRoomEvents.ts` | `Handlers` gets optional `onLottery?: () => void`; `dispatchSignal` (32-38) becomes explicit: `else if (kind === "music") h.onMusic?.(); else if (kind === "lottery") h.onLottery?.();`. | Today's `else h.onMusic?.()` would route `lottery` to the music handler. | No |
| `src/ui/checkin/useRoomEvents.test.ts` | `kindOf` loop (6) gets `"lottery"`; new "lottery calls only onLottery; music no longer receives other kinds". | R5. | No |
| `src/lib/notifications/types.ts` | Append `"lottery_result"` to `NOTIFICATION_KINDS` (2-21, last); `NotificationPayload` (52-65) gets `drawNo?: number` and `number?: string` (three digits) with a doc line; `amount` doc mentions `lottery_result` (win only). | NTF-01 *SiLoteri result*; the kind is first written here (SIM-214 A7). | No |
| `src/lib/notifications/build.ts` | New builder `lotteryResult(memberId, drawId, {drawNo, number, amount})` after `kudosReceived` (173-188): kind `lottery_result`, entity `points` / draw id, payload `{drawNo, number}` plus `amount` only when > 0. `toNotificationDto` (268-300) keeps `drawNo` (safe integer ≥ 1) and `number` (`/^\d{3}$/`). | NTF-01; payload whitelist. | No |
| `src/lib/notifications/notifications.test.ts` | Remove the SIM-214 exemption in "kinds and entity types equal the lists in the migration's checks" (line ~354 after SIM-214: compare the DB list with `NOTIFICATION_KINDS` directly again); add `lotteryResult` builder tests and `toNotificationDto` drawNo/number tests. | Orchestrator rule; R5. | No |
| `src/ui/copy/notifications.ts` | `kinds.lottery_result` (after 83-84): `SiLoteri draw #12: 4 7 2. You won 1,234 cookies!` / `… No win this time.`; digits spaced, amount via `cookies()`; fallback "Your SiLoteri draw has a result." when `drawNo`/`number` are missing. | Forced by `satisfies Record<NotificationKind, …>` (85); spec wording NTF-01 1501-1502. | No |
| `src/ui/copy/cookie-copy.test.ts` | Tests for the `lottery_result` copy. | R5. | No |
| `src/ui/notifications/notifications-state.ts` | `notificationHref` (45-50): add `case "lottery_result":` to the `/portal?tab=points` group. | NTF-01 "links to My Portal → Cookies". | No |
| `src/ui/notifications/notifications-state.test.ts` | "lottery_result links to the Cookies tab". | R5. | No |
| `src/server/lottery/secret.ts` | **New.** `import "server-only"`; `newDrawSecret(orgId, drawNo) → {number, salt: Buffer(32), commitment: Buffer(32)}` with `randomBytes` and `createHash("sha256")` over `commitmentInput`. Never logs. | GAM-02 commit-reveal, OQ-262 "Node's crypto RNG". | No |
| `src/server/lottery/secret.test.ts` | **New.** | Ticket AC 3. | No |
| `src/server/lottery/kiosk.ts` | **New.** `findKiosk(db, scope) → {roomId, roomCode, roomName, tileX, tileY, roomDisabled} \| null` (`layout_fixtures` joined to `rooms`, `sprite_key = LOTTERY_KIOSK_KEY`; pattern `src/server/music/playback.ts:45-52`). Shared with SIM-216/217. | Ownership split; the signal room and the state DTO. | No |
| `src/server/lottery/settle.ts` | **New.** `lockLottery`, `settleLocked`, `settleDue`, `settleDueQuietly`, `SYSTEM_ACTOR_SUB` (see Approach). | Ticket scope. | No |
| `src/server/lottery/settle.test.ts` | **New** (unit, fake pool). | R3 logging, never throws. | No |
| `src/server/lottery/settle.db.test.ts` | **New.** DB tests below. | Ticket AC 1, 4; test plan. | No |
| `src/server/lottery/state.ts` | **New.** `readLotteryState(db, scope, sub, access, {settling}) → LotteryStateDto`. | GET state (My Portal / map / panel). | No |
| `src/server/lottery/state.db.test.ts` | **New.** | AC 3, 10. | No |
| `src/test/db/lottery.ts` | **New.** DB fixtures reused by SIM-216/217: `enablePoints(pool, org, on)`, `lotterySettings(pool, org, o)` (no cap field), `insertDraw(pool, org, o)` (computes a real commitment with `commitmentInput` + sha256; times relative to the DB clock; `sales_close_at` defaults to `draw_at − LOTTERY_SALES_CLOSE_MS`; no cap column), `buyTicket(pool, org, member, drawId, number, price)` (ledger `lottery_ticket` row with ref = ticket id, then the ticket), `placeKiosk(pool, org, roomId, x, y)` (`map_items_seed` + `layout_fixtures` insert as `library.db.test.ts:407-411`). | Test helpers; keeps SIM-217 from duplicating them. | No |
| `src/app/api/lottery/route.ts` | **New.** `GET` only (contract below). | Ticket scope ("any SiLoteri read"); ownership split. | No |
| `src/app/api/lottery/route.test.ts` | **New** (mocks as `points-routes.test.ts:14-20`). | R5, R7. | No |
| `src/app/api/points/me/route.ts` | Before `readOwnBalance` (line 15): `settleDueQuietly(pool, ctx.scope);` (not awaited). | GAM-02 "the own balance read"; must run before the POINTS_OFF return in `history.ts:108`. | No |
| `src/app/api/points/points-routes.test.ts` | `vi.mock("@/server/lottery/settle", () => ({ settleDueQuietly: vi.fn() }))`; two new tests. | R5. | No |

No High path (`src/server/http/**`, `src/server/identity/**`, migrations, config untouched). No other file. Not touched:
`db/migrations/**` (SIM-214), `src/lib/points/sources.ts` (SIM-214), `src/lib/points/celebration.ts` and history labels
(SIM-221), `src/lib/map-items/*` and `src/server/layout/save.ts` (SIM-218), `src/lib/api/error.ts` (no new code; the
`ticket_cap` 422 code of the 500 limit is SIM-217's).

## Data model / migration
None. SIM-214 owns all lottery schema; this ticket adds no migration (see Assumptions A1 for the exact SIM-214 objects
relied on, after SIM-214's amendment that drops `ticket_cap` from `lottery_settings` and `lottery_draws`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery` | none (no query params) | 200 `LotteryStateDto`, `Cache-Control: no-store` | 200; 503 `unavailable` (no pool); 500 `internal` (unhandled, from `withAuth`); 401/403 only from `withAuth` | `withAuth({tier: "user"})`; any member and the D86 super-admin account (read only) |

`LotteryStateDto` (all times ISO UTC strings, all hex lowercase):
```ts
{
  serverNow: string;                 // DB clock at read time (countdown offset)
  orgId: string;                     // lowercase; the exact org id used in commitmentInput
  enabled: boolean;                  // lottery_settings.enabled (no row = false)
  pointsOn: boolean;                 // points_settings.enabled (no row = false)
  settings: { intervalHours: number; ticketPrice: number; showWinnerNames: boolean }; // public values (GAM-01); no cap
  maxTicketsPerMember: number;       // LOTTERY_MAX_TICKETS_PER_MEMBER (500, per member per draw, OQ-257)
  kiosk: { roomId: string; roomCode: string; roomName: string; tileX: number; tileY: number } | null; // null = none placed or its room disabled
  kioskClosed: boolean;              // placed, but its room is disabled (OQ-270 "kiosk is closed")
  selling: UnsettledDrawDto | null;  // the draw with salesCloseAt > serverNow (at most one)
  closing: UnsettledDrawDto | null;  // unsettled, sales closed (the last minute before its draw, or due while settling)
  results: ResultDto[];              // last 10 settled draws, drawNo desc (OQ-278)
  myResults: MyResultDto[];          // the caller's last 10 settled draws in which they held tickets ([] for super-admin)
  settling: boolean;                 // the per-org lock was busy; viewers re-read on the next `lottery` signal
}
UnsettledDrawDto = { id; drawNo; openedAt; salesCloseAt; drawAt; ticketPrice; jackpot: number;
  jackpotPending: boolean;           // true while an earlier draw is unsettled (the 1-minute sales-close window, or catch-up):
                                     // carry and seed are set when that draw settles
  commitment: string;                // 64 hex chars
  myTickets: string[];               // the caller's numbers, "007" form, ascending
  myRemaining: number }              // max(0, 500 - myTickets.length) (0 for super-admin); meaningful for `selling`
ResultDto = { id; drawNo; drawAt; settledAt; number: string; salt: string; commitment: string; jackpot;
  winningTicketCount; prizePerTicket; remainder; winners: string[] | null }   // display names only while showWinnerNames
MyResultDto = { drawId; drawNo; drawAt; number: string; myTickets: { number: string; won: boolean }[]; prize: number }
```
`UnsettledDrawDto` has no `number` or `salt` key at all, and no cap. `jackpot` = `drawJackpot(carryIn, seedAdded,
revenue)` of the draw. `myRemaining` costs nothing extra (derived from the `myTickets` already read). No other member's
numbers or ticket counts are returned (the open draw's sold count is Admin-only, SIM-216).

## Tests to write
Unit (`pnpm test`):
| Test (file › name) | Covers |
|---|---|
| `schedule.test.ts › nextDrawAt: every allowed interval gives slots aligned to 00:00 UTC+7 (17:00 UTC)` (e.g. 4 h → 17,21,01,05,09,13 UTC) | OQ-267 alignment. |
| `› across UTC+7 midnight, sales-close boundary: 16:58:59.999 UTC with 24 h → 17:00 UTC same day; 16:59:00.000 (exactly 1 minute away) → next day (exactly 1 minute is not "more than 1 minute")` | OQ-261 boundary, midnight. |
| `› the slot is strictly after \`after\` (the latest draw time): 4 h → 1 h interval change keeps the open draw and gives the first 1 h slot after it` | GAM-01 / OQ-268 interval change. |
| `› skips missed slots: now 3 days after the last draw → first slot more than 1 minute from now` | Catch-up opens no back-dated slot. |
| `› salesCloseAt = drawAt − 1 min (LOTTERY_SALES_CLOSE_MS = 60_000); isAlignedSlot true/false` | Sales close. |
| `› constants: LOTTERY_SALES_CLOSE_MS === 60_000, LOTTERY_MAX_TICKETS_PER_MEMBER === 500` | D210 (g), (i). |
| `commit.test.ts › formatNumber pads to three digits (0 → "000", 7 → "007", 999); commitmentInput = "org:12:007:abcd…"` | Commitment format. |
| `› pickNumber: 63999 → 999, 0 → 0; 64000 and 65535 are rejected and the next value is used; always 0..999` | Rejection sampling (uniform). |
| `› verifyDraw: true for the SHA-256 of the input; false for a changed number, salt, draw no., org id or commitment` (hash computed with `node:crypto` in the test) | Ticket AC 3. |
| `jackpot.test.ts › drawJackpot: carry + seed + revenue; capped at 99,999,999 (revenue above the ceiling dropped)` | Ceiling. |
| `› splitJackpot: 1 winner → all, 0 remainder; 2 winners of 1001 → 500 each, remainder 1; 3 of 1000 → 333, remainder 1; 0 winners → prize 0, remainder = jackpot` | Floor split, remainder. |
| `› carryAfter: win → carry = remainder, seed = starting; seed + remainder capped (remainder 99,999,500, starting 1000 → seed 499); no win → carry = jackpot, seed 0` | Reset after a win, rollover, cap. |
| `› openingCarry: no draw ever (first enable) → carried + seed; last draw won → seed; last draw not won (re-enable) → carried, no seed; capped` | First enable, re-enable (GAM-02 *Off*). |
| `› settleChain: one draw; two draws where the second's carry/seed come from the first (provisional values ignored); two empty draws collapse with the jackpot unchanged; ceiling inside a chain; win then no-win` | Catch-up in order (ticket AC 4). |
| `dto.test.ts › unsettled draw DTOs have no number or salt key (and no ticketCap key), even when the row carries them` | GAM-07; cap removed. |
| `› result DTO: number as three digits, salt/commitment hex, winners null when names are hidden` | Result shape. |
| `› myRemaining = 500 − my tickets (0 tickets → 500, 3 → 497, 500 → 0), never below 0, 0 for super-admin; jackpotPending passes through` | DTO, OQ-257. |
| `secret.test.ts › newDrawSecret: 32-byte salt and commitment; verifyDraw(orgId, drawNo, number, salt hex, commitment hex) is true; 2,000 calls stay in 0..999 and are not all equal` | Ticket AC 3 end to end. |
| `settle.test.ts › settleDueQuietly never throws and never rejects (pool that throws synchronously, rejects, or getPool-style \`{}\`)` | Fire-and-forget safety. |
| `› failures log exactly {event: "lottery_settle_failed", code} (SQLSTATE only); an error message containing a salt-like hex string is not logged` | R3 (pg check errors carry the failing row in `detail`). |
| `signal.test.ts › accepts lottery: exactly {org, room, kind}` | Signal kind. |
| `useRoomEvents.test.ts › kindOf accepts lottery; lottery calls only onLottery; music calls only onMusic; lottery without onLottery calls nothing` | Dispatch fix. |
| `notifications.test.ts › kinds and entity types equal the lists in the migration's checks` (exemption removed) | TS = DB kinds. |
| `› lotteryResult: entity points/draw id, payload {drawNo, number, amount} on a win, {drawNo, number} otherwise` | Builder. |
| `› toNotificationDto keeps drawNo (integer ≥ 1) and number (three digits); drops 0, 1.5, "12", "1234", "abc"` | Payload whitelist. |
| `cookie-copy.test.ts › lottery_result: "SiLoteri draw #12: 4 7 2. You won 1,234 cookies!", "… No win this time.", fallback without drawNo` | NTF-01 copy. |
| `notifications-state.test.ts › lottery_result links to the Cookies tab (/portal?tab=points)` | NTF-01 link. |
| `route.test.ts (lottery) › 503 unavailable without a pool` | Contract. |
| `› calls settleDue then readLotteryState with settling from settleDue; 200, Cache-Control no-store` | Contract. |
| `› settleDue throws: logs {event: "lottery_settle_failed", code} only, still 200 with the state` | Settle never fails the read. |
| `points-routes.test.ts › /api/points/me starts the lottery settle before readOwnBalance, also when points are off (409 points_off)` | Hook before POINTS_OFF. |
| `› /api/points/me does not wait for the settle (a never-resolving settleDueQuietly mock still returns the balance)` | Fire-and-forget. |

DB (`pnpm test:db`), `src/server/lottery/settle.db.test.ts` (fixtures `testPool`, `assertTestDb`, `newOrg`, `addMember`,
`addRoom`, `waitForLockWait` + the new `src/test/db/lottery.ts`; draws inserted relative to `clock_timestamp()` so the
real clock decides "due"):
| Test (file › name) | Covers |
|---|---|
| `opening (db) › points on + SiLoteri on + no draw: opens draw 1 at the first aligned slot more than 1 minute away; opened_at ≤ sales_close_at = draw_at − 1 min; price copied; seed = starting, carry = carried_jackpot; verifyDraw holds for the stored number/salt/commitment` | Schedule, commit at opening, first enable. |
| `› nothing opens with no settings row, SiLoteri off, or points off (no row or enabled false)` | GAM-02 *Off*. |
| `› a second settleDue with a selling draw changes nothing (still one draw)` | One selling draw (D210 (h)). |
| `sales close (db) › selling draw past its sales close (inside its last minute) but before its draw time: draw N+1 opens (draw_no + 1, next slot), N stays open; state shows N as closing, N+1 as selling with jackpotPending` | GAM-02 sales close; two unsettled. |
| `settlement (db) › one winner: draw settled (jackpot, count 1, prize = jackpot, remainder 0, settled_at), one lottery_prize row (amount = prize, ref = draw id, actor system), tickets won/lost, carried_jackpot 0, the selling successor gets carry 0 + seed = starting` | Win and reset. |
| `› two winners with an odd jackpot: each gets floor, the remainder goes to carried_jackpot and the successor's carry_in, seed added on top` | Split, remainder. |
| `› no winner: no prize row, every ticket lost, carried_jackpot = jackpot, successor carry_in = jackpot, seed 0` | Rollover. |
| `› ceiling: carry 99,999,990 and 2 tickets of 10 → jackpot 99,999,999` | Ceiling in SQL path. |
| `› revenue counts only the draw's own tickets; another draw's tickets are untouched (status stays active)` | Per-draw scoping. |
| `catch-up (db) › closing draw N with tickets and selling N+1 without tickets both past their draw times, several missed slots: N then N+1 settle in one pass (N+1 jackpot = N's carry, unchanged), N+2 opens at the first future slot with draw_no N+2 and the same carry; no row for a missed slot` | Ticket AC 4. |
| `off (db) › SiLoteri switched off with a due draw holding tickets: settles and pays, no new draw opens; a later settleDue writes nothing` | OQ-263. |
| `› points switched off: the due draw settles and the lottery_prize row is written; no new draw opens` | D210 (b). |
| `› re-enable after a no-win draw: new draw at the first slot more than 1 minute away with carry = carried_jackpot, seed 0; after a win: seed = starting` | Re-enable. |
| `interval change (db) › settings 4 h → 1 h with a selling draw: that draw keeps its time; the next draw opens at the first 1 h slot after it` | OQ-268. |
| `deactivated winner (db) › a member deactivated after buying wins: prize row written and lottery_result notification written` | OQ-274. |
| `notifications (db) › one lottery_result per holder (winner payload {drawNo, number, amount}, loser {drawNo, number}); a holder with 3 tickets gets one; entity points/draw id` | NTF-01, OQ-271. |
| `› settled from a request by the winner (actor is never the member's sub): the winner is notified` | System actor. |
| `signal (db) › a LISTEN client on simap_room_events gets one {org, room: kiosk room, kind: "lottery"} after a settle; none when nothing was due; none without a placed kiosk` | D93 signal. |
| `concurrency (db) › five parallel settleDue calls on a due draw: settled once, one prize row per winner, one notification per holder, exactly one new draw` | Ticket AC 1. |
| `› lock held by another transaction: settleDue returns {settling: true} and writes nothing; after release it settles` | Try-lock path. |
| `› two transactions each take the blocking lock and run settleLocked (second waits, waitForLockWait): the second finds nothing due; one payout` | SIM-217's blocking path. |
| `idempotency (db) › settleDue after settlement writes nothing (draw, ledger, notification and ticket counts unchanged)` | Status guard. |
| `› a pre-existing lottery_prize row for (member, draw id) is not doubled (on conflict do nothing)` | D168 ledger key. |
| `R6 (db) › a due draw in org B is untouched by org A's settle; org A's lock does not block org B's settleDue` | R6, lock key per org. |

DB, `src/server/lottery/state.db.test.ts`:
| Test (file › name) | Covers |
|---|---|
| `› no settings row: enabled false, selling/closing null, results [], maxTicketsPerMember 500` | Off state. |
| `› selling draw: jackpot = carry + seed + revenue, commitment hex, myTickets only the caller's (another member's numbers absent), myRemaining = 500 − the caller's count; no ticketCap key anywhere` | Privacy, DTO, OQ-257. |
| `› no secret of an unsettled draw in the state JSON: no number/salt key, and the stored salt hex does not occur anywhere in JSON.stringify(state)` | GAM-07. |
| `› results: last 10 settled draws drawNo desc (12 settled → 10), number/salt/commitment verify with verifyDraw` | OQ-278, reveal. |
| `› winners: display names while show_winner_names, null when off; never losers` | OQ-265. |
| `› myResults: the caller's last 10 settled draws with tickets, won flags and prize` | OQ-278 My Portal. |
| `› super-admin access: state with myTickets [], myRemaining 0, myResults []` | D86. |
| `› kiosk: placed → room id/code/name/tile; room disabled → kiosk null, kioskClosed true; none → null, false` | OQ-270. |
| `› R6: org B's draws, tickets, settings and kiosk never appear in org A's state` | R6. |

## Approach
1. **Lib first** (`src/lib/lottery/*`), pure, with tests:
   - `schedule.ts`: `UTC7 = 7 h`. `nextDrawAt(now, h, after)`: `base = max(now + LOTTERY_SALES_CLOSE_MS, after ?? -∞)`;
     `I = h × 3,600,000`; `slot = (floor((base + UTC7) / I) + 1) × I − UTC7` (strictly after `base`, so "more than 1
     minute away" and "after the current draw time" both hold; a slot exactly 1 minute away equals `base` and is
     skipped). `salesCloseAt(d) = d − LOTTERY_SALES_CLOSE_MS`.
   - `commit.ts`: `commitmentInput = \`${orgId.toLowerCase()}:${drawNo}:${formatNumber(n)}:${saltHex}\``;
     `pickNumber(next)`: loop `u = next()` (0..65535) until `u < 64000`, return `u % 1000`; `verifyDraw` hashes the
     input with `crypto.subtle.digest("SHA-256", TextEncoder)` and compares lowercase hex.
   - `jackpot.ts`: `drawJackpot({carryIn, seedAdded, revenue}) = min(CEIL, carryIn + seedAdded + revenue)`;
     `splitJackpot(j, w)` → `{prizePerTicket: w ? floor(j/w) : 0, remainder: w ? j − floor(j/w)·w : j}`;
     `carryAfter({remainder, won}, starting)` → `{carryIn: remainder, seedAdded: won ? min(starting, CEIL − remainder) : 0}`;
     `openingCarry({carried, last: "none" | "won" | "not_won"}, starting)` → `{carryIn: carried, seedAdded: last === "not_won" ? 0 : min(starting, CEIL − carried)}`;
     `settleChain(due: {id, carryIn, seedAdded, revenue, winners}[], starting)` → per-draw `{id, jackpot, winners,
     prizePerTicket, remainder}`, the `next` carry for the draw after the chain, and `carried` (last remainder). For
     index ≥ 1 the carry/seed come from the previous result (a draw opened while its predecessor was unsettled always
     has provisional 0/0, see A3).
   - `dto.ts`: `myRemaining` from `LOTTERY_MAX_TICKETS_PER_MEMBER`; no cap input.
2. **`src/server/lottery/secret.ts`** and **`kiosk.ts`** (both `import "server-only"`, `orgQuery`).
3. **`src/server/lottery/settle.ts`** (`import "server-only"`):
   - `LOCK_KEY_SQL = hashtextextended('simap.lottery:' || o.org_id::text, 0)` (pattern `src/server/ai/settings.ts:103-108`).
     `lockLottery(c, scope, mode: "wait" | "try") → boolean` uses `pg_advisory_xact_lock` / `pg_try_advisory_xact_lock`.
   - `settleDue(pool, scope) → {settling: boolean}`: (a) fast path on the pool, one unlocked statement: `settle_due =
     exists(open draw with draw_at <= clock_timestamp())`, `open_due = lottery enabled and points enabled and not
     exists(open draw with sales_close_at > clock_timestamp())` (left joins from `(select $1::uuid as org_id) o`; uses
     SIM-214's `lottery_draws_org_open_idx`); neither → return `{settling: false}` with no transaction. (b) else
     `withTx` (`src/server/db/tx.ts:10`): `lockLottery("try")`; busy → `{settling: true}`; else `settleLocked`.
   - `settleLocked(c, scope) → {changed: boolean}` (caller is in a transaction and holds the lock; SIM-217's buy calls
     it after `lockLottery("wait")` and before the member row lock):
     1. `t = select clock_timestamp()` once; every later comparison and write uses `$t` (`settled_at`, `opened_at`).
     2. Settings: `select enabled, draw_interval_hours, ticket_price, starting_jackpot, carried_jackpot from
        lottery_settings where org_id = $1 for update` (no `ticket_cap`, the column is gone); points:
        `points_settings.enabled` (no row = off).
     3. Due draws, the **only** query that reads `number`: `select d.id, d.draw_no, d.carry_in, d.seed_added, d.number,
        (select coalesce(sum(price_paid),0) … status = 'active') as revenue, (select count(*) … status = 'active' and
        t.number = d.number) as winners from lottery_draws d where d.org_id = $1 and d.status = 'open' and d.draw_at <=
        $t order by d.draw_no for update of d`. Never `salt`, never `select *`.
     4. `settleChain(due, settings.starting_jackpot)`; then per draw, in order:
        - `update lottery_draws set status = 'settled', jackpot, winning_ticket_count, prize_per_ticket, remainder_out,
          settled_at = $t, carry_in, seed_added (chain values for index ≥ 1) where org_id = $1 and id = $2 and status =
          'open' returning id`; no row → skip this draw (idempotent guard).
        - Prizes when `winners > 0`: one set-based insert modelled on `writeMusicRefunds` (`music-charge.ts:129-139`)
          **without** the `members … status = 'active'` join: `insert into points_ledger (org_id, member_id, amount,
          source, ref, reason, actor) select $1, t.member_id, $3 * count(*), 'lottery_prize', $2::text, null, 'system'
          from lottery_tickets t where t.org_id = $1 and t.draw_id = $2 and t.status = 'active' and t.number = $4 group
          by t.member_id on conflict do nothing returning member_id, amount` (OQ-259: one winning ticket per member, so
          amount = prize; the D168 key `(org, member, lottery_prize, draw id)` makes a repeat a no-op).
        - Ticket statuses: `update lottery_tickets set status = case when number = $3 then 'won' else 'lost' end where
          org_id = $1 and draw_id = $2 and status = 'active'` (allowed by SIM-214's guard).
        - Notifications: holders = distinct `member_id` of the draw's tickets (no status filter on members);
          `writeNotifications(c, scope, SYSTEM_ACTOR_SUB, events, t)` with `lotteryResult(...)` per holder (amount from the
          prize rows returned). `SYSTEM_ACTOR_SUB = "00000000-0000-0000-0000-000000000000"` (no member has that sub, so
          `m.sub <> actor` keeps everyone; `write.ts:53`).
     5. If any draw settled: upsert `lottery_settings.carried_jackpot = chain.carried` (`insert (org_id, carried_jackpot)
        … on conflict (org_id) do update set carried_jackpot = excluded.carried_jackpot`; never touches `updated_at` /
        `updated_by`, which are the Admin's save). If an unsettled draw remains (the selling one), `update lottery_draws
        set carry_in, seed_added = chain.next where org_id = $1 and id = $2 and status = 'open'`.
     6. Opening: if `settings.enabled and pointsOn` and no remaining open draw has `sales_close_at > $t`: `after = max
        (draw_at)` of all draws (null if none); `drawAt = nextDrawAt(t, interval, after)`; `drawNo = max(draw_no) + 1`;
        carry: if an unsettled draw still exists → provisional `0/0` (A3); else `openingCarry({carried:
        settings.carried_jackpot (after step 5), last: none | won | not_won from the latest settled draw}, starting)`;
        `newDrawSecret(orgId, drawNo)`; insert with `opened_at = $t`, `sales_close_at = salesCloseAt(drawAt)` (draw_at −
        1 min) and `ticket_price` from settings (no cap column). `drawAt > t + 1 min`, so `opened_at = t < sales_close_at`
        always and `lottery_draws_times_check` holds; `drawAt > after`, so `lottery_draws_org_draw_at_key` holds.
     7. If anything was written: `findKiosk`; when placed, `notifyRoom(c, scope, kiosk.roomId, "lottery")`
        (`notify.ts:11-23`, delivered on commit). Return `{changed}`.
   - `settleDueQuietly(pool, scope): void`: `try { settleDue(pool, scope).catch(log) } catch (e) { log(e) }`, where
     `log` writes `console.error(JSON.stringify({event: "lottery_settle_failed", code}))` with `code` = the SQLSTATE
     string or `"error"` (same as `with-auth.ts:116-117`). Never logs the message, `detail` or params (a pg check
     error's `detail` contains the failing row, including `number` and `salt`).
4. **`src/server/lottery/state.ts`**: one `select clock_timestamp()` as `serverNow`; settings (`enabled,
   draw_interval_hours, ticket_price, show_winner_names`) + points; `findKiosk`; unsettled draws with an explicit column
   list (`id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, carry_in, seed_added, encode(commitment, 'hex'),
   revenue`) — no `number`, no `salt`, no cap; my tickets via `myMemberId` (`src/server/notifications/read.ts:24`);
   results `where status = 'settled' order by draw_no desc limit 10` with `lpad(number::text, 3, '0')`,
   `encode(salt, 'hex')`; winner names joined from `won` tickets → `members` only while `show_winner_names`; `myResults`
   from the caller's tickets of settled draws (last 10 draws). `selling` = the unsettled draw with `sales_close_at >
   serverNow`; `closing` = the other unsettled draw; `jackpotPending` = a lower-numbered draw is unsettled;
   `maxTicketsPerMember = LOTTERY_MAX_TICKETS_PER_MEMBER`. Map through `dto.ts`. Timestamps with `to_char(… at time
   zone 'UTC', ISO)` (`requests.ts:63`).
5. **Route** `src/app/api/lottery/route.ts`: `dynamic = "force-dynamic"`; `withAuth(async (_req, ctx) => { pool or
   503; let settling = false; try { settling = (await settleDue(pool, ctx.scope)).settling } catch (e) { log as above }
   return Response.json(await readLotteryState(pool, ctx.scope, ctx.sub, ctx.access, {settling}), {headers: NO_STORE})
   }, {tier: "user"})`. No 401/403 in the handler (R7); the settle is a side effect after auth, and nothing after it
   returns an auth code.
6. **`/api/points/me`**: insert `settleDueQuietly(pool, ctx.scope);` between `getPool` and `readOwnBalance`
   (`route.ts:13-15`). The balance read is independent, so a prize settled by this call appears on the next read
   (accepted, consult-api).
7. **Signal + notifications TS**: `signal.ts`, `useRoomEvents.ts`, `types.ts`, `build.ts`, copy, href; remove the
   SIM-214 exemption in `notifications.test.ts`.
8. Format, then the checks; `pnpm test:db` against the local Postgres (`docker compose -f compose.dev.yml up -d`,
   `pnpm migrate` with SIM-214's amended migration applied).

Rules: **R1** route → `@/server/lottery/*` → `@/lib/lottery/*`; UI only touches `@/lib`; every new server file starts
with `import "server-only"`. **R3** no secrets; number/salt never logged, never in a signal (signal is `{org, room,
kind}`), never in DTOs of unsettled draws; the error log carries only the SQLSTATE. **R4** only the files listed. **R5**
tests above. **R6** every query through `orgQuery` (`org_id = $1`), lock key includes the org, joins on `org_id`;
`members.tier` not read. **R7** only `withAuth` answers 401/403; no new error codes; `apiError(status, code)` unchanged.
**R2** not applicable (no migration).

## Specialist input used
- `consult-architecture.md` §1 lazy settlement with the per-org advisory lock, `clock_timestamp()` after the lock,
  `status = 'open'` guard, prize writer with actor `system` and `on conflict do nothing`, try-lock with `settling: true`
  on reads, notifications with a non-member sentinel actor, `notifyRoom` in the transaction, "disable only stops buys":
  **adopted**.
- §1 names `lottery_win`, `seed`/HMAC commitment, `jackpot_start`, one open draw (partial unique index), "missed periods
  collapse into one" by opening at the latest boundary ≤ now: **rejected / adapted** (spec wins: `lottery_prize`,
  SHA-256(`org:drawNo:nnn:salt`), number + salt; up to two unsettled draws (D210 (h)); missed slots get no row and the
  next draw opens at the first slot more than 1 minute away, so no back-dated row and no relaxed check).
- §3 `'lottery'` room signal, `serverNow` in the payload, results with reveal: **adopted**. §3 late-settlement risk:
  covered by the spec's `/api/points/me` trigger.
- §4 jackpot cap (instead of `bigint`): **adopted** via the spec ceiling constant.
- `consult-api.md` spec-vs-consult table (names, commitment, sales close): **adopted**, with sales close now 1 minute
  (OQ-261 answered). `settleDue` fast path + try-lock, blocking lock for buy, failures never fail the read, log event
  only: **adopted** (plus SQLSTATE, as `withAuth` does).
- `GET /api/lottery` with settings public values, open draw, last 10 results, own tickets, kiosk: **adopted**, extended
  with `closing`, `jackpotPending`, `kioskClosed`, `myResults` (OQ-278 My Portal) and `maxTicketsPerMember` /
  `myRemaining` (OQ-257 answered); any ticket-cap field: **removed** (no cap setting, D210 (i)). Pagination cursor
  `?before`: **rejected** (OQ-278: last 10 only).
- `verifyDraw` pure in lib, no verify endpoint: **adopted** (Web Crypto, usable by the UI).
- `/api/points/me` non-awaited settle: **adopted** (orchestrator decision); placed before `readOwnBalance` so it also
  runs while points are off (`history.ts:108`).
- `types.ts` and the signal kind 215-owned, shared `kiosk.ts`: **adopted**. Buy DTOs in this ticket: **rejected** (R4;
  SIM-217 appends them).
- Result notification and its kind in this ticket: **adopted** (ticket scope + GAM-02 "in one transaction with …
  notifications"); the kind widening migration is SIM-214's (A1).

## Assumptions
- **A1 SIM-214 schema relied on (no migration here).** Merged before this branch is rebased (Depends on). SIM-214's plan
  is being amended in parallel to drop `ticket_cap` (and `lottery_settings_cap_check`) from both tables; this plan
  assumes both columns are gone and never reads or writes them. Tables and columns: `lottery_settings (org_id pk,
  enabled, draw_interval_hours, ticket_price, starting_jackpot, show_winner_names, carried_jackpot, updated_by,
  updated_at)`; `lottery_draws (org_id, id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
  carry_in, commitment bytea(32), number smallint, salt bytea(16..64), status open|settled, jackpot,
  winning_ticket_count, prize_per_ticket, remainder_out, settled_at)`; `lottery_tickets (org_id, id, draw_id, member_id,
  number, price_paid, request_id, ledger_id, status active|won|lost, created_at)`. Constraints:
  `lottery_draws_org_draw_no_key`, `lottery_draws_org_draw_at_key`, `lottery_draws_times_check` (opened_at ≤
  sales_close_at ≤ draw_at), `lottery_draws_carry_check` (carry_in + seed_added ≤ 99,999,999), `lottery_draws_seed_check`
  (0..100,000), `lottery_draws_result_check` (open: result columns null; settled: all set, `prize × count + remainder ≤
  jackpot`), index `lottery_draws_org_open_idx (org_id, draw_at) where status = 'open'`, no "one open draw" index
  (SIM-214 A1; D210 (h)); ticket guard `lottery_tickets_guard` (only active → won|lost);
  `lottery_tickets_org_draw_member_number_key` (one winning ticket per member per draw, OQ-259); ledger sources
  `lottery_ticket` (−) and `lottery_prize` (+) with the D168 key `points_ledger_org_member_source_ref_key`;
  `notifications_kind_check` with `lottery_result`, entity type `points`; `map_items` row `kiosk.lottery` and
  `layout_fixtures_org_kiosk_lottery_key` (≤ 1 placed kiosk per org); `lottery_settings_carried_check` (0..99,999,999).
  The engine needs **no** relaxed check: draws are only inserted with `opened_at = now < sales_close_at`. If SIM-214's
  merged migration differs (a column name, or `ticket_cap` kept), the implementer adapts the SQL column lists and
  records it in impl-log; the DTO contract above stays cap-free.
- **A2 Missed slots.** A slot that passed with no draw row never gets one: catch-up settles the (at most two) existing
  unsettled draws in `draw_no` order, then opens the next draw at the first aligned slot more than 1 minute away and
  after the latest draw time. Draw numbers count rows, not slots. A slot without a row had no tickets, so skipping it
  equals settling it empty (jackpot unchanged).
- **A3 Provisional carry.** A draw opened while its predecessor is unsettled (the 1-minute sales-close window, or a
  catch-up where the predecessor is not yet due) stores `carry_in = 0, seed_added = 0`; the predecessor's settlement sets
  them in the same transaction (no guard on `lottery_draws`; commitment does not cover the jackpot; GAM-07 protects only
  price and time). The state DTO marks it `jackpotPending`, and the UI (SIM-219) shows the closing draw's jackpot
  until then. `carried_jackpot` always equals the latest settled draw's `remainder_out`.
- **A4 Off and empty draws.** An unsettled draw with no tickets also settles at its draw time while off (no winner,
  jackpot unchanged); nothing is cancelled. Opening needs `lottery_settings.enabled` and `points_settings.enabled`.
- **A5 Lock order for later tickets.** SIM-217 buy: `lockLottery("wait")` → `settleLocked` → member row `for no key
  update`. SIM-216 settings save: `lockLottery("wait")` before updating `lottery_settings` (settle takes the settings row
  `for update` after the advisory lock, so a save that locked the row first and then waited on the advisory lock could
  deadlock), never writes `carried_jackpot`, and may call `settleLocked` after the save so a re-enable opens a draw at
  once; its Admin status block reuses `findKiosk` and counts the open draw's tickets itself.
- **A6 Notification copy and link** are minimal here (spec wording; forced by `satisfies Record<NotificationKind, …>`).
  SIM-221 owns celebration (`CELEBRATED_SOURCES`), history labels ("· draw #12", via ref = draw id) and any copy polish.
  Prize ledger rows have `reason = null`.
- **A7 System actor.** The nil UUID as `actorSub` for `writeNotifications` (ledger rows use actor `'system'`, as
  `music-charge.ts:107`). No audit rows (OQ-279).
- **A8 Number source.** `pickNumber` over `randomBytes(2)` (rejection sampling, uniform); salt 32 random bytes; commitment
  input uses the org id lowercased; the DTO's `orgId` is the same string, so a browser can rebuild the input.
- **A9 Hotspots.** SIM-214 (PLANNING, plan being amended) edits `src/lib/notifications/notifications.test.ts:354` (the
  exemption this ticket removes) and creates `src/server/lottery/schema.db.test.ts` in the same folder; expect a rebase
  onto SIM-214's merge. SIM-216/217/218/221 are not started; they will touch `src/lib/lottery/types.ts`,
  `src/server/lottery/*` and the notification copy after this merges. No IN_PROGRESS/REVIEW ticket edits the other
  listed files.
- **A10 Points-me latency.** The hook adds one cheap unlocked read per `/api/points/me` when nothing is due; due work runs
  detached on the long-lived standalone server (`pnpm start`).
- **A11 The 500 limit.** This ticket only exports `LOTTERY_MAX_TICKETS_PER_MEMBER = 500` and shows it in the state
  (`maxTicketsPerMember`, `myRemaining`); SIM-217 enforces it in the buy transaction (422 `ticket_cap` with the remaining
  count, GAM-03) using the same constant. A draw's total tickets are unlimited (OQ-257), so settlement has no cap logic.
- **A12 Short sales-close window.** With a 1-minute close, a browser's countdown and the lazy opening of the next draw
  are close together; the `closing`/`selling` split and `jackpotPending` cover the gap, and no timing tolerance is
  added (the DB clock decides, `serverNow` gives the offset).

## Blocking questions
None.

## Split proposal
None required. Estimated ~1,300 changed lines, about 60 % tests and fixtures; the engine itself (lib + `settle.ts` +
`state.ts`) is about 450 lines. If the reviewer wants smaller diffs, a safe split is: (a) lib, `secret.ts`, `kiosk.ts`,
`settle.ts`, signal kind + dispatch fix, notification kind/copy/link, `/api/points/me` hook and their tests; (b)
`state.ts`, `dto.ts`, `GET /api/lottery` and their tests. This plan covers both.
