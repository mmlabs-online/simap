Status: READY

# Plan — SIM-081: Room chat DB and API (messages, read state, rate limit, retention)

> **Split (default, see `## Split proposal`).** This plan covers **SIM-081.1**: the whole migration (both tables,
> including the columns `.2` needs), the body validator, the rate limit, retention cleanup, **POST** and **GET (list)**.
> **SIM-081.2** (DELETE + audit, deletion reporting to pollers, mark read, unread count) is outlined at the end with its
> contract fixed here, so Ming approves the full API contract and every open point at this one gate. `.2` has no
> migration, so it is not a High path.

## Scope summary
Spec `docs/spec-v1.md` §6 PRE-08 (L828-875), quoted:
- "Each room has exactly one chat channel, org-scoped (R6). … Deleting a room (ROO-01) deletes its messages and read
  states in the same transaction."
- "Every member of the org (every tier) reads every room's channel. Only a member with an **active check-in in that
  room** (PRE-03) can post; otherwise the server refuses with 422 `not_checked_in_here`. This is a domain refusal:
  never 401/403 (R7). An Admin of another org never sees this org's chat (R6, SYS-01: 404 for another org's room)."
- "No edit. A message can be deleted by its author or by an Admin; a Manager cannot delete other members' messages
  (422 `not_allowed`). A deleted message keeps its row and position but its body is cleared … Deleting an already
  deleted message returns 200 and writes nothing (idempotent)." *(.2)*
- "Only deletions are audited (SYS-03: actor, room, message id; never the body). Posting a message writes no audit
  row." *(post part in .1, deletion audit in .2)*
- "A D86 super-admin account (Admin with no member row) reads and deletes as Admin; it cannot post (it has no
  check-in) and has no read state (unread count 0)."
- "Plain text, 1–500 characters counted in code points after NFC normalisation and trimming; an empty or too long body
  is refused with 422 (validator in `src/lib/validate/`). Newlines are kept. Emoji are allowed, including VS16 and ZWJ
  sequences (unlike the display-name rule, which rejects format characters). Other control characters are refused."
- "Rate limit per member: at most 1 message per second and 20 per minute; above that the server refuses with 429
  `too_many_messages` (a domain refusal, not an auth code; nothing is written). How the limit is counted is a plan
  choice; it must hold across requests on the single instance."
- "Messages are kept for **7 days**. Every read returns only messages with `created_at` within the last 7 days. Each
  successful POST also deletes that room's expired rows in the same transaction, bounded (about 500 rows per POST). No
  cron or background job."
- "Opening a room's chat loads the latest 50 messages. Scrolling up loads older ones (`before=<id>`, 50 per page) until
  the 7-day limit. New messages are fetched with `after=<id>`. Message ids are ordered by creation so both cursors work."
- "A message deleted after a viewer loaded it shows as 'Message deleted' for that viewer by their next poll (how the
  poll reports deletions is a plan choice)." *(.2)*
- "The server keeps one read state per (org, member, room): the id of the last message read. It is not a foreign key …
  it never moves backwards." / "Unread count for a room = messages after the member's last read id, within the 7 days,
  not their own." *(.2)*

§4 (L147-148): Chat message = "org, room, author (member), body (plain text, 1–500 code points, NFC; cleared on
delete), created at, deleted at (optional), deleted by (optional) … Id ordered by creation … Deleted with its room.
Never in exports, search, DSH or audit (only deletions are audited)." Chat read state = "org, member, room, last read
message id, updated at | Unique (org, member, room). The last read id is a plain value, not a foreign key".
SYS-03 (L659-662): "posting a room chat message is not audited; only chat deletions are (PRE-08, D92)."
Decisions: D92 (all of the above, agreed by Ming 2026-12-01), D35/D79 (UTC+7 work date for the active check-in), D78
(display-only), D86 (super-admin), R6, R7.

## Acceptance criteria → verification
SIM-081.1 (this plan):

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | POST by a member without an active check-in in that room returns 422 `not_checked_in_here` and writes nothing; auth codes come only from the wrapper (R7) | `chat.db.test.ts` › "post: refused 422 not_checked_in_here …" (no presence, other room, checked out, yesterday's open row, seat released, super-admin, no member row) each asserts 0 rows; `chat/route.test.ts` › "POST maps refusals; never 401/403 from the handler"; `routes-guarded.test.ts` stays green |
| 2 | Body: NFC, trimmed, 1–500 code points, emoji incl. ZWJ/VS16 allowed, newlines kept, other control chars refused (422) | `src/lib/validate/chat.test.ts` (all cases in Tests); `chat/route.test.ts` › "POST 422 invalid_message for a refused body, 400 invalid_request for a bad shape"; DB backstop in `schema:check` §16 |
| 3 | More than 1 msg/s or 20/min from one member → 429 `too_many_messages` (with `Retry-After`) | `src/lib/chat/rate.test.ts`; `chat.db.test.ts` › "rate: …" incl. concurrent `Promise.all`; route test asserts `Retry-After` header |
| 4 | List returns only last-7-day messages, latest 50 by default, `after`/`before` paging (deletion reporting: .2) | `chat.db.test.ts` › "list: …"; `src/lib/validate/chat-query.test.ts` |
| 5 | Expired rows of the room deleted in the POST transaction (bounded 500), no cron | `chat.db.test.ts` › "retention: …" |
| 6 | Every query scoped by the token's `org` (R6); another org's room → 404; deleting a room removes its messages and read states; chat not in exports, search or dashboard | `chat.db.test.ts` › "org scope: …", "cascade: deleteRoom removes chat_message and chat_read"; `schema:check` §2 catalogue + §16; reviewer greps `chat_message\|chat_read` → only `db/migrations/*_room_chat.sql`, `scripts/schema-check.mjs`, `src/server/chat/**`, `db/migrations/README.md` |
| 7 | Posts are not audited | `chat.db.test.ts` › "post writes no audit row" (audit count unchanged) |
| 8 | Migration is forward-only, expand-only, passes the org rule | `pnpm migrate:smoke`, `pnpm schema:check` (§1 "later run applies room_chat", §2, §16) against the local DB |

SIM-081.2 criteria (DELETE/audit/idempotency, deletion report, read state forward-only, unread) are listed in
`## Split proposal` with their tests.

## Ming verification after merge
- After deploy: on production, check in to a room, post one message with the browser dev tools / `curl` and the token
  (UI arrives in SIM-082), and read it back with GET. Optional; everything else is covered by CI `test:db`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261201120000_room_chat.sql` | new: `chat_message`, `chat_read`, sequence `chat_message_del_seq`, indexes | Scope: schema for both slices (one migration) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | add a "Room chat (SIM-081)" bullet (bigint id exception to the uuid rule, cascade, retention) | doc convention, every migration is listed | No |
| `scripts/schema-check.mjs` | §1 add `"1 later run applies room_chat"` after L181-184; new §16 after §15 (L1280+) | migration check (see Data model) | No |
| `src/lib/validate/chat.ts` | new: `parseChatPost(json)`, `normalizeChatBody(v)` | Scope: validator in `src/lib/validate/` | No |
| `src/lib/validate/chat.test.ts` | new unit tests | R5 | No |
| `src/lib/validate/chat-query.ts` | new: `parseChatListQuery(params)` (`after`/`before`/`limit`), `isMessageId` | cursor parsing, model `device-history-query.ts` | No |
| `src/lib/validate/chat-query.test.ts` | new unit tests | R5 | No |
| `src/lib/chat/rate.ts` | new: pure `decideChatRate(recent: Date[], now: Date)` + `CHAT_LIMITS` (1/s, 20/min, 500 code points, 7 days, 50 page, 500 cleanup) | rate-limit logic unit-testable | No |
| `src/lib/chat/rate.test.ts` | new unit tests | R5 | No |
| `src/lib/chat/types.ts` | new: `ChatMessageDto`, `ChatListResponse`, `ChatPostResponse` | shared DTOs for SIM-082 (ui → lib allowed) | No |
| `src/server/chat/chat.ts` | new: `postMessage`, `listMessages` (+ `Refusal`/`Result`/`Abort`/`inTx` copied from presence pattern) | Scope: server logic | No |
| `src/server/chat/sql.ts` | new: shared SQL fragments (message columns, window predicate, author join) | keep `chat.ts` readable; reused by .2 | No |
| `src/server/chat/chat.db.test.ts` | new DB integration tests | Test plan (DB) | No |
| `src/app/api/rooms/[id]/chat/route.ts` | new: `GET`, `POST` (both `withAuth`, tier `user`) | Scope: route handlers | No |
| `src/app/api/rooms/[id]/chat/route.test.ts` | new route unit tests (server fns mocked, pattern `me/presence/route.test.ts`) | status/code mapping, `Retry-After`, no-store | No |
| `src/lib/api/error.ts` | add `"not_checked_in_here"`, `"too_many_messages"`, `"invalid_message"` to `API_ERROR_CODES` (L1-75) | closed code list | No |
| `src/server/rooms/rooms.ts` | **comment only**: add the chat step to the lock-order comment (L214-225) | lock order is documented there | No |

Not touched: `src/server/rooms/rooms.ts` `deleteRoom` logic (cascade does the work), `delete-impact` (chat never
blocks a room delete), exports/search/dashboard, dev seed (`scripts/schema-check.mjs` seed-count list L214-228 stays
unchanged; chat is not seeded).

## Data model / migration
`db/migrations/20261201120000_room_chat.sql` — expand-only: two new tables and a sequence; nothing existing is
altered, so the previous image keeps working and rollback to it is safe (it ignores the tables). Forward-only, no down
file (README). No `begin`/`commit`.

```sql
-- SIM-081 (PRE-08, D92): room chat. Expand-only. Ids are bigint identity (not uuid) because the spec needs ids ordered
-- by creation for the after/before cursors; the server serialises writes per room so ids commit in order.
-- Room FKs cascade (deleting a room deletes its messages and read states, ROO-01); the author/member FKs have no
-- cascade (members are never deleted). Never read by exports, search or the dashboard (D78/D92).
create sequence chat_message_del_seq as bigint;   -- deletion order, read by the poll (SIM-081.2)

create table chat_message (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  room_id uuid not null,
  author_id uuid not null,
  body text not null,                 -- '' once deleted
  created_at timestamptz not null default now(),
  deleted_at timestamptz null,
  deleted_by text null,               -- actor sub (super-admin has no member row), like audit_log.actor_sub
  del_seq bigint null,                -- nextval('chat_message_del_seq') at delete time
  constraint chat_message_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_message_author_fkey foreign key (org_id, author_id) references members (org_id, id),
  constraint chat_message_body_check check (
    (deleted_at is null and char_length(body) between 1 and 500) or (deleted_at is not null and body = '')),
  constraint chat_message_deleted_check check (
    (deleted_at is null) = (deleted_by is null) and (deleted_at is null) = (del_seq is null))
);
create index chat_message_room_idx on chat_message (org_id, room_id, id);
create index chat_message_author_time_idx on chat_message (org_id, author_id, created_at);
create index chat_message_room_del_idx on chat_message (org_id, room_id, del_seq) where del_seq is not null;

create table chat_read (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  room_id uuid not null,
  last_read_id bigint not null,       -- plain value, not a FK (messages expire)
  updated_at timestamptz not null default now(),
  constraint chat_read_org_member_room_key unique (org_id, member_id, room_id),
  constraint chat_read_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint chat_read_room_fkey foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade,
  constraint chat_read_last_read_check check (last_read_id > 0)
);
create index chat_read_room_idx on chat_read (org_id, room_id);
```
- `chat_message_room_idx` serves latest-50, `before`, `after`, the unread count and the cleanup (oldest ids first);
  `chat_message_author_time_idx` serves the per-member rate-limit query; `chat_read_room_idx` serves the room cascade.
- Catalogue rules (`schema-check.mjs` L188-208): both tables have `org_id not null`; every FK starts with `org_id` on
  both sides; the only unique key besides PKs (`chat_read_org_member_room_key`) starts with `org_id`. No `(org_id, id)`
  unique key on `chat_message`: nothing references it.
- `schema-check.mjs` §16 "room chat (SIM-081)" (pattern of §14 presence, L1188-1278), each with `tx()`/`refused()`:
  valid message accepted; empty body refused (23514 `chat_message_body_check`); 501-code-point body refused (same);
  500 code points of a 2-UTF-16-unit emoji accepted; deleted row with non-empty body refused; `deleted_at` without
  `deleted_by`/`del_seq` refused (23514 `chat_message_deleted_check`); explicit `id` insert refused (428C9,
  `generated always`); cross-org room refused (23503 `chat_message_room_fkey`); cross-org author refused (23503
  `chat_message_author_fkey`); duplicate `chat_read` (org, member, room) refused (23505
  `chat_read_org_member_room_key`); `last_read_id = 0` refused (23514); cross-org `chat_read` member refused (23503);
  deleting a seat-less room (created in the check) cascades both tables (counts 0). Clean up rows after each check as
  §14 does.

## API contract
Path by room uuid (existing convention, `rooms/[id]/…`), not by room code. All responses `Cache-Control: no-store`,
JSON ids as **decimal strings** (bigint). Times ISO UTC (`ISO` from `src/server/requests/requests.ts` L54).
All routes `withAuth(…, { tier: "user" })`, `export const dynamic = "force-dynamic"`; non-uuid `[id]` → 404
`not_found`; no pool → 503 `unavailable`. The wrapper alone answers 401/403/`org_required`/`member_deactivated` (R7).

`ChatMessageDto = { id: string; author: { memberId: string; displayName: string; pixelLook: PixelLook | null };
createdAt: string; body: string | null; deleted: boolean }` (`body` null iff `deleted`; the "Message deleted" text is
UI copy in SIM-082, D36).

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/chat` *(.1)* | query: optional `after=<id>` or `before=<id>` (not both), `limit` 1–50 (default 50). `<id>` = `^[1-9][0-9]{0,18}$`, ≤ 9223372036854775807 | 200 `{ roomId, messages: ChatMessageDto[] (ascending id), hasMore, canPost }`; `.2` adds `deletedIds: string[]`, `deletedCursor: string`, `unread: number`, `lastReadId: string \| null` (additive) | 400 `invalid_request` (bad/duplicate/both cursors, bad limit); 404 `not_found` (no such room in the token's org) | any org member (every tier) and D86 super-admin |
| POST | `/api/rooms/[id]/chat` *(.1)* | JSON `{ "body": string }` (exactly one key), `readJson(req, 4096)` | 201 `{ message: ChatMessageDto }` | 400 `invalid_request` (not JSON / wrong shape / over 4 KiB); 422 `invalid_message` (empty, > 500 code points, refused character); 404 `not_found`; 422 `not_checked_in_here` (no member row, super-admin, or no active check-in in this room); 429 `too_many_messages` + `Retry-After: <s>` | member with an active check-in in this room |
| DELETE | `/api/rooms/[id]/chat/[messageId]` *(.2)* | — | 200 `{ message: ChatMessageDto }` (deleted form), also when already deleted | 404 `not_found` (bad id, other room/org, or older than 7 days); 422 `not_allowed` (not author and not Admin) | author (checked in or not) or Admin (incl. D86 super-admin) |
| POST | `/api/rooms/[id]/chat/read` *(.2)* | JSON `{ "lastReadId": "<id>" }` | 200 `{ lastReadId: string \| null, unread: number }` | 400 `invalid_request`; 404 `not_found` | any org member; super-admin / no member row → 200 `{ lastReadId: null, unread: 0 }`, no write |

POST order of checks (one transaction; any refusal rolls back, so nothing is written):
validate shape (400) → validate body (422 `invalid_message`) → [tx] lock own member row `for no key update` by `sub`
(may be absent) → room `for share` (absent → 404) → no member row or `ctx.access === "super_admin"` → 422
`not_checked_in_here` → per-room advisory lock → active check-in in this room (absent → 422 `not_checked_in_here`) →
rate limit (429) → insert → bounded cleanup → return DTO (Approach step 6). So another org's room is always 404, even
for a super-admin.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/chat.test.ts` › keeps Vietnamese diacritics ("Chào cả nhà, ăn trưa không?") unchanged | AC2, domain focus |
| › NFD input ("Tiếng Việt" decomposed) comes back NFC; a body of 500 NFC code points whose NFD form is longer is accepted | AC2 |
| › emoji allowed: ZWJ family 👨‍👩‍👧, VS16 ❤️, skin tone 👍🏽, keycap 1️⃣, England flag (tag sequence U+E0067…U+E007F) | AC2 |
| › 500 code points accepted, 501 refused `too_long`; 250 × 😀 (500 UTF-16 units) accepted | AC2 |
| › empty, spaces only, "\n\n" only → `empty`; leading/trailing whitespace trimmed | AC2 |
| › "a\nb" kept; "a\r\nb" and "a\rb" → "a\nb" | AC2 |
| › refused `invalid_char`: NUL, U+0007, inner TAB, U+007F, U+0085 (C1), U+200B, U+202E, U+2066, inner U+FEFF, U+2028, lone surrogate "\uD800" | AC2 |
| › `parseChatPost`: non-object, missing `body`, non-string `body`, extra key → shape error | AC2 (400) |
| `src/lib/validate/chat-query.test.ts` › no params → limit 50; `after`/`before` valid; both → error; `0`, `-1`, `01`, `1.5`, `abc`, `9223372036854775808`, duplicate param → error; `9223372036854775807` ok; `limit` 0/51/`x` → error, 1 and 50 ok; blank param = absent | AC4, pagination bounds |
| `src/lib/chat/rate.test.ts` › [] → allow; one at now−999 ms → refuse, retryAfterS 1; one at now−1000 ms → allow; 19 in the last minute → allow; 20 → refuse, retryAfterS = ceil(oldest + 60 s − now) (min 1); a row exactly 60 s old does not count | AC3 |
| `src/app/api/rooms/[id]/chat/route.test.ts` › GET non-uuid id → 404; bad query → 400; ok → 200 no-store, service called with `ctx.scope` | AC4, AC6 |
| › POST bad JSON/shape → 400 `invalid_request`; refused body → 422 `invalid_message`, service not called | AC2 |
| › POST maps service refusals (404, 422 `not_checked_in_here`, 429 `too_many_messages` with `Retry-After`); ok → 201; never 401/403 from the handler | AC1, AC3, R7 |
| `src/server/chat/chat.db.test.ts` › post: checked-in member posts; row stored, ids increase across sequential posts | AC1 |
| › post: refused 422 `not_checked_in_here` and 0 rows for: no presence; active in another room; checked out today; yesterday's open row (UTC+7 work date, D79) ; seat released (occupant changed); `access: "super_admin"` without a member row; member-access sub with no member row | AC1, spec-draft points |
| › org scope: other org's room id → 404 and 0 rows; unknown room → 404; GET of another org's room → 404 | AC6, R6 |
| › rate: 2nd post 500 ms later → 429 (retryAfterS 1), 0 new rows; 1000 ms later → ok; 20 posts 2 s apart then 21st within the minute → 429; concurrent `Promise.all` of 2 posts at the same `now` → one 201, one 429; rate counts across rooms | AC3 |
| › retention: 600 expired rows in room A + 3 in room B + fresh rows; one post deletes exactly 500 of A's expired rows, B and fresh rows untouched; next post deletes the remaining 100; a refused post (422/429) deletes nothing | AC5 |
| › list: latest 50 ascending with `hasMore` true at 51+; `before` pages older to the 7-day limit; `after` returns newer ascending; a row at exactly now−7 d excluded, now−7 d+1 s included; other room's messages excluded; a deleted row (set by SQL) → `body: null, deleted: true`; author `displayName`/`pixelLook`; deactivated author keeps the name | AC4 |
| › list: `canPost` true only for an active check-in in this room; false for super-admin and other rooms | spec-draft points |
| › post writes no audit row (`auditCount` unchanged) | AC7 |
| › cascade: `deleteRoom(..., force=true)` removes the room's `chat_message` and `chat_read` rows (rows inserted by SQL), other room untouched | AC6 |
| `scripts/schema-check.mjs` §16 (listed under Data model) | AC8 |

## Approach
1. **Migration** as above; README bullet. Run `pnpm migrate:smoke` and `pnpm schema:check` locally (R2).
2. **Error codes**: add the three codes to `src/lib/api/error.ts`.
3. **Validator** `src/lib/validate/chat.ts` (pure, lib → lib):
   - `parseChatPost(json: unknown)`: `{ ok: true, raw: string } | { ok: false }` — plain object with exactly the key
     `body` of type string.
   - `normalizeChatBody(v: string)`: `{ ok: true, value } | { ok: false, reason: "empty" | "too_long" | "invalid_char" }`.
     Steps: `\r\n` and lone `\r` → `\n`; `normalize("NFC")`; `trim()`; refuse if it matches
     `(?!\n)\p{Cc}` or `\p{Cs}` or `\p{Zl}`/`\p{Zp}` or a `\p{Cf}` other than U+200D (ZWJ) and U+E0020–U+E007F (emoji
     tag characters); count `[...s].length`: 0 → `empty`, > 500 → `too_long`. VS16 (U+FE0F, Mn) and keycap (U+20E3,
     Me) need no exception. The reason is for SIM-082's client-side hint; the API answers one code `invalid_message`.
4. **Pure helpers**: `src/lib/chat/rate.ts` `decideChatRate(recent, now)` → `{ ok: true } | { ok: false,
   retryAfterS }` and `CHAT_LIMITS`; `src/lib/validate/chat-query.ts` (model `device-history-query.ts` L11-38); ids
   stay strings and are compared with `BigInt` only for the upper bound; `src/lib/chat/types.ts`.
5. **Server** `src/server/chat/chat.ts` (`import "server-only"` first, R1). Copy the `Refusal`/`Result`/`Abort`/`inTx`
   pattern from `src/server/presence/presence.ts` L19-52 (codes `not_found`, `not_checked_in_here`,
   `too_many_messages`, + `retryAfterS`). Every statement through `orgQuery` with `org_id = $1` (R6); the insert uses
   the select-from-subselect form of `presence.ts` L160-162 (orgQuery guard). All times come from one injected
   `now: Date = new Date()` passed as `$n::timestamptz` (insert sets `created_at` explicitly; window
   `created_at > $now - interval '7 days'`; cleanup `created_at <= $now - interval '7 days'`), so tests control time.
6. **`postMessage(db, scope, sub, access, roomId, body, now)`** in one `inTx`:
   a. `select id from members where org_id = $1 and sub = $2 for no key update` (same lock as `lockOwnMember`,
      presence.ts L81-93; serialises one member's posts so the rate count is race-free). Remember `memberId` or null;
      treat `access === "super_admin"` as null.
   b. `select id from rooms where org_id = $1 and id = $2 for share` → none: 404 (blocks a concurrent `deleteRoom`).
   c. memberId null → 422 `not_checked_in_here`.
   d. `select pg_advisory_xact_lock(hashtextextended('simap.chat:' || r.id::text, 0)) from rooms r where r.org_id = $1
      and r.id = $2` — serialises chat writes per room so identity ids (and `.2`'s `del_seq`) commit in id order and
      an `after` poller never skips a lower id committed late.
   e. active check-in: `select 1 from ${PRESENCE_FROM} where p.org_id = $1 and p.member_id = $2 and s.room_id = $3
      and ${activeWhere("$4")}` with `today = workDateUtc7(now)` (reuse `src/server/presence/sql.ts`,
      `@/lib/presence/work-date`) → none: 422 `not_checked_in_here`.
   f. rate: `select created_at from chat_message where org_id = $1 and author_id = $2 and created_at > $3 - interval
      '1 minute' order by created_at desc limit 20` → `decideChatRate` → refuse 429 with `retryAfterS`.
   g. insert (`returning id`), then cleanup: `delete from chat_message where org_id = $1 and id in (select id from
      chat_message where org_id = $1 and room_id = $2 and created_at <= $3 - interval '7 days' order by id limit 500
      for update skip locked)`.
   h. return the DTO (join `members` for `display_name`, `pixel_look`). No audit (SYS-03 exception).
7. **`listMessages(db, scope, sub, access, roomId, q, now)`** (no transaction needed): room exists (404); default/
   `before`: `order by id desc limit $limit+1` then reverse; `after`: `id > $after order by id asc limit $limit+1`;
   all with `room_id` and the 7-day window; `hasMore` = more rows in the requested direction. `canPost` = member row
   found, `access === "member"`, and the step 6e query matches. Deleted rows → `body: null, deleted: true`.
8. **Route** `src/app/api/rooms/[id]/chat/route.ts` modelled on `rooms/[id]/presence/route.ts` (L1-22): `isCanonicalUuid`
   → 404; `getPool` → 503; POST: `readJson(req, 4096)` failure → 400; `parseChatPost` → 400; `normalizeChatBody` → 422
   `invalid_message`; service; 429 sets `Retry-After` by hand as `members/sync/route.ts` L83-86 does; 201 with
   `no-store`. No `syncProviderCheckIns` call (A9). Never write the word that `routes-guarded.test.ts` bans in the route
   file. Pages/ui import nothing from here (R1; `pnpm check:layers`).
9. **Lock-order comment** in `src/server/rooms/rooms.ts` L214-225: add "chat writers: member `for no key update` →
   room `for share` → per-room advisory xact lock → chat rows".
10. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally with Postgres
    `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db`. Manual: post / list with the dev token.

Rules: R1 (layers above), R2 (expand-only new migration), R3 (no config), R4 (files listed), R5 (tests listed), R6
(every query `org_id = $1`, roles only from `ctx.tier`/`ctx.access`), R7 (handlers return only 400/404/422/429/503;
all refusals before any write; the transaction rolls back on refusal).

## Specialist input used
- **database-optimizer**: adopted bigint identity id, both table shapes, cascade on room FKs / no cascade on member
  FKs, `chat_read_room_idx` for the cascade, `del_seq` + partial index for deletion reporting (option b), rate limit
  counted from `chat_message` (deleted rows count), injected `now` used for window and cleanup, `skip locked` cleanup,
  per-room advisory lock for commit-ordered ids, forward-only `greatest()` upsert for read state (.2), test list.
  Rejected: optional `unique (org_id, id)` on `chat_message` (no FK targets it; extra index on every insert);
  `id desc` index direction (a btree scans both ways); separate `pg_advisory_xact_lock` per member (the member-row
  `for no key update` already serialises and matches presence).
- **api-platform-engineer**: adopted `[id]` uuid path (no `[code]` segment exists), route split `chat`, `chat/[messageId]`,
  `chat/read`, wrapper/`orgQuery`/`readJson`/`Retry-After` patterns, 400 for malformed shape vs 422 for refused body,
  member-row lock for the rate limit, pure rate decision in `src/lib/chat/`, super-admin → `canPost:false`, `unread:0`,
  `lastReadId:null`, mark read → 200 no-op, check order, `no-store`. Rejected: `since=<serverTime>` deletion cursor
  (clock/tie issues; `del_seq` is exact); audit `entity: "chat_message"` with the message id as `entity_id` (column is
  uuid, see A3).

## Assumptions
Defaults picked for the consultants' open questions — **Ming confirms at the gate**:
- **A1 Message id type**: `bigint generated always as identity`, sent as a decimal string in JSON. Global sequence
  across orgs (an id reveals the approximate total message volume, not content; accepted).
- **A2 Deletion reporting to pollers (.2)**: `del_seq` from a dedicated sequence, set at delete time. Every GET
  returns `deletedCursor` (the room's max `del_seq` seen, "0" if none); a poll sends `deletedAfter=<cursor>` and gets
  `deletedIds` (ids in the 7-day window with `del_seq > deletedAfter`, ascending, at most 200; the returned cursor is
  the last one reported so the next poll continues). Deletes take the same per-room advisory lock, so `del_seq`
  commits in order. Expiry is not a deletion event.
- **A3 Audit for deletions (.2)**: `action: "chat.message.delete"`, `entity: "room"`, `entityId: <room uuid>`,
  `meta: { messageId: "<id>", authorId: "<member uuid>", own: boolean }`; never the body. Matches SYS-03 "actor, room,
  message id" and fits the uuid `audit_log.entity_id` (init.sql L215) without a schema change.
- **A4 Deleted messages in unread (.2)**: not counted (`deleted_at is null` in the count).
- **A5 Refused-body code**: one new code 422 `invalid_message` (validator reason kept for the UI hint). Malformed
  JSON / wrong shape stays 400 `invalid_request` (existing convention).
- **A6 Mark read above the newest id (.2)**: clamp to the room's current max message id (any age, deleted included);
  never lower the stored value (`greatest()`); an id ≤ stored, or a room with no messages, is a 200 no-op returning the
  current state.
- **A7 Route path**: `/api/rooms/[id]/chat…` by room uuid (ticket allowed "the path the plan picks").
- **A8 Lock choice**: member row `for no key update` (rate limit) → room `for share` → per-room
  `pg_advisory_xact_lock` (id commit order) → message row `for update` (delete, .2). Posts to one room serialise
  (fine at this size).
- **A9** POST/GET do not call `syncProviderCheckIns`; the check-in rule reads current presence rows (provider
  check-ins arrive through the presence poll).
- **A10** Rate limit is per member across all rooms, counts deleted messages, and is computed from `chat_message`
  rows (no new table, survives restarts). `Retry-After` is whole seconds, min 1.
- **A11** A message older than 7 days cannot be deleted (404, it is outside every read); DELETE of a message of
  another room of the same org → 404.
- **A12** The message DTO carries `author.pixelLook` so SIM-082 draws the avatar head (POR-06) without another call;
  no email in the DTO (SIM-050).
- **A13** Tab and other C0/C1 controls are refused (spec: "Other control characters are refused"); bidi
  overrides/isolates, U+200B, U+FEFF and U+2028/2029 are refused; ZWJ and emoji tag characters are the only allowed
  format characters. No idempotency key on POST: a client retry after a network error may duplicate a message
  (acceptable for chat; follow-up if needed).
- **A14** A super-admin POST/DELETE still gets the wrapper's `access.super_admin` audit row (with-auth.ts L99-110)
  even when the handler then refuses; that is the D86 access trail, not a chat audit.

Spec-draft points to confirm at the gate (ticket "Risks / open questions"):
- **S1** A D86 super-admin (`ctx.access === "super_admin"`, no member row) **reads** every room's chat and **deletes**
  as Admin, **cannot post** (422 `not_checked_in_here`, also when its `sub` happens to have a member row), and has no
  read state (`unread: 0`, `lastReadId: null`, mark read is a 200 no-op).
- **S2** The **author may delete their own message without being checked in** (only the 7-day window and room/org
  scope apply). A deactivated author cannot (the wrapper answers 403 `member_deactivated`).
- **S3** How the poll reports deletions = A2.

Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. `src/lib/api/error.ts` is a shared list; SIM-020.1
and SIM-079.2 (BACKLOG) may add codes later (trivial rebase). The board row for SIM-082 should depend on SIM-081.2
once split (orchestrator).

## Blocking questions
None.

## Split proposal
Default: split. The whole ticket is roughly 1,100 changed lines of product code plus ~900 of tests; one slice would
far exceed one implement/review cycle.

- **SIM-081.1 (this plan, Gate plan-approval, High path: migration)** — migration for both tables (incl. `del_seq` and
  `chat_read`), README, schema-check §16, validator, query parser, rate decision, DTO types, `postMessage`,
  `listMessages`, `GET`/`POST /api/rooms/[id]/chat`, error codes, tests above. Est. ~550 product lines + ~650 test
  lines.
- **SIM-081.2 (Gate none: no migration, no High path; planned after .1 merges)** — files: `src/server/chat/chat.ts`
  (add `deleteMessage`, `markRead`, unread/deletions in `listMessages`), `src/app/api/rooms/[id]/chat/[messageId]/route.ts`
  (DELETE), `src/app/api/rooms/[id]/chat/read/route.ts` (POST), `src/lib/validate/chat-query.ts` (`deletedAfter`),
  `src/lib/validate/chat.ts` (`parseMarkRead`), `src/lib/chat/types.ts`, tests. Contract as in `## API contract`,
  defaults A2-A4, A6, A11, S1-S2. Acceptance criteria (from the ticket):
  - DELETE by the author or an Admin clears the body and marks the message deleted; a Manager deleting someone else's
    message gets 422 `not_allowed`; deleting an already deleted message returns 200 and writes nothing; each deletion
    is audited, posts are not — `chat.db.test.ts` › "delete: author (not checked in) / Admin / super-admin ok; Manager
    and User on others' → 422 not_allowed, row unchanged; second delete → 200, audit count unchanged; audit meta has
    no body".
  - Poller learns of deletions — `chat.db.test.ts` › "list: deletedAfter returns ids deleted since, capped at 200,
    cursor advances; expired rows not reported".
  - Read state forward-only; unread = after last read id, within 7 days, not own, not deleted — `chat.db.test.ts` ›
    "read: lower id no-op, clamp to max id, super-admin no write; unread excludes own, deleted, expired".
  - Unit: `chat-query.test.ts` (`deletedAfter`), `chat.test.ts` (`parseMarkRead`), route tests for both new routes.
