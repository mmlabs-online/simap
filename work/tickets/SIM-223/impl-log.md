
# Implementation log — SIM-223

## Attempt 1

### Files touched
- `src/lib/lottery/picker.ts` (+test): Digit/Pick/EMPTY_PICK/setDigit/pickNumber/pickFromNumber/addToSlip; required because pick and slip rules are pure logic.
- `src/lib/sprites/kiosk.ts` (+test): `kioskBuyAnchor`; required to place the button above the art incl. headroom.
- `src/ui/roomlayout/KioskOverlay.tsx` (+test), `RoomMap.tsx` (+test): `KioskBuyButton`, `kiosk.buy` pass-through (GAM-04).
- `src/ui/gaming/LotteryDialog.tsx` (new): modal shell shared by panel and sheet; `size` prop (`lg` for the sheet so ten balls fit in a row from `sm`).
- `src/ui/gaming/LotteryPanel.tsx` (+test): uses LotteryDialog; Buy area, BuyArea, gateShows and the api props removed.
- `src/ui/gaming/LotteryBuyForm.tsx`: deleted; `blockText` moved to LotteryBuySheet.tsx.
- `src/ui/gaming/useLotteryBuy.ts`, `lottery-buy-flow.ts` (+test): pick/slip model, `bought` effect.
- `src/ui/gaming/BallPicker.tsx`, `LotteryBuySheet.tsx` (+test): new picker views and the sheet.
- `src/ui/gaming/SiLoteriCard.test.tsx`: regex extended.
- `src/ui/checkin/CheckinPage.tsx`: `buyOpen`, `kiosk.buy`, pose keyed on `buyOpen`, sheet mounted.
- `src/ui/copy/lottery.ts` (+test): kiosk.buy/buyLabel, sheet group, edited buy copy; removed `buy.numberLabel`, `buy.add`.

### Tests added
picker (5), kioskBuyAnchor (3), KioskOverlay (4 new, 1 adapted), RoomMap (1), LotteryBuySheet (11), copy (2), buy-flow (2), LotteryPanel test rewritten.

### Checks
- pnpm format:check: all files formatted. pnpm typecheck: ok. pnpm check:layers: 2473 files, no violations.
- pnpm test (includes check-tokens): Test Files 975 passed | 1 skipped; Tests 10098 passed | 7 skipped.

### Out-of-plan files
None.

### Deviations
- `LotteryDialog` got an optional `size` prop (`md` | `lg`) because the panel's `max-w-md` is too narrow for a row of ten balls.
- The sheet header (jackpot, draw, countdown) is `sticky top-0` in the scroll body so it stays visible.
- `LotteryBuySheet` container takes no `status` prop (not needed; it only opens when the gate shows).

### Follow-ups
- `sanitizeDigits` and `draftNumbers`'s old text-row use: `sanitizeDigits` has no caller left (plan: later cleanup).
- Panel layout tidy: SIM-223.1.

### Scope self-check
Only plan files touched; no server, DB or API change.
