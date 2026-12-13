
## Attempt 1

Files touched (all in plan):
- `src/lib/validate/points.ts`: optional `expectedPrice` (integer 1..10000) in `validateUnlockBody`; request contract.
- `src/lib/points/shop.ts`: `unlockRefusal` returns `price_changed` between `not_allowed` and `not_enough_points`; shared decision function.
- `src/server/points/unlock.ts`: passes `expectedPrice`, maps `price_changed` to 409 (after the item `for share` lock, before any write).
- `src/ui/points/points-member-api.ts`: `unlockItem(itemId, requestId, expectedPrice?)`.
- `src/ui/portal/usePixelLook.ts`: sends `item.price`.
- `src/ui/portal/wardrobe-shop-state.ts`: `settleUnlock` handles `price_changed` (close dialog, error notice, reload lists and balance).
- `src/ui/copy/portal.ts`: `shop.priceChanged` copy.
- Tests: `src/lib/validate/points.test.ts`, `src/lib/points/shop.test.ts`, `src/ui/portal/wardrobe-shop-state.test.ts` (also checks 409 maps to a "refused" outcome, so the request id resets), `src/ui/points/points-member-api.test.ts`, `src/app/api/wardrobe-items/wardrobe-unlock-routes.test.ts` (existing route test file: 400 cases, 409 `price_changed`, input passthrough), `src/server/points/unlock.db.test.ts` (matching, mismatching writes nothing, replay after price change, Admin-race).

Not changed: `error.ts` / `copy/api.ts` (`price_changed` already present), route.ts (no change needed), `docs/spec-v1.md` (PTS-09 error-list line not edited).

Checks: format:check exit 0; typecheck exit 0; check:layers exit 0; `pnpm test` 893 files passed, 9267 tests passed; `pnpm test:db src/server/points/unlock.db.test.ts` 17 passed; `pnpm build` exit 0.

Out-of-plan files: none.
Follow-ups: PTS-09 spec error list `409 price_changed` (Ming's confirmation in the plan round was "default: yes", not applied here); none.
Scope self-check: only plan files touched.

## Attempt 2
Fixes for review Attempt 1 (Issue 1 plus two nits).
- `src/server/points/unlock.db.test.ts`: new AC3 test for the unlock-first order. A blocker holds `lock table wardrobe_unlocks in share mode`, so the unlock stops after its item `for share` lock. The real `updateWardrobeItem` (`src/server/wardrobe/edit.ts`) then waits on `for update`. Both waits are confirmed through `pg_stat_activity` (1, then 2 lock waiters). After the blocker commits: unlock is 201 at price 10, the purchase ledger amount is -10, the edit completes, and the item price is 20. try/finally cleanup; no pooled client is patched.
- `src/lib/validate/points.ts`: the `expectedPrice` bounds come from `WARDROBE_LIMITS` (no literal 10000).
- `src/server/points/unlock.ts`: braces on the 409 `if`.
- Correction: the Attempt 1 follow-up claim ("unlock-first is the existing lock-order test") was wrong. The existing test covers Admin-holds-lock-first without `expectedPrice`. The new test covers unlock-first.
- Stability: the new test run 10 times alone, 10 passes (exit 0 each).
- Checks: format:check exit 0; typecheck exit 0; check:layers exit 0; `pnpm test` 893 files passed, 9267 tests passed; `pnpm build` exit 0; `pnpm test:db src/server/points/unlock.db.test.ts` 18 passed.
- Out-of-plan files: none.
