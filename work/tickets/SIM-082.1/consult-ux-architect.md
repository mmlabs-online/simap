# SIM-082.1 consult — ux-architect

**UX consult, SIM-082.1 (slice B)**

**Findings**
- The side panel is a card in the left column (300 px at lg, full width below lg). Below lg the section has `pb-32` plus the safe-area inset, so content clears the floating Check in button. The button slot sits at `fixed right-4 bottom-20`. From lg it is static in row 3, under the panel.
- `RoomChat` is pure and returns only the list. It has no composer, so slice B needs a composer block below the list's `newBelow` button and the sr-only status.
- `apiErrorMessage` already has `not_checked_in_here` ("Check in to this room to post a message."), `too_many_messages` and `rate_limited`. Reuse these for 409/429 and do not duplicate them in chat.ts. I did not find a 422 body-validation code (empty, too long) in `src/ui/copy/api.ts`. Confirm the server code names before writing copy for it.
- The in-panel Check in button must not duplicate the floating one in function or label. The floating button already exists in the same viewport below lg, so there are two "Check in" buttons on screen.

**Recommendations**
1. **Composer layout**
   - Put it in a bordered footer inside the Card: `flex flex-col gap-2 border-t border-border pt-2`.
   - Use a `<form>` with a visible-or-sr-only `<label>` ("Message") and a textarea that is 2 rows tall and auto-grows to at most about 6 rows. Use `min-w-0 w-full resize-none text-base`. The 16 px font stops iOS zoom on focus.
   - Put the counter and Send in one row below the textarea: `flex items-center justify-between gap-2`.
   - The counter is `text-caption text-text-secondary` and shows "n / MAX". Switch to `text-danger` when over the limit and set `aria-live` only at thresholds, not on every keystroke. Use a `<span id>` and `aria-describedby` on the textarea, and add an sr-only warning that fires once at 90% and once at over-limit.
   - Send is a `sm` primary button with `min-h-control`. It stays visible so touch users, and anyone using an IME with no Enter-to-send, can send.
   - At 300 px this stacks cleanly because nothing sits beside the textarea. At 390 px the only conflict is the floating Check in button.
2. **390 px and the floating button.** The button floats over the bottom-right, about 80 px up. The section's `pb-32` was sized for the list. It must still keep the composer's Send button clear of the floating button.
   - Make the composer `sticky bottom-0` inside the panel only if the sticky spot is above the floating button. Otherwise keep it in normal flow.
   - Recommended: keep it in flow, because `pb-32` already guarantees clearance. Place Send on the left or full width, never right-aligned, since the floating button occupies the right edge.
   - When the viewer is not checked in, hide the floating button's overlap problem by relying on the in-panel button (see 3).
3. **Disabled state**
   - Keep the textarea and Send rendered but `disabled`. Use `aria-disabled` plus a visible reason, not the placeholder alone, because the placeholder is not announced reliably.
   - Show the reason as `text-label text-text-secondary` above the controls: "Check in to this room to chat".
   - The in-panel Check in button is `tonal` `sm`, labelled "Check in", and it calls the same check-in handler as the floating one. Render it only when the flow offers a `checkin` or `openPopup` action. Never render it for `checkout`, `retry` or a hidden button.
   - Below lg, two Check in buttons would be on screen. Prefer rendering the in-panel one only from lg, or accept the duplicate because both do the same thing. I recommend rendering it at all widths. The floating one is a map affordance and the in-panel one explains the disabled composer. Reuse the existing `presence-api`/`useCheckinFlow` handler so no second code path exists.
   - Once checked in, the composer enables. Move focus to the textarea only if the in-panel button was the trigger, and only when the button was clicked, not on the floating one.
4. **Super-admin read-only note.** Show it instead of the Check in button, because a super-admin cannot check in. Use "You are viewing as an admin. Super-admins cannot post." Keep the textarea out of the DOM, not just disabled, so there is no dead control.
5. **Delete affordance on the message row**
   - Add a small ghost text button "Delete" in the meta line (`<p>` with name and time), right of the time. Use `text-caption`, `min-h-control` hit area via padding, and `aria-label` "Delete message from {name} at {time}" built from `chatCopy.deleteLabel`.
   - Show it always, not hover-only, so touch works. Hide it for `deleted` rows. Show it only for the author or an Admin (D86 included). A Manager sees no delete on others' messages.
   - For own rows (`flex-row-reverse`, `items-end`) the meta line is right-aligned. Keep the Delete button after the time in DOM order for a consistent tab order.
6. **Inline two-step confirm**
   - Click "Delete" swaps that button in place for a group: "Delete this message?" plus "Delete" (danger) and "Cancel" (ghost). Put the group in the meta line and let it wrap (`flex-wrap`) because 300 px is tight.
   - Move focus to Cancel (the safe default) when the confirm opens. On Cancel, return focus to the row's Delete button. On confirm, move focus to the message row container (`tabIndex={-1}`) because the Delete button is gone after deletion.
   - Escape cancels. Only one row can be in confirm at once, so keep the id of the row in confirm in the parent.
   - While the request runs, disable both buttons and set `aria-busy`. On failure show `role="alert"` text inside the row ("Could not delete. Try again.") and keep the confirm open.
   - Polling must not close or re-key the confirming row, so key rows by `m.id` as now and hold the confirm state above the list.
7. **Errors and rate limit**
   - Show send errors in a `role="alert"` paragraph between the textarea and the Send row, with `text-label font-semibold text-danger`, using `apiErrorMessage(code)` for the code and falling back to a generic string.
   - Keep the draft on any failure. Do not clear the alert on the next keystroke. Clear it on the next send attempt or on a successful send.
   - For 429, disable Send for the `Retry-After` seconds and show a polite countdown. Render it as text like "Try again in 12 s" in a `role="status"` region, updating every second visually but announcing only at start and end (use `aria-hidden` on the ticking number plus a static sr-only sentence). Cap the lock at about 60 s. Fall back to 5 s when the header is missing or unparsable.
   - On 409 `not_checked_in_here` (the viewer checked out in another tab), switch the composer to the disabled state and keep the draft.
8. **Focus order** (tab order, top to bottom): panel tabs, messages region (`tabIndex=0`), then within it each row's Delete, then "New messages" if shown, then the composer: the textarea, then Send, then the in-panel Check in. When disabled, the textarea and Send are skipped. The in-panel Check in is then the first stop after the list. The floating button comes last in the DOM, since the slot is rendered after the section.
9. **Sending behaviour (UX side)**: after a successful send, clear the textarea, keep focus in it, and scroll the list to the bottom using the existing `scroll.jumpToNew`. Do not announce the user's own message through `announce`.

**Copy strings to add to `src/ui/copy/chat.ts`**
```
composerLabel: "Message",
composerPlaceholder: "Write a message",
send: "Send",
sending: "Sending",
counter: (n: number, max: number) => `${n} / ${max}`,
counterSr: (n: number, max: number) => `${max - n} characters left`,
overLimitSr: (max: number) => `Message is over ${max} characters`,
sendFailed: "Message could not be sent. Your draft is kept.",
retryIn: (s: number) => `Try again in ${s} s`,
retryInSr: "You are sending too fast. Sending is paused for a moment.",
retryReadySr: "You can send again.",
notCheckedIn: "Check in to this room to chat",
checkIn: "Check in",
superAdminReadOnly: "You are viewing as an admin. Super-admins cannot post.",
delete: "Delete",
deleteLabel: (name: string, time: string) => `Delete message from ${name} at ${time}`,
deleteConfirm: "Delete this message?",
deleteConfirmAction: "Delete",
deleteCancel: "Cancel",
deleting: "Deleting",
deleteFailed: "Message could not be deleted. Try again.",
```
`chatCopy.deleted` ("Message deleted") already exists and is what AC3 requires. Check the exact length limit from the server constant before wiring `counter`.

**Risks**
- Two Check in buttons on screen below lg can read as clutter or a bug. The floating one also covers the right edge of the composer if `pb-32` is reduced later.
- iOS soft keyboard: the fixed floating button can overlap the textarea when the keyboard opens. Consider hiding the floating button while the textarea has focus below lg. This needs a check on a real device.
- Polling re-renders can steal focus or collapse an open delete confirm if row state lives inside `MessageRow` and keys change. Hold confirm state in the parent.
- A per-second countdown re-render of the whole panel is wasteful. Isolate it in the composer component.
- An IME composition (`isComposing`, `keyCode 229`) must block Enter. Mobile "Enter" on virtual keyboards inserts a newline by default. Keep Send visible so mobile users are not stuck.
- Optimistic deletes and 403/409 mismatches (the author was demoted, or the message was already deleted) need the message list refetch to resolve the row's state.

**Open questions**
1. What is the exact server body length limit and the 422 error code names (empty body, too long)? Is the limit counted in code points, as the ticket's counter implies?
2. Does `Retry-After` arrive as seconds only, or can it be an HTTP date?
3. Should the in-panel Check in button show on every width, or only from lg where the floating one is not floating? My recommendation is every width.
4. Can a super-admin ever delete, as D86 Admin? The ticket says yes, so the delete button shows for them even though the composer is read-only. Confirm that the "own" test still returns false for them.
5. Does the check-in flow expose a "check in to this room" action for the viewed room when the viewer is checked in elsewhere (`already_checked_in`)? If not, what should the in-panel button do or say in that case?
