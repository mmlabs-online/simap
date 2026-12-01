# SIM-082.1: Room chat composer and delete on the check-in view

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-082 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/192 |

## Goal
Checked-in members post in the shown room's chat, others see why they cannot, and authors and Admins delete messages.

## Scope reference
`docs/spec-v1.md` §6 PRE-08 (Side panel: composer, disabled state, delete). Decisions: D92, D86. Split from SIM-082
(slice B in `work/tickets/SIM-082/plan.md` → split section; SIM-082 = panel, list, polling, unread).

## Scope
- Composer: Enter sends, Shift+Enter newline, IME guard, code point counter, in-flight guard, draft kept on failure.
- 422 / 429 copy from `apiErrorMessage`, with a `Retry-After` lock on 429.
- Disabled state "Check in to this room to chat" with an in-panel Check in button (when the check-in flow offers one);
  read-only note for a super-admin.
- Delete for the author and Admin (incl. D86 super-admin) with an inline two-step confirm.
- `chat-api` `post` / `remove`.

## Out of scope
- Speech bubbles (SIM-083). Server or API changes.

## Acceptance criteria
- [ ] A checked-in member sends with Enter (Shift+Enter adds a newline); 422 and 429 show the copy from
      `src/ui/copy/`; the draft is kept on failure and a double Enter posts once.
- [ ] A member not checked in sees the disabled composer with "Check in to this room to chat" and a Check in button;
      after checking in the composer enables.
- [ ] The author and Admin can delete a message after confirming; it then shows "Message deleted"; a Manager sees no
      delete on others' messages.
- [ ] Bodies stay plain text; nothing is sent while an IME composition is active.

## Technical notes
- Files: see `work/tickets/SIM-082/plan.md` → split section (slice B).

## Test plan
- Unit: `composerKeyAction`, retry-after parsing, chat-api `post`/`remove` with a fake fetcher, view tests for the
  composer, disabled state and delete confirm.
- Manual: two browsers in the same room, 390 px.

## Notes / answers from Ming
—

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 5, tokens ~336k total (frontend-developer×1 default 55k, ux-architect×1 default 29k, planner×1 default 105k, implementer×1 default 79k, reviewer×1 default 68k; in/out split not reported)
- Done: composer (Enter/Shift+Enter, IME guard, server-equal code point counter via `prepareChatBody`, in-flight guard, draft kept, 422/429 copy, Retry-After lock), disabled state with in-panel Check in (flow action `checkin` only) and super-admin read-only note, delete for author/Admin with inline two-step confirm, chat-api post/remove (no retries). PASS on attempt 1; test:db green for the shared validator refactor.
- In progress / next: Ming does the manual checks listed in review.md and merges the PR; then SIM-083 (bubbles).
- Gotchas: no browser check possible here. Nits: delete announcement can land in a new room after a fast room switch; 429 countdown timer keeps ticking after the lock; `pinNext` flag can stay set after a racing poll. Follow-up: idempotency key on chat POST.
