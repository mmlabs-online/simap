Status: READY

# Plan — SIM-221: SiLoteri results: notifications, celebration, history labels, rules row (GAM-06)

## Scope summary
Ticket scope: "NTF-01 result notification copy (win or not); PTS-14 line kind for `lottery_prize` in `CELEBRATED_SOURCES`; PTS-05 history labels for both sources; PTS-13 SiLoteri row while on." Out of scope: "Map confetti (SIM-220)."

Spec lines relied on (`docs/spec-v1.md`):
- PTS-14 (l.3001): "A SiLoteri prize (`lottery_prize`, GAM-06, D210) is celebrated with the line "SiLoteri draw #12 won +1,234"; SiLoteri tickets are not (OQ-266)."
- PTS-05 (l.2724): "SiLoteri rows (GAM-03) read "SiLoteri ticket 472 · draw #12", "SiLoteri prize · draw #12"."
- GAM-03 data (l.174): ticket "Visible only to its member; no screen lists other members' tickets."
- OQ-272: `lottery_ticket`/`lottery_prize` count in the spend balance, never in earned totals or ranking.
- OQ-276 (l.4575): "while SiLoteri is on, PTS-13 "What costs cookies" lists the SiLoteri ticket price and the interval."

Already on main from SIM-215 (verified in this worktree, no work needed): `lottery_result` kind, builder `lotteryResult` (`src/lib/notifications/build.ts:191`), one notification per ticket holder written in `settleLocked` (`src/server/lottery/settle.ts:175`), copy "SiLoteri draw #N: 4 7 2. You won ... / No win this time." (`src/ui/copy/notifications.ts:85`), link to `/portal?tab=points` (`notifications-state.ts:50`), source labels "SiLoteri ticket" / "SiLoteri prize" (`src/ui/copy/points.ts:143`), `NOT_EARNED_SOURCES` includes `lottery_prize` (`src/lib/points/sources.ts:42`), DB test "lottery rows never change the rank" (`ranking.db.test.ts:244`).

Remaining gaps this ticket closes: (1) `lottery_prize` not in `CELEBRATED_SOURCES` and no celebration line; (2) history rows carry no draw number or ticket number, so labels cannot read "· draw #12"; (3) no SiLoteri row on the Cookie rules page.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "Each ticket holder gets one result notification per draw" | Already covered by `settle.db.test.ts` (SIM-215); reviewer confirms the test exists (grep `lottery_result` in `settle.db.test.ts`) and copy test `cookie-copy.test.ts › lottery_result` still passes. No code change. |
| 1b | "winners see the celebration once" | `celebration.test.ts › lottery_prize credit yields a lottery line` and `› lottery_ticket and a reversed/zero prize are not celebrated`; once-only is the existing marker flow (`celebration-marker.test.ts`, unchanged): the prize row is newer than the marker, then the marker moves to the newest id. |
| 2 | "History shows ticket and prize rows with clear labels" | `history-format.test.ts › entryLabel` for ticket ("SiLoteri ticket 472 · draw #12"), prize ("SiLoteri prize · draw #12") and the fallback with no draw info; `lib/points/history.test.ts › toHistoryItem maps lottery`. |
| 3 | "prizes never raise earned totals or ranking (test)" | `sources.test.ts` (existing: prize in `NOT_EARNED_SOURCES`, not in `EARNING_SOURCES`) plus the existing `ranking.db.test.ts` lottery case (CI `pnpm test:db`). New unit test `celebration.test.ts › the prize line does not touch earned totals` is not needed; the existing tests are the check, reviewer reruns them. |
| 4 | PTS-13 SiLoteri row while on | `cookie-rules-rows.test.ts › lottery row`: present with price and interval when on, absent when off or unknown (null). |

## Ming verification after merge
Win a draw on a test org (ticket Test plan, Manual): result notification arrives, the cookie celebration shows "SiLoteri draw #N won +X" once, History shows both rows with labels, Cookie rules lists the ticket price and interval while SiLoteri is on.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/points/celebration.ts` | Add `"lottery_prize"` to `CELEBRATED_SOURCES` (l.5-13); add line kind `{ kind: "lottery"; amount: number; drawNo: number \| null }` to `CelebrationLine` (l.26-36); handle it in `selectCelebration` loop (l.96-102) | PTS-14 | no |
| `src/lib/points/history.ts` | Add `lottery: { drawNo: number; number: string \| null } \| null` to `PointsHistoryItem`; optional `lottery_draw_no`, `lottery_number` on `PointsHistoryRow`; map in `toHistoryItem` (number as three digits via `formatNumber` from `@/lib/lottery/commit`) | PTS-05 labels need draw and ticket number | no |
| `src/server/points/history.ts` | Add `HISTORY_LOTTERY_COLUMNS` and `HISTORY_LOTTERY_JOIN` (left join `lottery_tickets k` on `k.org_id = l.org_id and k.ledger_id = l.id`, left join `lottery_draws d` on `d.org_id = l.org_id and d.id = coalesce(k.draw_id, case when l.source = 'lottery_prize' then l.ref::uuid end)`); use them only in the caller's own page (`memberPage` via `/me`, l.135) so the ticket number is never returned to an Admin or Manager viewing another member (l.195, l.212 and `readHistoryEntry` keep null) | GAM-03 "Visible only to its member" | no |
| `src/ui/points/history-format.ts` | `entryLabel` returns the lottery labels with number and draw (new copy fns); falls back to `sourceLabel` when `lottery` is null | PTS-05 | no |
| `src/ui/copy/points.ts` | Add `history.lotteryTicket(number, drawNo)` and `history.lotteryPrize(drawNo)` ("SiLoteri ticket 472 · draw #12", "SiLoteri prize · draw #12") | PTS-05 copy (D36) | no |
| `src/ui/copy/cookie-celebration.ts` | Add `lottery: (drawNo: number \| null, n) => "SiLoteri draw #12 won +1,234"` (no draw number: "SiLoteri draw won +N"); keep no "point" wording | PTS-14 | no |
| `src/ui/points/celebration-lines.ts` | Handle `case "lottery"` in `celebrationLineText` (quote null) | PTS-14 | no |
| `src/ui/points/points-member-api.ts` | Add `lotteryRules()` : `GET /api/lottery`, lax reader returning `{ on: boolean, intervalHours, ticketPrice }` only when `enabled && pointsOn` and both numbers are valid ints | PTS-13 row needs the live state | no |
| `src/ui/points/CookieRulesPage.tsx` | Load `lotteryRules()` in the existing `Promise.all`; a failure yields `null` (row omitted, page still renders); pass to `buildCookieRules` | PTS-13 | no |
| `src/ui/points/cookie-rules-rows.ts` | Optional 4th arg `lottery: LotteryRule \| null`; append a `costs` row `key: "lottery"` with `amount: price(ticketPrice)` and details (interval, "Prizes are not earnings") when set | PTS-13 / OQ-276 | no |
| `src/ui/copy/cookie-rules.ts` | Add `costs.lottery` copy: label "Buy SiLoteri tickets at the kiosk", `interval(h)` ("A draw every 6 hours"), `notEarned` | PTS-13 | no |
| Tests (see below) | new/extended | R5 | no |

No High-path file is touched. No migration, no schema, no env change.

## Data model / migration
None. Reads `lottery_tickets` and `lottery_draws` (SIM-214 schema) with org-scoped joins.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/me/history` | unchanged | items gain `lottery: { drawNo, number } \| null` (additive; null for non-lottery rows and in every other history endpoint) | unchanged | unchanged (own history only) |

`GET /api/lottery` is reused unchanged for the rules row.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/celebration.test.ts › lottery_prize is celebrated as a lottery line with the draw number` | CELEBRATED_SOURCES, line shape, total |
| `src/lib/points/celebration.test.ts › lottery_ticket, a reversed prize and a zero amount are not celebrated` | OQ-266, `isCelebratedCredit` |
| `src/lib/points/celebration.test.ts › prize mixed with check-in keeps order, cap and "more"` | line cap with the new kind |
| `src/ui/points/celebration-lines.test.ts › lottery line text` | "SiLoteri draw #12 won +1,234", draw number null |
| `src/ui/copy/cookie-celebration.test.ts` (extend the "never says point" list with `c.lottery(12, 1234)`) | copy rule |
| `src/lib/points/history.test.ts › toHistoryItem maps lottery draw and ticket number (three digits, "007")` and `› null for other sources` | DTO mapping (create file if missing) |
| `src/ui/points/history-format.test.ts › entryLabel lottery ticket / prize / no draw info` | PTS-05 labels |
| `src/lib/points/sources.test.ts` (existing, rerun) | prize never earned |
| `src/ui/points/cookie-rules-rows.test.ts › lottery row: price, interval, absent when off or null` | PTS-13 |
| `src/ui/points/points-member-api.test.ts` (or existing api test file) `› lotteryRules reads enabled+pointsOn, null otherwise, null on error` | reader |
| `src/server/points/history.db.test.ts` (or `points.db.test.ts`) `› own history returns draw no and ticket number for lottery rows; admin member history and granted return null` | the privacy rule, CI `pnpm test:db` |

## Approach
1. Pure first: extend `celebration.ts`, `history.ts` types and mapper, with unit tests (R5).
2. Server: add joins to the own-history query only. Org scope stays via `orgQuery` and `l.org_id = $1`; the joins are on `org_id` too (R6). No new route, so R7 is unaffected. `server-only` header already present in `history.ts`.
3. UI copy in `src/ui/copy/*` (D36), then `entryLabel`, celebration line text, rules row and loader. UI imports only `lib` (R1); `formatNumber` is in `src/lib/lottery`.
4. Run `pnpm format:check && pnpm typecheck && pnpm check:layers && pnpm test`; `pnpm test:db` for the new DB test (CI).

## Specialist input used
None (fast lane, no consults).

## Assumptions
- Default for OQ-276 (accepted by the ticket's "Open questions with defaults"): row shown only while SiLoteri is on; row text uses ticket price and interval.
- `GET /api/lottery` settles due draws as a side effect (existing behaviour, `route.ts:18`); opening the rules page therefore may settle. Accepted; alternative would be a new read-only endpoint, not worth it for this ticket.
- The history celebration reads the own history page (50 rows), so the prize line gets `drawNo` from the same item; an item without it prints the line without a number.
- Hotspots: `celebration.ts` / `celebration-lines.ts` may also be touched by SIM-220 (map confetti, if it reuses the celebration trigger); `history-format.ts` and `cookie-rules-rows.ts` by any open points ticket. Expect a trivial rebase.
- Admin member history (`/api/admin/points/members/:id/history`) shows the plain label "SiLoteri ticket" without the number by design (GAM-03 privacy).

## Blocking questions
None

## Split proposal
None. Estimated 250-350 changed lines including tests.
