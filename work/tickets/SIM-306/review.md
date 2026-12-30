## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files use the correct format
- `pnpm check:layers` — exit 0, 3053 files, no violations
- `pnpm typecheck` — exit 0
- `pnpm test` — exit 0, 13436 passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no database change)

### Acceptance criteria
Browser evidence is my own Playwright run (Chromium) on `/dev/xidach/map?panel=1`, `next dev`.
- [x] AC1 chat, scroll, map usable — `state=flow`, 1366x768: lines sent through waiting, deal, turn and result; no `dialog[open]`. 1024x768: a map click and Zoom in go through with the panel open. Chat scroll: the list is not covered or inert, not scrolled separately.
- [x] AC2 focus and keys — letters, Space and Enter typed continuously: `document.activeElement` stayed the field at deal, banker drawing, result, and at the banker's own turn; no `draw` or `stand` was logged from the chat. Escape in the chat leaves the panel open.
- [x] AC3 covers nothing named — panel 953..1313 x 241..663 at most at 1366x768 and 619..979 x 241..663 at 1024x768; chat ends at 548 / 396, zoom starts at y 669, lightbulb 675, help 700. Folded: "Your turn · 17 points", "37 s left", Draw, Stand.
- [x] AC4 closing — X is "Cancel round and close" before a bet, and one `cancel` is sent; with a bet it is "Close", nothing is sent, the chip returns. "Closing this or leaving the page cancels the round." is shown, also folded (`WaitingView.test.tsx`).
- [x] AC5 unchanged elsewhere — `LotteryDialog.tsx` has no diff; at 390x844 play, bet and waiting are one dialog, no panel; the bet sheet is a dialog at 1366. Without `panel` the views keep their markup.
- [x] AC6 width change — Draw with a 3 s answer, 1100 -> 900 -> 1100: one `draw 2`, the card arrives. The same with a slow Cancel: one `cancel`. Enter and Space right after narrowing, on play and waiting: nothing sent; widening gives the focus back to the chat field. The fold is kept.
- [x] AC7 reach, act, leave — Tab: lightbulb, Fold, Close, Deal now, then on to the page; Escape inside closes to the chip; named region (`XidachPanel.test.tsx`).

Read in the code: one shell at a time, one timer, no duplicate ids; the late dialog `close` meets a disconnected node (`dialog-close.ts:6`); requests live in `useXidach`, above the shell; the portal's move from column to map returns the focus only if it was inside. Lights off and on in the browser: panel and chip hidden, round goes on, focus not taken from the chat.

Ming verification after merge (not verified here): two browsers in one round on production; a screen reader; a real 1366x768 laptop.

### Issues
#### Issue 1 — 🟡 should-fix (does not block) — accessibility
- **Where**: `src/ui/checkin/useXidachChair.ts:66-71` (`onChairArrival`), with `src/ui/xidach/XidachHost.tsx` (arrival region)
- **Expected**: each arrival at the own chair is announced, in the open sheet or on the map.
- **Actual**: found by reading, not reproduced. `arrival` is cleared only when the sheet closes. The map is now usable while the panel is open, so a member can leave the chair and return. The second `setArrival` sets the same text, so nothing changes in the live region, and the map stays silent because the handler returned true.
- **Fix instruction**: clear `arrival` when the character leaves the chair (`onChairAway: (a) => { setAway(a); if (a) setArrival(""); }`) and add a test.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan. No High path. The spec edits match the code and plan D1, D2, D4, D5 and choice 4.

### Blockers from review agents
None

### Nits (do not block)
- `CookieCelebrationProvider.tsx:137`: a waiting celebration opens at the next focus change after the panel closes, not at once, because the observer watches only `open` (`:191`). The plan accepts this. No test names the new selector.
- The focus wiring in `XidachHost.tsx` (`inside`, `tookOutside`, `swappedView`) and the page's slot choice have no automated test; only the pure `focusMove` has. The plan accepts this (Vitest has no DOM), so a later regression would be seen only in the demo.

### Follow-ups (out of scope)
- At 1024 px with the menu expanded and the chat at its maximum, the zoom and lightbulb overlap (from impl-log, not re-measured).

## After the review (orchestrator)
The should-fix on `useXidachChair.ts` is fixed: leaving the chair clears the arrival line, with a test that fails without it. The nits stay follow-ups.
