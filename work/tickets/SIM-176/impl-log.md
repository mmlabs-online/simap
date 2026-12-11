## Attempt 1 — 2026-12-10

### Files touched
| File | Required because |
|---|---|
| `src/lib/points/shop.ts` | Pure rules (`isItemLocked`, `lockedLookKey`, `withOwnedVisible`, `unlockRefusal`) and DTO types for SIM-177 |
| `src/lib/points/shop.test.ts` | AC 3, R5 |
| `src/lib/validate/points.ts` (+ `.test.ts`) | `validateUnlockBody` |
| `src/lib/api/error.ts` | New codes `not_enough_points`, `already_unlocked`, `item_locked` |
| `src/ui/copy/api.ts` | Plan-forced: `satisfies Record<ApiErrorCode, string>` needs a generic English text for each new code (SIM-177 planner note) |
| `src/server/points/unlock.ts` | `unlockItem`, `listOwnUnlockedItemIds`, `readLookShopState` |
| `src/server/points/unlock.db.test.ts` | AC 1, 2, 4, Owned list |
| `src/server/members/look.ts` (+ `look.db.test.ts`) | `item_locked` and owned-visible check in `saveOwnLook` |
| `src/app/api/wardrobe-items/[id]/unlock/route.ts` | POST unlock |
| `src/app/api/me/wardrobe-unlocks/route.ts` | GET owned ids |
| `src/app/api/wardrobe-items/wardrobe-unlock-routes.test.ts` | AC 4 route tests |
| `src/app/api/me/look/route.test.ts` | `item_locked` passes through as 422 |

### Tests added / changed
- `shop.test.ts`: isItemLocked, lockedLookKey, withOwnedVisible (+ refusedKey), unlockRefusal
- `points.test.ts` (validate): validateUnlockBody
- `unlock.db.test.ts`: 201 rows, not enough points, replay 200, owned 409, requestId reuse 409, parallel (two items / same item), Admin price race, points off / hidden / free / super-admin / removal, other org 404, purchase not reversible, listOwnUnlockedItemIds
- `look.db.test.ts`: item_locked, unlocked saved, worn-before-pricing, points off, owned hidden, refusal order
- `wardrobe-unlock-routes.test.ts`: auth mark, 401, 404/400, status pass-through, refusal mapping, GET + 503
- `me/look/route.test.ts`: 422 item_locked mapped

### Checks (actual output summary)
- typecheck: exit 0 (`pnpm typecheck`); `pnpm check:layers`: 2073 files, no violations
- format:check: All matched files use the correct format.
- test: Test Files 809 passed | 1 skipped; Tests 8239 passed | 7 skipped
- test:db: Test Files 66 passed (66); Tests 1047 passed (1047)
- build: `pnpm build` exit 0; both new routes listed

### Out-of-plan files
`src/ui/copy/api.ts` (plan-forced, see above). Nothing else.

### Follow-ups (noticed, not done)
- Spec PTS-09 line 2291 says "ref = item id"; the code follows PTS-01/D168 (ref = request id). Align the spec.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.
