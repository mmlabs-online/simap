# Consult — ux-architect — SIM-085

**SIM-085 consult: chat panel UI refresh**

**Findings**

- **Composer.** `src/ui/checkin/ChatComposer.tsx` stacks the textarea (`rows={2}`, `field-sizing-content`, `max-h-[6lh]`) above a row holding Send, the check-in button, the retry text and the counter. Enter/Shift+Enter/IME handling already goes through `composerKeyAction`, with a `composing` ref and a Safari `setTimeout` guard. That logic can stay as is. Only the layout and `rows` change.
- **Unsend control.** `MessageActions.tsx` renders an always-visible text `Button` with `autoFocus` when `state.focusId === id`. `focusId` is set when a confirm is cancelled or fails, so focus returns to the button.
  - `RoomChat.tsx` puts `MessageActions` inside the meta `<p>` next to the name and time. It is gated by `actions?.canDelete(message)`, which `useChatPanel` builds from `canDelete({message, ownMemberId, tier})` in `lib/chat/delete`. Own, Admin, deleted and Manager handling already live there, so no permission change is needed.
  - The `<li>` has no `group` class. The confirm group is a `span role="group"` with Escape handling and an alert span for errors.
- **Deleted row.** It shows `chatCopy.deleted` in a `<p>` with `text-label italic`. The bubble border is the same solid `border-border` as the others.
- **Copy.** In `src/ui/copy/chat.ts`:
  - `delete` is "Delete".
  - `deleteLabel` is "Delete message from …".
  - `deleteConfirm` is "Delete this message?".
  - `deleted` is "Message deleted".
  - `tabWhosHere` points at `checkinCopy.whosHereTitle` ("Who's here"). That key is also used elsewhere (`checkin.ts:6`).
  - `superAdminReadOnly` says "read and delete messages as an admin".
- **Side panel.** `CheckinSidePanel.tsx` uses the tab id `"whos"` and `chatCopy.tabWhosHere`, and the count and `presentSr` label already exist. A rename is a copy change. The tab id can stay.
- **Who's here list.** `WhosHere.tsx` is a `ul` of full-width `button`s. Each one has `focusLabel(name, seat)` as its aria-label and is disabled when `!row.focusable`. It already shows head, name, seat · time · source, and "not on map". There is no present dot yet.
- **Spec and decisions.**
  - D94 appears only as one line in `work/decisions.md:101`, and I did not read its text. I did not find D94 in `docs/spec-v1.md`.
  - The spec text to amend is PRE-06 at lines 807-809, which says "Who's here" and the tab label, and PRE-08 side panel at lines 881-888. Line 881 names the tab "Who's here". Line 888 says "delete action". The spec also says "Who's here" at 732-733 (PRE-01 view description) and at 894-895 (polling cadence).

**Recommendations**

1. **Composer (AC1).**
   - Make the form a single flex row: `flex items-end gap-2` with a `flex-1` textarea and Send, `rows={1}`, and keep `max-h-[6lh]`.
   - Move the error, 429 retry text and counter below the row or into a second line. They must not wrap the row. At 390 px the Send button should stay `shrink-0`.
   - Keep the `disabledMode` note and the check-in button in a separate row. Their behaviour is unchanged.
   - Update `ChatComposer.test.tsx`: assert the field and Send share one row container, and that Enter, Shift+Enter and IME still work (the tests already cover `composerKeyAction`).
2. **Hover-reveal Unsend (AC2, AC3).**
   - Add `group` to the row `<li>`.
   - Wrap only the idle button in a container with `opacity-0 group-hover:opacity-100 group-focus-within:opacity-100` and `[@media(hover:none)]:opacity-100` for touch. Use `opacity` or `visibility`, not `display:none` or `hidden`, so Tab still reaches the button.
   - The issue with `hover: none` is that it would show the control permanently on touch. The ticket says tapping the message reveals it, which needs state. Choose one of two options:
     - (a) Simple: on `(hover: none)` always show it. This is cheap, but it does not match the ticket's "tap reveals" wording.
     - (b) Faithful: a small client state `revealedId` set by `onClick` on the `<li>`/bubble and cleared on outside tap or Escape. This is more code and needs a `"use client"` boundary. `RoomChat.tsx` has no hooks today, so put it in `MessageRow` as a client component or lift it into a child.
     - I recommend (b), or (a) if Ming accepts it. Flag this to the planner as a decision.
   - Keep the control in the DOM only when `canDelete` is true. Do not render it for others' messages, and keep the `canDelete` gate.
   - While the confirm, busy or failed state is showing, force the whole action area visible. Do not hide it based on hover. Also keep it visible when `state.focusId === id`, so the restored focus is not on an invisible control. That covers "focus does not get lost".
   - If hover leaves while the control has focus, `group-focus-within` keeps it visible. Good.
3. **Placeholder bubble (AC4).** In `MessageRow`, use `border-dashed` on the bubble when `message.deleted`, and keep italic. Keep the author and time in the meta line. The own bubble `bg-tile` and the border-strong class need `border-dashed` added, not replaced.
4. **Copy (AC6).**
   - Chat copy:
     - `delete` → "Unsend".
     - `deleteLabel` → "Unsend message from …".
     - `deleteConfirm` → "Unsend this message?".
     - `deleted` → "Message unsent".
   - Tab: add `chatCopy.tabOnline = "Online"`, or change `checkinCopy.whosHereTitle`, whichever is used by other places.
   - Keep the object keys where tests reference them, or update `RoomChat.test.tsx` (it matches the literal `>Delete</button>` at lines 137-176).
   - Update `superAdminReadOnly` ("read and unsend messages as an admin") for consistency.
   - Rename internal identifiers only if cheap. Not required.
5. **Online cards (AC5).**
   - Restyle each `li > button` as a bordered card (`rounded-lg border border-border bg-surface p-2`, hover bg).
   - Add a present dot, `aria-hidden`, plus a visible or sr-only "Present"/"Online" word, because colour must not be the only signal. A text label such as "Online" under the name, or the existing source text, would not do this on its own.
   - Keep `focusLabel` and the `disabled` handling for off-map seats.
   - Rename the `presenceCopy` heading if one exists, and keep `presentSr`.
6. **Spec (AC6).** Amend PRE-06 (807-809), PRE-08 side panel (881-888), PRE-01 (732-733) and 894-895 for "Online", one-row composer, hover Unsend and "Message unsent". Add D94 to the spec change log, next to the D93 row at line 1160, if the log does not already have it.

**Risks**

- Touch reveal: a purely CSS approach cannot do tap-to-reveal. Without state, a tap shows nothing on phones.
- A test that matches rendered markup (these are `renderToString` style tests) cannot check hover. Assert the classes and that the control is present in the DOM, and cover hover and tap manually.
- Focus: the existing `autoFocus` after cancel sends focus to a control that may have `opacity-0`. Force it visible when `focusId === id`, or `group-focus-within` handles it only after the focus lands. Check this.
- Existing tests hard-code "Delete", "Message deleted" and "Who's here" (`RoomChat.test.tsx`, `CheckinSidePanel.test.tsx`, `CheckinView.test.tsx`). Expect a sweep of test strings, including `whosHerePlaceholder`.
- Composer width at 390 px: a 1-row field plus Send plus the counter can overflow if the counter stays inline.
- The confirm group (`flex-wrap`) sits inside the meta `<p>`. With Unsend hidden at rest this reflow is fine, but a long confirm group in the narrow meta line may wrap oddly. Consider moving the actions out of the `<p>` into a sibling `div`. A `div` inside a `p` is already invalid for the confirm, so use a `div` anyway.
- R1 and R4: all changes stay in `src/ui/**` and `docs/`, with no server or API change, so there are no layer problems.

**Open questions**

1. Touch: is "always visible on `hover: none`" enough, or is real tap-to-reveal required, as the Goal says?
2. Admin on someone else's message: "Unsend" or "Delete"? Recommend "Unsend" everywhere for one consistent label. D92 says Admin deletes, so the confirm copy could mention whose message, but the ticket doesn't ask.
3. "(You)" after the viewer's own name on the Online list: the ticket says to include it only if Ming confirms. Default to leaving it out. Chat already uses `chatCopy.you` for own rows.
4. D94 is only a single line in `work/decisions.md:101` and I did not read its text. Does it already fix the "Online" wording and the Unsend rule? If not, the planner should confirm that line before editing the spec.

Files: /home/user/simap/src/ui/checkin/ChatComposer.tsx, /home/user/simap/src/ui/checkin/RoomChat.tsx, /home/user/simap/src/ui/checkin/MessageActions.tsx, /home/user/simap/src/ui/checkin/WhosHere.tsx, /home/user/simap/src/ui/checkin/CheckinSidePanel.tsx, /home/user/simap/src/ui/copy/chat.ts, /home/user/simap/src/ui/copy/checkin.ts, /home/user/simap/docs/spec-v1.md.
