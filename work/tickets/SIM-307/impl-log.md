## Attempt 1 — 2026-12-30

### Files touched
| File | Required because |
|---|---|
| src/ui/xidach/quick-lines.ts (new) | Controller: one post per press, 3 s and 429 wait, token, notice, no re-send (AC1, 2, 3, 6) |
| src/ui/xidach/QuickLines.tsx (new) | Status line and the six wrapped buttons (AC5; Ming's answer 2) |
| src/ui/xidach/XidachHost.tsx | `quick` prop, row in waiting, play and result, warm-up (AC1, 2, 4) |
| src/ui/checkin/quick-chat.ts (new) | `QuickChat` from the composer; `postToRoom`, the room guard (AC1, 4, 6) |
| src/ui/checkin/useChatPanel.ts | A post is applied only to the room still shown; returns `post` (AC1) |
| src/ui/checkin/CheckinPage.tsx | The main view passes `quick`; the views without a chat do not (AC4) |
| src/ui/copy/xidach.ts | Lines and texts |
| src/ui/copy/no-literals.test.ts | Out of plan: the six Vietnamese lines need the diacritics exception |
| src/app/dev/xidach/sheets/SheetsDemo.tsx, map/XidachPanelDemo.tsx | Stub chat for the browser checks |
| docs/spec-v1.md | GAM-16 *Quick lines* corrections and one change-log row |
| work/tickets/SIM-307/screenshots/ (7 JPGs) | UI PR rule |

### Tests added / changed
- quick-lines.test.ts (new), QuickLines.test.tsx (new), quick-chat.test.ts (new), XidachHost.test.tsx (row cases)
- Mutation check, each makes tests fail: one-at-a-time and wait guard, in-flight guard alone, 3 s, 429 wait, a second
  send, post without a token, room guard, compose-only mode, row without `quick`

### Deviations from the plan
- An answer that comes after the 3 s wait still shows "Sent to the chat" for 3 s, with the row ready.
- The room guard is a small function (`postToRoom` in quick-chat.ts) so that it can be tested.
- No 4 px padding round the buttons: it was for the sideways scroll, which is dropped.

### Checks (actual output summary)
- typecheck: exit 0; check:layers: 3074 files, no violations
- format:check: all matched files use the correct format
- test: 1212 files passed, 1 skipped; 13554 tests passed, 7 skipped
- build: exit 0

### Browser checks (Playwright, Chromium, next dev, made-up chat and widget)
- Draw and Stand inside the viewport at 390x844, 390x640, 1440x900, 1366x641 (play, play-7); no sideways page scroll.
- Own cards visible without scrolling: the same with and without the row in every case measured (none in the panel at
  1366x641, nor with four cards at 1440x900, both as before).
- Six buttons fully visible without scrolling, play: 6 at 390x844; 5 (two cards) or 0 (seven players) at 390x640; 0 in
  the panel at 1440x900 and 1366x641 (reached by scrolling the body). Block 176 px, three rows.
- Double press and held Enter: one post each. Tab order right. Resize across 1024 px during a wait keeps lock and text.
  `lost`, `refused`, `429`, `slow` (Draw works meanwhile), `challenge` (three texts, then one post) as planned.

### Out-of-plan files
src/ui/copy/no-literals.test.ts (see above).

### Follow-ups (noticed, not done)
- `postImage` in useChatPanel.ts still sets the own bubble when the shown room changed before the answer.
- With seven players the panel and the phone dialog cut the long name (existing `truncate`).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: product code +310 / -16 lines with comments and blank lines (271 added lines of code without them);
  just over the 300-line mark by the raw count.

### Not verified
Real sign-in, database, chat and Turnstile; the real check-in page wiring (typecheck and build only); the bubble of
another member; another room shown (unit test only); screen reader; Safari and Firefox.
