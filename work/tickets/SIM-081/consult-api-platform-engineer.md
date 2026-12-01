# SIM-081 consult — api-platform-engineer

## Findings

**Routes address rooms by UUID `[id]`, not code.** Existing room routes are `src/app/api/rooms/[id]/{route,presence,seats,layout,delete-impact}/route.ts`. There is no `[code]` segment. The ticket's `rooms/[code]/chat` is wrong. Use `src/app/api/rooms/[id]/chat/...`. Reference handler: `rooms/[id]/presence/route.ts`. It reads `const { id } = await route.params`, returns `apiError(404,"not_found")` if `!isCanonicalUuid(id)`, takes the pool from `getPool()`, answers 503 `unavailable` if there is none, and calls a server fn `(pool, ctx.scope, ...)`. It returns `Response.json(value, {headers:{"Cache-Control":"no-store"}})`. The wrapper is `withAuth<{id:string}>(fn, {tier:"user"})`, with `export const dynamic = "force-dynamic"`.

**Auth wrapper (`src/server/http/with-auth.ts`).**
- It owns every 401/403 code: `unauthenticated`, `org_required`, `forbidden`, `member_deactivated`. It also owns the 503 `unavailable` and 500 `internal` answers, which cover the memberGate failing closed.
- The handler receives `ctx = {sub, email, org, tier, access: "member"|"super_admin", scope}`. `ctx.scope` is the only way to reach org data, through `orgQuery(db, scope, sql, params)`. The SQL must contain `org_id = $1` and the scope org is bound as `$1`.
- For super-admin non-GET requests the wrapper already writes the `access.super_admin` audit row before the handler runs. A super-admin DELETE therefore already gets that row. It does not replace the chat-deletion audit row.
- Every export must be `withAuth(...)`. `src/app/api/routes-guarded.test.ts` globs every `route.ts` and checks the `WITH_AUTH_MARK` marker on each exported method. It also requires at least one method export per file, and it forbids the word "authorization" anywhere in a route file's text. So the new chat routes need no test change. They are covered automatically as long as they are wrapped and the word "authorization" appears nowhere in them, comments included. A plan item can say "routes-guarded stays green" and add nothing.

**Error shape (`src/server/http/respond.ts`, `src/lib/api/error.ts`).**
- `apiError(status, code)` returns `{error:{code}}` with no message and `Cache-Control: no-store`.
- `ApiErrorCode` is a closed list (`API_ERROR_CODES`). Add the new codes there: `not_checked_in_here`, `too_many_messages`, and possibly `invalid_body`. `not_allowed`, `not_found` and `invalid_request` already exist.
- `rate_limited` already exists (used by members/sync, with `Retry-After` set by hand on the response, `res.headers.set("Retry-After", ...)`). `too_many_messages` is a separate code as the spec says.

**Existing patterns to copy.**
- Body: `readJson(req)` from `src/server/request/read-json.ts` requires `application/json` and caps at 16 KiB by default while streaming. The default is enough: 500 code points is at most 2 KB in UTF-8 plus the JSON overhead. Pass an explicit smaller cap such as 4096 if you want a tight limit. Failure maps to `apiError(400,"invalid_request")`.
- Validators live in `src/lib/validate/*` and return `{ok:true,value}` or `{ok:false}`. Existing handlers map any validator failure to 400 `invalid_request`, for example `validateCheckIn` in `me/presence`. The spec and ticket want **422** for an empty, too-long or control-character body. That is a deviation from the existing 400 convention, so decide it on purpose (see Recommendations).
- Query parsing: `parseDeviceHistoryQuery(searchParams)` in `src/lib/validate/device-history-query.ts` is the model for `after`/`before`/`limit`. A bad query gives 400 `invalid_request`.
- Transactions and refusals: `src/server/presence/presence.ts` uses `withTx`, an `Abort` class carrying a `Refusal`, and an `inTx` helper returning `{ok:true,value}` or `{ok:false,status,code}`. The route then does `apiError(r.status, r.code)`.
- The active check-in rule is exactly `activeWhere` in `src/server/presence/sql.ts`: today's open presence row (`work_date = $today::date`, `checked_out_at is null`) whose seat is still held (`s.occupant_id = p.member_id`). Join with `PRESENCE_FROM` and use `s.room_id = $room`. Today comes from `workDateUtc7(now)` (`@/lib/presence/work-date`). Reuse it, do not re-implement it. Note that `syncProviderCheckIns` is called before presence reads. Decide whether POST needs it too. It is probably not needed, since the check-in rule is evaluated on current rows.
- Member lookup and locking: `lockOwnMember` (`select id,status from members where org_id=$1 and sub=$2 for no key update`) serialises one member's writes. A chat POST can use the same lock to make the rate-limit count race-free across concurrent requests (one instance, but concurrent requests). It is private to presence.ts, so the plan should either export a shared helper or copy it.
- Audit: `writeAudit(db, scope, {actorSub, action, entity, entityId, meta})` from `src/server/audit/write.ts`, called inside the delete transaction. Suggested `action: "chat.message.delete"`, `entity: "chat_message"`, `entityId`: the message id, `meta: {roomId}`. The actor is `ctx.sub`. Never put the body in `meta`. Check whether `entity_id` is uuid-typed. The insert casts `$5::uuid`, so the message id must be a uuid or the id will not fit. See the id question under Risks.
- Role and tier checks: `ctx.tier` ("user" | "manager" | "admin") is passed into server functions, for example `assignDevice(pool, ctx.scope, ctx.sub, ctx.tier, ...)`. `atLeast(ctx.tier,"admin")` is the Admin test. Roles come only from the token and `org_roles` through the wrapper (R6). Do not re-derive them.

## Recommendations

Paths and methods, all `withAuth(..., {tier:"user"})` so every org member reads:
- `GET /api/rooms/[id]/chat?after=<id>&before=<id>&limit=` in `src/app/api/rooms/[id]/chat/route.ts`.
- `POST /api/rooms/[id]/chat` in the same file, body `{ "body": string }`.
- `DELETE /api/rooms/[id]/chat/[messageId]` in `chat/[messageId]/route.ts`. Tier is `user`. The author-or-Admin rule is domain logic, so a Manager or User deleting someone else's message gets 422 `not_allowed` (not 403, R7).
- `POST /api/rooms/[id]/chat/read` in `chat/read/route.ts`, body `{ "lastReadId": <id> }`. It is a PUT-like forward-only advance, so POST or PUT both work. Follow the `requests/mine/seen` precedent for the sub-route naming.

The cursor type needs a plan decision (see Open questions). The spec says "id ordered by creation", which suggests a bigint identity or a monotonic id. A `bigserial` id works for `after`/`before`, and the read cursor is a plain value. JSON must carry it as a string, since bigint overflows JS numbers beyond 2^53. The audit `entity_id` column is uuid, so a bigint id needs either a uuid `public_id` column or a meta field plus a null `entityId`.

Response shapes (camelCase like presence DTOs, ISO UTC strings via the `ISO` format from `requests.ts`):
- GET returns:
  ```
  {
    roomId,
    messages: [{ id, memberId, displayName, createdAt, body | null, deleted: boolean }],
    hasMore: boolean,
    deletedIds: [id],
    unread: number,
    canPost: boolean,
    lastReadId: id | null
  }
  ```
  - The default (no cursor) returns the latest 50 in ascending order. `before=<id>` returns up to 50 older, still ordered ascending. `after=<id>` returns newer ones. Use `limit` 1..50 with a default of 50, and refuse both cursors together with 400 `invalid_request`. All rows are restricted to `created_at > now() - interval '7 days'`. A deleted message is returned with `body: null, deleted: true`, so "Message deleted" stays a UI string in `src/ui/copy/`.
  - To report deletions to a poller, add `deletedAt` set on delete, and make the poll `after=<id>` also take `since=<ISO of last poll>` or, simpler, `deletedSince`. The server returns `deletedIds` for rows with `deleted_at > since` in the 7-day window and `id <= cursor`. The client sends the `serverTime` it received last time, so no client clock is trusted. Return `serverTime` in the response for that. The alternative of re-sending the last 50 on every poll is simpler but heavy.
  - `canPost` is true only when the caller has a member row and an active check-in in this room (same `activeWhere` query). `unread` is the count of messages with `id > lastReadId`, within 7 days, not deleted, `member_id <> self`. Decide explicitly whether deleted messages count as unread (recommend: not counted).
  - Super-admin (`ctx.access === "super_admin"` with no member row): reads normally, `canPost:false`, `unread:0`, `lastReadId:null`. Skip the member lookup instead of treating a missing row as an error. This is not the `no_linked_member` 422 that presence uses. A normal member with no member row cannot exist behind the memberGate in practice, but a user-tier token with no member row should be handled the same way as super-admin. Treat "no member row" as the single condition, not `access` alone.
- POST: 201 or 200 with `{ message: {...} }` (single message DTO, no list). Order of checks in one transaction:
  1. Room exists in the org (404 `not_found`).
  2. Member row found (else 422 `not_checked_in_here`, which is also what super-admin gets).
  3. Active check-in in this room (422 `not_checked_in_here`).
  4. Rate limit (429 `too_many_messages`, set `Retry-After` as members/sync does).
  5. Insert, then delete expired rows of the room, bounded by `delete ... where id in (select id ... where room_id = $2 and created_at < now()-interval '7 days' limit 500)`.

  A refusal rolls back. Validator runs before the DB, so a validation error writes nothing.
- Rate limit: count from the table, not memory, so it survives across requests and restarts: lock the member row `for no key update`, then `select count(*) filter (where created_at > now() - interval '1 second'), count(*) filter (where created_at > now() - interval '1 minute') from chat_message where org_id=$1 and member_id=$2`. This does not work if the cleanup or a delete removes the author's rows, but a deleted message keeps its row (body cleared), so the count stays correct. Expired rows are older than 7 days, so they do not matter for a 1-minute window. Use DB time (`now()`) throughout to avoid app and DB clock skew, or pass one `now` Date and keep it consistent. Put the pure decision (counts in, allowed or retry-after out) in `src/lib/chat/` so it is unit-testable (the ticket lists "rate-limit logic" under unit tests).
- DELETE: lock the message row `for update` scoped by org and room, so a message in a different room of the same org gives 404. Then:
  - Not found: 404 `not_found`.
  - Already deleted: 200 and no write, no audit.
  - Author or `atLeast(tier,"admin")`: clear the body, set `deleted_at` and `deleted_by`, write one audit row, return 200 `{ message: {...} }`.
  - Otherwise 422 `not_allowed`.

  The author may delete without being checked in. Author identity is the member row for `ctx.sub`. A super-admin has no member row, so it only deletes through the Admin path. Deactivated authors are fine.
- Mark read: validate `lastReadId`, make sure the id is within this room (or simply accept any id and clamp), then `insert ... on conflict (org_id, member_id, room_id) do update set last_read_message_id = greatest(...), updated_at = now() where excluded > existing`. Return `{ lastReadId, unread }`. Forward-only means a lower id is a no-op returning 200 with the current value. A super-admin with no member row gets 200 with `lastReadId:null, unread:0` and no write (it must not be an error, since the client may call it). Nonexistent or other-org room gives 404.
- Validator `src/lib/validate/chat.ts`: `trim()` then `normalize("NFC")` (order matters: NFC first, then trim, or trim both before and after, since NFC can change nothing about whitespace but NFD input arrives decomposed). Count with `[...s].length` (code points). Refuse C0/C1 controls except `\n` (and decide on `\r`: normalise `\r\n` to `\n`, or refuse). Do not refuse U+200D, U+FE0F, or other format characters, since these are emoji parts, and that is the stated difference from the display-name rule. Lone surrogates should be refused. Also consider U+2028/2029, bidi overrides (U+202A-202E, U+2066-2069), and U+FEFF, which are format characters that can be used to spoof. The spec only requires emoji ZWJ/VS16 to be allowed, so a narrow deny list for bidi overrides is a reasonable plan decision. Status: the spec says 422. The handler would return `apiError(422,"invalid_request")` or a new code like `invalid_body`. A malformed JSON body or wrong shape stays 400 `invalid_request`.
- New code lives in `src/server/chat/**` (each non-test file starts with `import "server-only"`, R1), pure helpers in `src/lib/chat/` and `src/lib/validate/chat.ts`. Route files import `@/server/chat/...` and `@/lib/validate/chat`. `pnpm check:layers` enforces this.
- Tests: unit tests for the validator, the rate-limit decision, and the cursor and unread helpers. For `test:db`: org scope, the check-in rule (including another room's check-in and a yesterday row), retention cleanup bound, delete rights, idempotency, and room cascade. For routes-guarded: nothing to add (it is generic), but run it.
- Migration: forward-only `db/migrations/*`. Both tables need `org_id`, foreign keys that include `org_id` (for example `(org_id, room_id) references rooms(org_id, id) on delete cascade`, and the same for members), and a unique `(org_id, member_id, room_id)` on `chat_read`. Add an index for the list and cleanup queries, such as `(org_id, room_id, id)` and `(org_id, room_id, created_at)`. The last read id is a plain value (spec §4). Rooms deletion: ROO-01 says it deletes messages and read states in the same transaction, so `on delete cascade` handles it, but check `src/server/rooms/rooms.ts` for a delete function that deletes dependants by hand (lock order comments mention presence being locked last), and extend `delete-impact` only if chat should block deletion (it should not).

## Risks
- **400 vs 422 for body validation.** All existing handlers use 400 `invalid_request` for validator failures. The spec requires 422 for a bad chat body. Mixing them is fine if documented. Keep 400 for malformed JSON or wrong types and 422 for a well-formed but refused body.
- **Rate-limit race.** Without a member-row lock, two simultaneous POSTs can both pass the count. Lock `for no key update` as presence does. An `apiFetch` re-send on 401/403 could duplicate a message if a late 401/403 is possible, which R7 prevents. There is no idempotency key on POST. A client retry after a network failure can produce a duplicate message. That is acceptable for chat, but say so. Optionally accept a client-generated `clientId` later. Not in this ticket.
- **Author-deletes-while-not-checked-in and deactivated members**: a deactivated member is stopped by the wrapper (403 `member_deactivated`), so it cannot delete its own message. Acceptable.
- **Poll cost and deletion reporting.** If `deletedIds` is computed over all 7 days on every poll, it is a scan. Keep it bounded by an index on `(org_id, room_id, deleted_at)` with a partial predicate, or cap the returned list.
- **Audit `entity_id` is uuid-typed** in `writeAudit` (`$5::uuid`). A bigint message id does not fit. Either use uuid message ids (then "ordered by creation" needs another column, so cursors must use a bigint sequence), or store the message id in `meta` with `entityId` null. Resolve at plan time.
- **Member display for departed or deactivated authors**: the list joins `members` for the display name. A hard-deleted member would break the foreign key. Check whether members are ever deleted (they are deactivated, so `member_id` should be a restrict foreign key).
- **Wall-clock work date for check-in**: `activeWhere` uses the UTC+7 work date. A member checked in yesterday and not checked out is not active today. This is the intended PRE-03 rule, and chat should follow it.
- `no-store` caching must be set on every chat response, since the poll must not be cached. Also consider the `etag` or `304`, which is out of scope.
- 429 must carry `Retry-After`. The `apiError` helper does not set it for 429. Set it by hand as members/sync does.
- The word "authorization" must not appear in the route files (routes-guarded asserts it).

## Open questions
1. Message id type: bigint identity (string in JSON) or uuid plus a creation sequence? It drives the cursors and the audit `entity_id` cast.
2. Should the poll report deletions via `since=<serverTime>` plus `deletedIds`, or by re-returning changed rows (messages with `deleted_at > since`) inside `messages` with `deleted:true`? The second is simpler on the client, since the same DTO merges by id.
3. Do deleted messages count toward unread? (Recommend no.)
4. 422 body code name for a refused body: reuse `invalid_request` or add `invalid_body` (and `body_too_long`/`body_empty`)? The error shape carries only a code, so separate codes let the UI show the right hint without a message.
5. Mark-read when the given id is not in this room or beyond the newest message: clamp or 422? Recommend accept and clamp to the room's maximum id, never lower the stored value.
6. Is the `[id]` path (UUID) acceptable, given the ticket text says room code? The existing convention is UUID, and the ticket allows "the path the plan picks".
7. Split into `.1` (migration, validator, server logic) and `.2` (routes and tests)? Size L, and the migration needs plan approval as a High path presumably (check `.github/risk-tiers.yml` for `db/migrations`).

Relevant files: `/home/user/simap/src/app/api/rooms/[id]/presence/route.ts`, `/home/user/simap/src/app/api/me/presence/route.ts`, `/home/user/simap/src/app/api/devices/[id]/history/route.ts`, `/home/user/simap/src/app/api/members/sync/route.ts`, `/home/user/simap/src/server/http/with-auth.ts`, `/home/user/simap/src/server/http/respond.ts`, `/home/user/simap/src/lib/api/error.ts`, `/home/user/simap/src/server/request/read-json.ts`, `/home/user/simap/src/server/audit/write.ts`, `/home/user/simap/src/server/presence/presence.ts`, `/home/user/simap/src/server/presence/sql.ts`, `/home/user/simap/src/server/presence/read.ts`, `/home/user/simap/src/app/api/routes-guarded.test.ts`, `/home/user/simap/docs/spec-v1.md` (lines 828-880).
