SIM-172 consult (frontend/UX, read-only). Worktree: /home/user/simap-wt172.

## Findings

**Reusable pattern.** The Thanks dialog can copy the SIM-149 grant dialog.
- `src/ui/points/GrantPointsDialog.tsx:22-83` is a pure View plus a stateful Inner.
- It is built on `EntityFormDialog`, `DialogField` and `DialogTextarea`. The summary line uses `submitDescribedBy`. The reason hint and counter are in `grant-form.ts` (`REASON_MAX`, `reasonLength`).
- Limits are fetched on open (lines 140-155). `points_off` calls `markOff()` and then `onClose()` (145-148).
- `requestId` and `submitOutcome` handle idempotency (`request-id.ts`).
- Server remaining counts are merged into state after a refusal (178-179).
- Tests follow `GrantPointsDialog.test.tsx` and `MemberPointsDialog.test.tsx`.

**Points gate.** `usePointsGate()` in `src/ui/points/points-gate.tsx:66` gives `{on, markOff}`. Outside the provider it is closed (line 25), so entry points hidden "while points are off" can use `gate.on`. The gate is UX only. SIM-171 must still refuse server-side.

**Existing copy and settings.**
- `src/lib/points/settings.ts:12-14, 30-32` defaults: `kudosPoints` 5, `kudosWeeklyBudget` 3, `kudosPairLimit` 2.
- `src/ui/copy/points.ts:40` still says `kudosNote: "Saved now. Kudos are not available yet."` Change this when kudos ship.
- `points.ts:49` says the pair limit is "per calendar month (UTC+7)". SIM-171 calls it a "pair window" and OQ-137 is open, so keep the copy consistent with whatever 171 settles on.
- `src/lib/points/sources.ts` already has the `kudos` source. `pointsCopy.sources.kudos` ("Kudos") is at `points.ts:101`. `granterText` in `history-format.ts:35-43` already renders "From X" for kudos rows. `HistoryList.tsx:99-101` already shows `item.reason`.

**Recipient history is mostly done.** Ledger rows for kudos (reason, actor) flow through `src/server/points/history.ts` (`HISTORY_COLUMNS` line 28, `HISTORY_ACTOR_JOIN` line 34) into `HistoryList`. Once SIM-171 writes the ledger row with `reason` and `actor` set, the recipient's and the Admin's view (`MemberPointsDialog`) need no UI change. That depends on 171 filling `reason` and `actor` on the ledger row. SIM-171 does not say so explicitly.

**Sender history is a gap.**
- The history query reads `points_ledger` by `member_id` (the recipient) only.
- SIM-171 says the sender's balance does not change and writes no sender ledger row.
- AC3, "Kudos appear in both members' history with the reason", therefore cannot be met by UI alone. It needs one of these server pieces:
  - a read of kudos the caller sent: ledger rows with `actor = me and source = 'kudos'`, as the "granted" list does at `history.ts:210-215`, or the new `kudos` table;
  - a new row kind for the sender's view, shown as "You thanked X" with no `+N` amount.
- `HistoryRow` (`HistoryList.tsx:78-125`) always renders `amountText` as "+N", so a sent row needs its own variant or a different list.
- Neither SIM-171 nor SIM-172 lists this work.
- This gap is also a PTS-10 risk, since it exposes the recipient's name to the sender.

**Entry points.**
1. **Member card.** There is no member card component. `src/ui/members/MembersView.tsx:124-143` is a table, `MemberRow` at line 177. Its actions column is shown only when `p.canManage` (line 135). A plain User therefore has no member card to thank from. The spec mentions "member page (or member card)" at `docs/spec-v1.md:2243`, so the "member card" for PTS-07 is undefined. Other places that show members to everyone are `FindColleague.tsx` (check-in) and the seat panel.
2. **Online card.** `src/ui/checkin/WhosHere.tsx:57-93`: the whole card is one `<button>` that focuses the seat on the map. A Thanks button cannot be nested inside it, because interactive-in-interactive is invalid and breaks keyboard and screen-reader use. The `<li>` must become a wrapper with two siblings: the focus button and a "Thank" button. At 390 px this needs a wrap or a compact icon button with an `aria-label` that includes the name. `WhosHereRow` has `memberId` (line 57) but no deactivated flag. Online members are checked in, so they are active, but confirm that.
3. **Seat detail.** `src/ui/seats/SeatDetailPanel.tsx:71-78`. The occupant row has `seat.occupant.id` and `displayName` (`src/lib/seats/types.ts:31`). Add the button only when `occupant` is set and `occupant.id` differs from the viewer. The viewer's member id must be passed in as a prop. The panel is pure and takes props, so thread `viewerMemberId` and `onThank` through like `occupantPhoto`.
4. **Chat author menu.** No author menu exists in `src/ui/checkin/RoomChat.tsx`. `MessageRow` (lines 64-190) has only an author name `<bdi>` (line 134) and Unsend actions (`MessageActions`, deletable only). Placement is the open question in the ticket. `ActionMenu` (`src/ui/checkin/ActionMenu.tsx`) is a ready menu-button, but it opens upward (`bottom-full`, line 128) and is sized for the composer. In a scrolling chat list it can be clipped, so the plan needs a decision. Options:
   - **A.** Make the author name a trigger for a small menu with "Thank {name}", shown only for non-own, non-deleted messages whose author is active. Pass `viewerId` and a `canThank` callback in as props, like `actions`.
   - **B.** A "Thank" item next to the Unsend button in `MessageActions`. This is simpler and keyboard-friendly, with no menu.
   - Recommend A for the "author menu" wording. Open the menu downward or flip it, because `ActionMenu` hard-codes upward. Check chat-bubble tests before reusing it.
   - `ChatMessageDto["author"]` has `memberId` (`RoomChat.tsx:108`) but no deactivation flag. See Risks.

**Hide rules.** Hidden for self (compare with the viewer's member id), while points are off (`gate.on`), and for deactivated members. A User with no member row, such as a D86 super-admin, cannot send (the API refuses with `not_allowed`), so hide the entry points for that account too.

## Recommendations
(AC1) One `ThanksDialog` in `src/ui/kudos/`. Props are `{recipient: {id, displayName} | null, api, onClose, onDone}`. Each entry point owns `recipient` state and renders one dialog. Use a `key` per recipient so the request id resets (as `GrantPointsDialog.tsx:99-109`). Add an optional `ThanksButton` plus a `useThanks` or context helper that holds the viewer id, `gate.on` and the active check, so all four places share the hide logic. Test it once.

(AC2) Add `src/ui/kudos/kudos-api.ts` (`createKudosApi(apiFetch)`: `budget()` and `send({toMemberId, reason, requestId?})`). Mirror `points-member-api.ts` and its fake-fetcher tests. Add `kudos-errors.ts` mapping `kudos_budget`, `self_kudos`, `kudos_pair_limit` and `points_off` to inline text, modeled on `points-errors.ts`. After a send, decrement or refetch the remaining budget. If the budget is 0, disable submit with a message (as the grant dialog's `noBudget`). Use `role="alert"` for errors and a polite `role="status"` for the "N left" line. After success, show a toast or an inline confirmation. For reason validation, reuse the 1-200 code points NFC check logic from `grant-form.ts` (`reasonLength`). Better, put a shared validator in `src/lib/validate/` that 171 also uses, so the UI and API agree.

(AC2 contract) Ask SIM-171 now for the exact GET shape (`{remaining, weeklyBudget, resetsAt?}`), the error code strings, and any `Idempotency-Key` or request id. 172's API client must not guess them.

(AC3) Settle the sender-history design with 171 before planning:
- Ask 171 (or a small server add in 172) for sent kudos in the caller's history. Recipient name only, the caller's own data, org-scoped by the token (R6).
- Show sent rows in `HistoryList` with a "Thanks to {name}" label and no point amount.

(AC4) Use `EntityFormDialog` (already focus-trapped and 390 px friendly, as the grant dialog). Give the textarea a label, a hint and a counter. Give the entry buttons `aria-label`s with the person's name. In `WhosHere`, keep the focus button and the Thank button separate focus stops. Put all copy in `src/ui/copy/kudos.ts` (R-convention D36). Remove or reword `kudosNote` at `points.ts:40`.

(Tests) Pure view tests per `GrantPointsDialog.test.tsx`. Add `WhosHere` tests that the card has two separate buttons. Test `SeatDetailPanel` hides Thank for an empty seat and for the viewer's own seat. Test `RoomChat` hides it for own and unsent messages. Run `pnpm check:layers`, since `src/ui/kudos` may import only `lib`.

## Risks
- **SIM-171 not built.** Its API, DTOs and error codes can differ from this plan. Build 172 only after 171 merges, or agree the contract first.
- **Sender history** is outside both tickets' stated files (see Findings). Without it AC3 fails, or the recipient's kudos rows leak to the sender with the wrong sign.
- **`WhosHere` markup change.** It affects existing tests and the map focus behavior.
- **Deactivated recipients.** Chat author data and `WhosHereRow` have no deactivated flag. The seat occupant must also be checked (does `SeatDto` filter to active?). The server will refuse (171 AC4), so the UI needs a graceful refusal message for `member_deactivated` or `not_found` too, not a hidden-only rule.
- **Chat menu in a scrolling list** (clipping, focus return, touch targets of 44 px at 390 px). The `ActionMenu` upward-only placement may not fit.
- **R7.** `apiFetch` retries 401/403 once. Idempotency of Thanks matters, so ask 171 for a request id or idempotency key like the grant. A double submit would spend two budget slots.
- **PTS-10.** Do not put the reason or the member pair in client logs or error reports.
- **Pair-limit wording** (monthly in settings copy, "pair window" in 171). Align them.
- **Weekly reset time** (UTC+7 Monday). The dialog should show a clear "resets Monday" if 171 returns it. Otherwise the budget line is only "N left this week".

## Open questions
1. What is the "member card"? There is none today, and the Members page table is manager-oriented (`MembersView.tsx:124-135`). Options are the members table (needs a visible Thanks action for all tiers), `FindColleague` result cards, or a new member card. Ming should decide, or the plan should scope it to the Members table plus FindColleague.
2. Where does sent-kudos history come from, and who builds it (171 or 172)?
3. Chat author menu: option A (name as trigger) or B (button beside Unsend)?
4. Does 171's GET return the remaining budget only, or also the pair window status and the reset time? Can the dialog pre-check the pair limit, or does it only show after a 422?
5. After a send, how should the Points tab refresh (the sender's own history list), and does the recipient's open dialog update live? Likely refetch on next open only.
6. Should Admins thank? Yes if they have a member row. Confirm super-admin without a member row simply sees no button.

Evidence files: `/home/user/simap-wt172/src/ui/points/GrantPointsDialog.tsx`, `/home/user/simap-wt172/src/ui/points/HistoryList.tsx`, `/home/user/simap-wt172/src/ui/points/history-format.ts`, `/home/user/simap-wt172/src/server/points/history.ts`, `/home/user/simap-wt172/src/ui/checkin/WhosHere.tsx`, `/home/user/simap-wt172/src/ui/checkin/RoomChat.tsx`, `/home/user/simap-wt172/src/ui/checkin/ActionMenu.tsx`, `/home/user/simap-wt172/src/ui/seats/SeatDetailPanel.tsx`, `/home/user/simap-wt172/src/ui/members/MembersView.tsx`, `/home/user/simap-wt172/src/ui/points/points-gate.tsx`, `/home/user/simap-wt172/docs/spec-v1.md:2262-2272`.
