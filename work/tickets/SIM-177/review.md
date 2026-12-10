## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all files in the correct format (2183 files)
- `pnpm typecheck && pnpm check:layers`: exit 0. check-layers: 2077 files, no violations
- `pnpm test`: exit 0. Test Files 811 passed, 1 skipped (812). Tests 8286 passed, 7 skipped (8293). Matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: CI only. No server, SQL or route change in this diff.

### Acceptance criteria
- [x] An Admin sets and clears a price and sees it in the list. Evidence: `characters-state.test.ts` › "pricePlan: empty clears, numbers set, same as current is a noop, bad input is invalid", › "priceErrorMessage maps invalid_option …"; `CharactersView.test.tsx` › "a priced row shows '250 points' and a free row 'Free' as text", › "price editor: labelled field, hint linked, error alert, Save and Cancel; no rename field"; `wardrobe-api.test.ts` › "patchItem sends { price: 250 } and { price: null } as JSON"; `CharactersPage.tsx:314-339` saves through `writeItem`, which reloads the items. All pass.
- [x] A member unlocks an item they can afford, the balance drops, and the item moves to Owned. Evidence: `wardrobe-shop-state.test.ts` › "201 and 200: owned gains the item, spend from the response, dialog closed, success notice"; `pixel-look-state.test.ts` › "shop on: priced unowned -> price and lock; owned -> owned only; free -> plain"; `PixelLookPicker.test.tsx` › "owned items sit first under an Owned heading and are selectable"; `points-member-api.test.ts` › "unlockItem posts exactly { requestId } …; 201 and 200 are ok". All pass. Hook wiring has a defect for hidden owned items, see Issue 1.
- [x] Unlock is disabled with a reason when the balance is too low; refusals show clear messages. Evidence: `wardrobe-shop-state.test.ts` › unlockCheck / checkReason / settleUnlock per code (already_unlocked, not_enough_points, not_allowed, not_found, points_off, unknown); `pixel-look-state.test.ts` › "item_locked maps to its message and triggers an options reload"; `PixelLookPicker.test.tsx` › "short balance: Unlock aria-disabled, described by a visible reason". All pass.
- [x] Keyboard-operable, labelled, prices never by colour alone (390 px is Ming's step). Evidence: `PixelLookPicker.test.tsx` › "Unlock is a type=button sibling of the card label with an accessible name", › "shop on: balance line, locked card named with price, price as text with a lock icon"; `WardrobeUnlockDialog.test.tsx` (4 tests); `CharactersView.test.tsx` › "Price button is labelled and disabled while a write is in flight". All pass.

Ming verification after merge (from plan.md, carry to the PR):
- `pnpm dev` walk-through: as Admin, set a price of 250 on a top, clear it, then set it again. As a member with points on, check that "You have N points" shows and the top is locked with "250 points". Unlock it: the dialog must say purchases are final, the balance must drop, and the top must appear under "Owned". With a low balance, Unlock must be disabled with "You need X more points".
- 390 px wide: cards and Unlock buttons wrap and nothing overflows. Keyboard only: Tab reaches every Unlock button, Enter opens the dialog, Esc closes it and focus returns to the Unlock button.
- Points off: no prices, no Unlock and no balance show, and priced items can be selected.

### Issues
#### Issue 1 — 🔴 blocker — correctness (owned hidden items drawn without art)
- **Where**: `src/ui/portal/usePixelLook.ts:48`
- **Expected**: `pickerSheetRefs(state)` now depends on `state.shop.owned`, because `offered(..., s.shop)` lists owned hidden items (PTS-09: an unlocked item "stays in the member's picker under 'Owned' even if the Admin hides it"). The sheet refs must be recomputed when the owned list changes, so those items' uploaded sheets get requested from `useWornSheets`.
- **Actual**: The memo deps are still `[state.dtos, state.saved]` (the eslint-disable hides this). `loadOwned()` runs in parallel with the lists load (`usePixelLook.ts:83`). When the owned reply arrives after the lists reply, or after a failed owned load followed by Try again, the refs are not recomputed. An owned, admin-hidden item with an uploaded sheet is then listed under Owned, but its card figure and stage preview have no art. The pure test "pickerSheetRefs includes an owned hidden item with a sheet" passes, but the hook never feeds the new refs to `useWornSheets`.
- **Fix instruction**: Add `state.shop.owned` to the `useMemo` deps on line 48: `[state.dtos, state.saved, state.shop.owned]`. `useWornSheets` keys on the content of the refs, so price, balance or notice changes cause no extra loads. No new test is needed (the pure rule is already tested and the hook has no DOM test). Mention the change in impl-log.

#### Issue 2 — 🟡 should-fix — UX (negative "Balance after")
- **Where**: `src/ui/portal/WardrobeUnlockDialog.tsx:45-49`
- **Expected**: When the balance is short, the dialog shows the price, the "You need N more points" reason and a disabled submit. It does not state a negative balance the member can never reach.
- **Actual**: `confirmAfter(formatPoints(p.spend - price))` renders, for example, "Balance after: -40 points" whenever `spend < price`. This happens after a 422 `not_enough_points` reloads the balance while the dialog stays open.
- **Fix instruction**: Render the "Balance after" line only when `p.check.ok` (or `p.spend >= price`). Add one assertion to `WardrobeUnlockDialog.test.tsx` › "short balance: …" that the text "Balance after" is absent.

### Rules (CLAUDE.md)
No violations found.
- R1: every new import is `@/lib/**` or under `src/ui/**`; check:layers passes.
- R6 / D161: the balance comes from the current org's `/api/points/me` only.
- R7: no route change.
- R3: no config.
- R4: the changed files match the plan's file list exactly. No High path is touched (all files are under `src/ui/**`).
- R5: checks are green and the new logic has tests.
- D36: copy is in `copy/characters.ts` and `copy/portal.ts`.
- D168: the request id is kept only for the same item and only after an unknown outcome (`usePixelLook.ts:128-132`, `wardrobe-shop-state.ts` `unlockRequestId`).

### Blockers from review agents
None

### Nits (do not block)
- 💭 `usePixelLook.ts:112-119`: `priced()` reads `state.dtos` from the render closure, while `confirmUnlock` otherwise uses `stateRef`. If the Admin clears the price while the dialog is open, `confirmItem` becomes null (the dialog closes) but `shop.confirm` stays set until the next open or close. This is harmless but untidy.
- 💭 `usePixelLook.ts:138-139`: `settleUnlock` runs twice, once for the effects on `stateRef` and once inside `setState`. Computing it once would be clearer, because the effects depend only on `r`.
- 💭 `copy/portal.ts`: `shop.reasonLoading` / `balanceLoading` and `shop.reasonUnavailable` / `balanceFailed` are duplicate strings.

### Follow-ups (out of scope)
- A DOM-level test harness for hooks such as `usePixelLook` would have caught Issue 1 (impl-log already notes that the hook has no automated test).

## Attempt 2 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all files in the correct format (2183 files)
- `pnpm typecheck && pnpm check:layers`: exit 0. check-layers: 2077 files, no violations
- `pnpm test`: exit 0. Test Files 811 passed, 1 skipped (812). Tests 8286 passed, 7 skipped (8293). Matches impl-log attempt 2.
- `pnpm build`: exit 0
- `pnpm test:db`: CI only. No server, SQL or route change in this diff.

### Attempt 1 issues
- Issue 1 (🔴, owned hidden items drawn without art): fixed. `src/ui/portal/usePixelLook.ts:48` memo deps are now `[state.dtos, state.saved, state.shop.owned]`, so `pickerSheetRefs` is recomputed when the owned list arrives or reloads. `useWornSheets` keys on ref content, so no extra loads. Pure rule test "pickerSheetRefs includes an owned hidden item with a sheet" passes.
- Issue 2 (🟡, negative "Balance after"): fixed. `src/ui/portal/WardrobeUnlockDialog.tsx:45` renders the line only when `p.spend !== null && p.check.ok`; `WardrobeUnlockDialog.test.tsx` › "short balance: …" now asserts "Balance after" is absent, and passes.

### Acceptance criteria
- [x] An Admin sets and clears a price and sees it in the list. Evidence unchanged from attempt 1 (`characters-state.test.ts`, `CharactersView.test.tsx`, `wardrobe-api.test.ts`); all pass.
- [x] A member unlocks an item they can afford, the balance drops, and the item moves to Owned. Evidence unchanged from attempt 1 (`wardrobe-shop-state.test.ts`, `pixel-look-state.test.ts`, `PixelLookPicker.test.tsx`, `points-member-api.test.ts`); the hook wiring defect (Issue 1) is fixed.
- [x] Unlock is disabled with a reason when the balance is too low; refusals show clear messages. Evidence unchanged from attempt 1, plus the new "Balance after" absence assertion.
- [x] Keyboard-operable, labelled, prices never by colour alone (390 px is Ming's step). Evidence unchanged from attempt 1; all pass.

Ming verification after merge (from plan.md, carry to the PR):
- `pnpm dev` walk-through: as Admin, set a price of 250 on a top, clear it, then set it again. As a member with points on, check that "You have N points" shows and the top is locked with "250 points". Unlock it: the dialog must say purchases are final, the balance must drop, and the top must appear under "Owned". With a low balance, Unlock must be disabled with "You need X more points".
- 390 px wide: cards and Unlock buttons wrap and nothing overflows. Keyboard only: Tab reaches every Unlock button, Enter opens the dialog, Esc closes it and focus returns to the Unlock button.
- Points off: no prices, no Unlock and no balance show, and priced items can be selected.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. The rework touched only `usePixelLook.ts`, `WardrobeUnlockDialog.tsx` and its test, all in the plan's file list under `src/ui/**`; no High path; R1/R4/R5 hold.

### Blockers from review agents
None

### Nits (do not block)
- 💭 Attempt 1 nits still stand (`priced()` reads the render closure in `usePixelLook.ts`; `settleUnlock` computed twice; duplicate loading/unavailable strings in `copy/portal.ts`).

### Follow-ups (out of scope)
- A DOM-level test harness for hooks such as `usePixelLook` (from attempt 1).
