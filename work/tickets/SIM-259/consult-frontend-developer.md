# Consult — frontend-developer (SIM-259)

SIM-259 consult (frontend, read-only)

## Findings
- Kudos pattern to mirror: `src/ui/kudos/useThanks.tsx` (mount once per page; returns `{control, dialog}`; fetches viewer id via `/api/me`; `canThank({pointsOn, viewerId, recipientId, recipientActive})` hides the button for self or points off). `ThanksButton` has variants `text|icon|inline`. `ThanksDialog` splits into a pure `ThanksDialogView` plus a stateful `ThanksInner`, built on `EntityFormDialog` and `DialogTextarea`. It keeps the request id in a ref and rotates it with `nextRequestId(current, submitOutcome(r), newId)` from `src/ui/points/request-id.ts`. It keeps a `busy` ref, handles `points_off` with `gate.markOff()` plus close, and has a `sent` state with a status line. `kudos-api.ts` is a `call()` wrapper that never throws; it returns `{ok, code, status, cap?, remaining?}`. `kudos-errors.ts` maps refusals.
- Mount points (each takes a `thank: ThanksControl` prop, with `thanks.dialog` rendered at page top level):
  - `CheckinPage.tsx`: lines ~126, 891, 924, 970, 1000. It feeds `WhosHere.tsx:129` and `RoomChat.tsx:146`.
  - `MembersPage.tsx`: lines 46, 114, 116. It feeds the card in `MembersView.tsx:321`.
  - `SeatsPage.tsx`: lines 39, 201, 227. It feeds `SeatDetailPanel.tsx:86`, which is guarded by `!seat.mine && thank?.can(...)`.
- The server DTO and validators exist. `GiftSendResponse = {gift, spend}` and `GIFT_MESSAGE_MAX = 200` are in `src/lib/points/gifts.ts`. `validateGiftBody` is in `src/lib/validate/points.ts`; its body fields are the recipient id, `amount`, `requestId` and `message`, so check the exact names there. Error codes `self_gift` and `invalid_gift_message` are already in `src/ui/copy/api.ts:162-163`. `not_enough_points`, `not_found` and `points_off` still need checking against `apiErrorMessage`.
- Balance: `createPointsMemberApi(...).me()` calls `/api/points/me` and returns `{spend, ...}`. The header balance comes from `useOwnBalance(pathname, balanceTick + arrivals)` in `AppShell.tsx:37-50`. `balanceTick` is bumped only by `onOwnCheckIn`, so a gift has no way to refresh it today.
- Already present: `notificationsCopy.kinds.gift_received` (`copy/notifications.ts:87`, reads "X gave you N cookies: "msg""), its href in `notifications-state.ts:50`, `pointsCopy.sources.gift_sent` / `gift_received` (`copy/points.ts:163-164`), and `item.gift?.member` on `PointsHistoryItem` (`lib/points/history.ts:33`, populated server-side).
- Not done in the UI yet:
  - `entryLabel` (`ui/points/history-format.ts:58-77`) ignores `item.gift`, so a history row would read only "Cookies given".
  - `CELEBRATED_SOURCES` (`lib/points/celebration.ts:10`) has no `gift_received`. `CelebrationLine` has no gift kind, and `celebrationLineText` (`ui/points/celebration-lines.ts`) switches exhaustively.
  - `cookie-rules.ts:103` `fairPlay.noTrade` says "Cookies cannot be bought, sold or given away from your balance." That is now false. `cookie-rules-rows.ts:171` puts it in the Fair play list, and there is no gift row under costs/earn.

## Recommendations
1. Create `src/ui/gifts/` with `gifts-api.ts`, `gift-form.ts`, `gift-errors.ts`, `GiftButton.tsx`, `GiftDialog.tsx` and `useGifts.tsx`, mirroring the kudos files.
   - `createGiftsApi(fetcher)`: `balance()` calls `/api/points/me` and keeps only `spend`; `send(input)` posts to `/api/points/gifts`.
   - Reuse the `call()` helper pattern. Consider extracting it from `kudos-api.ts`, but copying is acceptable under R4.
2. To avoid two dialogs, either make the combined hook `useThanks` return `{control, giftControl, dialog}`, or add a sibling `useGifts` and pass `gift` as a second optional prop. The first option touches fewer pages (3 page files plus WhosHere, RoomChat, SeatDetailPanel and MembersView, which only render the button). Preferred: a small `useGiving()` that composes both hooks, or adding `gift` to `ThanksControl`, so each surface gets one prop. Reuse `canThank` for the hide rule (self and points off) via a `can` that is shared.
3. Place `GiftButton` right after `ThanksButton` in the 4 surfaces, using the same variant per surface. Use a different icon from `volunteer_activism` (a `redeem` icon, if the Icon set has it). `aria-label` is "Gift cookies to {name}".
4. Dialog state: use a reducer with fields amount (string), message, `spend` (null while loading), submitting, step (`form` | `confirm` | `sent`) and error.
   - On open, fetch `me()` and show "Your balance: N cookies".
   - Disable the submit button while the balance is null or ≤ 0, and show a "no cookies to give" line.
   - Validation (`gift-form.ts`): `/^[1-9]\d*$/`, ≤ spend and ≤ `GIFT_AMOUNT_MAX`; message trimmed, NFC, counted in code points, 0-200 (reuse `giftMessage` from `@/lib/validate/points`, which is allowed for UI through lib).
   - Confirmation step: a second view in the same dialog, "Give 20 cookies to An?", with Back and Give buttons. Use `cookies(n)` from `copy/cookies` so the plural is correct (PTS-11).
   - Treat the send button as the second click; keep the `busy` ref.
5. Request id: one id per dialog opening, held in a ref and generated with `crypto.randomUUID()`. Edits to amount or message after a refused attempt get a fresh id via `nextRequestId` (a refusal returns `refused`, so it rotates). An unknown outcome (network, 5xx) keeps the id so a retry replays; if the user changes the amount after an unknown outcome, the server may see the same id with different data. Either lock the fields after an unknown outcome or rotate the id on edit and accept the risk. Prefer locking: show "Try again" with the same values. A 200 replay vs 201 are both `ok`. Treat the `sent` state as final and reset the id on reopen (the remount via `key` already does this).
6. Errors (`gift-errors.ts`): `points_off` goes to `markOff()` plus close; `not_enough_points` shows "You do not have enough cookies" and refetches the balance; `self_gift`, `not_found` ("{name} cannot receive cookies right now", can reuse `kudosCopy.refusals.gone`), `invalid_gift_message`; default is `apiErrorMessage`. Check `apiErrorMessage` for `not_enough_points`, and add it to `copy/api.ts` if missing.
7. After success: call a new `onGifted(spend)` callback to refresh the header balance. Cheapest way: add an optional `onBalanceChanged` to the shell context (or a window `CustomEvent`) that bumps `balanceTick` in `AppShell.tsx`. The response `spend` shows in the "sent" status line too.
8. History and notifications:
   - `entryLabel`: gift_sent returns "Gift to {name}" and gift_received returns "Gift from {name}", falling back to `sourceLabel` when `gift` is absent. Add `pointsCopy.history.giftTo/giftFrom`, and show the message as `reason` (check whether the history item carries it; `HistoryList` renders `reason`).
   - Check that the sent-gift row (negative) is not offered a "Reverse" action. `isNotReversible` in `lib/points/sources.ts` should already treat gift_sent as a spend; verify `gift_received` too (PTS-03 says earned rows are reversible only if the server allows it).
   - Celebration: add `"gift_received"` to `CELEBRATED_SOURCES`, add `{kind: "gift", amount, from, reason}` to `CelebrationLine`, handle it in `selectCelebration` (like kudos) and in `celebrationLineText` (add `copy.gift(name, amount)` in `copy/cookie-celebration.ts`). Update `celebration.test.ts` and the `isCelebratedCredit` tests. Ranking and the celebration read of 50 rows need no change.
9. Cookie rules: replace `fairPlay.noTrade` with a gifting-friendly text ("Cookies cannot be bought or sold. You can give cookies from your balance to a colleague.") and add a row in `cookie-rules-rows.ts` (costs or a dedicated line) "Gift cookies to a colleague: any amount up to your balance, with an optional message", shown only when points are on (it is, since the page is gated). Update `cookie-rules-rows` tests and `cookie-copy.test.ts`.
10. Copy in `src/ui/copy/points.ts` (the ticket's choice) or a new `src/ui/copy/gifts.ts` (the kudos pattern). Ticket says `points.ts`; keep it, under a `gifts` key. PTS-11 wording: "cookie/cookies", "give", never "points".

## Tests (Vitest, existing patterns)
- `gift-form.test.ts`: amount rules (0, negative, decimal, "1e3", leading zero, over balance), message length with emoji, trimming.
- `GiftDialog.test.tsx` using `renderToStaticMarkup` for `GiftDialogView`, plus state tests for the reducer: loading balance, zero balance disabled, confirmation text, each refusal text.
- `gifts-api.test.ts`: request body, never throws, error body parsing, 401/403 `ApiAccessError`.
- `gift-errors.test.ts`; an extension of `request-id` test coverage for the "unknown keeps id" case.
- `GiftButton.test.tsx`: label per variant.
- Extend `history-format.test.ts`, `celebration.test.ts`, `celebration-lines` tests, `cookie-rules-rows` and `cookie-copy.test.ts` (the latter bans the word "points" in copy).

## Dev demo page (screenshots)
Add `src/app/dev/gift-cookies/page.tsx` with the `NODE_ENV === "development"` guard and `GiftCookiesDemo.tsx`, copying `src/app/dev/whos-here/page.tsx` + `WhosHereDemo`. Render `GiftDialogView` directly with fixture props and `?view=form|confirm|sent|error|empty&width=390`, so no sign-in or DB is needed. Also render the Online card with a Send a cookie and Gift cookies button side by side (reuse `WhosHereDemo` with a fake `ThanksControl`/gift control) and a history row + celebration line fixture. Playwright: shots at 390 px and desktop, saved under `work/tickets/SIM-259/screenshots/`.

## Risks
- Changing `ThanksControl` or the hook signature touches every page that mounts it; keep the new prop optional so existing tests and `/dev` pages keep compiling.
- The `CelebrationLine` union change breaks exhaustive switches (`celebration-lines.ts`, `SiLoteriDemo.tsx` fixtures); `pnpm typecheck` will point to them.
- Confirm step and request id: if the user goes Back and edits after an unknown outcome, same id with new data would replay the old gift. Lock the fields after an unknown outcome.
- Balance may be stale between open and send (another spend); the server refusal `not_enough_points` handles this; refetch the balance on that refusal.
- The old fair-play text and any docs/test strings saying "cannot be given away" must change together, or `cookie-copy.test.ts` and users get contradictory messaging.
- R7: the UI treats 401/403 only from `ApiAccessError` (already handled in the `call()` pattern).
- The member card and Online list show other members' ids; the gift needs `recipientActive`, which `canThank` already accepts.

## Open questions
- Do we want the "Gift cookies" button text-only or with an icon variant in the chat author menu (`RoomChat.tsx:146` uses a small inline icon)? Two adjacent icons need distinct labels/icons.
- Is the message shown as a quote in history rows (like kudos reason)? Check whether `PointsHistoryItem.reason` is filled for gift rows server-side.
- Preset amounts (quick chips) or free input only? Spec says whole positive amount; free input assumed.
- Should the header balance refresh use a shared event or a context? Needs a small decision; suggest a context callback in `AppShell`.
