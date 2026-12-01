## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 ("Finished in 89ms on 1182 files").
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1127 files, no violations".
- `pnpm test` — exit 0; "Tests 4340 passed | 7 skipped (4347)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, `DATABASE_URL` set in the shell only) — exit 0; "Test Files 25 passed (25); Tests
  410 passed (410)". Matches impl-log. This run covers the server's use of the refactored `normalizeChatBody`.

### Acceptance criteria
- [x] AC1 Enter sends, Shift+Enter newline; 422/429 copy from `src/ui/copy/`; draft kept on failure; double Enter posts
  once — evidence: `src/lib/chat/composer.test.ts` › `composerKeyAction` table; `src/lib/chat/sender.test.ts` › "two
  runs before the first resolves call fn once", "clears only an unchanged draft after success";
  `src/ui/checkin/chat-api.test.ts` › "post failures: malformed, 422, 429 with and without Retry-After, network" (one
  call each, `retryAfterS` 7 / 5); `src/ui/checkin/ChatComposer.test.tsx` › error copy via `apiErrorMessage` for
  `invalid_message` / `not_checked_in_here` / `too_many_messages`, "locked shows the countdown and disables Send; the
  draft stays". Wiring: `src/ui/checkin/useChatComposer.ts` (`guard.run`, `draftAfterSend`, lock from `retryAfterS`).
- [x] AC2 Not checked in: disabled composer, "Check in to this room to chat", Check in button; composer enables after
  check-in — evidence: `composer.test.ts` › `composerMode` "covers each mode"; `ChatComposer.test.tsx` › "needsCheckin:
  disabled textarea tied to the note; Check in only with checkIn", "readOnly", "hidden". The in-panel button calls
  `flow.button.onPress` only for `action.kind === "checkin"` (`CheckinPage.tsx`), which checks in to the shown room
  (`useCheckinFlow.ts:113-114`, `checkin-popup.ts:127`); `chatPanel.refreshNow()` in the `mySeatId` effect re-reads
  `canPost`. Enabling after check-in is a runtime behaviour: manual check below.
- [x] AC3 Author and Admin delete after confirm; "Message deleted"; Manager has no Delete on others' messages —
  evidence: `src/lib/chat/delete.test.ts` › "follows author and Admin" (incl. super-admin, Manager own/others, deleted),
  `deleteReducer` cases; `RoomChat.test.tsx` › "delete and composer slot" (Delete only where `canDelete`, confirm,
  deleting busy, failed alert, deleted row without Delete); `chat-api.test.ts` › "remove DELETEs with both ids encoded".
- [x] AC4 Plain text; nothing sent during IME composition — evidence: `composerKeyAction` cases `isComposing`,
  `keyCode 229`, `composing` flag; `chat-api.test.ts` › raw draft `{ body: "  hi\r\n" }`; existing `RoomChat.test.tsx` ›
  "a body with HTML renders escaped, as plain text" green.

Refactor check: `prepareChatBody` (`src/lib/validate/chat.ts:32-34`) is the exact former expression of
`normalizeChatBody`; the only server caller (`src/app/api/rooms/[id]/chat/route.ts:37`) is unchanged; validator and DB
tests green.

### Issues
None.

### Scope
All changed product and test files are in the plan's file table. Other changes are loop housekeeping (`work/backlog.md`,
`work/tickets/SIM-082/ticket.md`, SIM-082.1 work files). No High path touched; no file under the security review
trigger paths.

### Rules (CLAUDE.md)
No violations found. R1: lib helpers import only `@/lib/*`; ui imports lib; `check:layers` green. R3: no env. R6: UI role
check is cosmetic, server unchanged. R7: client never retries POST/DELETE (one call per case in tests); doc comment
updated (`chat-api.ts:53-58`). D36: all strings in `src/ui/copy/chat.ts`, errors via `apiErrorMessage`.

### Blockers from review agents
None.

### Nits (do not block)
- `useChatPanel.ts` `onConfirm`: after a room switch while a DELETE is in flight, `setAnnounce(chatCopy.deleted)` and the
  list focus still run in the new room (the `applyMessage` and reducer are guarded, these two are not). Compare `roomId`
  at start with the current room before announcing.
- `ChatComposer.tsx` `useRetryLeft`: the 1 s interval keeps ticking after the lock has expired until `lockedUntil`
  changes (room switch or another 429). Stop it once `retryLeftS` reaches 0.
- `pinNext` flag can stay set if a racing poll already delivered the own post (noted in impl-log).

### Follow-ups (out of scope)
- Idempotency key on chat POST (duplicate after a lost 201 response; accepted in the plan).
- Send guard stays busy after a room switch until the old post resolves; Enter then silently does nothing in the new
  room for that time (impl-log follow-up).

### Ming verification after merge (manual, not verifiable here: no dev token / browser)
- Two browsers, same room: A sends with Enter, B sees it within about 4 s; Shift+Enter adds a newline; a double Enter
  posts once; the own post scrolls into view even when scrolled up.
- 21 quick messages: 429 copy "too many messages", "Try again in N s", Send unlocks after the countdown; draft kept.
- User with a seat in the shown room, not checked in: note + in-panel Check in; press it → composer enables without
  waiting for a poll and focus moves to the textarea. User checked in elsewhere / without a seat here: note only.
- Author deletes own message → inline confirm (focus on Cancel, Escape cancels) → "Message deleted" in both browsers
  within one poll. Manager account: Delete only on own rows. Admin: Delete on every row.
- Super-admin account (D86): read-only note, no textarea, Delete on every message.
- 390 px on a real phone: composer above the on-screen keyboard, Send not covered by the floating Check in button, the
  two Check in buttons do not read as a bug.
- IME: Vietnamese Telex / Japanese IME in Chrome and Safari (incl. iOS); the Enter that commits a composition does not
  send.
