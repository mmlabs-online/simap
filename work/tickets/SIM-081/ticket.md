# SIM-081: Room chat DB and API (messages, read state, rate limit, retention)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | L |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | claude@2026-12-01T02:34Z |
| PR | — |

## Goal
Store and serve each room's chat per org: only members checked in to that room can post, messages are kept 7 days,
and each member has an unread count per room.

## Scope reference
`docs/spec-v1.md` §6 PRE-08 "Room chat" (Channel and access; Body and rate limit; History and retention; Read state
and unread count), §4 rows "Chat message" and "Chat read state", SYS-03 chat exception. Decisions: D92, D35/D79, D78,
D86, R6, R7.

## Scope
- Forward-only migration adding `chat_message` and `chat_read` (both with `org_id`, org-inclusive foreign keys,
  removed with their room).
- Route handlers for the shown room: list (latest 50; `after` / `before` cursors; 7-day window; reports deletions
  since the caller's last poll), post, delete, mark read; unread count for the room.
- Validator in `src/lib/validate/` for the body.
- Rate limit per member: 1 per second and 20 per minute.
- Expired rows of the room deleted in the POST transaction (bounded, about 500 rows); no cron.

## Out of scope
- UI (SIM-082), speech bubbles (SIM-083).
- Direct messages, threads, edits, reactions, files, mentions, unread counts for other rooms.

## Acceptance criteria
- [ ] POST by a member without an active check-in in that room returns 422 `not_checked_in_here` and writes nothing;
      auth codes come only from the auth wrapper (R7).
- [ ] Body: NFC, trimmed, 1–500 code points, emoji including ZWJ/VS16 sequences allowed, newlines kept, other control
      characters refused (422).
- [ ] More than 1 message per second or 20 per minute from one member returns 429 `too_many_messages`.
- [ ] List returns only messages from the last 7 days, the latest 50 by default, with `after` / `before` paging,
      and lets a poller learn of messages deleted after it loaded them.
- [ ] DELETE by the author or an Admin clears the body and marks the message deleted (shown as "Message deleted");
      a Manager deleting someone else's message gets 422 `not_allowed`; deleting an already deleted message returns
      200 and writes nothing; each deletion is audited, posts are not.
- [ ] Read state moves forward only; unread count = messages after the last read id, within 7 days, not the caller's own.
- [ ] Every query is scoped by the token's `org` (R6); another org's room returns 404; deleting a room removes its
      messages and read states; chat is not in exports, search or the dashboard.

## Technical notes
- Files: `db/migrations/*`, `src/server/chat/**`, `src/app/api/rooms/[code]/chat/**` (or the path the plan picks),
  `src/lib/validate/chat.ts`.
- Risks / open questions (plan gate, from the spec draft): super-admin (D86) reads and deletes as Admin, cannot post,
  unread 0; how the poll reports deletions; author may delete without being checked in. Size L: the planner may split
  this ticket into `.1` / `.2`.

## Test plan
- Unit: validator (Vietnamese diacritics, NFD input, emoji ZWJ/VS16, 500/501 code points, control characters),
  rate-limit logic, cursor and unread helpers.
- DB (`pnpm test:db`): org scope, check-in rule, retention cleanup, delete rights and idempotency, room cascade.
- Manual: post / list / delete with the dev token.

## Notes / answers from Ming
Ming agreed every PRE-08 point in the 2026-12-01 brainstorm (D92).

## Handoff
