## Attempt 1 — 2026-12-04

### Files touched
| File | Required because |
|---|---|
| src/ui/checkin/EmojiPicker.tsx | One grid, no search/tabs/recent; Esc only |
| src/ui/checkin/EmojiPicker.test.tsx | Rewritten for the new picker |
| src/ui/checkin/ChatComposer.tsx | Removed recent state/storage plumbing |
| src/lib/chat/emoji-recent.ts, .test.ts | Deleted (recent only) |
| src/lib/chat/emoji-keys.ts, .test.ts | Removed pickerKeyAction (search-only) |
| src/lib/chat/emoji-data.ts, .test.ts | Removed searchEmoji/emojiByChar/ALL/BY_CHAR and the search test |
| src/ui/copy/chat.ts | Removed unused search/recent/group copy |

### Tests added / changed
- EmojiPicker.test.tsx › no search input and no tabs; one grid with every emoji, in list order; emoji buttons have accessible names; dialog is a programmatic focus target
- emoji-keys.test.ts: only closesOnFocusOut cases remain

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 1408 files, no violations
- test: after fixing one test (apostrophe HTML escaping), 36 files / 299 tests pass in src/ui/checkin + src/lib/chat; the first full run had only that failure (547 other files passed, 5442 tests)
- build: exit 0
- Grep for removed identifiers in src/: no matches

### Out-of-plan files
None

### Follow-ups (noticed, not done)
- `keywords` in emoji-data.ts are now unused; strip later.
- Manual check in a browser not done.

### Scope self-check
- Could the diff be smaller? no
