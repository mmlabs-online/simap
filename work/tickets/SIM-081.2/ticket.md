# SIM-081.2: Room chat API: delete, deletion reporting, mark read, unread count

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-081 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/186 |

## Goal
Members and Admins can delete chat messages, pollers learn of deletions, and each member has a read state and an
unread count per room.

## Scope reference
`docs/spec-v1.md` §6 PRE-08 (Channel and access: delete rights; History: deletions by next poll; Read state and unread
count), SYS-03 chat exception. Decisions: D92, D86, R6, R7. Split from SIM-081 (plan approved 2026-12-01, M-104):
contract in `work/tickets/SIM-081/plan.md` → `## API contract` and `## Split proposal`, defaults A2–A4, A6, A11, S1–S2.

## Scope
- `DELETE /api/rooms/[id]/chat/[messageId]` with the deletion audit row (entity `room`, meta without the body, A3).
- Deletion reporting in the list (`deletedAfter` → `deletedIds`, `deletedCursor`; A2).
- `POST /api/rooms/[id]/chat/read` (forward-only, clamped, A6) and the unread count in the list.
- No migration (SIM-081 creates every column this ticket needs).

## Out of scope
- UI (SIM-082), speech bubbles (SIM-083).

## Acceptance criteria
- [ ] DELETE by the author (checked in or not) or an Admin (incl. D86 super-admin) clears the body and marks the
      message deleted; a Manager or User deleting someone else's message gets 422 `not_allowed`, row unchanged;
      deleting an already deleted message returns 200 and writes nothing; messages older than 7 days → 404.
- [ ] Each deletion writes one audit row (no body); posts write none.
- [ ] A poll with `deletedAfter` returns the ids deleted since, capped at 200, within 7 days; expired rows are not
      reported as deletions.
- [ ] Mark read never moves back (a lower id is a 200 no-op), clamps to the room's highest message id; a super-admin
      without a member row gets 200 with no write.
- [ ] Unread = messages after the last read id, within 7 days, not own, not deleted; 0 for a super-admin.
- [ ] Every query scoped by the token's `org` (R6); another org's room or message → 404; routes-guarded stays green.

## Technical notes
- Files: see `work/tickets/SIM-081/plan.md` → `## Split proposal`.

## Test plan
- Unit: `chat-query.test.ts` (`deletedAfter`), `chat.test.ts` (`parseMarkRead`), route tests for both new routes.
- DB (`pnpm test:db`): delete rights and idempotency, audit, deletion cursor, read state and unread.

## Notes / answers from Ming
Contract and defaults approved with the SIM-081 plan (2026-12-01, M-104).

## Handoff

### 2026-12-01 — claude — DONE
- Agent calls: 8, tokens ~343k total (api-platform-engineer×1 default 46k, planner×1 default 73k, implementer×2 default 66k+20k, reviewer×2 default 53k+24k, security-ai-generated-code-auditor×2 default 45k+16k; in/out split not reported)
- Done: DELETE `/api/rooms/[id]/chat/[messageId]` (author/Admin/super-admin, Manager → 422, idempotent, audited on entity room), POST `/chat/read` (forward-only, clamped), deletion reporting (`deletedAfter`/`deletedIds`/`deletedCursor`) and unread in the list, shared `lockRoom`. Attempt 1 REWORK (audit test ordered by random uuid → flaky); attempt 2 PASS. Security: no 🔴/🟡.
- In progress / next: Ming reviews and merges the PR; then SIM-082 (UI).
- Gotchas: pre-existing intermittent failure in `src/server/members/manage.db.test.ts:476` (user vs manager paging) seen in 1 of 8 test:db runs — not this ticket; CI may hit it. Follow-ups: invisible-only chat body validator fix; SIM-082 must not call `/read` for a super-admin; optional mark-read throttle; shared del_seq counts deletions across orgs (low).
