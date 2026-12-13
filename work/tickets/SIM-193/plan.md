Status: READY

# Plan — SIM-193: Unlock expected-price guard (409 price_changed)

## Scope summary
Sources: ticket.md; `docs/spec-v1.md` PTS-09 (lines 2312–2323): "Unlocking writes a `purchase` ledger row … in one transaction … Purchases are final."; SIM-176 security review 🟡 "The unlock request carries no expected price"; D160, D168.

Ticket scope, quoted:
- "`POST /api/wardrobe-items/[id]/unlock` accepts an optional `expectedPrice` (whole number 1–10,000) next to `requestId`. When present and different from the item's price read under the item lock, answer 409 `price_changed` before any write. Absent = today's behaviour."
- "Add the `price_changed` error code with generic copy." Already present (`src/lib/api/error.ts:150`, `src/ui/copy/api.ts:154`, from PTS-12 music). Nothing to add there beyond verifying it.
- "The picker (SIM-177) sends the price it displayed. On `price_changed` it reloads the item list and balance, closes or refreshes the confirm dialog, and tells the member the price changed."
- "A replay of the same `requestId` that already succeeded still answers 200 with the first result, even if the price has changed since."

Out of scope: required `expectedPrice`; other SIM-176 follow-ups; spec edits beyond adding `409 price_changed` to the PTS-09 error list (see Assumptions).

Order of checks settled at PLAN (the ticket left it open). It follows the PTS-12 precedent in `src/lib/points/music-charge.ts` (`price_changed` before `not_enough_points`):
1. replay by `requestId` (existing, 200, ignores `expectedPrice`)
2. `member_not_assignable`, item 404 (existing)
3. `already_unlocked` (409)
4. `not_allowed` (hidden, or price null/made free) (422)
5. NEW `price_changed` (409) when `expectedPrice` is given and `!== item.price`
6. `not_enough_points` (422)

An item made free or hidden with an `expectedPrice` answers `not_allowed`, not `price_changed`: the item is not for sale at all, and the picker already handles `not_allowed` ("no longer be unlocked", reloads lists).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Matching `expectedPrice` succeeds as before (201, one purchase row, one unlock row) | `pnpm test:db` › unlock.db.test (new case "matching expectedPrice") |
| 2 | Differing `expectedPrice` answers 409 `price_changed`, writes nothing | `pnpm test:db` › new case counts ledger and unlock rows = 0; unit test of `unlockRefusal` |
| 3 | Racing Admin price change: old price debited or `price_changed`, never the new price | `pnpm test:db` › new race case: Admin price edit vs unlock with old `expectedPrice`, both orders; relies on the item `for share` lock (unlock.ts:99) |
| 4 | Bad `expectedPrice` (non-integer, <1, >10,000, wrong type) answers 400 `invalid_request`; omitted keeps behaviour | `pnpm test` › `validateUnlockBody` cases; route test for 400 |
| 5 | Picker sends displayed price; on `price_changed` reloads lists and balance, clear message, request id reset | `pnpm test` › `settleUnlock` price_changed case (effects, notice, dialog closed); points-member-api test that body carries `expectedPrice`; request-id reset follows from `submitOutcome(r) !== "unknown"` (usePixelLook.ts:132), verify a 409 maps to a definite outcome |
| 6 | Replay of a succeeded `requestId` after a price change stays 200 | `pnpm test:db` › new case "replay after price change" |

## Ming verification after merge
Manual: as Admin change a price while a member has the Unlock dialog open, then confirm; the member sees the price-changed message and the new price, and no points are spent. (Also confirm the PTS-09 spec error-list line, see Assumptions.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/points.ts` (154–161) | `UnlockInput` gets `expectedPrice: number \| null`; accept optional key `expectedPrice`, integer 1–10,000, else `{ok:false, field:"body"}` | Request contract | No |
| `src/lib/points/shop.ts` (68–81) | Add `EXPECTED_PRICE_MAX_UNLOCK = 10000`; `unlockRefusal` takes optional `expectedPrice`, returns `"price_changed"` between `not_allowed` and `not_enough_points`; extend `UnlockRefusalCode` | Single decision function shared by server and UI | No |
| `src/server/points/unlock.ts` (111–119, 34–40) | Pass `input.expectedPrice` to `unlockRefusal`; map `price_changed` to 409; widen `UnlockResult` 409 code union | The compare happens after the item `for share` lock, before any insert | No (not matching `auth*`) |
| `src/app/api/wardrobe-items/[id]/unlock/route.ts` | Update doc comment only if needed (handler passes `v.value` already) | Contract note | No |
| `src/ui/points/points-member-api.ts` (238–239) | `unlockItem(itemId, requestId, expectedPrice?)` posts `{requestId, expectedPrice}` | Picker sends displayed price | No |
| `src/ui/portal/wardrobe-shop-state.ts` (87–127) | `settleUnlock` case `price_changed`: close dialog, error notice `copy.shop.priceChanged`, effects `reloadLists` + `reloadBalance` (+ `reloadOwned` not needed) | Picker behaviour | No |
| `src/ui/portal/usePixelLook.ts` (129) | Pass `item.price` to `unlockItem` | Picker sends displayed price | No |
| `src/ui/copy/portal.ts` (~227) | Add `shop.priceChanged`: "The price changed. The list has been reloaded; check the new price and try again." | Picker copy (D36) | No |
| Tests next to each (see below) | New/extended | R5 | No |
| `docs/spec-v1.md` PTS-09 error list | Add `409 price_changed` only after Ming confirms | Ticket out-of-scope note; touch only if confirmed | No |

No file on the High path list is touched.

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/wardrobe-items/[id]/unlock` | `{ requestId: uuid, expectedPrice?: integer 1..10000 }` | `{ unlock: {itemId, price, unlockedAt}, spend }` | 201 new, 200 replay; 400 `invalid_request`; 404 `not_found`; 409 `already_unlocked` / `not_allowed` (replay mismatch) / NEW `price_changed`; 422 `not_allowed` / `not_enough_points` / `no_linked_member` / `member_not_assignable`; auth codes only from the wrapper (R7) | member (unchanged) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/points.test.ts` › validateUnlockBody expectedPrice | absent → null; 1 and 10000 ok; 0, 10001, 1.5, "5", null, NaN, negative → bad; unknown extra key still bad |
| `src/lib/points/shop.test.ts` › unlockRefusal price_changed | order: owned > not_allowed > price_changed > not_enough_points; equal price → null; absent → today's result; free item with expectedPrice → not_allowed |
| `src/ui/portal/wardrobe-shop-state.test.ts` › settleUnlock price_changed | dialog closed, error notice, reloadLists + reloadBalance effects |
| `src/ui/points/points-member-api.test.ts` › unlockItem body | body includes `expectedPrice` when given |
| route test (existing unlock route test file, or new `route.test.ts`) | 409 `price_changed` mapped via `apiError`; 400 on bad `expectedPrice` |
| `pnpm test:db` unlock db test › matching / mismatching / replay-after-price-change / Admin-race | Criteria 1, 2, 3, 6 (mismatch asserts zero ledger and unlock rows) |

## Approach
1. Validator and shared constant; extend `unlockRefusal` (pure, unit tested first).
2. Service: pass `expectedPrice`, map the new refusal to 409 after the existing lock order (member `for no key update` → item `for share`); no new locks (header comment unchanged). R7: refusal is decided before any write.
3. API client and picker: send `item.price`, settle `price_changed`, add copy.
4. DB tests including the race (price edit holding `for update` while unlock waits on `for share`).
5. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` locally if a DB is up, else CI.

Rules: R1 (lib code imported by server and UI via `@/`, no cross-layer imports), R4 (only listed files), R5 (tests included), R7 (409 domain refusal, no 401/403 from handler).

## Specialist input used
None (fast lane).

## Assumptions
- `price_changed` already exists in `error.ts` and `copy/api.ts`; no change needed there beyond confirming the existing tests list it.
- Check order as settled above; reviewer should treat it as the plan's decision.
- Item made free/hidden with `expectedPrice` → `not_allowed` (existing picker handling).
- Spec: adding `409 price_changed` to the PTS-09 error list is deferred to Ming's confirmation; if not confirmed in the plan round, skip that edit and log a follow-up.
- Hotspots: `usePixelLook.ts`, `wardrobe-shop-state.ts`, `copy/portal.ts` are SIM-177 files; no other open ticket known to edit them. Orchestrator should check the board for open tickets on the same files (SIM-094, SIM-120 in the same batch not expected to).
- Whether a 409 `price_changed` counts as a definite outcome for `submitOutcome` is assumed true (non-5xx/non-network); the implementer confirms by a unit test.

## Blocking questions
None. Non-blocking, for the plan round (proposed default in each):
1. May the PTS-09 error list in `docs/spec-v1.md` get `409 price_changed`? Default: yes, one-line edit.
2. Item made free/hidden while `expectedPrice` is sent: `not_allowed` or `price_changed`? Default: `not_allowed`.

## Split proposal
None. Estimated under 250 changed lines including tests.
