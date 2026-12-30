## Attempt 1 — 2026-12-30
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0
- `pnpm test` — exit 0; 1222 files passed, 1 skipped; 13678 tests passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm migrate`, `pnpm schema:check`, `pnpm migrate:smoke` — exit 0 each; "schema check ok"
- `pnpm test:db` — exit 0; 122 files, 2168 tests passed (same as impl-log)
- Demo drive — `/dev/chat-mute` and `/dev/xidach/map?panel=1&chat=mute`, Playwright, Chromium, server answers made up in the browser.
  No file changed.

### Acceptance criteria
- [x] 1. Decline instead of agree, one side per person — `mute-decline.db.test.ts` (first choice stays; one person 5 times in parallel; target
      refused); demo: after a choice only "You declined" is left
- [x] 2. First side to 3 decides — `mute-decline.db.test.ts` (third decline; 4 declines in parallel; third agree against third decline, 10
      runs, both orders: one side wins, the other gets 409, never both a mute and a declined vote)
- [ ] 3. Both counts, own choice, everyone sees the end and why — the card and the line do; the counts are partly cut off in the real chat
      column (Issue 1), and one announcement leaves out the reason (Issue 2)
- [x] 4. Refused like agreeing — `mute-decline.db.test.ts` › refusals, `routes.test.ts` (shared limit)
- [ ] 5. Keyboard, screen reader, 320 px, counts only — keyboard, focus and 320 px pass; no voter ids in the list (DB test). FAILED for the
      screen reader: Issue 2

### Issues
#### Issue 1 — 🟡 should-fix — layout
- **Where**: `src/ui/checkin/MuteVoteCards.tsx`, `VoteCard`, `sm:flex-row sm:items-center`
- **Expected**: the vote is readable and both buttons are in view in the chat column of the check-in page.
- **Actual**: the row layout follows the window, but the chat column is narrow at every desktop size: the box is 282 px wide at 1024, 1280,
  1440 and 1920. The two buttons leave 76 px for the text. One vote about "Lan" takes 8 lines and already overflows the box (178 of
  176 px). With the demo's long name the text is 13 lines high and the bottom of **Agree** and **Decline** is cut off until the box is
  scrolled (358 of 176 px). The screenshots show the wider demo page only (box 352 px), so they miss it.
- **Fix instruction**: choose the layout by the width of the card, not the window: use the 320 px layout (text first, two equal columns below)
  unless the box is wide enough, e.g. a container query (`@container`, as in `LookStage.tsx`) with the row layout only from about 28 rem, or
  always the 320 px layout. Check that one long-named vote shows both buttons without scrolling in the 282 px column; raise `sm:max-h-44` if
  needed. Add a screenshot of `/dev/xidach/map?panel=1&chat=mute` with a decline count, and one with the long name.

#### Issue 2 — 🟡 should-fix — announcement without the reason
- **Where**: `src/ui/checkin/useChatMute.ts` `onVote`, the branch for `mute_vote_closed` and `not_found`
- **Expected**: whoever presses on a vote that has just been decided hears once how it ended.
- **Actual** (both reproduced): the card is dropped before the refetch.
  - Ended by declines: "The vote to mute Lan has ended." and at once "3 people declined. The vote to mute Lan has ended." (the implementer's
    note).
  - Ended by the third agreement: only "The vote to mute Lan has ended."; that Lan is muted is never announced, because the vote is
    no longer in the earlier view. This path is older, but two sides racing for the third vote make it common.
- **Fix instruction**: on these two codes wait for `refreshNow()` first, keeping the buttons unavailable, and call `dropMuteVote(voteId)` only
  after it, as a fallback for a failed refetch. Check the room again after the wait. The list answer then removes the card and gives
  the one right message. Verify both cases in the demo and record them.

### Rules (CLAUDE.md)
No violations found. R2: new expand-only migration, applied ones not edited. R6: every new query and key has `org_id`. R7: only domain
refusals 404/409/422. R4: `RoomChat.test.tsx` is justified. High path: the migration, named in the plan and approved by Ming (D277).

### Blockers from review agents
Not filled in by this review: `db/`, `migrations/`, `**/*.sql` and `src/server/` match the `security-ai-generated-code-auditor` trigger.

### Checked, no issue
- **Locks:** both sides take the target's member row before reading the vote, so the two tables cannot disagree. No new lock or order.
- **Previous image, rollout and rollback** (read in the code): it never reads the new table. A declined vote is `lapsed`, so it stays closed and
  its pause holds. Someone who declined can also agree through it; the new card then shows no button for them, and nothing fails.
- **Old tab, new list answer** (read): `count` and `voted` keep their meaning and declined votes are not in `votes`.
- **New tab, old server** (driven): "0 of 3 decline"; Decline shows "Something went wrong. Try again in a moment." and the card stays.
- **Pause:** DB tests at 1 ms before and at 10 minutes after the 60 seconds; a decliner and a new person start at once.
- **Declined line:** leaves at its end, a list answer asked before that does not bring it back, no timer is left. It can stand beside a new
  vote about the same person.
- **Focus:** stays on "You declined"; goes to the message list when the vote ends or the focused button leaves after a choice in another tab.
- **Refusals:** `too_many_mute_requests` and `not_allowed` show their text, focus stays.
- **320 px:** no sideways scroll, buttons 131 x 44 px, also with the long name.
- **Spec and D277:** PRE-08, SYS-03, section 4 and both logs match the code and Ming's answers. `work/decisions.md` has the row; the impl-log
  line saying it was not edited is out of date.

### Nits (do not block)
- The spec bullet "Starting and agreeing share a limit" could name declining too; the new bullet already says it.

### Follow-ups (out of scope)
- None.

### Ming verification after merge
- Four real accounts in one room: one starts a vote, three decline. The card goes, everyone reads "3 people declined", and the person can
  still post.

## Attempt 2 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0
- `pnpm test` — exit 0; 1223 files passed, 1 skipped; 13685 tests passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db`, `pnpm schema:check` — not run: no server, schema or API change since attempt 1, where both passed
- Demo drive — `/dev/xidach/map?panel=1&chat=mute` and `/dev/chat-mute`, Playwright, Chromium; list answers held, failed or never sent in
  the browser. No file changed.

### Acceptance criteria
- [x] 1. Decline instead of agree, one side per person — attempt 1; server unchanged
- [x] 2. First side to 3 decides — attempt 1; server unchanged
- [x] 3. Both counts, own choice, everyone sees the end and why — Issues 1 and 2 fixed
- [x] 4. Refused like agreeing — attempt 1; server unchanged
- [x] 5. Keyboard, screen reader, 320 px, counts only — attempt 1; Issue 2 fixed

### Issues of attempt 1
- **Issue 1, layout** — fixed. In the real panel (box 282 px at 1024, 1280 and 1920) one vote takes 110 px, with the long name 170 px, two short
  names 228 px: nothing scrolls, every button is in view, 128 x 44 px. No sideways scroll there or at 320 px.
- **Issue 2, announcement** — fixed. Panel and demo, Agree and Decline: exactly one message each, "3 people declined. The vote to mute Lan
  has ended." or "Lan is muted in chat until <time>.". Focus goes to the message list.

### The extra list request
`chat.refresh` instead of `refreshNow()` is right: during a poll `refreshNow()` resolves with the older load.
- **Waiting:** the card stays, pressed button busy, the other unavailable, nothing announced; a second Enter sends nothing.
- **Older poll answering last:** ignored; the card does not come back and nothing more is said.
- **Failed request:** the card goes with "The vote to mute Lan has ended."; the next poll shows the muted line.
- **No answer:** still waiting at 7.5 s, gone at 9 s with the same message, then refetched.
- **Room change while waiting:** the new room shows its own vote; nothing about the old one is announced, also after 8 s.
- **Unmount while waiting** (link to another page): no page error from the app in the next 10 s, no interval left. The one timeout is cleared by the
  answer or ends by itself after 8 s.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. `XidachPanelDemo.tsx` is outside the plan and justified (screenshots asked for in attempt 1).

### Blockers from review agents
None: `security-review.md` has no findings.

### Nits (do not block)
- After a room change while the extra request gets no answer, the send guard is still taken: a press on a vote in the new room does
  nothing, although the button looks available, until the 8 s are over (reproduced). Needs a hanging request and a room change. A new guard
  per room would solve it.
- A long and a short name voted on at once: the second card's buttons need scrolling inside the box (288 of 240 px); Tab brings them into view.
- As the impl-log says, when the extra request fails, a mute by the third agreement is shown but not announced.

### Follow-ups (out of scope)
- The send guard per room (first nit).

### Ming verification after merge
- Four real accounts in one room: one starts a vote, three decline. The card goes, everyone reads "3 people declined", and the person can
  still post.
