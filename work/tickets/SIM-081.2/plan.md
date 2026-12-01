Status: READY

# Plan — SIM-081.2: Room chat API: delete, deletion reporting, mark read, unread count

> Second slice of SIM-081. The contract and defaults A2–A4, A6, A11, S1–S2 were approved by Ming with
> `work/tickets/SIM-081/plan.md` (`## API contract`, `## Assumptions`, `## Split proposal`; 2026-12-01, M-104). This
> plan implements them on the merged `.1` code. No migration, no High path → Gate `none`.

## Scope summary
Spec `docs/spec-v1.md` §6 PRE-08, quoted:
- L841-843: "No edit. A message can be deleted by its author or by an Admin; a Manager cannot delete other members'
  messages (422 `not_allowed`). A deleted message keeps its row and position but its body is cleared; everyone sees
  "Message deleted" with no content. Deleting an already deleted message returns 200 and writes nothing (idempotent)."
- L844-845: "Only deletions are audited (SYS-03: actor, room, message id; never the body). Posting a message writes no
  audit row."
- L846-847: "A D86 super-admin account (Admin with no member row) reads and deletes as Admin; it cannot post (it has no
  check-in) and has no read state (unread count 0)."
- L867-868: "A message deleted after a viewer loaded it shows as "Message deleted" for that viewer by their next poll
  (how the poll reports deletions is a plan choice)."
- L871-873: "The server keeps one read state per (org, member, room): the id of the last message read. It is not a
  foreign key to the message (messages expire). It is advanced when the Chat tab is visible and new messages arrive,
  throttled to at most one call every few seconds; it never moves backwards."
- L874: "Unread count for a room = messages after the member's last read id, within the 7 days, not their own."

SIM-081 plan (approved): `## API contract` rows DELETE `/api/rooms/[id]/chat/[messageId]` and POST
`/api/rooms/[id]/chat/read`, the additive GET fields `deletedIds`, `deletedCursor`, `unread`, `lastReadId`; A2
(deletion reporting via `del_seq`), A3 (audit shape), A4 (deleted not unread), A6 (mark-read clamp, forward-only), A8
(lock order), A11 (older than 7 days / other room → 404), A14 (super-admin access audit row), S1, S2.
Decisions: D92, D86, R6, R7.

Orchestrator decisions (2026-12-01) on the consult's open questions:
1. A member with no read state counts every message in the 7-day window (not own, not deleted) as unread (spec formula).
2. Extracting a shared room-lock helper used by `postMessage` and `deleteMessage` is in scope (pure refactor).
3. The invisible-only-body validator fix (SIM-081 security-review) is **not** in this ticket (R4, follow-up).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | DELETE by the author (checked in or not) or an Admin (incl. D86 super-admin) clears the body and marks the message deleted; Manager/User on someone else's → 422 `not_allowed`, row unchanged; already deleted → 200, writes nothing; older than 7 days → 404 | `chat.db.test.ts` › "delete: author not checked in / Admin / super-admin ok …", "delete: Manager and User on another's message → 422 not_allowed, row unchanged", "delete: second delete → 200, no write, no audit", "delete: 404 for expired, other room, other org, unknown id"; route test "DELETE maps refusals; never 401/403 from the handler" |
| 2 | Each deletion writes one audit row (no body); posts write none | `chat.db.test.ts` › "delete: one chat.message.delete audit row; meta keys exactly messageId, authorId, own; no body text"; existing "post: writes no audit row" stays green |
| 3 | A poll with `deletedAfter` returns ids deleted since, capped at 200, within 7 days; expired rows not reported | `chat-query.test.ts` › "deletedAfter …"; `chat.db.test.ts` › "list: deletedAfter reports deletions in order and advances the cursor", "list: cap 200, next poll continues", "list: expired deleted rows not reported", "list: first load returns the room's cursor and no deletedIds" |
| 4 | Mark read never moves back (lower id = 200 no-op), clamps to the room's highest id; super-admin without member row → 200, no write | `chat.test.ts` › "parseMarkRead …"; `chat.db.test.ts` › "read: forward, lower id no-op (row unchanged), clamp to max id incl. deleted/expired, no messages → null, super-admin / no member row → no write"; route test `read/route.test.ts` |
| 5 | Unread = messages after last read id, within 7 days, not own, not deleted; 0 for a super-admin | `chat.db.test.ts` › "unread: no read state counts the whole window; excludes own, deleted, expired, other room; super-admin 0 / null" (asserted in both GET and mark-read responses) |
| 6 | Every query scoped by the token's `org` (R6); another org's room or message → 404; routes-guarded green | `chat.db.test.ts` › "org scope: DELETE / mark read / GET deletions of another org's room or message → 404, nothing written"; every new statement goes through `orgQuery` (throws without `org_id = $1`); `src/app/api/routes-guarded.test.ts` green with the two new route files |

## Ming verification after merge
None (everything is covered by unit tests and CI `pnpm test:db`; the UI arrives in SIM-082).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/chat/chat.ts` | extend `Refusal` with `422 not_allowed`; extract `lockRoom` (from L114-120) and call it in `postMessage`; add `deleteMessage`, `markRead`, `unreadState` helper; extend `listMessages` with deletions, `deletedCursor`, `unread`, `lastReadId` | Scope: delete, deletion reporting, read state, unread | No |
| `src/server/chat/chat.db.test.ts` | new `describe` blocks: delete, audit, list deletions, read, unread, org scope (.2) | Test plan (DB), R5 | No |
| `src/app/api/rooms/[id]/chat/[messageId]/route.ts` | new: `DELETE` (`withAuth`, tier `user`) | Scope: DELETE route | No |
| `src/app/api/rooms/[id]/chat/[messageId]/route.test.ts` | new route unit tests (service mocked) | R5, R7 | No |
| `src/app/api/rooms/[id]/chat/read/route.ts` | new: `POST` (`withAuth`, tier `user`) | Scope: mark read | No |
| `src/app/api/rooms/[id]/chat/read/route.test.ts` | new route unit tests (service mocked) | R5, R7 | No |
| `src/app/api/rooms/[id]/chat/route.test.ts` | GET: add `deletedAfter` pass-through case and the new response fields in the mocked value; `.1` assertions kept | contract change on GET | No |
| `src/lib/validate/chat-query.ts` | add optional `deletedAfter` to `ChatListQuery` + parsing (`0` allowed) | Scope: deletion cursor parsing | No |
| `src/lib/validate/chat-query.test.ts` | new `deletedAfter` cases | R5 | No |
| `src/lib/validate/chat.ts` | add `parseMarkRead(json)` (only; `normalizeChatBody` untouched, decision 3) | Scope: mark-read validator | No |
| `src/lib/validate/chat.test.ts` | new `parseMarkRead` cases | R5 | No |
| `src/lib/chat/types.ts` | `ChatListResponse` + `deletedIds`, `deletedCursor`, `unread`, `lastReadId`; new `ChatDeleteResponse`, `ChatMarkReadResponse` | shared DTOs for SIM-082 | No |

Not touched: `db/migrations/**` (no schema change), `src/lib/api/error.ts` (`not_allowed`, `not_found`,
`invalid_request` already exist, L19), `src/server/audit/write.ts` (used as is), `src/server/chat/sql.ts` (fragments
reused as is), `src/server/rooms/rooms.ts` (its lock-order comment from SIM-081 already covers "member → room `for
share` → per-room advisory lock → chat rows"; delete and mark read follow it), `src/lib/chat/rate.ts`.

## Data model / migration
None. Uses the SIM-081 columns (`db/migrations/20261201120000_room_chat.sql`): `chat_message.deleted_at`,
`deleted_by` (text), `del_seq` (from sequence `chat_message_del_seq`), checks `chat_message_body_check` (body `''`
when deleted) and `chat_message_deleted_check` (the three delete columns all null or all set), partial index
`chat_message_room_del_idx (org_id, room_id, del_seq) where del_seq is not null`; `chat_read` with unique
`(org_id, member_id, room_id)` and `last_read_id > 0`.

## API contract
As approved in SIM-081 `## API contract`. All `withAuth(…, { tier: "user" })`, `dynamic = "force-dynamic"`,
`Cache-Control: no-store` on 200, ids as decimal strings; non-uuid `[id]` → 404; no pool → 503 `unavailable`; the
wrapper alone answers 401/403 (R7).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/chat` (extended) | `.1` query + optional `deletedAfter=<n>`, `<n>` = `0` or `^[1-9][0-9]{0,18}$` ≤ 9223372036854775807; combines freely with `after`/`before`/`limit` | 200 `.1` fields + `deletedIds: string[]` (ascending by deletion order, ≤ 200; `[]` without `deletedAfter`), `deletedCursor: string`, `unread: number`, `lastReadId: string \| null` | 400 `invalid_request` (bad/duplicate `deletedAfter`); 404 `not_found` | any org member, D86 super-admin |
| DELETE | `/api/rooms/[id]/chat/[messageId]` | — | 200 `{ message: ChatMessageDto }` (deleted form: `body: null, deleted: true`), also when already deleted | 404 `not_found` (non-uuid room, bad message id, unknown, other room/org, older than 7 days); 422 `not_allowed` | author (checked in or not) or Admin (incl. D86 super-admin) |
| POST | `/api/rooms/[id]/chat/read` | JSON `{ "lastReadId": "<id>" }` (exactly one key, `isMessageId`), `readJson(req, 256)` | 200 `{ lastReadId: string \| null, unread: number }` | 400 `invalid_request`; 404 `not_found` | any org member; super-admin / no member row → 200 `{ lastReadId: null, unread: 0 }`, no write |

`deletedCursor` rules: with `deletedAfter` and rows → the last reported `del_seq`; with `deletedAfter` and no rows →
`deletedAfter` unchanged; without `deletedAfter` (first load) → the room's max `del_seq` (any age) or `"0"`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/chat-query.test.ts` › "deletedAfter: `0`, `5`, `9223372036854775807` accepted; `-1`, `01`, `00`, `1.5`, `abc`, `9223372036854775808`, duplicate → error (field `deletedAfter`); blank = absent; combines with `after` and with `before`" | AC3, bounds |
| › existing cases unchanged (`after=0` still refused) | regression |
| `src/lib/validate/chat.test.ts` › "parseMarkRead: `{ lastReadId: "12" }` ok; non-object, array, null, missing key, extra key, number `12`, `"0"`, `"01"`, `"-1"`, `"9223372036854775808"` → `{ ok: false }`" | AC4 |
| `src/app/api/rooms/[id]/chat/[messageId]/route.test.ts` › "non-uuid room id or bad message id (`0`, `abc`, `01`) → 404, service not called" | AC1, AC6 |
| › "200 no-store with `{ message }`; service called with scope, sub, access, tier, room id, message id" | AC1 |
| › "maps 404 and 422 `not_allowed`; never 401/403 from the handler"; "401 without a token, service not called"; "503 without a pool" | AC1, R7 |
| `src/app/api/rooms/[id]/chat/read/route.test.ts` › "non-uuid id → 404; bad JSON / shape / bad id → 400 `invalid_request`, service not called" | AC4 |
| › "200 no-store; service called with scope, sub, access, room id, lastReadId"; "404 passes through"; "401 without a token"; "503 without a pool" | AC4, R7 |
| `src/app/api/rooms/[id]/chat/route.test.ts` › GET "`deletedAfter=0` passed to the service"; "bad `deletedAfter` → 400"; 200 case value includes the four new fields | AC3 |
| `src/server/chat/chat.db.test.ts` › "delete: the author not checked in (y's message in R1) deletes; row has body '', deleted_at, deleted_by = sub, del_seq set; response deleted DTO" | AC1, S2 |
| › "delete: an Admin (tier admin, member) and a super-admin (`access: "super_admin"`, tier admin, sub without member row) delete another's message" | AC1, S1 |
| › "delete: Manager and User on another member's message → 422 `not_allowed`; row unchanged, audit count unchanged" | AC1 |
| › "delete: second delete → 200 deleted DTO; `del_seq`, `deleted_at` unchanged; audit count unchanged" | AC1 |
| › "delete: 404 and nothing written for: message older than 7 days, message of another room (same org), another org's room, another org's message id via own room, unknown id" | AC1, A11, AC6 |
| › "delete: exactly one `chat.message.delete` row (count by action), entity `room`, entity_id = room id, meta keys exactly `messageId`, `authorId`, `own` (own true for author, false for Admin); `meta::text` does not contain the body" | AC2, A3 |
| › "list: deletedAfter reports deleted ids in deletion order (not id order), cursor = last del_seq; no rows → cursor = deletedAfter; without deletedAfter → deletedIds [] and cursor = room max del_seq or "0"" | AC3, A2 |
| › "list: 201 deletions → first poll 200 ids, next poll from the returned cursor the last 1" | AC3 |
| › "list: a deleted row older than 7 days is not reported; another room's deletions are not reported" | AC3 |
| › "read: mark read stores the id; a lower id → 200 no-op (last_read_id and updated_at unchanged); a higher id than max → clamped to max (max counts a deleted and an expired row); room with no messages → `{ lastReadId: null }`, no row" | AC4, A6 |
| › "read: super-admin and a member-access sub with no member row → 200 `{ null, 0 }`, no chat_read row; unknown/other-org room → 404" | AC4, S1, AC6 |
| › "unread: no read state → all window messages of others; after mark read only newer; own, deleted, expired, other room excluded; GET and mark-read agree; super-admin GET → unread 0, lastReadId null" | AC5, A4, decision 1 |
| › existing `.1` tests stay green (post with the extracted `lockRoom`, concurrent post test) | refactor safety |

## Approach
1. **Types** (`src/lib/chat/types.ts`): add to `ChatListResponse` `deletedIds: string[]; deletedCursor: string;
   unread: number; lastReadId: string | null`; add `ChatDeleteResponse = { message: ChatMessageDto }` and
   `ChatMarkReadResponse = { lastReadId: string | null; unread: number }`.
2. **Query parser** (`src/lib/validate/chat-query.ts`): `ChatListQuery` gets `deletedAfter?: string`. New
   `SEQ_RE = /^(0|[1-9][0-9]{0,18})$/` with the same `MAX_ID` bound; same `get()` (dup → error, blank = absent);
   error field `deletedAfter`. `isMessageId` and the `after`/`before` rules stay unchanged.
3. **Mark-read validator** (`src/lib/validate/chat.ts`): `parseMarkRead(json: unknown): { ok: true; lastReadId:
   string } | { ok: false }` — plain object, exactly the key `lastReadId`, a string passing `isMessageId` (import from
   `./chat-query`, lib → lib). Do not change `normalizeChatBody` (decision 3).
4. **Server** (`src/server/chat/chat.ts`), every statement via `orgQuery` with `org_id = $1` (R6):
   a. `Refusal.status` adds nothing new (422 exists); `Refusal.code` adds `"not_allowed"`.
   b. `lockRoom(c, scope, roomId)`: the existing advisory-lock statement (L114-120) moved into a helper, key string
      `'simap.chat:' || r.id::text` unchanged; `postMessage` calls it at the same point. Pure refactor.
   c. `deleteMessage(db, scope, sub, access, tier: Tier, roomId, messageId, now = new Date())` in one `inTx`:
      1. `select id from members where org_id = $1 and sub = $2` (no lock; nothing about the member row is written);
         `memberId = access === "super_admin" ? null : row?.id ?? null`.
      2. room `for share` → absent: `Abort(404)`.
      3. `lockRoom` — must come before `nextval`, so `del_seq` commits in order per room (A2, A8).
      4. `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM} where m.org_id = $1 and m.room_id = $2 and m.id = $3::bigint
         and ${windowWhere("$4")} for update of m` → absent: `Abort(404)` (A11, other room/org).
      5. `deleted` → return `toDto(row)`: 200, no write, no audit (checked before permissions; the body is already
         cleared, so nothing leaks).
      6. `admin = atLeast(tier, "admin")` (D86 super-admin is granted Admin by the wrapper); `own = memberId !== null &&
         row.author_id === memberId`; neither → `Abort(422 not_allowed)`. No check-in required (S2).
      7. `update chat_message set body = '', deleted_at = $3::timestamptz, deleted_by = $4, del_seq =
         nextval('chat_message_del_seq') where org_id = $1 and id = $2::bigint and deleted_at is null`.
      8. `writeAudit(c, scope, { actorSub: sub, action: "chat.message.delete", entity: "room", entityId: roomId,
         meta: { messageId, authorId: row.author_id, own } })` — exactly these keys (A3; SYS-03, no body).
      9. Re-select the row with `MESSAGE_COLUMNS` and return `toDto`.
   d. `unreadState(c, scope, memberId, roomId, now)` → `{ lastReadId: string | null; unread: number }`:
      `select last_read_id::text from chat_read where org_id = $1 and member_id = $2 and room_id = $3`, then
      `select count(*)::int from chat_message m where m.org_id = $1 and m.room_id = $2 and m.id > $3::bigint and
      m.author_id <> $4 and m.deleted_at is null and ${windowWhere("$5")}` with `$3 = lastReadId ?? "0"` (decision 1,
      A4). Ids are compared in SQL as bigint, never as JS numbers.
   e. `listMessages` (signature unchanged; `q.deletedAfter` is the only new input). Order: room check (404) →
      **deletions first** → message page → member/`canPost` → `unreadState`. Deletions: with `q.deletedAfter`:
      `select m.id::text, m.del_seq::text from chat_message m where m.org_id = $1 and m.room_id = $2 and m.del_seq >
      $3::bigint and ${windowWhere("$4")} order by m.del_seq asc limit 200`; cursor = last row's `del_seq` or
      `q.deletedAfter`. Without it: `deletedIds = []`, cursor = `select coalesce(max(del_seq), 0)::text from
      chat_message where org_id = $1 and room_id = $2 and del_seq is not null`. Reading the cursor before the page
      means a delete landing in between is at worst reported again (harmless), never missed. Super-admin or no member
      row → `unread: 0, lastReadId: null` without queries. Local constant `DELETED_PAGE = 200`.
   f. `markRead(db, scope, sub, access, roomId, lastReadId, now = new Date())` in one `inTx`: member `for no key
      update` by `sub` (lock order A8) → room `for share` (404) → super-admin or no member row → return `{ lastReadId:
      null, unread: 0 }` (no write) → upsert in the select-from-subselect form:
      `insert into chat_read (org_id, member_id, room_id, last_read_id, updated_at) select o.org_id, $2::uuid,
      $3::uuid, t.v, $5::timestamptz from (select $1::uuid as org_id) o, (select least($4::bigint, max(id)) as v from
      chat_message where org_id = $1 and room_id = $3) t where o.org_id = $1::uuid and t.v is not null on conflict
      (org_id, member_id, room_id) do update set last_read_id = excluded.last_read_id, updated_at =
      excluded.updated_at where chat_read.last_read_id < excluded.last_read_id` (clamp to max id of any age, deleted
      included, A6; a lower id or an empty room writes nothing; `max(id) ≥ 1` so the `> 0` check holds) → return
      `unreadState` (re-selects the stored value). No advisory lock (no ordering requirement).
5. **Routes**:
   - `src/app/api/rooms/[id]/chat/[messageId]/route.ts`: `withAuth<{ id: string; messageId: string }>` (two-param
     pattern of `src/app/api/map-items/[key]/art/[dir]/route.ts` L13-15); `isCanonicalUuid(id)` and
     `isMessageId(messageId)` else 404 → `getPool` (503) → `deleteMessage(pool, ctx.scope, ctx.sub, ctx.access,
     ctx.tier, id, messageId)` → refusal `apiError(r.status, r.code)` → 200 `{ message }` no-store.
   - `src/app/api/rooms/[id]/chat/read/route.ts`: `isCanonicalUuid` (404) → `readJson(req, 256)` (400) →
     `parseMarkRead` (400) → `getPool` (503) → `markRead(...)` → 200 no-store. A static `read` segment next to
     `[messageId]` is fine in Next.js (static wins; methods differ anyway).
   - Model on the existing `chat/route.ts` (L1-50). Do not write the word `routes-guarded.test.ts` bans (L67) in route
     files. Pages/ui import nothing from here (R1).
6. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally with
   Postgres `pnpm test:db`.

Rules: R1 (routes → server/lib only; server files keep `import "server-only"`), R2 (no schema change), R3 (no config),
R4 (files listed; validator fix excluded), R5 (tests listed), R6 (every statement `org_id = $1` through `orgQuery`;
permissions only from `ctx.tier`/`ctx.access`), R7 (handlers return 400/404/422/503 only; refusals abort the tx before
any write — the 422 `not_allowed` check precedes the update and audit; the wrapper's A14 super-admin row is the only
pre-handler write).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: DELETE check order and lock order (member → room `for share` → advisory lock before `nextval` → message
  `for update`), already-deleted → 200 before the permission check, `tier` parameter with `atLeast(tier, "admin")`,
  `not_allowed` added to `Refusal`, audit shape with exactly three meta keys plus the meta-keys DB test, counting only
  `action = 'chat.message.delete'` rows (A14), separate `deletedAfter` regex allowing `0`, cursor rules, deletions read
  before the page on first load, `parseMarkRead` importing `isMessageId`, `readJson(req, 256)`, mark read under the
  member-row lock without the advisory lock, `::int` count, super-admin short-circuit, shared `lockRoom` (decision 2),
  additive response fields keeping `.1` signatures, route test list.
- Adapted: member row in DELETE read without a lock (consult: optional); first-load cursor = room max `del_seq` of any
  age instead of within the window (simpler, uses the partial index directly; correct because `del_seq` commits in
  order, and expired deletions above the cursor are filtered out anyway); mark-read upsert uses `do update … where
  chat_read.last_read_id < excluded.last_read_id` plus a re-select (consult's "re-select" advice) instead of
  `greatest()`, so a lower id writes no new row version (AC "no-op"); `for update of m` so the author's member row is
  not locked.
- Rejected (here): the invisible-only-body validator fix — follow-up (decision 3, R4).

## Assumptions
- A Manager or User re-deleting someone else's already deleted message gets 200 (idempotency checked before
  permission; nothing is revealed or written). Consult recommendation; consistent with spec L843.
- An Admin deleting their own message is audited with `own: true`.
- `deleted_by` stores the raw `sub` (text column, SIM-081 design); `audit_log.actor_sub` gets the same `sub` (the
  wrapper already writes super-admin subs there as uuid).
- Mark read has no server-side throttle; the "every few seconds" throttle in spec L873 is the client's job (SIM-082).
- `deletedAfter` larger than the room's current max is accepted and returned unchanged (client-supplied cursor; no
  harm).
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked 2026-12-01). SIM-082 (BACKLOG)
  depends on this ticket and will consume `src/lib/chat/types.ts`.
- Follow-up (not in this PR): invisible-only chat bodies in `normalizeChatBody` (SIM-081 security-review, yellow finding).
- Size: ~260 product lines + ~400 test lines; one cycle.

## Blocking questions
None.

## Split proposal
None (this is the second slice of SIM-081; fits one cycle).
