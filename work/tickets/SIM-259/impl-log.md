# Implementation log — SIM-259

## Attempt 1

### Files touched
- New: `src/ui/gifts/{gift-form,gift-errors}.ts`, `GiftButton.tsx`, `GiftDialog.tsx` and their tests (the dialog logic, the entry button, the dialog; required by the plan).
- `src/ui/kudos/useThanks.tsx`: also returns `gift` and renders `GiftDialog` (one viewer read, one prop per surface).
- `src/ui/points/points-member-api.ts` (+test): `gift()` and `readGift`.
- `src/ui/points/CookieCelebrationProvider.tsx`: `balanceChanged` in the context (header balance refresh after a gift).
- `WhosHere`, `RoomChat`, `SeatDetailPanel`, `MembersView` (+tests): optional `gift` prop and `GiftButton` after the Thanks button; `CheckinPage`, `SeatsPage`, `MembersPage`: pass `gift={thanks.gift}`.
- `src/lib/icons.ts`: `redeem`. `src/ui/copy/points.ts`: `pointsCopy.gift`, `history.giftTo/giftFrom`.
- History: `history-format.ts` (+tests, `HistoryList.test.tsx`). Celebration: `src/lib/points/celebration.ts`, `celebration-lines.ts`, `copy/cookie-celebration.ts` (+tests).
- Cookie rules: `copy/cookie-rules.ts`, `cookie-rules-rows.ts` (+ both tests, `CookieRulesView.test.tsx`), `docs/spec-v1.md` PTS-13 Fair play line.
- Dev page `src/app/dev/gift-cookies/{page,page.test,GiftCookiesDemo}.tsx`; screenshots under `work/tickets/SIM-259/screenshots/`.

### Tests added
gift-form, gift-errors, GiftButton, GiftDialog, points-member-api gift, WhosHere/RoomChat/SeatDetailPanel/MembersView gift cases, history-format, HistoryList, celebration, celebration-lines, cookie-rules-rows, CookieRulesView, cookie-copy gift, dev page test.

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: green. `pnpm check:layers`: 2604 files, no violations.
- `pnpm test`: Test Files 1028 passed | 1 skipped; Tests 11042 passed | 7 skipped.
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Notes
- The dev `entries` view shows the Online card only (the chat header is covered by `RoomChat.test.tsx`), as the plan allowed. At 390 px the two 44 px icons fit and the name is not cut.
- `GiftButton` `inline` has `ml-1` built in (instead of at the RoomChat call site).
- An unknown send outcome (network, 5xx) keeps the confirm step, locks the fields and retries with the same request id.
- Screenshots: form, confirm, error, sent, empty, entries (390), form, entries (1280), history, celebration (390).

### Follow-ups
None.

### Scope self-check
Only files in the plan were changed; no refactors.
