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
