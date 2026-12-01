# SIM-081: Room chat DB and API: migration, post and list (rate limit, retention)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | L |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/185 |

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

Waiting for Ming: plan approval (High tier) — M-104.
- Plan approved (2026-12-01): Ming "duyệt plan SIM-081 theo mặc định" — split (SIM-081 runs the plan's ".1" slice: migration for both tables, validator, rate limit, retention, GET/POST chat; delete, deletion reporting, mark read and unread move to SIM-081.2), assumptions A1–A14 and spec points S1–S3 take their defaults (M-104).

## Handoff

### 2026-12-01 — claude — BLOCKED
- Agent calls: 3, tokens ~186k total (database-optimizer×1 default 33k, api-platform-engineer×1 default 48k, planner×1 default 106k; in/out split not reported)
- Done: consult (db, api) saved; plan.md READY. Default split: this plan = SIM-081.1 (whole migration incl. `del_seq` and `chat_read`, validator, GET/POST `/api/rooms/[id]/chat`, schema-check section); SIM-081.2 (DELETE + audit, deletion reporting, mark read, unread) outlined with its full API contract.
- In progress / next: Ming approves plan + assumptions A1–A14 and spec points S1–S3 (M-104), then `/run SIM-081` resumes at IMPLEMENT. If the split is approved, create SIM-081.2 on the board and make SIM-082 depend on it.
- Gotchas: route path is by room uuid (`[id]`), not code; `audit_log.entity_id` is uuid so the delete audit uses entity `room` (A3); no Docker here, local Postgres 16 cluster exists for `pnpm test:db` / `schema:check`.

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~204k total (implementer×1 default 90k, reviewer×1 default 65k, security-ai-generated-code-auditor×1 default 50k; in/out split not reported)
- Done: slice ".1" implemented in one attempt: migration `20261201120000_room_chat.sql` (chat_message, chat_read, del_seq sequence), validator, query parser, rate decision, post/list service, GET/POST `/api/rooms/[id]/chat`, 3 error codes, schema-check §16. Review PASS; security review no 🔴. All checks green incl. test:db (397) and schema:check.
- In progress / next: Ming reviews and merges the PR; then SIM-081.2 (delete, deletion reporting, mark read, unread).
- Gotchas: security 🟡 — bodies of only invisible characters (ZWJ, tag chars, Hangul fillers) pass the empty rule; fix as follow-up (SIM-081.2 or a small fix). Out-of-plan file `src/ui/copy/api.ts` (copy for the new codes). Local test DB here used a password-auth role set only in the shell.
