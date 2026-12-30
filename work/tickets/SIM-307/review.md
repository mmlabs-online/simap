## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all matched files use the correct format
- `pnpm check:layers`: exit 0, 3074 files, no violations
- `pnpm typecheck`: exit 0
- `pnpm test`: exit 0, 1212 files passed, 1 skipped; 13554 tests passed, 7 skipped (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI only; no server or SQL change)
- Playwright, Chromium, `next dev`, made-up chat and widget: results under the criteria

### Acceptance criteria
- [x] One post of the line, to the round's room, shown like a typed message. Evidence: double press and Enter held for
  4.5 s post once each (390x844 dialog, 1366x768 panel); `XidachHost.tsx:310` passes the round's `roomId`;
  `quick-chat.ts:52` applies the answer only to the room still shown (`quick-chat.test.ts` › postToRoom);
  `useChatPanel.ts:134` feeds list and own bubble. Another room shown: code and unit test only, not seen in a browser.
- [x] 3 s wait, server limit kept. Evidence: `quick-lines.test.ts` (3 s, 429 of 20 s and 1 s); browser: a 429 of 10 s
  is still locked at 8.5 s and free at 10.5 s; script on the real controller: a 429 that comes 60 s after the press,
  with a new round in between, locks for its full 10 s.
- [x] Refused or lost is said, not re-sent, never delays Draw or Stand. Evidence: `quick-lines.test.ts`; browser: Draw
  and Stand are sent while a line is pending (`slow`), Draw during a challenge; nothing in the Draw, Stand, Deal or
  Close code reads the row's state.
- [x] No row for a member who may not post. Evidence: `quick-chat.test.ts` (hidden, readOnly, needsCheckin);
  `XidachHost.test.tsx`; the two page views without a chat pass nothing (`CheckinPage.tsx:967,992`). Folded: 0 rows in
  the browser, and the wait is kept after unfolding.
- [x] Fits at 390 px, Draw and Stand in view. Evidence: 390x844 and 1366x768, two and seven players: both buttons inside
  the viewport, no sideways page scroll, six wrapped buttons. In the panel at 1366x768 the row is partly (two players)
  or fully (seven) below the scroll edge, as Ming's answer 3 accepts.
- [x] Same Turnstile check. Evidence: `quick-lines.ts:85` never posts on a null token; browser: a challenge answered
  after the sheet was closed gives one post, a second late token gives none.

Left to Ming after merge: the four items under *Ming verification after merge* in plan.md.

### Issues
None of these blocks the merge.

#### Issue 1 — 🟡 should-fix — rendering
- **Where**: src/ui/xidach/XidachHost.tsx:302-316
- **Expected**: the sheet's body stays mounted when the row comes or goes (plan, Approach step 2: `body && <>…</>`).
- **Actual**: `body` is a fragment with the row, or the bare `parts.body` without it. When `quick` changes between null
  and a value (first chat load, another room chosen on the map, a chat reload) React mounts the whole body again: the
  cards fade in again and a focus inside the body is lost. Found by reading; the demo's `quick` is never null.
- **Fix instruction**: with a non-null `parts.body`, always render `<>{shown.parts.body}{quickRow && <QuickLines … />}</>`;
  keep null for the folded panel.

#### Issue 2 — 🟡 should-fix — accessibility
- **Where**: src/ui/xidach/QuickLines.tsx:39-44 with src/ui/checkin/ChatComposer.tsx:417
- **Expected**: one announcement of a security check.
- **Actual**: in the panel two `role="status"` elements change together: "Complete the security check to send your
  message." and "Answer the security check under the message field." In the dialog the page behind is inert, so only one
  is read. Also, 3 s after each sent line the status goes back to the caption and "Say it in the room chat" is read.
- **Fix instruction**: in the panel, show the row's challenge text outside the live region; do the same with the idle
  caption.

#### Issue 3 — 🟡 should-fix — tests
- **Where**: src/ui/xidach/quick-lines.test.ts, src/ui/xidach/XidachHost.test.tsx
- **Expected**: a test for each rule of the wait and the warm-up.
- **Actual**: no test covers a 429 after a long token wait (counting Retry-After from the press would pass), the round's
  room as the host passes it, the warm-up condition, or the text cleared at a new round. The code is right in all four.
- **Fix instruction**: add the 429 case (token after 60 s, Retry-After 10, locked for 10 s more). The other three need a
  DOM or a small pure function; do them only if cheap.

### Rules (CLAUDE.md)
No violations found. `no-literals.test.ts` is out of plan and justified in impl-log.md.

### Blockers from review agents
None.

### Nits (do not block)
- quick-chat.ts:30: the widget starts in the same handler as `setTab("chat")`, so before React shows the tab. The comment
  "never runs from a hidden tab" is not exact.
- QuickLines.tsx:28: while a line waits without a challenge the status still says "Say it in the room chat"; up to 10 s
  of dimmed buttons have no explanation.
- A line refused or lost after the sheet was closed is said only if a sheet with the row opens again in the same round.
- Text of a waiting button is about 3:1 on white (50% opacity). Inactive controls are exempt, and Draw and Stand do the
  same.
- docs/spec-v1.md:4405: one line is much longer than its neighbours.

### Follow-ups (out of scope)
- `post-token.ts:45` (`failAll`): the timeout of one wait ends all. A typed message sent while a quick line waits for a
  challenge can get "no token" early (shown with the real source: after 5 s of its own wait). Its text stays in the
  field. Before this ticket there was never more than one wait. Give each wait its own timeout.
- `postImage` still sets the own bubble after a room change (already in impl-log.md).

## After the review (orchestrator)
- Should-fix 1: fixed in `XidachHost.tsx`; the body keeps one shape, so nothing remounts when the row comes or goes. By reading; the node tests cannot see a remount.
- Should-fix 2: fixed in `QuickLines.tsx`, with a test: the idle caption and, in the panel, the check text are not read out.
- Should-fix 3: a test for a 429 long after the press is added. The room given by the host, the warm-up condition and the clearing at a new round stay without a test (the project has no DOM test setup).
- Follow-up kept: `post-token.ts` ends all waits when one times out.
