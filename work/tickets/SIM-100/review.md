## Attempt 1 — 2026-12-02
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1225 files, no violations"
- `pnpm test`: exit 0, "Test Files 476 passed | 1 skipped (477); Tests 4705 passed | 7 skipped (4712)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI-only; no DB change in this diff)

### Acceptance criteria
- [ ] 1. Emoji button labelled for screen readers; picker opens/closes by mouse, keyboard, touch. The label and attributes are covered by `ChatComposer.test.tsx` › "emoji button has aria-label, aria-haspopup, aria-expanded=false" and `EmojiPicker.test.tsx` › "renders search label, group buttons…". FAILED for keyboard use: see Issue 2.
- [ ] 2. Choosing an emoji inserts it at the cursor and keeps focus; 500 code-point limit still applies. Insert and caret logic are covered by `emoji-insert.test.ts` (4 tests). The limit still applies because `composerCheck(draft)` is unchanged (ChatComposer.tsx:178-180). FAILED: keyboard users cannot choose an emoji (Issue 2), and Enter in the picker's search field sends the message (Issue 1).
- [x] 3. 390 px and both themes. Static evidence only: the panel uses `absolute inset-x-0` with `grid-cols-8` and token classes only (`bg-surface`, `border-border`, `text-text-primary`, `bg-tile`, `border-pixel-primary`, `shadow-card`; all defined in globals.css). There are no hard-coded colours. The rendered result needs Ming's check (see below).
- [x] 4. UI copy is in `src/ui/copy/chat.ts:34-49`. Emoji names and keywords are data in `src/lib/chat/emoji-data.ts` (D103). The only literal in the UI is the `aria-hidden` 🙂 glyph.
- [x] 5. Coexists with the @mention combobox, statically verified (no DOM here):
  - `onKeyDown` (ChatComposer.tsx:186-212), `mentionKeyAction`, `composerKeyAction`, `refresh` and `onBlur` are unchanged, so Enter-to-send, Tab, the arrows and Esc in the textarea behave as before.
  - Opening the picker calls `suggest.close()` (line 302). Typing or focusing the field closes the picker (lines 272, 279). This means only one popup uses the `bottom-full` slot at a time.
  - Emoji insertion reuses the `caret` ref and the `useLayoutEffect([draft])` restore (lines 101-105, 152).
  - The existing combobox tests are green (`ChatComposer.test.tsx:117` "the textarea is a closed combobox").
- [x] 6. The recent list persists and never throws: `emoji-recent.test.ts` (3 tests, including throwing storage and a throwing `getStorage`).

### Issues
#### Issue 1 — 🔴 blocker — correctness (accidental send)
- **Where**: `src/ui/checkin/EmojiPicker.tsx:52-59` (search `<input type="search">`), rendered inside the composer `<form>` (`src/ui/checkin/ChatComposer.tsx:215-221, 231-241`).
- **Expected**: Pressing Enter in the emoji search field never sends the chat message.
- **Actual**: The search input sits inside the composer form, and the form has a submit button. Browser implicit submission means Enter in the field fires `onSubmit`, which calls `send()` whenever the draft is sendable. A user who types "coffee" and presses Enter sends a half-written message.
- **Fix instruction**: In `EmojiPicker`, handle `Enter` on the search input with `e.preventDefault()`. Optionally, pick the first result when `shown.length > 0` by calling `onPick(shown[0].char)`. Add an `onKeyDown` on the input, or extend the dialog's `onKeyDown` to handle `Enter` when `e.target` is the input. Put the decision in a small pure helper (for example `pickerKeyAction(key, targetIsSearch)` in `src/lib/chat/`) and add a Vitest for it, so the rule is tested (R5).

#### Issue 2 — 🔴 blocker — accessibility / AC 1 and 2 (keyboard)
- **Where**: `src/ui/checkin/ChatComposer.tsx:231-241` (picker rendered before the textarea row), `:279` (`onFocus` closes the picker), `:294-307` (button), `src/ui/checkin/EmojiPicker.tsx:37-42` (Esc only handled inside the dialog).
- **Expected**: Plan AC 1 and the plan's Approach step 2 call for the tab order button → search → groups → grid, with Esc closing the picker and returning focus to the field. A keyboard-only user can open the picker, choose an emoji and close it.
- **Actual**: Opening by keyboard leaves focus on the button. The dialog comes before the textarea in DOM order, so:
  - Tab from the button goes to Send.
  - Shift+Tab goes to the textarea, whose `onFocus` closes the picker.
  - Esc with focus on the button does nothing, because the handler is on the dialog only.
  - So the panel cannot be reached and no emoji can be chosen by keyboard.
  - Tabbing out of the panel (if it is ever reached) also leaves it open, because only `pointerdown` outside closes it.
- **Fix instruction**:
  1. When the picker opens, move focus into it. The impl-log notes that autofocusing the search field brings up the touch keyboard, so instead focus the active group tab, or the dialog container with `tabIndex={-1}`. Then Tab moves on to the search field, the groups and the grid.
  2. Make Esc work while focus is on the emoji button too: close the picker and focus the field. Keep `stopPropagation`.
  3. Close the picker when focus leaves `box` (a `focusout`/`onBlur` on the wrapper with `relatedTarget` outside `box`), without closing it when focus moves between the button and the panel.
  4. Keep the textarea `onKeyDown` untouched.
  5. Put any new decision logic in `src/lib` with a unit test. Add a static-markup test asserting that the open picker contains a focus target (for example `tabindex="-1"` on the dialog, or the first group tab).

### Rules (CLAUDE.md)
No violations found.
- R1: the new ui files import only `@/lib/**`, `../copy` and `./`. `check:layers` is clean.
- R3: no env changes.
- R4: every changed file is in the plan's file list.
- R5: the new pure logic has tests.
- R2, R6 and R7 are not touched (no schema, route or server change).

### Blockers from review agents
None

### Nits (do not block)
- `src/lib/chat/emoji-data.ts:286`: `since` defaults to 6 when a row omits it, so the "no emoji newer than Unicode 13" guard only checks hand-entered values. A newer emoji added without a version would pass. Consider making the version required for every row, or document that the default is a claim the author must verify.
- `src/ui/checkin/ChatComposer.tsx:159`: the field is refocused in `requestAnimationFrame` after a pick. On iOS, a focus call outside the user gesture usually does not reopen the keyboard (accepted in the plan; Ming's device check covers it).
- `EmojiPicker.tsx`: the dialog has no `aria-modal` and is not a focus trap. This is fine for a non-modal popover; only mention it if a11y review asks.

### Follow-ups (out of scope)
- Reconsider autofocusing the search field on desktop pointers only (impl-log follow-up).

### Ming verification after merge (no browser available to the loop)
- iOS and Android:
  - Tapping the button opens the picker, and tapping an emoji inserts it at the caret.
  - The keyboard behaviour after a pick is acceptable.
  - No emoji renders as a box.
  - Tapping outside closes the picker.
- Desktop (Chrome, Firefox, Safari):
  - With the caret mid-text, picking an emoji inserts it at the caret, the caret lands after the emoji, and typing continues in the field.
  - Selected text is replaced by the emoji.
  - Esc closes the picker and returns focus to the field.
  - Full keyboard flow: Tab to the button, Enter, choose an emoji with Tab and Enter, then Esc.
  - Enter in the search field does not send the message (Issue 1).
- @mention coexistence:
  - Typing `@na` shows the list and Enter picks a member, unchanged.
  - Opening the picker hides the @ list.
  - Typing in the field closes the picker.
  - Enter sends a message when no list is open.
  - Shift+Enter adds a newline.
  - Inserting an emoji right after a picked mention keeps the mention highlighted when sent.
- 390 px width in both light and dark themes:
  - The panel fits with no horizontal scroll.
  - The group tabs scroll sideways.
  - The textarea, the emoji button and Send fit on one row.
- Over 500 code points (for example by pasting, then adding emoji): the counter turns red and Send is blocked.
