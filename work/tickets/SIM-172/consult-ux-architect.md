SIM-172 consult (UX/architecture, read-only). Paths are under /home/user/simap-wt172.

## Findings

1. **SIM-171 contract is not defined, and SIM-172 needs it.**
   - SIM-171 (`work/tickets/SIM-171/ticket.md:26-28`) lists a POST send, a GET remaining budget, and the codes `kudos_budget`, `self_kudos`, `kudos_pair_limit`. It gives no paths, DTOs or `Idempotency-Key`/`requestId` rule.
   - The grant dialog uses a per-open request id (`src/ui/points/GrantPointsDialog.tsx:135-169`, `request-id.ts`). The Thanks dialog should do the same, so SIM-171 must say whether send is idempotent.
   - Gate: `GET /api/points/settings` is the points-on signal (`src/ui/points/points-gate.tsx:28-51`). Hiding on off, or on `points_off`, goes through `usePointsGate().markOff`.

2. **Sender history gap (AC3, "Kudos in both members' history").**
   - SIM-171 writes one ledger row, for the recipient only; the sender's balance does not change (`SIM-171/ticket.md:25`). The spec agrees (`docs/spec-v1.md:2265-2272`, `:167`).
   - The Points tab history reads the ledger (`src/lib/points/history.ts:35-48`, `src/ui/points/HistoryList.tsx`). So the sender has nothing to show unless SIM-171 also exposes sent kudos. For example, a sent entry in the history response, or a `GET /api/kudos/sent`.
   - `PointsHistoryItem` has no sent/received direction, no recipient name, and `PointsSource` has no sent variant (`history.ts:9-22`, `src/lib/points/sources.ts:7`).
   - `granterText` already shows "From Lan" for received kudos (`history-format.ts:35-43`). A sent row would need a "To Lan" text and a 0-point amount display. `amountText(0)` gives "+0", which is wrong for this row.
   - Admins see kudos in a member's history (`spec:2271`). The Admin member-points dialog (`MemberPointsDialog.tsx`) reads the same ledger, so received kudos should show there for free. Sent kudos would need the same API addition.
   - Either extend SIM-171's scope, or split the sender view into a sub-ticket. This needs a decision before planning.

3. **Entry points: three have no hook yet, and the chat author menu does not exist.**
   - **Member card.**
     - There is no "member card" component. Members is a table (`src/ui/members/MembersView.tsx:124-143`, with a `MemberRow` and `onGrantPoints`/`canGrantPoints` props at `:51-55`).
     - The spec uses "member card" loosely (`spec:2243`, `:2546`).
     - Put a Thanks button on `MemberRow`, beside the Grant button, gated like `canGrantPoints`. `MembersPage.tsx:106` already mounts `GrantPointsDialog`, so mount the Thanks dialog the same way.
     - Open question: is the member card the Members row, or something else?
   - **Online card.**
     - `WhosHere.tsx:58-93` makes the whole row one `<button>` (focus-on-map). A Thanks button cannot nest inside it, because interactive-in-interactive is invalid HTML.
     - Restructure each `<li>` into a row with the focus button and a sibling Thanks icon button (aria-label like "Thank {name}"). Keep a 44 px (`min-h-control`) target at 390 px.
     - `WhosHereRow` has `memberId` (`src/lib/presence/whos-here.ts:7-20`) but no active flag or self flag. The viewer's own id is available as `ownMemberId` in chat. Pass it down to hide Thanks for self.
   - **Seat detail.**
     - `SeatDto.occupant` has `id`, `displayName` and a photo (`src/lib/seats/types.ts:31`), and `mine` marks self (`:33`). Occupied means `occupant !== null`.
     - `SeatDetailPanel` is a native `<dialog>` and already takes an `actions` ReactNode (`SeatDetailPanel.tsx:152,258`). Add the Thanks button beside the Occupant field, or via `actions`.
     - Opening a second modal `<dialog>` from inside a modal one works with `showModal()`, but the first dialog's focus-return effect (`:174-187`) must not fire on the second's close. Test this.
   - **Chat author menu.**
     - There is no author menu. The only per-message control is the Unsend button in `MessageActions.tsx`, and it renders only for deletable (own) messages (`RoomChat.tsx:169-181`). It is hover/focus-revealed with a touch "reveal on tap" (`:158`, `MessageActions.tsx:7-8`).
     - `message.author.memberId` is available (`src/lib/chat/types.ts:8-9`).
     - Recommended placement: a small Thanks icon button next to the bubble on other people's messages, using the same REVEAL classes so hover/focus/tap behave the same. Do not build a popup menu; one action does not need one (`src/ui/checkin/MessageActions.tsx:7-8`).
     - The author flags needed are not on the chat DTO: whether the author is deactivated, and whether the author is the viewer. Self-hiding can use `ownMemberId`. Deactivated authors can only be handled by the server answering 409/422, unless the DTO is extended. Check `ChatMessageDto.author` for an `active` field.
     - The mention picker returns only active members (`types.ts:41`), but message authors may be deactivated.

4. **Reusable patterns (follow them, do not invent).**
   - `EntityFormDialog` with `DialogTextarea` (`src/ui/EntityFormDialog.tsx`; used at `GrantPointsDialog.tsx:41-81`). Use the same view/inner split: a pure `ThanksDialogView` with props, and an inner component for state.
   - Reason handling: `REASON_MAX`, `reasonLength` and a counter from `grant-form.ts`. Reuse the same helper (NFC, code points). The spec says 1–200 code points, and `grant.reasonInvalid` says "one line", so check whether Thanks reasons may be multi-line.
   - Budget summary: `p.summaryId` as `submitDescribedBy`, and `limits === null` disables submit while loading. Mirror this: "Thanks left this week: N of M" plus a no-budget text, and disable submit at 0.
   - Error mapping: `points-errors.ts` (`grantErrorAction`) returns inline/gone/points-off. Make a `kudosErrorAction` the same way, with inline messages for `kudos_budget`, `self_kudos`, `kudos_pair_limit`. Update the remaining budget from the response or by refetching (AC2: "updates after a send").
   - Notices: after success, the page shows a polite status line (like `MembersView` `notice`, `:94-96`). For entry points without a notice line (Online tab, chat), a `role=status` toast or line is needed.
   - Avoid nesting sub-dialogs from the Online card: that tab is inside the check-in side panel, not a dialog, so it is fine.

5. **Copy and settings text that go stale.**
   - Create `src/ui/copy/kudos.ts` (D36).
   - `src/ui/copy/points.ts:40` `kudosNote: "Saved now. Kudos are not available yet."` becomes false once kudos ship. It is probably removed by SIM-171/172 (decide which).
   - `points.ts:49` `pairLimit.hint` says "per calendar month (UTC+7)", which matches OQ-137's default (`spec:2876`). SIM-171's ticket calls it a "pair window". Make sure the dialog copy does not state a window length that settings may change.
   - `pointsCopy.sources.kudos = "Kudos"` already exists (`:101`) and `granterText` already includes `kudos`. The received row is mostly done; only the sender view is missing.

6. **Accessibility at 390 px.**
   - Entry-point buttons: accessible name includes the recipient ("Thank Lan"); hit target >= `min-h-control`.
   - The dialog should keep focus on the reason field, return focus to the opener (the opener may unmount in the Online list after a poll, so use the same `returnFocusTarget` idea as `SeatDetailPanel.tsx:123-131`), and announce the result politely.
   - Reason helper text and counter use the existing `aria-describedby` and `aria-hidden` counter pattern (`GrantPointsDialog.tsx:68-80`).

## Recommendations

- R-A (AC3, SIM-171 scope): before planning, get the sender-history decision from Ming or the SIM-171 plan. Preferred: SIM-171 adds sent kudos to a history read (a `direction` plus `counterpart` name on `PointsHistoryItem`), so SIM-172 only renders. Fallback: SIM-172 shows only received kudos in the tab and the sender gets the confirmation notice. The fallback breaks AC3, so record it as an explicit deviation.
- R-B (AC1): one shared `ThanksDialog` mounted once per surface, with a small `useThanks()` (or a context) that holds the target `{id, displayName}` and opens the dialog. This avoids four copies of the logic. Entry points only call `open(member)`.
- R-C (AC1): a pure `canThank({ points on, recipientId, viewerId, recipientActive })` in `src/lib/` (R1: pure, testable), used by all four entry points. Hidden for self, points off, and deactivated recipients.
- R-D (AC2): the API client `src/ui/kudos/kudos-api.ts` takes a fetcher (as in `points-member-api.ts` and `chat-api.ts`), so tests can pass a fake. Map the 422 codes to copy in `kudos.ts`. Take the remaining budget from the send response if SIM-171 returns it; otherwise refetch the GET after each send.
- R-E (R7): do not retry sends on 401/403 beyond `apiFetch`'s own single retry, and send an idempotency id (see Risks).
- R-F (tests): unit tests for the view in each state (loading, ready, no budget, each refusal), for `canThank`, for the API client with a fake fetcher, and for the restructured `WhosHere` row (the focus button and the Thanks button are siblings). Add a `SeatDetailPanel` test for the Thanks button's visibility.
- R-G: a plan should list the touched files explicitly (`src/ui/kudos/**`, `MembersView`/`MemberRow`, `WhosHere.tsx`, `SeatDetailPanel`, `RoomChat.tsx`, `MessageActions` or a sibling, `HistoryList`/`history-format`, `copy/kudos.ts`, `copy/points.ts`). Risk tier is probably Low or Medium (UI only, no High paths), but check `.github/risk-tiers.yml`.

## Risks

- **SIM-171 not built:** field names, the budget DTO and the error code strings (and whether `points_off` / `member_deactivated` come back as 409 or 422) may change. Plan against the SIM-171 plan once it exists, and build the API client behind one adapter file so only it changes.
- **Duplicate send on a retry or double-tap** (R7 note on `apiFetch` re-sending 401/403). Mitigate with a per-open request id and a `busy` ref, as in `GrantInner`, if SIM-171 supports idempotency. If it does not, the UI cannot be made safe, so ask SIM-171 to add it.
- **Whole-row button on the Online card:** changing it risks `CheckinSidePanel`/`CheckinView` tests and keyboard order (`src/ui/checkin/CheckinSidePanel.test.tsx`, `CheckinView.test.tsx`).
- **Chat DTO gaps:** no deactivated flag, so Thanks can show for a deactivated author and fail on submit. The server refusal must be shown clearly (a "not available" message), and it is the only guard.
- **Native dialog stacking:** Thanks from the seat detail dialog (nested modal) with focus return and Esc handling (`onCancel` in `SeatDetailPanel.tsx:198-201` calls `onClose`; Esc on the inner dialog must not close the outer one).
- **Privacy (PTS-10):** do not put the reason or the member pair in logs or client error reports. Keep the reason out of URLs and `console` calls.
- **Live data:** the chat and Online lists poll, so a row may disappear while the dialog is open. The dialog should hold its own copy of `{id, displayName}`, not a reference into the list.

## Open questions

1. Sender history: extend SIM-171's API, or deliver received-only (see R-A)? This decides AC3.
2. What counts as "member card"? The Members table row, or a card elsewhere (the Online card is separate)?
3. Chat author menu: is a single Thanks icon button next to the bubble acceptable in place of a menu? (`Risks / open questions` in the ticket asks exactly this.)
4. Do Thanks reasons allow line breaks? Grant says "one line" (`points.ts:127`); the spec for kudos says only 1-200 code points.
5. Should the dialog also show the points the recipient will earn (`kudosPoints`)? It is in public settings (`toPublicSettings`, `history.ts:73-76`). It is not required by the AC.
6. Who removes `pointsCopy.kudosNote` and updates the settings page text: SIM-171 or SIM-172?
7. Does SIM-171's response include the new remaining budget, so the dialog can update without a refetch?
8. Deactivated authors in chat: will SIM-171 or the chat DTO give a flag, or is a refusal on submit acceptable?
