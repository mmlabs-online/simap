## Attempt 1 — 2026-12-30
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0
- `pnpm test` — exit 0; 1218 files passed, 1 skipped; 13604 tests passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run: no server, schema or API change
- Demo drive — `/dev/chat-mute`, Playwright, Chromium, 1280 x 800 and 320 x 568. The demo's fetch was wrapped in the browser to
  get several votes, delayed answers and another room id; the Turnstile script was replaced by a counting stub. No file changed.

### Acceptance criteria
- [x] 1. Mute button and confirm — keyboard run at both sizes: Tab, Enter opens on Cancel with no request, Escape returns the focus,
      Start vote sends one POST; `mute-view.test.ts`, `RoomChat.test.tsx`
- [x] 2. Vote card — name, count, seconds; leaves by itself, no timer left; `MuteVoteCards.test.tsx`, `target-1280.png`
- [x] 3. Agreed state, own vote — focus stays, "You agreed"; no Agree for the person voted on. With two votes open see Issue 3
- [ ] 4. Muted composer — draft, image, caret kept; Enter and typing post nothing; opens at the end, also after the tab
      was hidden past the end. FAILED for out-of-order list answers, see Issue 1
- [ ] 5. Keyboard, screen reader, 320 px — no sideways scroll, nothing announced per second. FAILED: Issues 2 and 3

### Issues
#### Issue 1 — 🟡 should-fix — correctness
- **Where**: `src/lib/chat/mute-view.ts` `listStarted` / `listAnswered`; `src/ui/checkin/useChatPanel.ts` `onNotCheckedIn`
- **Expected**: an older list answer never replaces the mute state of a newer one; a muted person's composer stays muted.
- **Actual**: `era` changes only on vote answers, so two list requests under way both apply, in arrival order. A refused post calls
  `refreshChat()` beside a poll already under way. Reproduced: poll starts, mute lands, Send is refused, the refetch mutes the
  composer, then the older poll answer arrives: the field opens and "You can post in chat again." is announced while the person
  is muted. The next poll (about 4 s) mutes it again and announces it again.
- **Fix instruction**: give each `listStarted()` ticket a growing number besides `era`; in `listAnswered` ignore a ticket older than
  the last one applied. Keep the vote-answer rule. Add a `mute-view.test.ts` case: two tickets, the newer answered first with
  `mine`, then the older without it: `mine` stays.

#### Issue 2 — 🟡 should-fix — accessibility
- **Where**: `src/ui/checkin/ChatComposer.tsx`, the effect on `mode` (about line 153)
- **Expected**: a mute that lands does not drop the keyboard focus.
- **Actual**: with focus on Send, the emoji button or inside the emoji panel, it falls to `<body>` (all three reproduced): Send becomes
  disabled, the other two are removed. Focus in the field or on Remove image is kept.
- **Fix instruction**: when `mode` becomes `muted` and the focus was on one of these three, focus the message field (read-only, and
  described by the note). Do not move the focus from anywhere else. Look before the elements leave, e.g. with a layout-effect
  cleanup as in `useFocusHandOff`. Re-check the three cases in the demo and record it.

#### Issue 3 — 🟡 should-fix — two votes open at once
- **Where**: `src/ui/checkin/useChatMute.ts` `guard`, `onAgree`; `src/ui/checkin/MuteVoteCards.tsx` `AgreeButton`
- **Expected**: each Agree press is sent, or the button shows it is unavailable; each button says whom it is about.
- **Actual**: while the first agreement is under way, a press on the second card's normal-looking Agree does nothing and says nothing
  (reproduced: one POST for two presses). A vote lasts 60 s, so a lost press matters. All buttons are named only "Agree", so Tab gives
  "Agree, Agree, Agree".
- **Fix instruction**: while any agreement is under way, set `aria-disabled` and the dimmed style on the other cards' Agree buttons too
  (`aria-busy` only on the pressed one). Tie each button to its card's text line with `aria-describedby` (`useId`). Add render tests
  for both.

#### Issue 4 — 🟡 should-fix — quick line refused with `chat_muted` (implementer's follow-up 2)
- **Where**: `src/ui/checkin/useChatPanel.ts` `post`
- **Expected**: as for a typed message, the refusal refetches the list, so the quick lines leave and the composer turns muted.
- **Actual**: `useChatComposer` handles the refusal of its own posts only. A quick line waits for a signal or the poll, which is 45 s
  with the Chat tab closed and 3 min with the event stream up.
- **Fix instruction**: in `post`, when the answer is `chat_muted`, call `refreshNow()`, whatever room the line went to.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` green. R4: every changed file is in the plan or justified (`quick-chat.test.ts`). No High
path. D36: copy is in `src/ui/copy/chat.ts`.

### Blockers from review agents
None (no trigger matches: no server path in the diff).

### Checked, no issue
- Security check: no `render` or `execute` while muted; the widget is removed when the mute lands; the script is not even loaded when the
  page opens muted. After the mute it runs once for the kept draft and Send works. Under React Strict Mode (dev only) that early
  run is lost and Send starts it; with Strict Mode off it runs at the end of the mute.
- No per-second work outside the cards: the panel hook rendered 4 times in 3.4 s, during which one poll ran, with two cards
  counting. The message rows are not memoised, so there is no memo to break. No one-second interval left after the votes ended.
- Three cards and a muted line: the box scrolls at both sizes (176 of 246 px, 240 of 394 px), every Agree scrolls into view on Tab.
  With two cards the message list stays at the bottom.
- Refusals `mute_vote_recent`, `already_muted`, `chat_muted`, `not_found`, `mute_vote_closed`, `too_many_mute_requests`, `unavailable`: text,
  Start vote state and focus as planned, in dialog and card. `not_allowed` and `room_disabled` were read in the code only.
- Room change: a late agree answer of the old room is dropped; an open dialog closes and sends nothing.
- A list answer without `mute`: no button, no card, posting works.
- Pause rule B (D275): the `mute_vote_recent` text is still true for the person who gets it.
- Screenshots looked at: 11 of 15 (not `confirm-1280`, `vote-1280`, `vote-390`, `muted-390`); they match the plan.

### Implementer's follow-ups
1. Focus lost when the quick-line row leaves: can wait; it is in the game panel (SIM-307 code). The same loss in the composer is Issue 2.
2. No refetch after a refused quick line: fix now, Issue 4.
3. No re-pin after attaching an image: can wait; it was so before this ticket and hides nothing new.

### Nits (do not block)
- A list answer that left the server just before a vote's end and arrives after it brings the card back for about a second and announces
  the vote and its end again (reproduced with a delayed answer). The plan accepts this for the own mute.
- Two votes ending together announce "This vote has ended. This vote has ended."; the text could name the person.

### Follow-ups (out of scope)
- Follow-ups 1 and 3 above.

### Ming verification after merge
- Three real accounts in one room: start, agree, agree; the muted composer changes within seconds and opens after 15 minutes.
- Turnstile in production: no check while muted, and the first post after the mute passes.
