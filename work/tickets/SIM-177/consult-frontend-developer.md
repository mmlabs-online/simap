## Findings

SIM-177 is mostly UI over data that already exists. The one blocker is that SIM-176's ticket doesn't define the unlock endpoint, the "owned" data or the look-save change.

**Already in place (SIM-149, merged)**
- `WardrobeItemDto.price: number | null` and `WARDROBE_LIMITS.priceMin/priceMax` (1 to 10000) are in `src/lib/wardrobe/types.ts:19-20,42-43`.
- `WardrobeItemPatchValue = OptionPatchValue & { price?: number | null }` is at `types.ts:48`.
- The server validates the PATCH `price` (`src/lib/validate/wardrobe.ts:17-39`). It writes the price and audits `price {from,to}` (`src/server/wardrobe/edit.ts:35-55`).
- Existing unlocks are not touched. `wardrobe-edit.db.test.ts:252` covers this.
- `GET /api/wardrobe-items` is `tier: "user"` (`src/app/api/wardrobe-items/route.ts:14-22`). The member picker already receives `price`, `hidden` and all items.
- Balance and gate exist. `GET /api/points/me` returns `PointsBalanceDto.spend` (`src/app/api/points/me/route.ts`, `src/lib/points/history.ts:28-30`). `createPointsMemberApi().me()` and `.settings()` are in `src/ui/points/points-member-api.ts:144-146`. `usePointsGate().on` is in `src/ui/points/points-gate.tsx:66`.
- Idempotency helpers `nextRequestId` and `submitOutcome` are in `src/ui/points/request-id.ts`. `GrantPointsDialog.tsx:114-182` is the pattern to copy: a request id held in a ref, kept after an unknown outcome, regenerated after a definite answer.

**Gaps in the UI**
1. The Admin Characters UI shows no price.
   - `ItemList.tsx` `Row` (lines 36-181) has no price display or edit.
   - `wardrobe-api.ts:40` types `patchItem` as `OptionPatchValue`, not `WardrobeItemPatchValue`. It must be widened to accept `price`.
   - `CharactersPage.tsx` handlers (`itemHandlers`, around lines 262-310) have rename and hide via `writeItem` (215-245) and `settleItem` (`characters-state.ts:290`). A price set/clear handler fits the same pattern.
   - A price helper is needed in `characters-state.ts`. It should be like `renamePlan` (lines 74-78): an integer in 1..10000, empty means `null`, and unchanged is a no-op. Error codes need mapping. `itemErrorMessage` (lines 278-287) falls to `apiErrorMessage`.
   - Status copy such as "Set the price of X to N" belongs in `charactersCopy.status` (`src/ui/copy/characters.ts:199-208`). The row copy is at `copy/characters.ts:146-165`.
2. The member picker is draft-based and cannot show locked items.
   - `offered()` (`src/ui/portal/pixel-look-state.ts:73-118`) filters `!hidden && has art`. It adds only the worn-but-hidden row, with `mark: "notOffered"`.
   - `Offer` (lines 42-49) has no price or locked/owned fields.
   - `choose()` (lines 201-212) accepts only ids in `offered(...)`.
   - `PixelLookPicker.tsx:111-152` `cards()` renders the top, headwear and face groups as radios. Only the four wardrobe groups are priced (colours and hair styles never are, spec VIS-06, `validate/wardrobe.ts:18`).
   - The picker is rendered inside the Profile `<form>` (`ProfileTab.tsx:189-195`, picker at 210). The footer Save sends the look (`usePixelLook.persist`, lines 73-89). Unlock is an immediate server write, not a draft change. Every Unlock and confirm button must be `type="button"`, or Enter or click will submit the profile form.
3. There is no points or balance state in `usePixelLook` or `PickerState`. The balance (`api.me().spend`) and gate (`usePointsGate`) must be wired in. `PixelLookPicker` is a pure view with props, so the balance and unlock handlers must come through props, matching `PixelLookPickerProps` (lines 28-47).
4. `apiErrorMessage` (`src/ui/copy/api.ts`) has `points_off` (line 142) but no `not_enough_points`, `already_unlocked` or `item_locked`. The grep shows these codes only in `docs/spec-v1.md`, nowhere in `src/`. `pickerErrorMessage` (`pixel-look-state.ts:220-225`) needs `item_locked`. Picker copy is in `src/ui/copy/portal.ts:161-197` under `profile.character`, with `errors` at line 194.
5. There is no existing confirm-dialog primitive named `ConfirmDialog`. The dialog examples are `ConfirmSeatDialog`, `DeleteRoomDialog`, `GrantPointsDialog` and `MyBulkDialogs`. Reuse one of their structures.

## Recommendations

Each is tied to an acceptance criterion (AC) or a Scope bullet.

- AC1 and Scope (Admin price field):
  - Widen `patchItem` to `WardrobeItemPatchValue`.
  - Add a `pricePlan(current, raw)` pure helper in `characters-state.ts` with unit tests. It returns invalid, noop, or `{price: n | null}`. Invalid covers a non-integer, a value below 1 or above 10000, and leading or trailing garbage.
  - In `ItemList` `Row`, show the price as text ("250 points" or "Free"), never colour alone, in the name line next to the `Pill`s. Add a labelled number field and Save/Clear, like the rename form with `aria-describedby` and `role="alert"`. Use a "Set price" button with `aria-label` `(name)`.
  - Use `writeItem` so the list reloads and shows the price.
  - Keep the price field disabled while `busy`. Keep the controls at 390 px with `flex-wrap`.
- Scope (picker Unlock):
  - Extend `Offer` with `price`, `state` (`"free" | "locked" | "owned"`) and `canAfford`.
  - Keep locked items out of the `choose()` allow-list. A locked card should not be a selectable radio, or it should be an `aria-disabled` radio. Render the price as text ("250 pts", "Locked") plus an Unlock `type="button"` with `aria-label` "Unlock <name> for N points".
  - Disable Unlock when `balance < price`, with visible reason text wired by `aria-describedby`. Do not use the native `disabled` alone, as it drops the reason from the tab order. Say "You have X points, N needed".
  - Show the balance in the picker header (the default per the ticket) via `api.me()`. Fail closed: when `usePointsGate().on` is false, hide every price, lock and Unlock and treat all visible items as free, matching "While points are off every visible item is free" (spec 2297, OQ-143).
  - Add an "Owned" group, listing unlocked items including hidden or repriced ones.
  - Confirm dialog text: purchases are final, with item name, price, balance after. Disable the confirm button while a request is in flight (`busy` ref as in `GrantInner:137,159`).
  - After a success, reload the balance and the owned list and keep the draft. Use `nextRequestId` and `submitOutcome` for the idempotency key, if SIM-176 takes a request id.
- AC3 error mapping:
  - `not_enough_points`: refresh the balance and show the message.
  - `already_unlocked` (409): treat as owned. Reload and show a neutral note.
  - `item_locked` (422 on look save): extend `pickerErrorMessage`, set `reloadOptions` as `failed()` does for `not_allowed` (`pixel-look-state.ts:227-232`), and probably revert the locked key in the draft after the reload.
  - `points_off`: call `gate.markOff()`.
  - Put all three in `src/ui/copy/portal.ts` (`profile.character.errors`), and the dispatch in `pixel-look-state.ts`.
- Tests: pure-state tests for `pricePlan`, `offered` with locked/owned/points-off, and the afford rule. Markup tests for `ItemList` and `PixelLookPicker` in the style of `PixelLookPicker.test.tsx`. API client tests with a fake fetcher, like `pixel-look-api.test.ts`. Run `pnpm check:layers` (R1): UI must import only `@/lib/**`. The pure shop rules should live in `src/lib/points/shop.ts` (a SIM-176 file), which the UI may reuse.

## Risks

- **SIM-176 contract unknown.** Its ticket gives no route path or method, request body (request id?), response shape, or where "owned" ids are read. It says only `src/app/api/wardrobe/**/unlock` and "own unlocked items listed for the picker". The route does not exist in the repo yet. The existing prefix is `/api/wardrobe-items`, so the path may be `/api/wardrobe-items/[id]/unlock`, but that is a guess. The UI client (`createUnlockApi`) and its fake-fetcher tests depend on the final shape. Confirm the contract before the plan is approved.
- **Owned list and hidden items.** `GET /api/wardrobe-items` returns hidden items too (`listWardrobeItems(pool, ctx.scope)`). Whether it returns a per-member `unlocked` flag is unspecified. If SIM-176 adds a separate endpoint, the picker needs a third parallel load beside `loadOptions`/`loadItems` (`usePixelLook.ts:49`), and `PickerDtos` (`pixel-look-state.ts:25`) must grow. Also, `price` of an item the member holds can change or clear while they keep it. Owned status must not be derived from `price`.
- **Worn-before-pricing exception.** The server allows an already-worn item that is priced and not unlocked. The picker must show it as worn, not as an unaffordable lock, and must not drop it from the draft. Otherwise `optionsLoaded` (lines 176-186) would silently remove it. That means it needs to stay in `offered()` the way the `worn` row does. The picker can know this only from `saved`.
- **Stale balance/price race.** A repriced item or a spend elsewhere can make Unlock return `not_enough_points` or `item_locked`. UI disabling is only UX. The server decides (R7: refusals 409/422 only).
- **Form nesting and Enter key** inside the Profile `<form>` (see Gap 2). A confirm dialog rendered inside the form may also trigger submit unless it is portalled or uses `type="button"`.
- **Cross-org (R6/D161).** The balance is per org from `/api/points/me` with the current org's token. Do not show a cross-org total in the picker.
- **Size.** M may be tight. Picker markup, state, a hook, the Admin price field, a dialog, copy and tests span about 10 files. Consider whether to split Admin and member parts if the plan runs long. This is Ming's call.
- No High-path files found in the UI scope (all under `src/ui/**` and `src/lib/**`), so Gate "none" looks right. Check `.claude/loop.config.md` for the High paths if SIM-176's API files are touched.

## Open questions

1. What are SIM-176's route, request body (does it take a request id for idempotency?), response (new balance? the unlock row?) and "owned items" read (a flag on `GET /api/wardrobe-items`, or a separate GET)?
2. When points are off, should an owned or priced item show any price at all? The spec says all points UI is hidden (OQ-143). The proposal is to hide everything and treat items as free.
3. Where should the Admin price edit live: inline in the `Row` next to Rename (proposal), or a dialog?
4. Is a locked item previewable before purchase? The picker's live preview uses `lookWith`. Showing a locked item on the stage would help buyers. It is not forbidden by the spec, but it is not specified either.
5. Does the confirm dialog need the balance-after figure? The ticket only says "states purchases are final".
6. Should the balance be shown in the picker when the member has no points activity? The default is "yes" (ticket line 40).
