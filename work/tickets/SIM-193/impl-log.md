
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
Follow-ups: PTS-09 spec error list `409 price_changed` (Ming's confirmation in the plan round was "default: yes", not applied here); the Admin-race test covers price-change-first only (unlock-first is the existing lock-order test).
Scope self-check: only plan files touched.
