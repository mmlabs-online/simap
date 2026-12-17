Status: READY

# Plan — SIM-235: SiLoteri buy rules for digit sets: one ticket per set, 80 per member (GAM-03, D219)

## Scope summary
Spec GAM-03 (`docs/spec-v1.md` ~3527-3536), quoted: "On an `any_order` draw (D219) 'already holds' means the same digit set in any order: holding 581, buying 158 (or listing 581 and 158 in one request) is 422 `number_taken` ... The ticket is stored and shown sorted (581 → 1 5 8, OQ-303) ... the per-member limit there is **80** by default ... and stays 500 on `exact` draws. More than the member's remaining allowance for the draw is 422 `ticket_cap` with the remaining count (OQ-257)."

Status code conflict: the ticket says "409 `number_taken`", the spec (and today's code, `buy.ts:105`, `buy-plan.test.ts`) says **422**. The spec wins: keep 422 and do not change the code's status. (Flag to Ming; no plan change needed.)

Out of scope: opening/settling `any_order` draws (SIM-236), Buy sheet UI (SIM-238). No endpoint is opened as `any_order` here; DB tests insert `any_order` draws directly.

Schema from SIM-234 (merged): `lottery_draws.match_rule`, `lottery_tickets.digit_set`, unique key `lottery_tickets_org_draw_member_digit_set_key`. The insert trigger requires `digit_set` = sorted `lpad(number,3,'0')` on `any_order` draws and null on `exact` draws (see migration lines 106-135).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Buying 158 after 581 in one `any_order` draw → `number_taken`, balance unchanged; one request with 581 and 815 → refused as a whole | `buy.db.test.ts` › "any_order: held set in another order -> number_taken, no ledger row"; › "any_order: two orderings in one request -> number_taken, nothing written"; `buy-plan.test.ts` equivalents |
| 2 | `exact` draws behave as today (500 cap, number uniqueness) | Existing `buy.db.test.ts` and `buy-plan.test.ts` pass unchanged; new › "exact: digit_set stays null, cap 500" |
| 3 | 81st ticket on an `any_order` draw refused with `ticket_cap`; state read reports the right remaining | `buy-plan.test.ts` › "any_order cap 80"; `buy.db.test.ts` › "any_order: 81st -> ticket_cap cap 80 remaining 0"; `state.db.test.ts` › "myRemaining follows the match rule (80 / 500)" |
| 4 | Unit tests for canonical set and match count (115 vs 155 = 2, 111 vs 112 = 2, 158 vs 581 = 3) | `src/lib/lottery/match.test.ts` |
| 5 | Concurrent double buy of two orderings of one set writes one ticket | `buy.db.test.ts` › "any_order: parallel requests with 581 and 158 -> one ok, one number_taken, one ticket" |
| 6 | 23505 on either key maps to `number_taken` | `buy.test.ts` › conflictKind cases for `lottery_tickets_org_draw_member_digit_set_key` and `..._number_key` |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/match.ts` | New pure lib: `canonicalDigits(n)` (sorted 3-digit string), `canonicalNumber(n)` (int of sorted digits), `matchCount(a, b)` (multiset overlap 0-3) | Scope bullet 1; shared with SIM-236 | No |
| `src/lib/lottery/match.test.ts` | New unit tests | AC 4 | No |
| `src/lib/lottery/types.ts` | Add `LOTTERY_MAX_TICKETS_ANY_ORDER = 80`, export `type MatchRule`, helper `ticketCapFor(rule)` (line 8 has the 500 constant; keep it) | Per-rule cap | No |
| `src/lib/lottery/buy-plan.ts` | `planPurchase` gets `rule: MatchRule`; on `any_order` compares canonical sets (held and requested, requested duplicates by set also `number_taken`); cap by rule | AC 1, 3 | No |
| `src/lib/lottery/buy-plan.test.ts` | Add any_order cases, keep exact cases (pass `rule: "exact"`) | AC 1-3 | No |
| `src/lib/lottery/dto.ts` | `toUnsettledDraw` option `cap` (default 500) for `myRemaining` (line 27) | AC 3 | No |
| `src/lib/lottery/dto.test.ts` | Case for the cap option | AC 3 | No |
| `src/server/lottery/buy.ts` | Select `match_rule` (line 159); held query adds `digit_set` use; call `planPurchase` with rule; store `canonicalNumber` and `digit_set` on `any_order` (insert at 252-266, add `$9::text[]` digit sets, null on exact); `conflictKind` maps `lottery_tickets_org_draw_member_digit_set_key` and `..._number_key` to `number_taken` | AC 1, 5, 6 | No |
| `src/server/lottery/buy.test.ts` | `conflictKind` cases for both keys | AC 6 | No |
| `src/server/lottery/buy.db.test.ts` | New any_order describe (insert draws directly with `match_rule='any_order'`) | AC 1, 3, 5 | No |
| `src/server/lottery/state.ts` | Select `d.match_rule` (line 74); pass cap to `toUnsettledDraw` (line 106) | AC 3 | No |
| `src/server/lottery/state.db.test.ts` (or the existing state DB test file; implementer finds it with Grep `readLotteryState`) | myRemaining by rule | AC 3 | No |

No file matches a High path (no `db/migrations`, `src/server/http`, `**/config.*`). Tier: Low/Medium, diff under ~400 lines.

## Data model / migration
None (SIM-234 shipped the schema).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | /api/lottery/tickets | unchanged (validator stays mode-agnostic) | unchanged; ticket `number` is returned sorted on `any_order` (581 → "158") | existing: `number_taken` 422, `ticket_cap` 422 with `cap` 80 and `remaining` on any_order | unchanged |
| GET | /api/lottery | unchanged | `myRemaining` per unsettled draw follows the draw's rule | unchanged | unchanged |

`maxTicketsPerMember` (state top level, `state.ts:218`) stays 500; the per-draw cap is conveyed by `myRemaining` only. No new DTO field (UI work is SIM-238).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| match.test.ts › canonicalDigits sorts, keeps leading zeros ("015") | pure lib |
| match.test.ts › matchCount 115/155 = 2, 111/112 = 2, 158/581 = 3, 123/456 = 0, 111/111 = 3 | AC 4 |
| buy-plan.test.ts › any_order held 581, buy 158 -> number_taken | AC 1 |
| buy-plan.test.ts › any_order request lists 581 and 815 -> number_taken | AC 1 |
| buy-plan.test.ts › any_order cap 80: held 79 + 2 -> ticket_cap remaining 1; exact cap 500 unchanged | AC 2, 3 |
| buy.test.ts › conflictKind both key names -> number_taken; other 23505 constraint -> null | AC 6 |
| buy.db.test.ts › any_order: 158 after 581 refused, balance unchanged, no ledger row | AC 1 |
| buy.db.test.ts › any_order: 581 + 815 in one request refused whole | AC 1 |
| buy.db.test.ts › any_order: ticket stored sorted with digit_set ("158"); 105 stored as number 15, digit_set "015" | storage |
| buy.db.test.ts › any_order: 81st ticket -> ticket_cap cap 80 | AC 3 |
| buy.db.test.ts › any_order: parallel 581 vs 158 -> one ok, one number_taken, one ticket row | AC 5 |
| buy.db.test.ts › exact draw still stores null digit_set | AC 2 |
| state db test › myRemaining 80 minus held on any_order, 500 minus held on exact | AC 3 |

## Approach
1. Write `match.ts` + tests first (pure, no server imports; R1 layer lib).
2. Add the rule and caps to `types.ts`; extend `planPurchase` (rule param; sets for `any_order`). Order of refusals unchanged: number_taken, ticket_cap, price_changed, not_enough_points.
3. `buy.ts`: read `match_rule` with the draw; on `any_order` compute held sets from `digit_set` (or canonical of `number`), plan, then insert sorted numbers with `digit_set`. The lottery lock and member lock already serialize buys, so the concurrent test relies on them; `conflictKind` is the backstop for the unique keys (both map to `number_taken`, 422).
4. `state.ts` + `dto.ts`: cap by rule for `myRemaining`.
5. DB tests insert `any_order` draws directly (with a helper copying the SIM-234 test helpers in `schema.db.test.ts` / `src/test/db/lottery.ts`; do not edit the latter, per SIM-234 note, unless unavoidable and then record it).
Rules: R1 (lib has no server imports), R6 (all queries via `orgQuery`), R7 (refusals returned normally, no late 401/403), R5 (tests with logic).

## Specialist input used
None (fast lane).

## Assumptions
- Spec 422 for `number_taken` wins over the ticket's "409".
- Stored `number` on `any_order` is the integer of the sorted digits (158 -> 158, 105 -> 15); `digit_set` the 3-char string; matches the SIM-234 trigger.
- Hotspot: `buy.ts`, `buy-plan.ts`, `state.ts`, `dto.ts` will also be edited by SIM-236 (settle may touch `state.ts`) and SIM-238 (UI reads `myRemaining`); expect a rebase.
- Super-admin `myRemaining: 0` behaviour unchanged.

## Blocking questions
None.

## Split proposal
None.
