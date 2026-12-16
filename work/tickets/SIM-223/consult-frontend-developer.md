# Consult — frontend-developer (SIM-223)

**Findings**

- **Panel:** `src/ui/gaming/LotteryPanel.tsx` has the Buy area wired in three places.
  - `buyArea` is a prop on `LotteryPanelView`, rendered at line 141 when `gate.show`.
  - `BuyArea` (lines 159–183) wraps `useLotteryBuy` and `LotteryBuyForm`.
  - `OpenPanel` builds it using `gateShows`.
  - The not-near line (`copy.gate[gate.reason]`, line 142) is separate and already gives "Walk up to the kiosk to buy".
- **Hook:** `useLotteryBuy.ts` already handles the requestId, the `draw_closed` override to the next draw, balance, and the `buyBlock` and `draftIssues` checks. Its draft is `rows: string[]` (3-digit strings, `""` for empty). `settleBuy` in `lottery-buy-flow.ts` returns only a count in the success text, not the numbers. That is the one gap for "Success shows the bought numbers".
- **Map:** `KioskOverlay.tsx` is a single transparent button placed with `screenRect(list.kiosk, list.bounds, zoom)`. It is mounted from `RoomMap.tsx:710` through `presenceView.kiosk`, which is `{ onOpen, display }` (`RoomMap.tsx:149`). `CheckinPage.tsx:567` builds that object.
- **CheckinPage state:** it already has `kioskNear` (line 508), `lotteryViewer` (525), `gateShows` (531) and the facing effect (532–536), which keys off `lotteryOpen && gateShows`. The state is also available there (`lottery.snapshot`, `pointsApi`, `lotteryApi`).

**Recommendations**

1. **Buy button on the map (AC1)**
   - Add `buy?: { onBuy: () => void }` to the `kiosk` prop in `RoomMap.tsx:149`.
   - In `CheckinPage.tsx:567`, set it only when `gateShows` is true. `gateShows` already folds in the checked-in room, `near` (from `kioskNearFor`) and selling. It is computed from the viewer's own tile, so it never shows on other screens.
   - In `KioskOverlay.tsx`, render a second `<button type="button">` as a sibling of the kiosk button. Never nest buttons.
   - Position it above the sprite: `left = r.left + r.width/2` with `translateX(-50%)`, and `top = max(0, r.top - btnHeight - 2)` so it can't clip off the map. Style it with the existing `pixel` Button variant at a small size, with a min 44px hit target.
   - Give it `aria-haspopup="dialog"` and an `aria-label` from copy, and keep it in the tab order after the kiosk button.
   - It is a button, so a click doesn't walk. Check that the map's pointer handler already ignores `data-map-*` buttons the way the kiosk button is ignored. Add `data-map-kiosk-buy`.
   - Respect `prefers-reduced-motion` for any bob or pulse. Default is a static button.
2. **State and ownership**
   - Add `buyOpen` state in `CheckinPage.tsx` next to `lotteryOpen`. Reset it in the same `[roomId, steer]` effect, and also close it when `!gateShows`.
   - Mount `<LotteryBuySheet open={buyOpen && kioskHere && gateShows} …/>` next to `LotteryPanel`. It needs the snapshot, `useServerNow(clock, true)`, `lotteryApi`, `pointsApi`, `refresh` and `onClose`. Mount it only while open, as `LotteryPanel` does, so the hook state and requestId reset on close.
3. **Component split** (new files under `src/ui/gaming/`)
   - `LotteryBuySheet.tsx` is the dialog container. It copies the `<dialog>`/`showModal`/scrim/focus-restore pattern from `LotteryPanelView`. On close it should return focus to the Buy button, or to `[data-map-kiosk]` if the button is gone. It calls `useLotteryBuy` and renders a pure `LotteryBuySheetView`.
   - `LotteryBuySheetView.tsx` is a pure view for tests. It shows the header (reuse `JackpotBlock` and `DrawCountdown` from `LotteryParts`), the ticket-in-progress balls, the three digit rows, the Random and Add buttons, the slip, the total and balance, Buy and the messages.
   - `BallRow.tsx` is one row: `role="radiogroup"` with an `aria-label` ("Hundreds", "Tens", "Units"), ten `role="radio"` buttons with `aria-checked`, and roving tabindex with arrow-key navigation. It needs a 390px layout: 10 balls × ≥32px plus gaps fits in a row; if tight, use a 5×2 grid. Keep selection visible without relying on color alone.
   - `lib/lottery/picker.ts` gets pure helpers: `digitsToNumber(d: (number|null)[3])`, `numberToDigits`, and optionally `addToSlip(rows, n, held)`. These are unit-tested.
4. **Reuse of the buy flow**
   - Keep `rows` as the slip. The sheet holds only a local `pick: [h, t, u]` of digit-or-null. Add ticket does `digitsToNumber(pick)` and calls a new hook method `addNumber(n)`. That method fills the first empty row or appends, and refuses a duplicate or held number with a message, using the existing `draftIssues` logic. Then it resets the pick.
   - Random calls the existing `buy.random()` (it already avoids held and slip numbers), but should put the result into `pick` instead. Add `randomNumber(): string | null` to the hook and have the sheet apply it to the pick.
   - Slip removal uses the existing `removeRow`. The slip view must show an empty state, because `rows` starts as `[""]`; render `draftNumbers(rows)` only.
   - To show the bought numbers, record `lastBought = draftNumbers(rows)` in `submit` before the request, and expose `bought: string[] | null`, set on success only. Leave `settleBuy` untouched, since its test file is merged. `bought` clears when the user edits the slip.
   - Refusals already keep the draft (`clearDraft` is only true on success), which satisfies "keep the slip".
   - `LotteryBuyForm.tsx` and `blockText` become unused. Delete the form and move `blockText` into the sheet view (or keep it exported from the new file). Update its tests.
5. **Panel (AC3)**
   - Remove `buyArea` from `LotteryPanelViewProps` and `LotteryPanelView`. Remove `BuyArea`, and drop the `useLotteryBuy`, `lotteryApi`, `pointsApi` and `gateShows` use from `OpenPanel` (and their props if nothing else needs them).
   - Keep the `gate` not-near line and the My tickets list (it refreshes through `refresh`).
   - Tidy the layout: put a jackpot hero card and the countdown on one row, make the commitment a collapsed `<details>`, and use section headings. Keep the copy short.
   - Whether the panel shows the sheet's "near" hint is a decision for Ming (see Open questions).
6. **Buying pose**
   - In `CheckinPage.tsx:532`, change the condition to `buyOpen && kioskHere && gateShows` and use `buyOpen` in the dependency list. The pose does not apply while only the panel is open. Check the existing `panel.test.ts` cases for `kioskFaceDir`; none should need to change.
7. **Copy**
   - Add to `src/ui/copy/lottery.ts`: `kiosk.buyButton` and its aria-label, `sheet.title`, the ball-row labels, `sheet.ticketBalls(n)`, `slip.empty` and `slip.remove(n)`, `add`, `duplicate` (the slip already has it), and `bought(numbers)`. Update `src/ui/copy/lottery.test.ts` if it checks key coverage.
8. **Tests**
   - **Pure:** `picker.test.ts` for the digit helpers and slip add, remove and duplicate cases, with leading zeros ("007").
   - **Hook (via a view test):** `bought` is set on success and cleared on edit.
   - **`KioskOverlay.test.tsx`:** the Buy button renders only when `buy` is given, and it calls `onBuy` without calling `onOpen`.
   - **`RoomMap.test.tsx`:** one case for the pass-through.
   - **`LotteryBuySheetView` and `BallRow`:** radiogroup labels, arrow-key movement, and a selected ball.
   - **`LotteryPanel.test.tsx`:** no Buy region, and the "Walk up" line is still present.
   - **`CheckinPage`:** if it has a harness, test the gate (near vs. far) and that the pose uses `buyOpen`.
   - **`pnpm check:layers`:** all new files stay in ui, importing `@/lib` only.

**Risks**

- The top-of-sprite button may collide with the room's top edge or with the sprite's own display (`KioskDisplay`). Clamp it and check at zoom extremes.
- An overlay button inside the map could capture clicks meant for walking. This is mitigated by it being a real `<button>`, as the kiosk button is.
- The sheet's `useLotteryBuy` instance holds a stale `selling` if the draw rolls over while open. The existing `override` and the `selling.id` effect cover this, but add a test for `draw_closed` through the sheet.
- Walking away is impossible while a modal sheet is open, but remote events (a sales close or a room change) can flip the gate. Auto-close on `!gateShows` could discard the slip with no feedback. A phase change to closed is already handled by `buyBlock("sales_closed")`.
- Radio-group arrow-key handling is the main accessibility risk. Cover it with tests.

**Open questions (defaults)**

1. When sales close while the sheet is open, do we keep it open with the "sales closed" block, or auto-close? Default: keep it open while the member is still near and checked in, so the slip and the message stay. Close only when the member is no longer near or checked in.
2. Should the panel show a "Buy" shortcut for a near member? Default: no, per D212's "bỏ phần mua". The map button is the only entry.
3. Does Random fill the pick (so the member presses Add) or add straight to the slip? Default: fill the pick, so it is visible and still needs Add.
4. Is there a ticket limit (`maxTickets`) shown on the sheet? Default: show "N of max left" from `remaining`, and disable Add at the cap through the existing `cap` block.

Files: `/home/user/wt-SIM-223/src/ui/gaming/{LotteryPanel,LotteryBuyForm,useLotteryBuy,lottery-buy-flow}.ts(x)`, `/home/user/wt-SIM-223/src/lib/lottery/picker.ts`, `/home/user/wt-SIM-223/src/ui/roomlayout/{KioskOverlay,RoomMap}.tsx`, `/home/user/wt-SIM-223/src/ui/checkin/CheckinPage.tsx`, `/home/user/wt-SIM-223/src/ui/copy/lottery.ts`.
