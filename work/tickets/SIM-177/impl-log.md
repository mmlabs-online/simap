## Attempt 1 — 2026-12-10

SIM-176 contract checked against the real code on this branch: `POST /api/wardrobe-items/{id}/unlock` body `{ requestId }`, 201/200 `UnlockResponse`; `GET /api/me/wardrobe-unlocks` `{ itemIds }`; `unlockRefusal`, `UnlockResponse`, `OwnedItemsDto` exported from `src/lib/points/shop.ts`; codes `not_enough_points`, `already_unlocked`, `item_locked` in `src/lib/api/error.ts` with generic copy in `src/ui/copy/api.ts`. All match the plan's Assumptions. Two commits: Admin price part first, then the picker.

### Files touched
| File | Required because |
|---|---|
| `src/ui/characters/wardrobe-api.ts` | `patchItem` body widened to `WardrobeItemPatchValue` (price) |
| `src/ui/characters/characters-state.ts` | `ItemEditing.field`, `pricePlan`, `priceText`, `priceErrorMessage`, `settleItem(messageOf)` |
| `src/ui/characters/ItemList.tsx` | price pill, Price button, inline price editor |
| `src/ui/characters/CharactersPage.tsx` | `onPriceStart` / `onPriceSave`, `writeItem(messageOf)`, `NO_ITEMS` stubs |
| `src/ui/copy/characters.ts` | price copy (D36) |
| `src/ui/points/points-member-api.ts` | `unlockItem`, `ownedItems` |
| `src/ui/portal/wardrobe-shop-state.ts` (new) | pure shop rules |
| `src/ui/portal/pixel-look-state.ts` | `PickerState.shop`, offer price/lock/owned, `withShop`, `reconcileDraft`, `item_locked` |
| `src/ui/portal/usePixelLook.ts` | gate, balance and owned loads, unlock flow, request id ref |
| `src/ui/portal/PixelLookPicker.tsx` | balance line, notice, Owned sub-group, price line and Unlock |
| `src/ui/portal/WardrobeUnlockDialog.tsx` (new) | confirm dialog |
| `src/ui/portal/ProfileTab.tsx` | wiring; dialog rendered after the profile form |
| `src/ui/copy/portal.ts` | `character.shop` block and four `errors` texts |
| tests | see below; `src/ui/portal/test-look.ts` gets `shopOn()` |

### Tests added / changed
- `characters-state.test.ts` › pricePlan, priceText, priceErrorMessage (+ settleItem with mapper)
- `CharactersView.test.tsx` › priced/free row text, Price button label and busy state, price editor markup
- `wardrobe-api.test.ts` › patchItem price body
- `points-member-api.test.ts` › unlockItem (201/200, refusals, malformed, network), ownedItems
- `wardrobe-shop-state.test.ts` (new) › unlockCheck, checkReason, unlockRequestId, settleUnlock per code, loads, shopGate
- `pixel-look-state.test.ts` › shop offers (off, on, owned hidden, worn-before-pricing, fail closed, choose, withShop reconcile, item_locked, sheet refs)
- `PixelLookPicker.test.tsx` › shop markup (off, on, Unlock sibling, short balance, Owned, saving, notice roles, balance failed, worn-before-pricing)
- `WardrobeUnlockDialog.test.tsx` (new) › content, short balance, error and submitting

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: 2077 files, no violations
- format:check: all matched files use the correct format
- test: 811 files passed, 1 skipped; 8286 tests passed, 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The hook (`usePixelLook`) and `ProfileTab` wiring have no automated test (node-only Vitest, no DOM); covered by the Ming walk-through.
- Unlock a hidden-but-owned item that is also the admin-hidden worn row: no special copy.

### Scope self-check
- Could the diff be smaller? No: markup and pure state are the bulk, as planned.
- Diff size: see `git diff --stat main...HEAD`.

## Attempt 2 (REWORK)

### Files touched
- `src/ui/portal/usePixelLook.ts`: memo deps now `[state.dtos, state.saved, state.shop.owned]` so sheet refs of owned hidden items are recomputed (review Issue 1).
- `src/ui/portal/WardrobeUnlockDialog.tsx`: "Balance after" renders only when `p.check.ok` (Issue 2).
- `src/ui/portal/WardrobeUnlockDialog.test.tsx`: short-balance test asserts "Balance after" is absent.

### Checks
- format:check, typecheck, check:layers (2077 files, no violations), build: exit 0
- test: 811 files passed, 1 skipped; 8286 tests passed, 7 skipped

### Out-of-plan files
None.
