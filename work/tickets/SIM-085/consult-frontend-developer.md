# Consult — frontend-developer — SIM-085

> Orchestrator note: the finding "D94 does not exist in `work/decisions.md`" is wrong; D94 is at `work/decisions.md:101` on main.

Consult report, SIM-085 (frontend). Read-only; I ran no checks.

FINDINGS
- D94 does not exist in `work/decisions.md`. A grep found no "D94" there outside SIM-071 brief text (a hex colour) and the ticket itself. The ticket cites D94 as the amender of D92, so the plan must add the D94 row to `work/decisions.md` and the spec change log (around spec line 1160). Otherwise the spec and ticket references dangle.
- Composer (`src/ui/checkin/ChatComposer.tsx`):
  - It is a `<form>` with `flex-col`: textarea (`rows={2}`, `FIELD` class has `field-sizing-content max-h-[6lh]`), then the error `<p>`, then a row holding Send, the optional Check in button, the retry text and the counter.
  - Enter handling (`composerKeyAction`, IME `composing` ref, Safari timeout) is already correct. Keep it untouched.
  - For one row: set `rows={1}` and put the textarea and the Send button in one `flex items-end gap-2` row (`items-end` keeps Send at the bottom as the field grows).
  - The error, the "not checked in" note, the counter and the retry text stay in their own line(s) below, so the 429 and over-limit states behave as before. The disabled state keeps its Check in button.
  - The counter's `ml-auto` row must still render when `showCount`, or the counter is lost.
- Unsend visibility:
  - `MessageActions.tsx` is rendered inside the header `<p>`, after the time. Both `RoomChat.tsx` (line 62) and `MessageActions` are pure, with no "use client". `RoomChat` is pure and SSR-tested with `renderToStaticMarkup`, so CSS-only reveal fits and needs no state.
  - Add `group/msg` on the `<li>` (Tailwind v4 named group). On the idle Delete/Unsend button wrapper use `opacity-0 group-hover/msg:opacity-100 group-focus-within/msg:opacity-100 focus-visible:opacity-100`. Do not use `display:none` or `hidden`, so Tab still reaches it.
  - Touch: there is no `@media (hover: none)` or custom variant in the repo. Tailwind v4 `hover:` is already gated on `(hover: hover)`, so on touch the `group-hover` styles do not apply. Two options:
    - (a) Show it always on touch with `[@media(hover:none)]:opacity-100`. This breaks "tap reveals", but it is simple and accessible.
    - (b) Tap on the row toggles a `revealed` state and sets `data-revealed`. This needs a client component or state in `RoomChat` and is more work.
  - The ticket says "tap reveals", so I recommend (b), kept minimal: one `revealedId` state in a small client wrapper of the row. The tap target is the row `<li>`. Make the control `opacity-100` when `data-revealed`. Also add `[@media(hover:none)]:pointer-events-auto`. Because focus-within also fires on tap of a focusable child, a tap on the bubble itself will not focus anything, so state is needed. Confirm that choice with the planner.
  - An `opacity-0` control is still read by screen readers and still focusable. That is acceptable (it has an aria-label), but it needs the focus-visible/focus-within reveal.
  - Focus loss: `MessageActions` already uses `autoFocus` when `state.focusId === id`, restored after Cancel. When the confirm is open the controls must stay visible regardless of hover (the confirm branch renders no hidden wrapper), and after Cancel focus returns to the button, which then shows via focus-within. Good.
  - The confirm and error markup lives in the same component, so apply the hide wrapper only to the idle button branch.
  - Layout shift: opacity keeps the space reserved, so the header row does not jump. The Unsend button sits in the header `<p>`; `Button` has `min-h-control`, which makes the header tall at rest. Consider a compact text-button style or moving the control beside the bubble so a hidden control does not leave a tall empty line.
- Copy (`src/ui/copy/chat.ts`): change `delete` to "Unsend", `deleteLabel` to `Unsend message from ${name} at ${time}`, `deleteConfirm` to "Unsend this message?", `deleted` to "Message unsent". Update `superAdminReadOnly` ("read and delete messages") to "unsend". Keep the `delete*` key names, or rename them consistently. `deleteCancel` is unchanged. `tabWhosHere` is derived from `checkinCopy.whosHereTitle`, which is also used by the placeholder/other views. Check `checkin.ts` usage and give the tab its own string "Online" in `chat.ts` rather than renaming `whosHereTitle`. `presentSr` ("N people here") can stay, and it keeps the screen-reader label.
- Deleted bubble: in `RoomChat.tsx` the bubble div is `rounded-lg border`. Add `border-dashed` and keep `italic` when `message.deleted`. Name and time already render for deleted rows. Today the deleted row also still shows its delete control if `canDelete` is true. Verify `canDelete` in `src/lib/chat/delete.ts` excludes deleted messages. The existing test "a deleted row ... no Delete" (RoomChat.test.tsx:170) suggests it does.
- Online tab (`WhosHere.tsx`): the list is already a `<ul>` of full-width buttons. Convert each to a card (`border border-border bg-surface rounded-lg p-2`, hover `bg-canvas`), keeping the `<button>`, the `aria-label` from `presenceCopy.focusLabel`, `disabled={!row.focusable}` and the "not on map" suffix.
  - The present dot must not be the only signal. Add a visually hidden "Present" text (or `aria-label`), or the existing `presenceCopy` source text, and `aria-hidden` on the dot. Copy for it goes in `src/ui/copy/presence.ts` (D36).
  - `CheckinSidePanel.tsx` uses `chatCopy.tabWhosHere`, so the tab label change flows through there. Update the comment "Who's here" there. Consider whether `SidePanelTab` id `"whos"` is renamed. I recommend keeping it, since it is internal and a rename is churn.
- Tests that must change:
  - `RoomChat.test.tsx` lines 70-72, 142, 149, 166, 170-175 mostly use `chatCopy` keys, so they follow the copy change. Add cases: Unsend wrapper classes present on own/admin rows, absent on others' rows, and `border-dashed` on deleted rows.
  - `CheckinSidePanel.test.tsx` lines 26 and 63 have the literal "Who's here" in descriptions and probably in assertions. Update to "Online".
  - `CheckinView.test.tsx` lines 60 and 76 are descriptions only.
  - `ChatComposer.test.tsx`: not yet read. Add a one-row assertion (textarea and Send share a flex row, `rows=1`).
  - `WhosHere.test.tsx`: add the card and present-signal assertions.
- Spec edits: PRE-08 line 844-846 ("Message deleted"), 881-883 (tab names), 886-888 ("delete action"), 870; PRE-06 line 807-809; plus the line 732 mention of the "Who's here" tab, 894-895 and the line 908 phase text. Search the spec for "Who's here" when editing. Keep "Who's here" where it is a feature name only if D94 does not rename the feature.

RECOMMENDATIONS (by acceptance criterion)
1. One-row composer: restructure only the JSX layout in `ChatComposer.tsx`; leave the key logic untouched.
2. Unsend reveal: use the `group/msg` + opacity approach, with a small tap-to-reveal for touch. Keep the control rendered and focusable only when `canDelete`.
3. Admin on others' messages: show "Unsend". The "Delete vs Unsend" open question is best answered "Unsend everywhere", to keep one verb and avoid a second copy set. The aria-label already names the author, so it stays unambiguous. Ask Ming only if he wants "Delete" wording for the Admin.
4. "(You)" on the Online list: leave it out unless Ming confirms (the ticket says so). It is cheap to add later, and chat already uses "You" for own messages.
5. Add the D94 decision text, then amend the spec.

RISKS
- `autoFocus` combined with opacity: after Cancel the button is focused, so focus-within keeps it visible. Verify, with a test, that it does not flicker or lose the reveal when the pointer leaves.
- SSR tests cannot assert hover behaviour, so assert the class names, and cover the touch path with a client test if state is added.
- Tailwind v4 emits `hover:` only under `(hover: hover)`, so `group-hover` never fires on touch. Do not rely on it for touch.
- R1: all changes are in `src/ui`; copy must stay in `src/ui/copy`. No server, API or permission changes, so R2/R6/R7 are not touched.
- Tall header at rest if the Button keeps `min-h-control`; check at 390 px.

OPEN QUESTIONS
- Touch behaviour: tap-to-reveal state (per ticket), or always visible on `hover: none` (simpler)?
- Does Ming want "(You)" on the Online list? (Default: no.)
- Is "Unsend" also right for an Admin on someone else's message? (Default: yes.)
- Where does D94 live? It is missing from `work/decisions.md`. The planner should confirm the wording to record there.
