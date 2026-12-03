# Consult — ux-architect (SIM-115)

## Findings (SIM-115, consult: UX/architecture, read-only)

**Spec and decisions.** SEA-05 and REG-01 say the same as the ticket. The check-in panel gets "Request this seat" on an empty seat and "Cancel request" where the caller has a pending request (D24). Manager and Admin also get "Manage seat" → `/rooms/<room>?seat=<seat>`. Assign, tags and "cannot seat" stay on Rooms. D108 makes the request open to every tier ("any signed-in user with a linked member").

**Current code**
- `src/ui/checkin/CheckinPage.tsx` (lines 404-424) mounts `SeatDetailPanel`. Its `actions` slot holds only an "Open in room details" link, shown when tier is not `user`. The link text is `checkinCopy.openInRoom` in `src/ui/copy/checkin.ts:9`, and nothing else uses it.
- `src/ui/seats/SeatDetailPanel.tsx` already renders the full SEA-05 body in a native `<dialog>`. It is full width on mobile (`w-full`, `sm:max-w-110`) and has an `h-dvh` scroll area. It also has a focus trap, Esc to close, return-focus logic, and a `focusSignal` that moves focus back to the heading after a write. So the layout and detail criterion is mostly met.
- `src/ui/seats/seat-actions.ts:78` gates request on `tier === "user"`. Manager and Admin therefore get no request button, which contradicts D108 and the ticket ("every tier").
- `SeatActions` and `useSeatActions` are wired only in `SeatsPage`, with notice, info, busy and focusSignal. `CheckinPage` has none of this.
- Cancel is missing from the seat panel entirely. `requestsApi.cancel(id)` exists (`/api/requests/:id/cancel`). `useSeatActions` takes `Pick<RequestsApi,"create">` and has no cancel action.
- **Main gap:** `SeatDto` (`src/lib/seats/types.ts`) has `mine` but no "my pending request" field or request id. The only source is `requests.mine`, which is paged. Both "show Cancel request" and the cancel call need the request id.

## Recommendations
1. **Reuse, do not fork.** Add `useSeatActions` and `SeatActions` to `CheckinPage` and pass `SeatActions` through the panel's `actions` slot. Wire `onAssign`, `onDelete` and the other handlers as no-ops. Better: give `SeatActions` a `mode="checkin"` prop, or a small `CheckinSeatActions` component. That way the assign, tag and delete buttons cannot render by accident (ticket out of scope; spec: "stay on Rooms"). Run the check-in panel's buttons through a separate `checkinSeatButtons(tier, seat, roomDisabled, myPendingRequestId)` helper in `seat-actions.ts`. It returns `{request, cancel, manage}`. Unit tests cover tier × seat state (the Test plan item).
2. **Request rule for every tier.** Offer it when the seat has no occupant, is not cannot-seat, the room is not disabled, and the caller has no pending request. The "empty" check should also cover the caller's own seat (`mine`), which is an occupant case. Keep the existing `seatButtons` behaviour for the Rooms page. Rooms has `assign` for Manager+, so decide whether to change `request` there; D108 only concerns check-in. Do not change Rooms (R4).
3. **Pending request lookup (needs a plan choice).** Options, cheapest first:
   - (a) Reuse the My seat tab data (`requests.mine`, already loaded for POR-02), matched by `seatId` and status `pending`, in a hook like `useMyPendingRequests`. Refetch after request or cancel. If the list is paged, scan all pages or ask for the pending filter.
   - (b) Add `myPendingRequestId` to the seat detail response (server change, R1/R6 apply; add a test).
   - Option (a) stays UI-only, but a race can leave Cancel stale. Option (b) is more accurate and shows current data. Either way, a duplicate request is already idempotent (`requestResult` treats a duplicate as success).
4. **Refresh without reload.** After request or cancel, call `refresh` = `reloadSeats` plus `retryDetail` and the pending-request refetch. If `map.reload()` is cheap, call it too, since the map draws seat state. `focusSignal` then returns focus to the heading if it was lost. Better: when the Request button turns into Cancel, move focus to the new button, or keep the same button element with a changed label, so a screen reader does not lose its place.
5. **Inline errors.** Reuse the `SeatActions` notice (`role="alert"`, text-danger) and info (`role="status"`). Map occupied to the existing 409/422 copy via `apiErrorMessage`. Duplicate shows `requestDuplicate` as info, not an error. Also cover `room_disabled`. The 401/403 codes are handled by `apiFetch` and the wrapper (R7). Notices clear when the panel's seat changes (already done in `useSeatActions` via `openCode`).
6. **"Manage seat".** Replace the existing link with `Manage seat` text for Manager+ only; Users get no link to `/rooms` (the current `detailHref` already hides it for `user`). Keep `href=/rooms/<room>?seat=<seat>` with `encodeURIComponent` on both parts. Use the shared `Button`/link style with `min-h-control` (already in the old link). Add an `aria-label` only if the visible text is not unique. Rename the copy key to `manageSeat` and delete `openInRoom` (R4 allows it, nothing else uses it). Add copy in `src/ui/copy/` (D36).
7. **Layout and 390 px.** Put the actions at the bottom of the existing `flex flex-col gap-4 p-5` stack, after the body. Order: notice or info, then the primary action (Request or Cancel), then "Manage seat" as a secondary link. On mobile, stack full width (`w-full sm:w-auto`) with at least 44 px touch height (`min-h-control`). The dialog's own scroll keeps the actions reachable. Consider a sticky footer for the actions if the body is long (many devices), because the primary action can fall below the fold at 390 px. Check this manually.
8. **Keyboard and screen reader.**
   - Native buttons with visible text. "Request this seat" and "Cancel request" are enough since the heading is the seat code and the dialog is named by it. If duplicates are a concern, use `aria-label` like "Request seat A-12".
   - `busy` disables the button, so set `aria-busy` or keep a "Sending…" label. Do not drop focus when disabled (use `aria-disabled` rather than `disabled`, or restore focus afterwards).
   - Keep the `aria-labelledby` dialog name, `role="alert"` for errors, `role="status"` for success.
   - Opening from the map keeps the existing return-focus rule (`data-map-seat`).
9. **Tests (R5).** Add unit tests for `checkinSeatButtons` per tier and seat state, a render test of `SeatActions` in check-in mode (no assign, tags or delete for Manager and Admin; "Manage seat" only for Manager+; no link for User), and an `href` encoding test. Extend `CheckinView`/`CheckinPage` tests only if cheap.

## Risks
- No seat-level pending-request data: "Cancel request" cannot be shown without either extra fetching (stale Cancel) or a server change.
- Race: a Manager approves or rejects while the panel is open, so Cancel returns an error. Show the server error inline and refresh the state. Treat an already-finished request as a refresh, not a crash.
- Changing `request` for Manager/Admin in the shared `seatButtons` could alter the Rooms page and its existing tests (`SeatActions.test.tsx`). Keep the check-in helper separate.
- `useSeatActions` assumes a `roomId` and its `onDeleted` closes the panel. Wire `onDeleted` to a no-op or panel close on check-in, otherwise a seat deleted by an Admin elsewhere leaves a stale panel.
- Disabled room (ROO-03, 422 `room_disabled`): check-in already drops disabled rooms from the switcher, but the open panel may outlive the change. Hide Request and rely on the server refusal.
- The Request button is shown to any tier, but a signed-in user without a linked member gets an error. Check the copy for that error exists.

## Open questions
1. Is there a seat-level pending-request field on the server, or should we add `myPendingRequestId` (server change) rather than join client-side? Needs a plan decision; it is not in the ticket's Technical notes (files listed are UI-only).
2. Should a Manager or Admin's own request on an empty seat be allowed from check-in, or should they assign directly via "Manage seat"? The spec reads as "the same plus Manage seat", so allow it, but confirm.
3. Does the panel also need a "Release seat" for the caller's own seat? Spec lists only request, cancel and Manage seat, so out of scope.
4. SEA-05 leaves the display of other people's devices for a User open (OQ-55). The check-in panel should mirror whatever the room detail does today (DEV-12); confirm there is no separate filter on the check-in path.

Files: `src/ui/checkin/CheckinPage.tsx`, `src/ui/seats/SeatActions.tsx`, `src/ui/seats/SeatDetailPanel.tsx`, `src/ui/seats/useSeatActions.ts`, `src/ui/seats/seat-actions.ts`, `src/ui/requests/requests-api.ts`, `src/ui/copy/checkin.ts`, `src/lib/seats/types.ts`.
