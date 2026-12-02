## Attempt 1 — 2026-12-02

### Files touched
| File | Required because |
|---|---|
| src/lib/chat/emoji-data.ts (+test) | D103 static list (236 emoji, 8 groups, `since` guard), search |
| src/lib/chat/emoji-insert.ts (+test) | pure insert/caret logic, surrogate safe |
| src/lib/chat/emoji-recent.ts (+test) | recent list in localStorage, try/catch |
| src/ui/checkin/EmojiPicker.tsx (+test) | picker UI |
| src/ui/checkin/ChatComposer.tsx, ChatComposer.test.tsx | emoji button, open state, pick; row regex updated |
| src/ui/copy/chat.ts | D36 copy |

### Tests added / changed
- emoji-data.test.ts: shape/count, validator + NFC, since <= 13, search
- emoji-insert.test.ts: insert/replace/append/empty, ZWJ caret, surrogate boundary, clamping
- emoji-recent.test.ts: push/dedupe/cap, parse junk, throwing storage
- EmojiPicker.test.tsx: labels/roles, Recent group first only when non-empty
- ChatComposer.test.tsx: button attrs, absent outside compose; row regex updated

### Checks (actual output summary)
- format:check: pass
- typecheck + check:layers: pass; "check-layers: 1225 files, no violations"
- test: "Test Files 476 passed | 1 skipped (477); Tests 4705 passed | 7 skipped (4712)"
- build: exit 0
- Not run: browser checks (click/Esc/390 px/themes), no DOM here; left for local/Ming verification.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Picker does not autofocus the search field (avoids opening the touch keyboard); reconsider after Ming's device check.
- A stray empty file `/tmp.x` was created at filesystem root by a mistyped shell command of mine; I could not delete it (safety check). Harmless, outside the repo.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+700 lines incl. tests and data.

## Attempt 2 (REWORK) — 2026-12-02

### Files touched
- `src/lib/chat/emoji-keys.ts` (new): pure `pickerKeyAction` (Esc closes; Enter in the search field picks the first result or is swallowed) and `closesOnFocusOut`. Required by blockers 1 and 2.
- `src/lib/chat/emoji-keys.test.ts` (new): tests for both helpers.
- `src/ui/checkin/EmojiPicker.tsx`: dialog gets `tabIndex={-1}` and is focused on mount (search field not focused, so no touch keyboard); key handling via `pickerKeyAction` (Enter in search no longer submits the form).
- `src/ui/checkin/ChatComposer.tsx`: wrapper `box` handles Esc while focus is on the emoji button (closes, refocuses field) and closes the picker on focus leaving the box (`onBlur` + `closesOnFocusOut`). Textarea `onKeyDown` untouched.
- `src/ui/checkin/EmojiPicker.test.tsx`: static-markup test that the dialog has `tabindex="-1"`.

### Checks
- format:check, typecheck, check:layers ("1227 files, no violations"), build: exit 0
- test: exit 0 (summary line below in the run output)
- Not run: browser checks (no DOM); keyboard flow left for Ming's verification.

### Out-of-plan files
None. Follow-ups: none new.

### Scope self-check
Only the two review blockers were addressed.
