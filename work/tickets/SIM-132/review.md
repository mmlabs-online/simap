# Review — SIM-132

## Attempt 1 — 2026-12-04
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1464 files)
- `pnpm typecheck`: exit 0, route types generated, tsc clean
- `pnpm check:layers`: exit 0, "check-layers: 1408 files, no violations"
- `pnpm test` (full suite, re-run after the implementer's last test fix): exit 0, "Test Files 548 passed | 1 skipped (549)", "Tests 5443 passed | 7 skipped (5450)". Matches impl-log (5442 others + the fixed test).
- `pnpm build`: exit 0, "Compiled successfully"
- `pnpm test:db`: CI only, not affected (no DB or server change)
- Grep `searchEmoji|emoji-recent|emojiByChar|pickerKeyAction|emojiSearch|emojiRecent|emojiGroups|emojiNoResults` in `src/`: no matches

### Acceptance criteria
- [x] No search field, no category tabs, one grid with all emoji of the static list: evidence `src/ui/checkin/EmojiPicker.tsx:43-58` (single `grid grid-cols-8` over `ALL_EMOJI = EMOJI_GROUPS.flatMap(g => g.emoji)`, L8). Tests `EmojiPicker.test.tsx` › "renders no search input and no tabs" (no `type="search"`, no `aria-pressed`, no "Recent") and › "one grid with every emoji, in list order" (button count = flattened list length, first is grinning face, list order kept). Both pass.
- [x] Click/Enter/Space inserts at the cursor, focus stays in the field, 500 code-point limit: emoji are native `<button type="button">` (`EmojiPicker.tsx:46-55`), so Enter/Space fire `onClick`. `ChatComposer.pickEmoji` (`ChatComposer.tsx:143-152`) still uses `insertAtCaret` and refocuses the field, and only the recent lines were removed from it. The limit is in `src/lib/validate/chat.ts` and `composer`, which this diff does not touch. `emoji-insert.test.ts` and `ChatComposer.test.tsx` pass.
- [x] Keyboard and touch, plus accessible names: the panel focuses itself on open (`EmojiPicker.tsx:23-26`, `tabIndex=-1`, test › "the dialog is a programmatic focus target"). Tab moves between the native buttons. Esc is handled at `EmojiPicker.tsx:28-33` (preventDefault, stopPropagation, onClose). Each button has `aria-label={e.name}` (test › "emoji buttons have accessible names" checks every emoji) and keeps the `min-h-11` touch target. Tap outside to close is unchanged (`ChatComposer.tsx:130-137`). Note: on Esc, focus goes back to the **message field**, not the emoji button. See Nit 1.
- [x] Panel no taller, scrolls inside itself, does not cover the composer: the class list keeps `max-h-64 overflow-y-auto bottom-full mb-1` (`EmojiPicker.tsx:43`). Only `flex flex-col gap-2` was dropped, which only mattered for the removed rows.
- [x] Unused search/recent code removed with its tests; all checks pass: `emoji-recent.ts` and its test are deleted, `pickerKeyAction` and its tests are removed, `searchEmoji/emojiByChar/ALL/BY_CHAR` and the search test are removed, and the copy keys are removed. The grep above is empty and all checks are green.

Manual browser check (desktop and phone) was not done by the implementer. It is listed for Ming under "Ming verification after merge" in plan.md: try the picker on a real phone and desktop (mouse, keyboard, touch), and confirm Recent is not wanted back.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only `@/lib/...` and `../copy`, and check:layers is clean. R4: every `src/` file is in the plan's file list. The `work/backlog.md` and `work/tickets/BUG-012/ticket.md` changes are orchestrator board commits (`6fe2739`, `991da6b`, `48f2388`), not implementation scope. R5: checks are green and the picker tests were rewritten for the new behavior.

### Blockers from review agents
None. No review trigger matched: the change is in the ui and lib layers only, with no server, auth or DB paths.

### Nits (do not block)
- 1. The ticket's AC3 says Esc "returns focus to the emoji button", but the code returns it to the message field (`ChatComposer.tsx:248-251`, unchanged from SIM-100, whose plan specified the field). The ticket's Scope also says "focus back in the field", and plan.md reads it as "button/field". Changing it would expand scope, so the current behavior stands. Ming should confirm which one he wants.
- 2. `EmojiPicker.test.tsx` › "renders no search input and no tabs" checks `>${g.key}</button>` (for example `>smileys</button>`), but the old tabs rendered the copy names ("Smileys"). The `aria-pressed` and `type="search"` assertions already cover the removal, so this line adds little.
- 3. All emoji are now plain Tab stops (SIM-100 kept the list short through group paging), so leaving the panel with Tab means going through the whole grid. Esc is the quick way out. This is acceptable under AC3 ("arrow keys or Tab").

### Follow-ups (out of scope)
- Strip the now-unused `keywords` field and data from `src/lib/chat/emoji-data.ts` (from impl-log).
- Optional: roving-tabindex arrow-key navigation in the grid, so the panel is a single Tab stop.
