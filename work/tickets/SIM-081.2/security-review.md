# SIM-081.2 — security review (security-ai-generated-code-auditor)

## Attempt 1

## Security review: SIM-081.2, attempt 1

**Verdict: no blockers.** I found nothing that should stop a PASS: no 🔴, no 🟡, three 💭 notes. This was a read-only review; I ran no checks myself and relied on the impl log for check results.

### Findings

No 🔴 blockers. No 🟡 should-fix items.

💭 **N1. Deletion cursor leaks activity in other rooms and orgs (CWE-203, low).**
- **Where:** `/home/user/simap/src/server/chat/chat.ts:330` (`del_seq = nextval('chat_message_del_seq')`) and `chat.ts:202-211` (`deletedCursor` returned to any org member).
- **Risk:** the sequence is shared by every room in every org. A member who polls the first-load cursor and watches the gaps can roughly count deletions happening elsewhere, including in other orgs. No content or ids from other rooms are exposed. Message ids already have the same property from SIM-081.
- **Fix:** none needed now. If it ever matters, keep a per-room counter, or only show the client a cursor it has already seen. This goes in follow-ups, not this ticket.

💭 **N2. Mark read has no server-side throttle.**
- **Where:** `/home/user/simap/src/server/chat/chat.ts:352-392`.
- **Risk:** every call locks the member row `for no key update`, runs a `max(id)` aggregate, an upsert and two reads. A scripted client can call it in a tight loop. The forward-only `where chat_read.last_read_id < excluded.last_read_id` limits real writes to "only when advancing", so the impact is load, not data damage. The plan leaves throttling to the client (spec L873, SIM-082).
- **Fix:** optional follow-up. A per-member, per-room minimum interval, or rely on platform rate limiting.

💭 **N3. Super-admin mark read writes the access-audit row although the handler writes nothing.**
- **Where:** `/home/user/simap/src/server/http/with-auth.ts:99-110` runs for any super-admin call that is not a read, and `chat.ts:376` then returns `{null, 0}`.
- **Risk:** audit noise only. A super-admin client that polls read state adds one `access.super_admin` row per call. This is how the wrapper works by design (A14) and was accepted in the plan.
- **Fix:** none in this ticket. SIM-082 should not call `/read` for a super-admin.

### What I checked and found clean

- **R6 org scoping.** Every new statement goes through `orgQuery` with `org_id = $1`:
  - `deleteMessage`: chat.ts:298-346. The message lookup is limited to `org_id + room_id + id + window` (L317), and the update repeats `org_id` (L331).
  - `markRead`: L362-390, using the select-from-subselect insert (L380-385).
  - `unreadState`: L264-279.
  - The `listMessages` deletion queries: L193-210.
  - The `MESSAGE_FROM` join repeats `org_id` (`/home/user/simap/src/server/chat/sql.ts:5`).
  - Another org's room fails the room check (404). Another room's or another org's message id fails the scoped message select (404).
- **R7 auth codes.** Both route files (`/home/user/simap/src/app/api/rooms/[id]/chat/[messageId]/route.ts`, `/home/user/simap/src/app/api/rooms/[id]/chat/read/route.ts`) only return 400, 404, 422, 503 or 200. Deactivated members, 401 and 403 are all answered by the wrapper (with-auth.ts:80-98). The 422 `not_allowed` refusal (chat.ts:325) comes before the update and the audit row, and `Abort` rolls back the transaction.
- **Delete rights.**
  - "Own" means a member-access caller whose own member row is the author (L304, L324).
  - Otherwise the caller needs `atLeast(tier, "admin")`, which covers the D86 super-admin through the wrapper-granted tier.
  - A Manager or User deleting someone else's message gets 422.
  - An already deleted message returns 200 before the rights check (L323) and writes nothing. Its body is already null in the DTO, so nothing leaks.
  - `deleted_by` is not in `MESSAGE_COLUMNS`, so it never reaches a client.
- **Audit row.** Meta keys are exactly `messageId`, `authorId` (a member uuid, not a sub) and `own` (L334-340). There is no body. `actor_sub` is the caller's sub only. `writeAudit` adds nothing (`/home/user/simap/src/server/audit/write.ts:22-31`).
- **Lock order and `del_seq` ordering.**
  - `deleteMessage`: member read without a lock, then room `for share`, then `lockRoom` (the advisory lock), then the message `for update of m`, then `nextval` inside the advisory lock. So `del_seq` values commit in order per room.
  - `postMessage` takes the same steps in the same order (L112-127). Its cleanup delete uses `skip locked` and only touches expired rows, so it cannot deadlock with a delete that holds a row lock.
  - `markRead`: member, then room, and no advisory lock. This follows the rooms.ts order.
  - `listMessages` reads deletions before the message page, so a deletion is at worst reported twice, never missed.
- **Read-state tampering.**
  - The input must pass `isMessageId`: a positive number within bigint range, exactly one key, body at most 256 bytes (`/home/user/simap/src/lib/validate/chat.ts:19-25`).
  - The value is clamped to the room's `max(id)`, and an empty room stores nothing (the `case when count(*) > 0` guard, L383).
  - It only moves forward (`where chat_read.last_read_id < excluded...`, L388).
  - `member_id` comes from the token's sub, never from the client, so a member cannot write someone else's read state.
- **SQL injection.** Only constants are interpolated into SQL (`DELETED_PAGE`, `CHAT_LIMITS.*`, `windowWhere("$n")`, and the fixed `>`/`<` and `asc`/`desc` choices). Every client value is a bind parameter, cast with `::bigint`, `::uuid` or `::timestamptz`. `deletedAfter` is checked against `SEQ_RE` and `MAX_ID` (`/home/user/simap/src/lib/validate/chat-query.ts:12,45-49`).
- **Leaks across rooms or orgs.**
  - Deletion ids are limited to the room and the 7-day window (L197).
  - The unread count excludes the caller's own messages, deleted ones and expired ones (L276-277).
  - The `max(id)` used for clamping is limited to the room.
  - A super-admin, or a caller with no member row, gets `unread: 0, lastReadId: null`.
- **Secrets and config (R3).** Nothing new.

### Follow-ups (out of scope)
- N1: per-room deletion cursor, if the side channel ever matters.
- N2: server-side throttle for mark read.
- N3: SIM-082 should not call `/read` for a super-admin.
- The invisible-only chat body validator fix is still open from SIM-081 (plan decision 3).

## Attempt 2

## Findings
No new findings. Nothing security-relevant changed in attempt 2.

What I checked:
- `/home/user/simap/src/server/chat/chat.db.test.ts:478` now reads `... where org_id = $1 and action = 'chat.message.delete' order by (meta->>'messageId')::bigint`. Only the ORDER BY changed. The query is still org-scoped (R6) and parameterized, and it runs only in the DB integration tests, not in production code.
- `/home/user/simap/work/tickets/SIM-081.2/impl-log.md:31-38` (attempt-2 section) says the only fix is this test line ("Test-only change").
- What the test asserts is unchanged. It still checks the audit row's entity, actor and meta for both the owner delete and the admin delete. The audit and authorization coverage from attempt 1 is intact.

💭 Note: if `meta->>'messageId'` were ever missing or not numeric, the `::bigint` cast would make the test throw instead of passing quietly. That is fail-closed, so it is acceptable for a test.

I did not run `git diff` to confirm that no other files changed. My check covered only this line and the impl log. The attempt-1 conclusion in `/home/user/simap/work/tickets/SIM-081.2/security-review.md` (no blockers) still holds.

## Follow-ups
None.
