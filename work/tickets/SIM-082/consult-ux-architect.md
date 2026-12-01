# SIM-082 consult — ux-architect

## Consult: SIM-082 chat panel UX (read-only)

### Findings (what exists)
- Layout: `src/ui/checkin/CheckinView.tsx` is a grid. The switcher is in row 1 and the map is in column 2 spanning all rows. The "Who's here" `<section>` is in row 2 of column 1, inside a `Card` with an `<h2>` ("Who's here"). It is `lg:overflow-auto`, with a 300 px column (`--spacing(75)`). The Check in button slot is row 3 of column 1 from lg, and a fixed floating button below lg (`bottom-[calc(--spacing(20)+safe-area)]`, right-4, z-20). Below lg the order is switcher, map, panel. That already matches "below the map at 390 px".
- `CheckinPage.tsx` passes `whosHere` as a slot (`WhosHere` is pure, with props status/rows/stale/atlas/onFocus/onRetry). It owns `roomId`, `shownCode`, `atlas`, `members` (the present count) and `flow.button` / `flow` (the check-in flow, which has `shownCode`).
- `src/ui/TabBar.tsx` already gives WAI-ARIA tabs: automatic activation, roving tabIndex, arrow keys through `nextTabIndex`, and `tabIdOf` / `panelIdOf`. Each tab has `count?: number`, rendered as `<span class="font-mono text-caption">`. That count is visually inline only. It is not hidden from, or labelled for, AT, so it reads as "Chat 3" or "Who's here 4". Variants: "underline" or "pill".
- API copy already has `not_checked_in_here` ("Check in to this room to post a message."), `too_many_messages` and `invalid_message` in `src/ui/copy/api.ts`, through `apiErrorMessage`. There is no `src/ui/copy/chat.ts` yet.
- DTOs are in `src/lib/chat/types.ts`: `author.pixelLook` is nullable, `body` is null when deleted, and the list returns `canPost`, `unread`, `lastReadId`, `deletedIds`, `deletedCursor`, `hasMore`. Routes exist under `src/app/api/rooms/[id]/chat/**`.
- Reusable pieces:
  - `PixelHead` (decorative, `aria-hidden`, 32 px, needs `atlas` + `PixelLook`, so a null look needs a fallback).
  - `Button` (variants filled/pixel/tonal/outlined/text/danger; sizes sm/md/lg; 44 px min height).
  - `IconButton` (needs an `IconName`; `src/lib/icons.ts` has "close" but no trash/delete icon, so add one there or use a text button).
  - `Pill` / `Chip`, `Card`, and `workDateUtc7` in `src/lib/presence/work-date.ts`.
  - The `Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh" })` pattern in `src/lib/presence/whos-here.ts` (a `TIME` const, not exported).
  - Native `<dialog>` + `showModal()` in `CheckinPopup.tsx` (and `SeatDetailPanel`, `EntityFormDialog`) for confirmations.
  - Tokens: text-label, text-caption, text-subtitle, text-text-primary / text-secondary, text-danger, bg-canvas, bg-surface, bg-tile, border-border, divider, min-h-control, `state-layer`, `--duration-ui`, bg-pixel-primary (selected pill tab), `shadow-pixel`.

### Recommendations

**1. Panel and tabs (PRE-01 / PRE-08 panel criteria)**
- Replace the `<section>`+`<h2>` card content with one `Card` that holds a `TabBar` (`variant="underline"`, or `"pill"` to match the pixel surface; pick one and keep it) plus two `role="tabpanel"` regions.
  - Ids: `tabIdOf` = `${id}-tab-chat|whos`, `panelIdOf` = `${id}-panel-...`, built with `useId`.
  - Panel attributes: `aria-labelledby` = tab id, `tabIndex={0}` on the panel (so the scrolling region is reachable), `hidden` on the inactive one.
- Keep the "Who's here" heading text only as the tab label. The `h1` stays `sr-only`. Give the tablist `aria-label` such as "Room side panel".
- Keep both panels mounted. Hide the inactive one with `hidden`, so scroll position and composer draft survive a tab switch. Polling cadence follows the active tab, not mounting.
- Desktop (lg): panel column keeps `lg:row-start-2 lg:min-h-0`. Make the Card `flex flex-col lg:h-full lg:min-h-0`. The chat panel is a flex column: the message list is `flex-1 overflow-y-auto min-h-0` and the composer is pinned at the bottom (not scrolling). The row-2 `overflow-auto` should move from the section to the message list and the Who's here panel, so the composer never scrolls away.
- 390 px: the page scrolls. Give the chat panel a bounded height, such as the message list `max-h-[60dvh]` (or `h-96`), so it is not an unbounded list that pushes the composer off screen. The composer sits at the bottom of the card, above the floating Check in button. The button is fixed at bottom-20 and right-4 and overlaps the lower right of the panel. Add `pb-` clearance (about spacing-20 plus the 44 px button) at the bottom of the panel below lg, or the Send control and the in-panel Check in button will be covered. Alternative: when the composer is disabled it shows its own Check in button, and the floating one then duplicates it. Keep both (the spec requires the in-panel one), but both must call the same `flow.button` action and the same refusals (PRE-03 popup/seat choice).
- Do not autofocus the composer on load (it would pop the keyboard at 390 px and steal focus from the map).

**2. Tab labels and counts**
- Extend `TabBarItem` (kit file, `src/ui/TabBar.tsx` is not kit-managed, so it is editable) with an optional `countLabel?: string` (a spoken form), or render the count as `<span aria-hidden>` plus a visually hidden suffix. Recommended reading: "Chat, 3 unread messages" and "Who's here, 4 people present". Avoid the bare "Chat 3". Hide the badge at 0 for Chat (spec), always show it for Who's here (including 0).
- Do not set `aria-label` on the tab (it would override the visible text; WCAG 2.5.3 label-in-name). Use a visually hidden span, `<span class="sr-only"> unread messages</span>`, inside the tab, with the visible digit left in. Status must not rely on colour alone: the unread count is a number in a pill, not a dot.
- Live announcements: add a single polite `role="status"` region (visually hidden) in the chat panel, announcing new messages from others only when the Chat tab is visible and the list is at the bottom, and keep it terse ("New message from Name"). Do not put `aria-live` on the whole message list (a 3–5 s poll would re-announce). Do not announce on the tab-count change. Cap the number of announcements.
- Cap display at "99+", with the spoken form giving "more than 99".

**3. Message list**
- Semantic: `<ol aria-label="Messages">` inside the tabpanel; each message `<li>`; day separators as `<li role="presentation"` with a `<h3>`-less visual text (or `<li>` with `<time>`), sticky `top-0` optional. Text, for example "Today", "Yesterday" or "Tue 1 Dec" in UTC+7, keyed by `workDateUtc7(new Date(createdAt))`. Compute "today" and "yesterday" relative to `workDateUtc7(now)`, not browser local time (D35/D79). Put the grouping helper in `src/lib/chat/` (pure, unit tested).
- Row: others on the left: `PixelHead` (32 px) | column of "name · HH:mm" (caption, `<time dateTime>`) and the body. Own: right-aligned (`flex-row-reverse`, `items-end`), with a tonal surface bubble (`bg-canvas` or `bg-tile`, a border so it is not distinguished by colour alone). Own messages also show the name "You" (a copy string) so the alignment is not the only cue.
- Time: format "HH:mm" with the shared UTC+7 formatter. Export a shared formatter (move `TIME` from `whos-here.ts` into `src/lib/` or reuse), so the tab and the list agree. Put the full date in `title` / `dateTime` only.
- Body: `whitespace-pre-wrap break-words`, rendered as text (never `dangerouslySetInnerHTML`; no link rendering, per PRE-08). `min-w-0` on the flex children so long unbroken text wraps.
- Deleted: italic, `text-text-secondary`, "Message deleted", keeping name and time (the row and its position stay). Do not show a delete action on it.
- Deactivated author: the DTO keeps `displayName`; nothing special to render, but handle `pixelLook` null by showing an empty `bg-tile` circle (initial letter optional).
- Load older: when scrolled to near the top, request `before`. Use a visible "Load older messages" button as the keyboard- and AT-friendly path (IntersectionObserver / scroll auto-load may supplement it, but the button must exist). Preserve the scroll anchor (scrollHeight delta) after prepending. When `hasMore` is false at the top show "That's all messages from the last 7 days" (7-day retention, spec).
- Autoscroll: stick to the bottom only if the user was already within ~48 px of the bottom; otherwise show a "New messages" button (focusable) rather than jumping. On initial load and on own send, go to the bottom.
- Respect `prefers-reduced-motion` for any smooth scroll (use `behavior: "auto"` then).

**4. Composer and disabled state**
- A `<form>` with a `<label class="sr-only">Message</label>` and a `<textarea rows={1}>` that auto-grows to about 4 rows, plus a "Send" `Button` (variant pixel or filled, size sm). Enter sends, Shift+Enter inserts a newline; guard IME (`e.nativeEvent.isComposing` must not send) and an empty/whitespace body (no request). Put the key handling in a pure helper (testable, per the test plan).
- Character limit 500 code points (not UTF-16 length: use `[...s.normalize("NFC")].length`; spec counts code points after NFC and trim). Show a counter only near the limit (e.g. from 450, "480/500"), as text, not colour only. Keep `maxLength` off (the UTF-16 count would mis-limit emoji); instead block send over the limit and show the inline copy. Share a validator with `src/lib/validate/` (check whether the server validator can be imported by the UI; R1 says UI imports only lib, and validators live in `src/lib/validate/`, so it is allowed).
- Sending: keep the draft until success; disable Send and set `aria-busy` while in flight; on success clear and refocus the textarea; on failure keep the draft and show the error under the composer in a `role="alert"` paragraph (`text-label font-semibold text-danger`, the same pattern as `WhosHere`/`CheckinButton`).
- Disabled (not checked in, i.e. `canPost` false or no active check-in here): render the textarea `disabled` with `aria-describedby` pointing to a visible hint "Check in to this room to chat", and a "Check in" `Button` (variant pixel, as in `CheckinButton`) in the composer area. The hint must be visible text (not only a placeholder). The Send button is disabled/omitted. A super-admin with no member row cannot post and has no check-in: the Check in button must not appear for them (hide it when `flow.button.action.kind === "hidden"`; show the hint only). Confirm with the flow whether the hidden state is also used when the member has no seat in this room (`no_seat_in_room`); for that case a disabled composer with the hint only is right, since checking in is impossible.
- `canPost` also changes after the member checks in or out elsewhere: derive it from the poll plus `myPresence` for an instant switch, so the composer enables on check-in without waiting up to 5 s.
- When the check-in is done through the in-panel button, keep focus on the (now enabled) textarea or on the button's replacement. Do not let focus fall to `body` when the disabled-state button unmounts. Move focus to the textarea after a successful check-in started from that button.

**5. Delete affordance and confirmation**
- Show a text/icon button "Delete" on rows where `author.memberId` is the member's own id or the session tier is Admin (the Manager does not get it). Hide on deleted rows. Visible on focus and hover, but always reachable by keyboard and available on touch: do not make it hover-only. Recommend a small "Delete" `Button` variant="text" size="sm" at the end of the meta line (accessible name "Delete message from Name at 14:05"), or a kebab if space is tight at 300 px. If an icon is used, add a "delete" glyph to `src/lib/icons.ts` (not present now).
- Confirmation: deletion is irreversible and visible to everyone, so confirm. Prefer an inline two-step ("Delete message?" with "Delete" `danger` and "Cancel" `tonal` replacing the row's action, focus moved to Cancel) over a modal, since a modal over a polling list is heavy. A native `<dialog>` is also acceptable (pattern in `CheckinPopup`); if used, return focus to the originating delete button, or to the next row if the message changes. Pick one and document in the plan.
- After a successful delete, replace the message locally with the deleted form (from the response `message`) at once, and still reconcile with `deletedIds` on polls. Idempotent (200 repeat). Errors: `not_allowed` (422), `not_found`: show the error inline in the row `role="alert"` and leave the message as it is. Keep focus in the list (on the row's heading or the "Message deleted" text via `tabIndex={-1}`), not on the removed button.
- Admin deleting others' messages: the same flow, with the copy naming the author ("Delete this message from Name?").

**6. Empty, loading and error states**
- Loading first page: `role="status" aria-busy` "Loading messages" (like `presenceCopy.loading`).
- Empty (no messages in 7 days): "No messages yet. Say hello to the people in this room." For a non-poster: "No messages yet." only (the composer hint already explains why they can't write).
- Initial load error: `role="alert"` + "Try again" tonal button (as in `WhosHere`). Poll error while data is shown: keep the list, show a quiet `role="status"` "Could not refresh. Messages may be out of date." (the same pattern as `presenceCopy.stale`), clear it on the next success. Do not stack alerts per failed poll.
- Rate limit 429 `too_many_messages`: show the inline message, keep the draft, and re-enable Send after about 2–3 s (do not auto-resend). 422 `invalid_message` and `not_checked_in_here` come from `apiErrorMessage`. A 422 `not_checked_in_here` should also refresh the room state so the composer flips to disabled.
- R7: apiFetch resends once on 401/403; the UI must not resend POST on other codes itself, or it will duplicate messages. Use a client-side in-flight guard so a double Enter cannot post twice. Optionally add a client generated nonce only if the API supports it (it does not appear to: do not assume).

**7. Keyboard and focus order**
- Tab order: room switcher, then map region (existing), then the panel tablist (one stop; arrows move between tabs), then the active tabpanel (the message list as a scrollable `tabIndex=0` region with `role="log"` is not recommended, see live region note above; use `role="region"` with `aria-label`), then per-row Delete buttons, then composer textarea, then Send / Check in. On mobile the DOM order is the same as the visual order (map first), which the grid already gives. On lg, panel is row 2 of column 1, the DOM order from `CheckinView` is switcher, map, panel, button: that means the keyboard reaches the map before the panel, which matches the visual left-to-right only in part; leave as is but note it (the existing Who's here has the same order).
- Escape in a confirm dialog closes it and returns focus. Escape in the composer does nothing special.
- The tab switch itself must not move focus out of the tablist (automatic activation, `TabBar` does this).
- Enter in the tab bar must not submit anything. Ctrl/Cmd+Enter is not needed (not in spec).
- Focus rings: reuse `state-layer` and the existing focus styles; do not add custom outlines. Min target 44 px (`min-h-control`) for Send, Check in, Load older, Delete.

**8. Cadence and visibility (UX side)**
- The hook `useRoomChat(roomId, tab, canMarkRead)`: poll 3–5 s (suggest 4 s) when the Chat tab is active and the document is visible; 30–60 s (suggest 45 s) on the Who's here tab; stop on `document.hidden` and do one immediate refresh on `visibilitychange` to visible. Reset the cursor (`after`, `deletedCursor`, unread) on room switch, and drop responses for a stale `roomId` (the same guard `CheckinPage` uses for `members`).
- Mark read only when: the Chat tab is active, the page visible, the list is scrolled to (or near) the bottom, and the newest id is greater than `lastReadId`. Throttle to one call per ~5 s with a trailing call. The unread badge drops to 0 locally at once (optimistic), and then it reconciles with the server `unread`. Pure helper for cadence and throttle, unit tested.

**9. Proposed English copy for `src/ui/copy/chat.ts`** (D36; names are data, strings below are static)
```ts
export const chatCopy = {
  panelLabel: "Room side panel",
  tabChat: "Chat",
  tabWhosHere: "Who's here",
  unreadSr: (n: number) => (n === 1 ? "1 unread message" : `${n} unread messages`),
  presentSr: (n: number) => (n === 1 ? "1 person present" : `${n} people present`),
  messagesLabel: "Messages",
  loading: "Loading messages",
  empty: "No messages yet. Say hello to the people in this room.",
  emptyReadOnly: "No messages yet.",
  error: "Messages could not be loaded.",
  retry: "Try again",
  stale: "Could not refresh. Messages may be out of date.",
  loadOlder: "Load older messages",
  loadingOlder: "Loading older messages",
  endOfHistory: "That is all from the last 7 days.",
  newMessages: "New messages",
  you: "You",
  deleted: "Message deleted",
  unnamed: "Unnamed",
  today: "Today",
  yesterday: "Yesterday",
  composerLabel: "Message",
  composerPlaceholder: "Write a message",
  send: "Send",
  sending: "Sending",
  counter: (n: number) => `${n} / 500`,
  tooLong: "A message can be up to 500 characters.",
  checkinToChat: "Check in to this room to chat",
  checkIn: "Check in",
  announceNew: (name: string) => `New message from ${name}`,
  delete: "Delete",
  deleteLabel: (name: string, time: string) => `Delete message from ${name} at ${time}`,
  deleteConfirmOwn: "Delete this message?",
  deleteConfirmOther: (name: string) => `Delete this message from ${name}?`,
  deleteConfirm: "Delete",
  deleteCancel: "Cancel",
  deleting: "Deleting",
  /** 422 invalid_message, 422 not_checked_in_here, 429 too_many_messages and the rest come from apiErrorMessage. */
} as const;
```
- Day separators: the label is built in `src/lib/` (pure), fed from `chatCopy.today` / `yesterday` and `Intl` "EEE d MMM" in UTC+7.
- Error copy for 422/429: reuse `apiErrorMessage` (already has the three chat codes). Acceptance asks for "copy from `src/ui/copy/`" and that is satisfied by `api.ts`; a new duplicate in `chat.ts` would drift. Note `not_checked_in_here` reads "Check in to this room to post a message." in `api.ts`, and the disabled hint is "Check in to this room to chat" (spec wording): two different strings, intentional.
- `src/ui/copy/copy.test.ts` exists: check it for rules on copy files (for example banned characters such as em dashes) before adding `chat.ts`.

### Risks
- Fixed floating Check in button (below lg) overlaps the composer/Send at 390 px, and duplicates the in-panel Check in. Needs bottom padding and an agreed dedupe.
- `TabBar` count has no AT label: a bare digit reads confusingly ("Chat 3"). Changing the shared component touches its other users (`src/ui/auth/tabs.test.ts`, other pages); keep the change additive.
- Nested scrolling (page on mobile plus message list plus the `lg:overflow-auto`) causes scroll traps; set the height boundaries as described above.
- Live-region noise from 3–5 s polling and a 99+ chat can flood screen readers; announce only new messages from others, and rate limit.
- A duplicated POST (double Enter, `apiFetch` re-send on 401/403) posts twice; use an in-flight guard (R7 note).
- Hover-only delete or a small icon fails on touch and for keyboard users.
- Keeping both panels mounted keeps timers running for the hidden tab: the cadence logic must key off the active tab, not mount state.
- `PixelHead` needs a loaded `atlas` and non-null `PixelLook`; first paint of messages can show blank circles. Use the neutral circle as the fallback (no layout shift, since the size is fixed).
- Moving `TIME` out of `whos-here.ts` risks breaking its tests; export, do not rewrite.
- A message ID is a decimal bigint string: compare as BigInt (or by length then lexicographically), not `Number`, for the `after` cursor and the read marking (never move backwards).

### Open questions
1. Tab style: `underline` (default) or `pill` (pixel green, fits the pixel surface, D52)? Suggest pill for the pixel end-user surface, but the check-in view has no precedent yet.
2. Delete confirmation: inline two-step (recommended) or native `<dialog>`?
3. Is the unread count shown on the Chat tab also cleared when the user is on the Who's here tab but scrolls nothing (no: only with the Chat tab visible, per spec)? Confirm that "visible" means tab selected and document visible, and whether "scrolled to the bottom" is also required before marking read (recommended yes).
4. In-panel Check in button and the floating button: keep both, or hide the floating one while the Chat tab shows the disabled composer? Spec says the in-panel button is required.
5. For a member with no seat in the shown room (cannot check in, `no_seat_in_room`): show the disabled hint without the Check in button (suggested)?
6. Should the day separator use relative labels "Today/Yesterday", or always the date? Suggested: relative labels for the last two days.
7. Add a "delete" icon to `src/lib/icons.ts`, or use a text "Delete" button (suggested, no icon work)?

### Files referenced
- /home/user/simap/src/ui/checkin/CheckinView.tsx
- /home/user/simap/src/ui/checkin/CheckinPage.tsx
- /home/user/simap/src/ui/checkin/WhosHere.tsx
- /home/user/simap/src/ui/checkin/CheckinButton.tsx
- /home/user/simap/src/ui/checkin/PixelHead.tsx
- /home/user/simap/src/ui/checkin/CheckinPopup.tsx
- /home/user/simap/src/ui/TabBar.tsx
- /home/user/simap/src/ui/Button.tsx
- /home/user/simap/src/ui/Chip.tsx
- /home/user/simap/src/ui/copy/api.ts
- /home/user/simap/src/ui/copy/presence.ts
- /home/user/simap/src/ui/copy/checkin.ts
- /home/user/simap/src/lib/chat/types.ts
- /home/user/simap/src/lib/presence/whos-here.ts
- /home/user/simap/src/lib/presence/work-date.ts
- /home/user/simap/src/lib/icons.ts
- /home/user/simap/docs/spec-v1.md (PRE-01 line 724, PRE-06 line 800, PRE-08 line 828)
