## Attempt 1 — 2026-12-30

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261230110000_chat_mute_decline.sql` (new) | Table `chat_mute_decline`, as the plan's SQL; expand only |
| `db/migrations/README.md` | Migration entry |
| `scripts/schema-check.mjs` | New names, four refusals, the cascade (section 54) |
| `src/lib/chat/mute.ts` | `declinedShowS`, `declines`, `declined`, `declinedVotes` |
| `src/server/chat/mute-vote.ts` | `agree` became `cast` with a side; `declineMuteVote` |
| `src/server/chat/mute-state.ts` | Decline count, own decline, votes ended by declines |
| `src/app/api/rooms/[id]/chat/mute-votes/[voteId]/decline/route.ts` (new) | API |
| `src/lib/chat/mute-view.ts` | Declined lines with a deadline; two kinds of news |
| `src/ui/checkin/chat-api.ts`, `useChatMute.ts`, `useChatPanel.ts`, `MuteVoteCards.tsx` | Call, shared send path, two buttons, ended line, `layoutKey` |
| `src/ui/copy/chat.ts`, `src/ui/copy/audit.ts` | Copy (D36); key `cannotAgree` renamed `cannotVote` |
| `src/server/audit/audit.ts`, `src/ui/audit/audit-state.ts` | Name the decliners |
| `src/app/dev/chat-mute/ChatMuteDemo.tsx` | Demo states for the screenshots |
| `docs/spec-v1.md` | D277 (PRE-08, SYS-03, section 4, change log) |
| `work/tickets/SIM-311/screenshots/` (8 files) | UI PR |
| `src/ui/checkin/RoomChat.test.tsx` | Fixtures for the new types (see Out-of-plan files) |

### Tests added / changed
- `src/server/chat/mute-decline.db.test.ts` (new, 13 tests): counts and repeat; first choice stays; one person 5 times in
  parallel; third decline; 4 declines in parallel; third agree against third decline (10 runs, both orders); pause; no
  pause for a decliner or a new person; refusals; list without voter ids; signals; sweep and room delete.
- `routes.test.ts` (decline in each case, shared limit), `mute-view.test.ts`, `MuteVoteCards.test.tsx`,
  `chat-api.test.ts`, `audit.test.ts`, `audit-state.test.ts`, `AuditView.test.tsx`; `mute-vote.db.test.ts` (two new fields).

### Parallel tests without the lock
With `for no key update` removed from the member lock in `lockVoter`, 3 tests of `mute-decline.db.test.ts` failed: one
person 5 times in parallel, 4 declines in parallel, third agree against third decline. Lock restored; all passed.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 3105 files, no violations.
- test: 1222 files passed, 1 skipped; 13678 tests passed, 7 skipped.
- build: exit 0; the decline route is listed.
- migrate:smoke: migrate smoke ok.
- schema:check: schema check ok (section 54 all pass).
- test:db: 122 files passed, 2168 tests passed.

### Screenshots and keyboard
- Eight files, each looked at; no horizontal overflow at 320, 390 or 1280; both buttons 44 px high.
- Demo, keyboard: Tab goes Agree then Decline; two Enter presses send one POST; while sending both are `aria-disabled`
  and Decline `aria-busy`; after it the focus stays on "You declined". On the third decline the focus moves to the
  message list and the status reads "3 people declined. The vote to mute Lan has ended." The line leaves by itself.
- At 1280 the chat panel is narrow, so two buttons beside the text make the question and counts wrap onto more lines
  (box 98 px, under its 176 px limit).

### Out-of-plan files
`src/ui/checkin/RoomChat.test.tsx`: its fixtures build `MuteView` and `RoomChatMute`, whose shapes changed.
`work/decisions.md` is in the plan but was **not** edited (instruction of the run): the D277 row is still to be added.

### Follow-ups (noticed, not done)
- (From reading the code, not observed) A press on a vote that declines already ended drops the card first ("The vote to mute Lan has ended.") and the refetch
  then brings the reason, so two messages are announced one after the other.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +676 / -166 lines in changed files, plus 460 lines in three new files (415 of them DB tests).

## Attempt 2 — 2026-12-30

Fixes the two issues of review attempt 1. No server, schema or API change. (The attempt 1 line saying `work/decisions.md`
has no D277 row is out of date: the orchestrator added it.)

### Files touched
| File | Required because |
|---|---|
| `src/ui/checkin/MuteVoteCards.tsx` | Issue 1: the card's layout follows its own width (`@container`, row only from `@md` = 28 rem); the box is `max-h-60` at every window width (was `sm:max-h-44`, sized for the row layout) |
| `src/ui/checkin/useChatMute.ts` | Issue 2: on `mute_vote_closed` / `not_found` wait for a list answer, buttons unavailable and nothing announced, then tell the change since before the refusal; drop the card only if the request fails or has not answered in 8 s |
| `src/ui/checkin/useChatPanel.ts` | Passes `chat.refresh` as `reload` |
| `src/ui/checkin/useChatMute.test.ts` (new), `MuteVoteCards.test.tsx` | Tests |
| `src/app/dev/xidach/map/XidachPanelDemo.tsx`, `src/app/dev/chat-mute/ChatMuteDemo.tsx` | Demo query for the real panel: long name, two votes, muted and declined lines, `outcome=declined|muted` for the two races |
| `work/tickets/SIM-311/screenshots/` | `panel-{vote,long,two,pair,muted,ended}-1280.png` new; `vote-1280.png`, `declined-1280.png` retaken |

### Tests added / changed
- `useChatMute.test.ts` (6, the real hook over a real mute store): declined, muted and ended, for both codes (card stays,
  nothing told until the answer, then one message); a card that runs out in the browser during the wait; a failed request;
  a request that never answers. With attempt 1's hook, 5 of the 6 fail; without the hold on the news, 1 fails.
- `MuteVoteCards.test.tsx` › the layout follows the card's width.

### Deviation from the review's fix instruction
It says to wait for `refreshNow()`. During a poll, `refreshNow()` resolves with the load already under way (older than
the refusal) and runs the new one afterwards, so the card would be dropped before the reason arrived. The hook calls
`chat.refresh` instead: a request of its own, resolved after its answer is applied; `createMuteStore` already ignores
answers that arrive out of order.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 3106 files, no violations.
- test: 1223 files passed, 1 skipped; 13685 tests passed, 7 skipped. (A first run failed 3 `check-tokens` tests on an
  arbitrary `[28rem]` class; replaced by `@md`.)
- build: exit 0.
- migrate:smoke: migrate smoke ok.
- test:db, schema:check: not run (not asked; no server or schema change).

### Real panel (`/dev/xidach/map?panel=1&chat=mute`, box 282 px at 1024 to 1920)
- One vote: box 110 px, long name 170 px, both buttons shown, 128 x 44 px.
- Two short names: 228 px, all four buttons shown. A long and a short name: 288 px of content in 240 px, so the second
  card's buttons need scrolling inside the box.
- Two muted lines with End mute (long name): 152 px; declined line (long name): 80 px. No sideways scroll.
- At 1280 x 720 the message list keeps 199 px in the tallest case (two votes).
- A card 862 px wide (window 1000 px) uses the row layout.
- Races driven in the demo, one announcement each: "3 people declined. The vote to mute Lan has ended." and "Lan is muted
  in chat until <time>."

### Out-of-plan files
`src/app/dev/xidach/map/XidachPanelDemo.tsx`: asked for by the review's screenshots.

### Follow-ups (noticed, not done)
- If the list request fails or takes over 8 s, the card goes with "The vote to mute Lan has ended.", and a later answer
  can add the reason as a second message; a mute by the third agreement is then not announced.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +81 / -11 lines in changed files, plus 177 lines of new tests.
