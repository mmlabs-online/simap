# Consult — ux-architect (SIM-259)

**Findings** (SIM-259, UI/UX consult; read-only)

Already in place from the backend ticket (SIM-258): `POST /api/points/gifts` (`src/app/api/points/gifts/route.ts`), `history.gift.member` on ledger rows (`src/lib/points/history.ts`), the `gift_received` notification copy (`src/ui/copy/notifications.ts:87`, deep link `/portal?tab=points`), the `gift_sent`/`gift_received` source labels ("Cookies given"/"Cookies received", `points.ts:163`), and api.ts refusal strings for `self_gift`, `invalid_gift_message` and `not_enough_points`. Note: `not_enough_points` says "…for this item." (api.ts:173), which is wrong for gifts, so the gift dialog needs its own text.

Existing kudos UI:
- Entry control: `src/ui/kudos/ThanksButton.tsx` has 3 variants. `text` is a tonal sm button with a label (Members table row, seat detail). `icon` is a 44 px IconButton (Online list). `inline` is a 16 px icon with a 44 px touch target (chat author header).
- Wiring: `useThanks()` returns `{control: {can, open}, dialog}`. It is mounted once in CheckinPage, MembersPage and SeatsPage. The dialog is `ThanksDialog` on `EntityFormDialog`, a native `<dialog>` with focus trap, a `role=alert` error line and a Cancel/Submit footer. It also has `submitDescribedBy`, `submitDisabled`, and a sent state that swaps Submit to Close and shows a `role=status` line.
- Request id: `nextRequestId` and `submitOutcome` in `points/request-id` keep the id on retry. Gifts need the same, because the backend dedupes on the request id.
- `canThank` (`src/lib/points/can-thank.ts`) is the hide rule: points on, viewer known, not self, recipient active. Gifts can reuse it.

**Recommendations**

1. Placement (R4: no new entry points).
   - Reuse the `ThanksControl` pattern. Add a sibling `GiftButton` and `useGift()`. Alternatively, extend `useThanks` to also return `gift: {can, open}` and render both dialogs. The second option is simpler, because the 4 pages already call `useThanks` and pass `thank` down. The prop name `thank` would then carry both openers, so rename it or add an optional `gift` field on `ThanksControl`.
   - Members table row (wide): two `text` buttons already wrap via `flex-wrap gap-2`. Add "Gift cookies" as a `tonal` sm button with icon `redeem` (or similar). At 390 px the table row is the busiest spot, so check that it wraps cleanly. Fallback: icon-only on narrow widths with a visible tooltip and `aria-label`.
   - Seat detail (occupied seat): this row already has `flex-wrap`. Two `text` buttons are fine in the panel, which is a full-width sheet at 390 px.
   - Online list: the card has an avatar, a name and one 44 px `icon` button. Do not add a second icon next to it at 390 px, because the name truncates and the two icons look alike. Use a single 44 px "more" or "Cookies" IconButton that opens a small menu (Send a cookie / Gift cookies), or a small popover. This card is where clutter is real, so decide the menu pattern once (see Open questions).
   - Chat author header (`inline`): do not add a second 16 px icon beside the first, since the touch targets would overlap. Use the same menu approach as the Online list, but only if the repo already has a menu primitive. Check `MessageActions.tsx` in `src/ui/checkin` before building one. If neither works, put the gift action only in the Online list and the member card.
   - Both actions share the `volunteer_activism` icon, so give gift a distinct icon.
   - Hide gift when points are off (the gate) or the recipient is not active. No budget check up front, since a balance of 0 only disables Submit with a reason.

2. Dialog (new `GiftDialog`, built on `EntityFormDialog`, title "Gift cookies", subtitle = recipient name).
   - Recipient: fixed from the entry point and shown in the subtitle. No picker is needed since every entry point already names one person. The spec says "dialog with the recipient", so keep it read-only text.
   - Balance line (`id=summaryId`, wired to `submitDescribedBy`): "Your balance: N cookies." with the `CookieIcon`. Load it with the existing own-balance hook (`useOwnBalance` / `own-balance-state` in `src/ui/points`), with a "Loading your balance…" state like `budgetLoading`.
   - Amount: whole-number field. Use `inputMode="numeric"` and `autoComplete="off"`, with a label such as "Cookies to give". Check the existing grant dialog (`points.grant`, `MemberPointsDialog`) first and reuse its input and `grant-form` parsing. Hint: "Up to your balance."
   - Message: optional `DialogTextarea`, 2 rows, label "Message (optional)", hint "Up to 200 characters on one line. {name} sees this message.", with a counter like `kudosCopy.counter`.
   - Confirm step: on Submit (labelled "Review"), switch to a second view inside the same dialog with the prompt "Give 20 cookies to An?", the message echoed if any, and the buttons "Back" and "Give 20 cookies". Keep one dialog and one request id. Do not stack a second `<dialog>`. Move focus to the confirm prompt heading or the confirm button on step change, and use `aria-live=polite` for the change.
   - Layout at 390 px: single column, no `wide`. The dialog already uses `w-[calc(100%-2*var(--space-5))]`. Add `scrollable` so the footer stays pinned when the keyboard opens.
   - Submit disabled while the balance is unknown or 0 (with the balance line as the reason, via `submitDescribedBy`).

3. Errors (inline `role=alert`, dialog stays open and the typed values are kept; domain refusals 409/422 only per R7).
   - `not_enough_points`: "You only have N cookies." Use the re-read balance, and return to the form step.
   - `self_gift`: "You cannot give cookies to yourself."
   - `not_found`: "{name} cannot receive cookies right now." (reuse `kudosCopy.refusals.gone`).
   - `invalid_gift_message` and an invalid amount: client validation first, with the same strings.
   - `points_off`: `gate.markOff()` and close, as in kudos.
   - Network and unknown errors: keep the same request id so a retry is idempotent.
   - Add a `kudosErrorAction`-style mapper (`gift-errors.ts`) with a table test. Update the mapped refusal so the generic api.ts text is never shown.

4. Success: swap to a `role=status` view: "You gave 20 cookies to An." with a Close button, and update the visible balance. Refresh the sender's balance and history (the same `useOwnBalance` refresh path that `PointsCard` uses). No celebration for the sender, since PTS-14 is for the recipient.

5. History and notification wording.
   - History rows: sender row "Gave 20 cookies to An" and recipient row "Received 20 cookies from Lan", plus the message in quotes as a second line. This needs a small formatter on `history.gift.member` (a null `displayName` means "a former member", as `kudosCopy.sentList.toFormer` does). Keep the source labels "Cookies given" and "Cookies received" as the badge or filter text.
   - Notification: already "Lan gave you 20 cookies: "message"". It is fine as is. Verify the 200-code-point message is truncated in the list, not just in the payload.
   - Add the Cookie rules page (PTS-13) line: "You can give some of your own cookies to another member. There is no limit except your balance." Use `cookieWord` and `cookies` helpers (PTS-11).

6. Accessibility.
   - `aria-label` on every entry button: "Gift cookies to {name}". The visible text is "Gift cookies".
   - Native dialog already traps focus and returns it to the opener. Initial focus goes to the amount field (`initialFocusRef`), not the close button.
   - Associate the label, hint and counter via `aria-describedby`. Mark the amount `aria-invalid` on error and link the error. The counter is `aria-hidden`, as in kudos.
   - Enter in the amount field must go to Review, not Give. Give is only reachable from the confirm step.
   - Do not rely on colour for the disabled state.
   - Use a menu with `role=menu`/`menuitem`, Esc to close, arrow keys and focus return, or avoid it.

7. Tests: copy file in `src/ui/copy/` (D36), reducer/validator tests (amount, message, step), button tests like `ThanksButton.test.tsx`, view tests like `ThanksDialog.test.tsx`, and a check that the entry buttons are hidden when points are off. Add 390 px screenshots under `work/tickets/SIM-259/screenshots/`, via a dev demo page and Playwright, because this is a UI PR.

**Risks**
- Two-icon crowding on the Online card and the chat header at 390 px is the main clutter risk.
- A double-click or a retry after a network error must reuse the request id. A new id could double-gift.
- Wrong balance: if another tab or a purchase changes it, the server answers `not_enough_points`. The dialog needs to re-read the balance then.
- A recipient who is deactivated or has left between opening and sending gives `not_found`.
- The generic api.ts `not_enough_points` text mentions "item", which would confuse gift users.
- Confirm step inside the same dialog needs focus management, or screen reader users lose context.

**Open questions**
- Menu or two buttons in the Online list and chat? I recommend two labelled buttons where there is room (Members, Seat) and a small menu where there is not (Online, chat), but this depends on whether a menu primitive already exists.
- Should the confirm step apply to every amount, or only to larger ones? The spec says to confirm, so I recommend always.
- Should the sender's balance be capped to what is spendable (excluding anything reserved), and where does "spend balance" differ from the shown total? Check the `useOwnBalance` field against the server's `gifts.ts` check.
- Should the sender see a toast or the in-dialog success only? I recommend in-dialog only.
