# SIM-081.2 consult — api-platform-engineer

## SIM-081.2 consult (api-platform-engineer, read-only)

Everything below was checked against the merged code: `src/server/chat/{chat,sql}.ts`, the route, `src/lib/validate/chat*.ts`, `src/lib/chat/types.ts`, the migration `db/migrations/20261201120000_room_chat.sql`, and `src/server/audit/write.ts`. I did not run any checks.

### Findings (state of the merged code)
- The migration already has everything .2 needs, so no migration is required:
  - Sequence `chat_message_del_seq`.
  - Columns `deleted_at`, `deleted_by` (text), `del_seq`.
  - Check `chat_message_deleted_check`: the three delete columns are all null or all set. `chat_message_body_check` requires `body = ''` when deleted.
  - Partial index `(org_id, room_id, del_seq) where del_seq is not null`.
  - `chat_read` with unique `(org_id, member_id, room_id)` and `last_read_id > 0`.
- Reuse these from `chat.ts`: `Abort`/`inTx`/`Result`/`refusal` (the `Refusal` union is `404|422|429` and `not_found|not_checked_in_here|too_many_messages`), `toDto`, `MESSAGE_COLUMNS`, `MESSAGE_FROM`, `windowWhere`, `isMessageId` (exported from `chat-query.ts`), and `writeAudit`.
- `toDto` already returns `body: null, deleted: true`, so the DELETE response needs no new mapping.
- `listMessages(db, scope, sub, access, roomId, q, now)` is not transactional. It computes `memberId` (null for a super-admin) after the message query. That value is what unread and `lastReadId` need.
- `writeAudit` casts `actor_sub` to `::uuid`, and `entity_id` is uuid.
- Tier: `ctx.tier` is `"user" | "manager" | "admin"` (see `atLeast` in `@/lib/auth/tier`). For a D86 super-admin the wrapper grants the configured role, and the plan says that gives Admin. The service should take `tier` (as `atLeast(tier, "admin")`) plus `access`. The merged functions do not take `tier`, so `deleteMessage` needs a new parameter.

### Recommendations
**1. DELETE `chat/[messageId]/route.ts`**
- Order: `isCanonicalUuid(id)` and `isMessageId(messageId)`, otherwise 404 `not_found`. Then `getPool` (503), then the service. Use `withAuth({tier:"user"})`.
- Signature: `deleteMessage(db, scope, sub, access, tier, roomId, messageId, now)`. Add `422 not_allowed` to the `Refusal` status and code unions; the route simply maps `r.status` and `r.code`. `not_allowed` is already an existing error code.
- Everything runs in one `inTx`, in the lock order from A8:
  1. Lock the own member row `for no key update`. This is optional for delete; a plain select is enough, but keep the order if the lock is taken.
  2. `select id from rooms … for share`, absent → 404.
  3. Take the per-room advisory lock (same `hashtextextended('simap.chat:'…)`). The lock must come before `nextval`, so `del_seq` commits in order. This is the critical point.
  4. `select m.author_id, m.deleted_at … from chat_message m where org_id=$1 and room_id=$2 and id=$3 and window … for update`. Absent, other room, other org or older than 7 days → 404.
  5. Already deleted → return the DTO (200), with no write and no audit.
  6. Permission: `isAdmin = atLeast(tier, "admin")` (this includes the D86 super-admin). `own = memberId !== null && author_id === memberId`, with `memberId = access === "super_admin" ? null : me`. If neither holds → `Abort(422 not_allowed)`. Do not require a check-in (S2).
  7. `update … set body='', deleted_at=$now, deleted_by=$sub, del_seq=nextval('chat_message_del_seq') where org_id=$1 and id=$2 and deleted_at is null`.
  8. `writeAudit` in the same tx, then return the DTO.
- Since the DELETE route takes the advisory lock, make sure `postMessage` and the DELETE route use the same lock key string. Consider extracting a shared `lockRoom(c, scope, roomId)` helper into `chat.ts` and calling it from `postMessage` too (a pure refactor, covered by the existing tests).
- Audit row (A3): `{ actorSub: sub, action: "chat.message.delete", entity: "room", entityId: roomId, meta: { messageId, authorId, own } }`.
  - Keep the meta to exactly these keys. This follows the SIM-081 security note: no body, no `deleted_by`, and no other sub values.
  - `authorId` is a member uuid, which is fine. `own` is a boolean. `messageId` is a decimal string.
  - Add a DB test asserting that the meta keys are exactly these three and that the row contains no body text.
  - A14: a super-admin delete also gets the wrapper's `access.super_admin` audit row. That is expected, so a test should count only `action = 'chat.message.delete'` rows.
- A super-admin's `sub` may not be a uuid, but `audit_log.actor_sub` is `uuid` and the wrapper already writes `access.super_admin` with it. So the same value is safe.

**2. Deletion reporting in GET**
- Query parser: add `deletedAfter` to `ChatListQuery` (optional, parsed with the same `^[1-9][0-9]{0,18}$` and `MAX_ID` rules). `"0"` must be allowed because the cursor starts at "0". Use a separate regex that accepts `0|[1-9]…` and keep `isMessageId` unchanged for message ids.
- Reject duplicates. `deletedAfter` combines freely with `after`/`before`. A bad value → 400 `invalid_request`. Update `chat-query.test.ts`.
- List response: `deletedIds: string[]` (ascending by `del_seq`, max 200), `deletedCursor: string`, `unread: number`, `lastReadId: string | null`. Make them additive fields on `ChatListResponse` and keep the `.1` fields as they are.
- Query: `select m.id::text, m.del_seq::text from chat_message m where m.org_id=$1 and m.room_id=$2 and m.del_seq > $deletedAfter::bigint and <windowWhere> order by m.del_seq asc limit 200`. `windowWhere` keeps expired rows out.
- Cursor:
  - With `deletedAfter` and rows returned, `deletedCursor` = the last reported `del_seq`.
  - With `deletedAfter` and no rows, return `deletedAfter` unchanged.
  - Without `deletedAfter` (first load), return the room's max `del_seq` within the window, or "0" if none. Without a `deletedAfter` parameter, do not list `deletedIds` (return `[]`). The client already gets `deleted: true` rows in `messages`.
- Capping at 200 with the cursor set to the last reported value means the next poll continues, so a cap hit loses nothing. This works only because the advisory lock makes `del_seq` commit in order.
- First-load race: the cursor read and the message page read must come from one consistent snapshot. Either run both in a single `repeatable read` tx or take the max `del_seq` first, then read the page. Reading the cursor first is the safe order: a delete landing between the two reads is then re-reported as a deletion the client already shows as deleted (harmless). The reverse order could miss it.
- Keep a deleted message in `messages` as `deleted: true` for `before`/`after` paging.
- Test: expired deleted rows are not reported.

**3. POST `chat/read/route.ts` and `markRead`**
- `parseMarkRead(json)` in `src/lib/validate/chat.ts`: exactly one key `lastReadId`, a string, validated with `isMessageId`. Failure → 400 `invalid_request`. Note that `chat.ts` imports from `chat/rate` only, so import `isMessageId` from `chat-query.ts` (lib → lib is allowed).
- Use `readJson(req, 256)`.
- Service `markRead(db, scope, sub, access, roomId, lastReadId)`:
  - Room absent → 404.
  - Super-admin or no member row → 200 `{ lastReadId: null, unread: 0 }`, no write.
  - Otherwise, in a tx, take the member row lock and compute `maxId = max(id)` for the room (all ages, deleted included; A6). Then `target = min(requested, maxId)`.
  - No messages, or `target` ≤ the stored value → no write, return the current state. Otherwise upsert: `insert … on conflict (org_id, member_id, room_id) do update set last_read_id = greatest(chat_read.last_read_id, excluded.last_read_id), updated_at = now`.
  - Note that `chat_read.id` has a default, so the insert needs no id. The select-from-subselect `org_id` form from `writeAudit` satisfies the `orgQuery` guard.
  - Do not use `where last_read_id < excluded` alone without `returning`; return the final value with a re-select.
  - Compare ids as bigint in SQL, not as JS numbers. A clamp below 1 must not be written (a check forbids 0).
- Do not take the room advisory lock for this, because there is no ordering requirement. The member-row lock is enough, and the `greatest()` upsert is forward-only on its own.

**4. Unread** (in `listMessages` and in `markRead`)
- Share a helper `unreadCount(c, scope, memberId, roomId, lastReadId, now)`: `count(*) from chat_message m where org_id=$1 and room_id=$2 and id > $last and author_id <> $member and deleted_at is null and <windowWhere>`. Use `coalesce(last_read_id, 0)` when there is no `chat_read` row.
- A member with no `chat_read` row would get every message in the window as unread. Whether first-time visitors should see 0 is a product decision; see the open questions.
- Cast the count to `::int`, since `pg` returns bigint counts as strings.
- A super-admin gets `unread: 0` and `lastReadId: null` without queries.

**5. Extending without breaking**
- Keep every existing field and keep `listMessages` positional parameters; add `tier` or extras only to the new functions. Add new fields to `ChatListQuery` as optional ones, so `.1` callers and tests still compile.
- Existing route tests mock the service; update the mocks for the new response fields, but keep the `.1` assertions.
- Do not edit the migration. The `routes-guarded` test bans a specific word in route files, so keep route files free of it, as the plan says.
- The new routes must be directly under `src/app/api/rooms/[id]/chat/` as `[messageId]/route.ts` and `read/route.ts`. A static `read` segment and a dynamic `[messageId]` can coexist in Next.js (static wins), but `POST /chat/read` will never reach `DELETE [messageId]`, since the methods differ anyway.
- Add route tests per the plan, covering the non-uuid room id, bad message id, `not_allowed` mapping and the 200 delete path with no 401/403 from the handler (R7).

### Open security follow-up (SIM-081 security-review, invisible-only bodies)
- The 🟡 item is the `empty` rule in `normalizeChatBody` (`src/lib/validate/chat.ts`), which accepts bodies made only of ZWJ, tag characters or Hangul fillers. It touches the POST path and file that .2 only extends (`parseMarkRead` is added to the same file).
- It does not belong in the .2 acceptance criteria, which are delete, deletion reporting, read state and unread. R4 says anything outside the ticket's plan goes to follow-ups.
- Recommendation: keep it out of the SIM-081.2 PR unless Ming approves adding it. It is a small, self-contained fix (a visible-content check after normalising, plus 3 tests). It could be a separate `/solo` or a tiny follow-up ticket. If Ming wants it folded into .2, it is a one-line addition to the validator plus tests and does not touch the contract.
- Related: the review's .2 follow-up (audit meta must stay within SYS-03) is covered by the audit shape above.

### Risks
- If DELETE does not take the same per-room advisory lock before `nextval`, `del_seq` can commit out of order. A poller could then permanently miss a deletion. This is the main risk.
- Reading `deletedCursor` after the message page on first load can miss a deletion that lands in between (see the order above).
- Unread counting for a member with no read row: a first visit would show up to 500 unread. This is a spec/UX question.
- Concurrency: the delete and the post both serialise per room, which is fine at this size.
- `nextval` is not rolled back. Refused deletes that abort before `nextval` leave no gap; gaps in `del_seq` are harmless because the poll uses `>`.
- The 4096-byte note from the security review is unaffected here.

### Open questions
- Is unread for a member with no read state "all messages in the window" or 0? Spec §6 PRE-08 "Read state and unread count" should settle it. The plan formula (after the last read id) implies the former, so confirm.
- Should DELETE re-use the exact same advisory lock key helper (recommended) or can the plan accept a new `lockRoom` extraction touching `postMessage`? It is a small refactor outside the listed files in strict reading, but needed to keep the lock keys from drifting.
- Should the invisible-only fix go into .2 or a separate follow-up (see above)?

Files: /home/user/simap/src/server/chat/chat.ts, /home/user/simap/src/server/chat/sql.ts, /home/user/simap/src/lib/validate/chat-query.ts, /home/user/simap/src/lib/validate/chat.ts, /home/user/simap/src/lib/chat/types.ts, /home/user/simap/src/app/api/rooms/[id]/chat/route.ts, /home/user/simap/src/server/audit/write.ts, /home/user/simap/db/migrations/20261201120000_room_chat.sql.
