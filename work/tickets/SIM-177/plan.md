Status: READY

# Plan — SIM-177: Wardrobe shop UI: Admin price field and Unlock in the character picker

## Scope summary
`docs/spec-v1.md` PTS-09 (lines 2287-2297):
> - On Configurations → Characters (VIS-06) an Admin sets or clears a price on any wardrobe item (whole points
>   1–10,000; empty = free). Price changes are audited and never affect existing unlocks.
> - In the POR-06 picker, a priced item the member has not unlocked shows its price and an **Unlock** action; it
>   is enabled only when the spend balance covers the price. Unlocking writes a `purchase` ledger row ... (422
>   `not_enough_points`, 409 `already_unlocked`, idempotent). Purchases are final.
> - An unlocked item is kept forever: it stays in the member's picker under "Owned" even if the Admin hides it or
>   changes its price later (as VIS-06 hidden items keep rendering).
> - The server refuses a look that wears a priced item the member has not unlocked (422 `item_locked`), except an
>   item the member already wore before it was priced (kept until they change it, like hidden items). While points are
>   off every visible item is free to wear (OQ-143).

VIS-06 (line 2119-2120): "Every visible item is free to wear, except items the Admin prices in the points shop while
points are on (PTS-09, D160): those are worn only after the member unlocks them. Colours and hair styles are never
priced."
D168 (`work/decisions.md:175`): purchases "carry a browser-generated request id (UUID) stored as the ledger `ref`; ...
an `apiFetch` re-send or double click writes nothing new and returns the first result."
Ticket scope: price field per item (empty = free); locked priced item shows price and **Unlock**, enabled only when
the balance covers it; confirm dialog states purchases are final; "Owned" group; clear messages for
`not_enough_points`, `already_unlocked`, `item_locked`; copy in the existing characters / portal copy files; the
picker shows the member's balance next to prices (ticket default: yes).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin sets and clears a price and sees it in the list. | `characters-state.test.ts` › `pricePlan` cases; `CharactersView.test.tsx` › "items: a priced row shows '250 points', a free row 'Free' (text, not colour)", › "price editor: labelled field, hint, Save/Cancel, error role=alert"; `wardrobe-api.test.ts` › "patchItem sends { price: 250 } and { price: null }". In code: `onPriceSave` goes through `writeItem`, which reloads the items (`CharactersPage.tsx:215-245`). |
| 2 | A member unlocks an item they can afford, the balance drops, and the item moves to Owned. | `wardrobe-shop-state.test.ts` › "unlock 201/200: spend = response.spend, item added to owned, dialog closed, success notice, draft unchanged"; `pixel-look-state.test.ts` › "offered: owned item listed with owned=true (also when hidden), not locked"; `PixelLookPicker.test.tsx` › "Owned sub-group lists owned items first, under an 'Owned' heading"; `points-member-api.test.ts` › "unlockItem posts exactly { requestId } to /api/wardrobe-items/{id}/unlock; 201 and 200 ok". |
| 3 | Unlock is disabled with a reason when the balance is too low; refusals show clear messages. | `wardrobe-shop-state.test.ts` › `unlockCheck` (short by n, equal = allowed, loading, failed) and › "settle: each code → its notice/effects" (not_enough_points, already_unlocked, not_allowed, not_found, points_off, unknown outcome); `pixel-look-state.test.ts` › "pickerErrorMessage(item_locked) → itemLocked text; failed() sets reloadOptions"; `PixelLookPicker.test.tsx` › "short balance: Unlock aria-disabled, aria-describedby points at visible 'You need 40 more points'". |
| 4 | Keyboard-operable, labelled, usable at 390 px, prices never by colour alone. | `PixelLookPicker.test.tsx` › "Unlock is a type=button sibling of the card label, aria-label 'Unlock <name> for N points'", › "locked card radio is disabled and named '<name>, locked, N points'", › "price shown as text with lock icon"; `WardrobeUnlockDialog.test.tsx` › "dialog: title, price, balance after, final-purchase text, submit disabled with reason when short"; `CharactersView.test.tsx` price editor test. 390 px: Ming verification below. |

## Ming verification after merge
- Walk-through in `pnpm dev` (needs an Identity dev token): as Admin set a price of 250 on a top, clear it, set it
  again; as a member with points on, see "You have N points", see the priced top locked with "250 points", unlock it
  (confirm dialog says purchases are final), see the balance drop and the top under "Owned"; with a low balance see
  Unlock disabled with "You need X more points".
- Same picker at 390 px wide (devtools): cards and Unlock buttons wrap, nothing overflows; keyboard only: Tab reaches
  every Unlock button, Enter opens the dialog, Esc closes it and focus returns to the Unlock button.
- Points off: no prices, no Unlock, no balance; priced items are selectable.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/characters/wardrobe-api.ts` | `patchItem` body type `OptionPatchValue` → `WardrobeItemPatchValue` (line 40) | Admin sends `price` | No |
| `src/ui/characters/characters-state.ts` | `ItemEditing` gains `field?: "price"` (absent = rename, line 238); new `pricePlan(current, raw)`, `priceText(price)`; `settleItem(result, messageOf = itemErrorMessage)` (line 290); `priceErrorMessage(code)` | AC1 pure logic | No |
| `src/ui/characters/ItemList.tsx` | Price text Pill in the name line (lines 99-103); "Price" button in the action strip; inline price editor form when `editing.field === "price"`; handlers type gains `onPriceStart`, `onPriceSave` | AC1, AC4 | No |
| `src/ui/characters/CharactersPage.tsx` | `onPriceStart` / `onPriceSave` in `itemHandlers` (after line 295) via `writeItem`; `writeItem` takes an optional `messageOf`; `NO_ITEMS` stubs (lines 64-73) | AC1 | No |
| `src/ui/copy/characters.ts` | `row.price`, `row.priceLabel(name)`, `row.priceField`, `row.priceHint`, `row.priceError`, `items.free`, `items.priceTag(n)`; `status.priced(name, n)`, `status.madeFree(name)` | Copy rule D36 | No |
| `src/ui/points/points-member-api.ts` | Add `unlockItem(itemId, requestId)` and `ownedItems()` with readers for `UnlockResponse` / `OwnedItemsDto` | Unlock and Owned calls; reuses `call` (status kept for `submitOutcome`) | No |
| `src/ui/portal/wardrobe-shop-state.ts` | New, pure: `ShopState`, `SHOP_OFF`, `unlockCheck`, `unlockRequestId`, `settleUnlock`, `ownedLoaded`, `balanceLoaded`, `shopGate` | AC2, AC3 pure logic | No |
| `src/ui/portal/pixel-look-state.ts` | `PickerState.shop`; `Offer` gains `price?`, `lock?`, `owned?`; `offered(dtos, worn, shop = SHOP_OFF)` adds owned-hidden items and lock/price; `choose` refuses locked offers; draft reconcile drops locked ids; `pickerErrorMessage` maps `item_locked`, `failed()` reloads on it; `withShop(s, next)` wrapper | AC2, AC3 | No |
| `src/ui/portal/usePixelLook.ts` | Gate, balance and owned loads, unlock open/close/confirm, request id ref, effects of `settleUnlock` | Wiring | No |
| `src/ui/portal/PixelLookPicker.tsx` | Balance line + shop notice; Owned sub-group; price line, lock icon and Unlock button for priced offers; new props | AC2-AC4 | No |
| `src/ui/portal/WardrobeUnlockDialog.tsx` | New. Confirm dialog on `EntityFormDialog` | Ticket scope (confirm, final) | No |
| `src/ui/portal/ProfileTab.tsx` | Pass shop props to the picker (lines 210-225); render `WardrobeUnlockDialog` as a sibling **after** the `<form>` (lines 189-236) | Wiring; no nested form | No |
| `src/ui/copy/portal.ts` | `profile.character.shop` block and `errors.itemLocked` / `notEnoughPoints` / `alreadyUnlocked` / `unlockRetry` (lines 194-198) | Copy rule D36, AC3 | No |
| `src/ui/characters/characters-state.test.ts` | `pricePlan`, `priceErrorMessage`, `settleItem` with `messageOf` | R5 | No |
| `src/ui/characters/CharactersView.test.tsx` | Price display and editor markup (in `describe("items")`, line 195) | R5 | No |
| `src/ui/characters/wardrobe-api.test.ts` | PATCH price body | R5 | No |
| `src/ui/points/points-member-api.test.ts` | `unlockItem` / `ownedItems` with a fake fetcher | R5, ticket test plan | No |
| `src/ui/portal/wardrobe-shop-state.test.ts` | New. Pure shop rules | R5 | No |
| `src/ui/portal/pixel-look-state.test.ts` | `offered` / `choose` / reconcile / `item_locked` cases | R5 | No |
| `src/ui/portal/PixelLookPicker.test.tsx` | Shop markup cases | R5 | No |
| `src/ui/portal/WardrobeUnlockDialog.test.tsx` | New. Dialog markup | R5 | No |
| `src/ui/portal/test-look.ts` | Optional: `shopOn(over)` fixture helper next to `item()` (line 29) | Test fixtures | No |

No High path (all under `src/ui/**`). No server, route or `src/lib/**` file is changed; `@/lib/points/shop` (SIM-176)
is only imported.

## Data model / migration
None.

## API contract
None changed by this ticket. It consumes, unchanged, the SIM-176 contract
(`/home/user/simap-wt176/work/tickets/SIM-176/plan.md` "API contract") and existing endpoints:

| Method | Path | Request | Response | Codes used by the UI | Permission |
|---|---|---|---|---|---|
| PATCH | `/api/wardrobe-items/{id}` (SIM-175) | `{ price: int 1..10000 \| null }` | `WardrobeItemDto` | 422 `invalid_option`, 404 | admin |
| POST | `/api/wardrobe-items/{id}/unlock` (SIM-176) | `{ requestId }` | 201 / 200 `UnlockResponse` `{ unlock: { itemId, price, unlockedAt }, spend }` | 422 `not_enough_points`, 409 `already_unlocked`, 422 `not_allowed`, 409 `not_allowed`, 409 `points_off`, 404, 422 `no_linked_member` / `member_not_assignable`, 503 | user |
| GET | `/api/me/wardrobe-unlocks` (SIM-176) | — | `OwnedItemsDto` `{ itemIds }` | 503 | user |
| GET | `/api/points/me` (existing) | — | `PointsBalanceDto` (`spend`) | 409 `points_off` | user |
| PUT | `/api/me/look` (existing + SIM-176) | look | look | new 422 `item_locked` | user |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `characters-state.test.ts` › `pricePlan`: "" and "  " → patch `{price:null}` when current is a number, noop when current is null; "250" → `{price:250}`; " 250 " trimmed; same as current → noop; "1" and "10000" ok; "0", "10001", "-1", "1.5", "1e3", "12a", "２５" (full-width) → invalid; uses `WARDROBE_LIMITS` | AC1, boundary |
| › `priceErrorMessage`: `invalid_option` → `row.priceError`; other codes as `itemErrorMessage`; `settleItem(r, priceErrorMessage)` uses it | AC1 |
| `CharactersView.test.tsx` › "a priced row shows '250 points' and a free row 'Free' as text" | AC1, AC4 |
| › "price editor: field labelled 'Price (points)', hint linked by aria-describedby, error role=alert linked, Save submit + Cancel; rename form not shown" | AC1, AC4 |
| › "Price button aria-label 'Set the price of <name>', disabled while busy" | AC4 |
| `wardrobe-api.test.ts` › "patchItem sends { price: 250 } and { price: null } as JSON" | AC1 |
| `points-member-api.test.ts` › "unlockItem posts exactly { requestId } to /api/wardrobe-items/<encoded id>/unlock; 201 and 200 ok with status" | AC2 |
| › "unlockItem: 422 not_enough_points / 409 already_unlocked keep code and status; malformed 2xx → internal; network error status null" | AC3, D168 |
| › "ownedItems: GET /api/me/wardrobe-unlocks → itemIds; non-array → internal" | AC2 |
| `wardrobe-shop-state.test.ts` › `unlockCheck`: spend 300 price 250 → ok; spend == price → ok; spend 210 price 250 → short by 40; spend negative → short; balance loading → `loading`; balance or owned failed → `unavailable` | AC3 |
| › `unlockRequestId`: same item after an unknown outcome → same id; another item → new id; after a definite answer → new id | D168 |
| › `settleUnlock`: 201/200 → owned gains the item, spend = response spend, confirm closed, success notice, effects `{ reloadOwned }` | AC2 |
| › 409 `already_unlocked` → treated as owned, neutral notice, effects reload owned + balance | AC3 |
| › 422 `not_enough_points` → dialog stays open with error, effects reload balance | AC3 |
| › 422 `not_allowed` / 404 `not_found` → dialog closed, notice, effects reload lists + owned | AC3 |
| › 409 `points_off` → effects `markOff`, dialog closed, points-off notice | OQ-143 |
| › unknown (status null / 5xx) → dialog open, retry error, request id kept (via `submitOutcome`) | D168 |
| › `shopGate(off)`: spend cleared, confirm closed; `ownedLoaded` failure → owned null, status failed | Fail closed |
| `pixel-look-state.test.ts` › "offered with SHOP_OFF is unchanged (existing cases still pass); priced items selectable when off" | OQ-143 |
| › "shop on: priced unowned visible item → price + lock; owned → owned=true, no price, no lock; free item → no price" | AC2 |
| › "owned hidden item with art is listed (also when off); unowned hidden still only as the worn row" | Owned rule |
| › "priced unowned item worn now (saved) → price shown, no lock (worn-before-pricing)" | PTS-09 exception |
| › "shop on, owned unknown (null) → priced items locked (fail closed)" | Fail closed |
| › "choose refuses a locked id; accepts an owned hidden id" | AC2 |
| › "reconcile: after owned/gate load, a draft id that is now locked is dropped (optional key → none); a worn one is kept" | item_locked avoidance |
| › "pickerErrorMessage('item_locked') → errors.itemLocked; failed() sets reloadOptions for item_locked" | AC3 |
| › "pickerSheetRefs includes owned hidden items with a sheet" | Owned rule |
| `PixelLookPicker.test.tsx` › "points off: no balance line, no price, no Unlock, no Owned heading" | OQ-143 |
| › "shop on: balance line 'You have 300 points'; locked card radio disabled, named '<name>, locked, 250 points'; '250 points' text with lock icon" | AC4 |
| › "Unlock is type=button, a sibling of the label (not inside it), aria-label 'Unlock <name> for 250 points'" | AC4, form safety |
| › "short balance: Unlock aria-disabled=true with aria-describedby → visible 'You need 40 more points'" | AC3 |
| › "Owned heading and owned cards before the other items in the group; owned card selectable" | AC2 |
| › "locked=true (saving): Unlock disabled" | AC4 |
| › "shop notice rendered with role=status (success) / role=alert (error)" | AC3 |
| `WardrobeUnlockDialog.test.tsx` › "renders title 'Unlock <name>?', price, balance after, 'Purchases are final' text; submit 'Unlock for 250 points'" | Ticket scope |
| › "short balance: submit disabled, submitDescribedBy reason visible; error prop shown role=alert; submitting → not dismissible" | AC3, AC4 |

## Approach
**Admin (AC1)**
1. `wardrobe-api.ts`: widen `patchItem` to `WardrobeItemPatchValue` (`@/lib/wardrobe/types`).
2. `characters-state.ts`:
   - `pricePlan(current: number | null, raw: string)`: trim; empty → `null`; else must match `/^[0-9]+$/` and lie in
     `WARDROBE_LIMITS.priceMin..priceMax` (no hardcoded numbers); noop when equal to `current`; returns
     `{kind:"invalid"} | {kind:"noop"} | {kind:"patch", body:{price}}`.
   - `priceText(price)` → `items.priceTag(formatPoints(n))` or `items.free` (reuse `formatPoints`,
     `src/ui/points/history-format.ts:25`).
   - `ItemEditing` gains `field?: "price"` (optional so existing fixtures still type-check); the price draft is the
     raw string.
   - `settleItem(result, messageOf = itemErrorMessage)`; `priceErrorMessage(code)` maps `invalid_option` to
     `row.priceError` ("Enter whole points from 1 to 10,000, or leave it empty for free."), else `itemErrorMessage`.
3. `ItemList.tsx` `Row`: in the name line add `<Pill label={priceText(row.price)} />` (text, so never colour alone).
   Add a "Price" tonal button (`icon="lock"`, `aria-label={r.priceLabel(row.name)}`, `disabled={busy}`,
   `onClick={() => handlers.onPriceStart(row)}`) before Rename. When `editing?.field === "price"`, render a form like
   the rename form (lines 63-97): `DialogField` label `row.priceField`, `inputMode="numeric"`, `type="text"`,
   `autoFocus`, `aria-describedby` = hint id plus error id, hint `row.priceHint` ("Whole points, 1 to 10,000. Leave
   empty to make it free."), Escape cancels, submit calls `handlers.onPriceSave()`, Cancel uses `onRenameCancel`, and
   `onRenameChange` updates the draft (both handlers just edit/clear `itemEditing`; no new change/cancel handlers).
   Controls in `flex flex-wrap` for 390 px.
4. `CharactersPage.tsx`: `onPriceStart(item)` clears errors and sets `{ slot, id, field: "price", draft: item.price
   === null ? "" : String(item.price), error: null }`; `onPriceSave` mirrors `onRenameSave` (lines 274-295) with
   `pricePlan(row.price, draft)`, invalid → `row.priceError`, noop → close, else `writeItem(slot, id, id, () =>
   wardrobeApi.patchItem(id, plan.body), price === null ? status.madeFree(name) : status.priced(name, n),
   priceErrorMessage)`. `writeItem` passes `messageOf` to `settleItem`. Add the two stubs to `NO_ITEMS`.
   `CharactersView.tsx` needs no change (it forwards `ItemListHandlers`); if typecheck says otherwise, add only the
   forwarding.

**Member picker (AC2-AC4)**
5. `points-member-api.ts`: `unlockItem(itemId, requestId) => call(\`/api/wardrobe-items/${id(itemId)}/unlock\`,
   readUnlock, post({ requestId }))` and `ownedItems() => call("/api/me/wardrobe-unlocks", readOwned)`. Readers check
   `isRecord(b.unlock)`, string `itemId`, `isNum(price)`, `isNum(spend)`; owned: array of strings. Types
   `UnlockResponse`, `OwnedItemsDto` imported from `@/lib/points/shop` (SIM-176).
6. `wardrobe-shop-state.ts` (pure, imports only `@/lib/**`, `../copy/portal`, `../points/request-id`):
   - `type ShopState = { on: boolean; owned: string[] | null; ownedStatus: Load; spend: number | null;
     balanceStatus: Load; confirm: string | null; unlocking: boolean; dialogError: string | null; notice:
     PickerNotice | null }`; `SHOP_OFF` (on false, owned null, statuses "loading").
   - `unlockCheck(shop, price)` → `{ok:true} | {ok:false; reason:"short"; need:number} | {ok:false; reason:
     "loading" | "unavailable"}`; afford rule = `unlockRefusal({ owned:false, hidden:false, price, spend }) !==
     "not_enough_points"` from `@/lib/points/shop`, so the UI and the server use one rule (spend == price allowed).
   - `unlockRequestId(prev: {itemId; id} | null, itemId, gen)`: reuse `prev.id` only when `prev.itemId === itemId`
     (the hook resets `prev` to null after a definite answer using `nextRequestId` + `submitOutcome`,
     `src/ui/points/request-id.ts`). Prevents a kept id being re-used for another item (SIM-176: 409 `not_allowed`).
   - `settleUnlock(shop, item: {id; name}, r: PointsMemberResult<UnlockResponse>)` → `{ shop, effects: { reloadOwned,
     reloadBalance, reloadLists, markOff } }` per the code table in Tests. Success adds the id to `owned` locally
     (then the owned reload confirms), sets `spend` from the response, closes the dialog. No auto-select: the draft is
     untouched.
   - `ownedLoaded`, `balanceLoaded` (a `points_off` balance answer returns `markOff`), `shopGate(shop, on)`.
7. `pixel-look-state.ts`:
   - `PickerState.shop: ShopState` (init `SHOP_OFF`).
   - `Offer` gains `price?: number` (shop on, item priced, not owned), `lock?: true` (also not worn now in that key,
     i.e. `worn?.[key] !== id`), `owned?: true` (id in `shop.owned`). `offered(dtos, worn, shop = SHOP_OFF)`: the item
     `ok` predicate becomes `(visible || owned) && has art`; owned is honoured also when off (SIM-176: owned overrides
     hidden), but `owned` marks and prices are only set when `shop.on`. When on and `owned === null`, every priced
     not-worn item is locked (fail closed). Colour and style groups are unchanged.
   - `choose` and the reconcile in `optionsLoaded` (lines 176-186) treat `lock` offers as not offered. Factor the
     reconcile into `reconcileDraft(s)` and call it from `withShop(s, nextShop)` too, so a draft id that becomes
     locked after the gate/owned load is dropped (worn ids are never locked, so the saved look is never touched).
   - Every `offered(s.dtos, s.saved)` call inside the file passes `s.shop`.
   - `pickerErrorMessage`: `item_locked` → `copy.errors.itemLocked`; `failed()` sets `reloadOptions` for
     `not_allowed` **and** `item_locked`.
8. `usePixelLook.ts`: `const gate = usePointsGate()`; reuse `createPointsMemberApi(apiFetch)`.
   - Effect on `[gate.on, memberId]`: `withShop(s, shopGate(s.shop, on))`; when on, `loadBalance()`. Never call
     `/api/points/me` when the gate is off (it answers 409).
   - `loadOwned()` runs with `loadLists` (mount, Try again, `reloadOptions`), always (owned matters when off too).
   - `openUnlock(id)`, `closeUnlock()` (ignored while `unlocking`), `confirmUnlock()`: guard with a `busy` ref (as
     `GrantPointsDialog.tsx:137,159`), id from a `useRef<{itemId; id} | null>` via `unlockRequestId(…,
     crypto.randomUUID)`, call `api.unlockItem`, then `nextRequestId(… submitOutcome(r) …)` → keep or clear the ref,
     apply `settleUnlock`, run effects (`gate.markOff()`, `loadOwned()`, `loadBalance()`, `loadLists()`).
   - Generation counters for the balance and owned loads, as `listsGeneration` (line 46).
   - Return `shop` handlers and `confirmItem` (the offer being confirmed, for the dialog).
9. `PixelLookPicker.tsx` (pure view): new props `shop: { on; spend; balanceStatus; ownedStatus; notice }`,
   `onUnlock(id)`, `onShopRetry()`.
   - When `shop.on`: a line above the groups "You have N points" (or loading text, or failed text + Try again
     `type="button"`), and the shop notice (`role="status"` for status tone, `role="alert"` for error).
   - In `cards()` for `top`, `headwear`, `face`: owned offers first under a visual sub-heading "Owned" (`<p
     id>` + the cards in a `<div role="group" aria-labelledby>`; same radio `name`, same fieldset), only when
     `shop.on` and non-empty. Owned radios are named "<name>, owned".
   - A priced offer renders a wrapper `<div className="flex w-32 flex-col gap-1">` holding the card `<label>` and,
     as siblings, the price line (`Icon name="lock"` + "250 points" text) and the Unlock `Button` (`type="button"`,
     `size="sm"`, `aria-label="Unlock <name> for 250 points"`). The button is never inside the `<label>` (a click would
     toggle the radio). A locked card's radio is `disabled` with `aria-label="<name>, locked, 250 points"`.
   - `unlockCheck` not ok → Unlock gets `aria-disabled="true"` (stays focusable; click handler ignores) and
     `aria-describedby` → visible reason ("You need 40 more points" / "Loading your points…" / "Your points could not
     be loaded"). Native `disabled` only while `p.locked` (a save runs).
   - The worn-before-pricing card (price, no lock) also shows the caption "Unlock it to keep it after you change".
   - At 390 px: item groups stay `flex flex-wrap gap-1`; `w-32` wrappers fit two per row.
10. `WardrobeUnlockDialog.tsx`: props `{ item: {name; price} | null; spend; submitting; error; check; onClose;
    onConfirm }`; renders `EntityFormDialog` (title `shop.confirmTitle(name)`, body: price, "Balance after: N points",
    `shop.final` "Purchases are final. You can't return an item or get the points back.", submit
    `shop.confirmSubmit(price)`, `submittingLabel` "Unlocking…", `dismissible={!submitting}`, `submitDisabled` and
    `submitDescribedBy` when `check` is short). `onSubmit` does `e.preventDefault(); e.stopPropagation();
    onConfirm()`.
11. `ProfileTab.tsx`: pass `shop`, `onUnlock`, `onShopRetry` to the picker and use `offered(dtos, saved,
    state.shop)`; return `<>…<form>…</form><WardrobeUnlockDialog …/></>` so the dialog's own `<form>` is not nested
    in the profile form (invalid DOM and the React submit event would bubble to `saveAll`). Unlock never changes the
    draft, so the footer dirty state is unaffected.
12. Copy: `portal.ts` `profile.character.shop` { balance(n), balanceLoading, balanceFailed, retry, owned,
    ownedName(name), priceTag(n), lockedName(name, n), unlock, unlockLabel(name, n), needMore(n), reasonLoading,
    reasonUnavailable, keepHint, confirmTitle(name), confirmPrice(n), confirmAfter(n), final, confirmSubmit(n),
    unlocking, unlocked(name), alreadyOwned(name), notForSale, pointsOff } and `errors` { itemLocked,
    notEnoughPoints, alreadyUnlocked, unlockRetry }. Numbers through `formatPoints`.
13. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 — every new import is `@/lib/**` or `src/ui/**`; nothing from `@/server/**` (`pnpm check:layers`). R6 /
D161 — the balance is the current org's `/api/points/me` only, never `useCrossOrgTotal`. R7 — no server change; the
UI treats 200 replay and `already_unlocked` as success-equivalent so an `apiFetch` re-send is harmless, and the
request id follows D168. R3 — no config. R4 — Admin points-off note, discounts, stage preview of locked items are
out. R5 — tests above. D36 — all copy in `characters.ts` / `portal.ts`.

## Specialist input used
`consult-frontend-developer.md`:
- Adopted: widen `patchItem`; pure `pricePlan`; price as text in the row; `writeItem` reload; `Offer` with price /
  state; locked out of `choose`; `type="button"` everywhere; balance via `api.me()` only when the gate is on;
  fail closed; Owned group; busy ref; `nextRequestId` / `submitOutcome`; error mapping (`not_enough_points` refresh,
  `already_unlocked` as owned, `item_locked` reload, `points_off` → `markOff`).
- Adopted risk "worn-before-pricing": a worn priced item stays selectable with price + Unlock and no lock.
- Adopted risk "form nesting": dialog rendered after the profile `<form>`, plus `stopPropagation`.
- Q1 answered by the SIM-176 plan. Q2: hide all shop UI when off (default). Q3: inline in the row (default). Q4: no
  stage preview of a locked item; the card figure already shows it (keeps `choose` strict). Q5: yes, balance after is
  shown (one line, helps the decision). Q6: yes, balance shown whenever points are on.
`consult-ux-architect.md`:
- Adopted: Unlock as a sibling of the label; disabled locked radio + focusable Unlock with visible reason via
  `aria-describedby` and `aria-disabled`; accessible names with price and state; lock icon + text; price-specific
  `invalid_option` message; reuse `WARDROBE_LIMITS`; dialog on the existing `EntityFormDialog`; no auto-select after
  unlock (Q3 default); per-slot Owned sub-group shown only when non-empty (Q8 default); refresh balance on every
  refusal.
- Changed: a separate `PriceEditing` state → one `ItemEditing` with `field?: "price"` (fewer props through
  `CharactersView`; validation is per field via `pricePlan` / `renamePlan`).
- Changed: 390 px via fixed-width priced wrappers in the existing flex-wrap rather than a new grid (smaller diff).
- Rejected for now: the Admin "points are off" note (Q5 — the spec does not ask for it; R4). Q7 split: see Split
  proposal.
- Unlock client placed in `points-member-api.ts` (not a new `wardrobe-unlock-api.ts`): it already returns `status`,
  which `submitOutcome` needs, and holds the other points calls.

## Assumptions
- **SIM-176 contract (not merged yet).** This plan builds on the SIM-176 plan
  (`/home/user/simap-wt176/work/tickets/SIM-176/plan.md`, "API contract"): `POST /api/wardrobe-items/{id}/unlock` with
  body `{ requestId }`, **201** new / **200** replay, body `{ unlock: { itemId, price, unlockedAt }, spend }`, codes
  as listed there (409 `already_unlocked`, 422 `not_enough_points`, 422/409 `not_allowed`, 409 `points_off`, 404);
  `GET /api/me/wardrobe-unlocks` → `{ itemIds }` (also when points are off); `PUT /api/me/look` adds 422
  `item_locked`; types `UnlockResponse` / `OwnedItemsDto` from `src/lib/points/shop.ts` and `unlockRefusal` there.
  SIM-176 adds `not_enough_points`, `already_unlocked`, `item_locked` to `src/lib/api/error.ts`; this ticket does
  **not** add them. Build order SIM-176 → SIM-177; this branch rebases on SIM-176 before implementing.
- **`src/ui/copy/api.ts` hotspot.** `apiCopy.errors` is `satisfies Record<ApiErrorCode, string>`
  (`src/ui/copy/api.ts:161`), so SIM-176's new codes force generic texts there; the SIM-176 plan's file list does not
  name that file, so its implementer will have to add them. SIM-177 does not touch `api.ts`; picker-specific texts
  live in `portal.ts`.
- **SIM-176 defaults pending Ming:** (a) owned items stay wearable after the Admin hides them — the picker lists
  owned hidden items (with art) as choices; (b) ledger ref = request id — the UI sends a `requestId`, kept after an
  unknown outcome. If Ming picks ref = item id instead, the change here is small: drop the body and the request-id
  ref; 409 `already_unlocked` is already handled as "owned".
- **Points off** (gate off or `unknown`): no prices, no Unlock, no balance, no Owned heading; priced items are free
  choices (OQ-143). The server stays the authority: a stale state ends in `item_locked` / `points_off` handling.
- **Owned unknown while on** (owned load failed or loading): priced, not-worn items are locked and Unlock shows
  "Your points could not be loaded" with Try again (fail closed).
- No auto-select after unlock; the item appears under Owned and the member picks it.
- A locked item is not previewed on the stage; its card figure shows it.
- Worn-before-pricing: a priced item the member wears now (`saved[key] === id`) and does not own is selectable,
  shows its price and Unlock, and the hint that it is kept only until they change.
- The Admin price field shows whether points are on or off (spec "any wardrobe item"; SIM-175 allows it).
- Hotspots: no other open ticket (`IN_PROGRESS` / `REVIEW` / `DONE`) edits these files (board rows 349-350). SIM-176
  (same batch) may touch `src/ui/copy/api.ts` only; no overlap with this file list.

## Blocking questions
None that block planning. For Ming's batch approval round (defaults taken unless Ming overrides):
1. Balance shown in the picker next to prices? Default: yes, one "You have N points" line when points are on.
2. Owned layout: per item group (Top or outfit / Headwear / Face) an "Owned" sub-heading listing owned items first,
   only when non-empty and points are on. Default: as described.
3. Auto-select an item after unlocking? Default: no.
4. Points off: hide all shop UI and treat items as free. Default: yes.
5. Admin price edit inline in the item row (not a dialog). Default: inline.
6. Split this ticket (see below)? Default: no, one PR.
7. SIM-176 defaults (owned stays wearable when hidden; ref = request id) — confirm in the same round.

## Split proposal
Estimated size: about 650-750 changed production lines (Admin ≈ 170, picker state/hook ≈ 300, picker view + dialog +
ProfileTab ≈ 200, copy ≈ 60) plus about 600 test lines — above the ~400-line guide. One plan is kept (the caller's
preference; the parts share copy and the review is mostly markup and pure state). If Ming or the orchestrator
prefers two cycles, the clean cut is:
- **SIM-177a — Admin price field** (steps 1-4; files `wardrobe-api.ts`, `characters-state.ts`, `ItemList.tsx`,
  `CharactersPage.tsx`, `copy/characters.ts` + tests). Needs only SIM-175 (merged), can ship before SIM-176.
- **SIM-177b — Picker unlock** (steps 5-12; the remaining files). Needs SIM-176.
Either way the implementer commits the Admin part first, so a split is a branch cut, not a re-plan.
