## Attempt 1 — 2026-12-01 (slice SIM-081.1 only; DELETE / read / unread = SIM-081.2, not implemented)

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261201120000_room_chat.sql` | new `chat_message`, `chat_read`, `chat_message_del_seq` (both slices, High path) |
| `db/migrations/README.md` | "Room chat (SIM-081)" bullet |
| `scripts/schema-check.mjs` | §1 "later run applies room_chat"; new §16 (13 checks) |
| `src/lib/validate/chat.ts` (+ `.test.ts`) | `parseChatPost`, `normalizeChatBody` |
| `src/lib/validate/chat-query.ts` (+ `.test.ts`) | `parseChatListQuery`, `isMessageId` |
| `src/lib/chat/rate.ts` (+ `.test.ts`) | `decideChatRate`, `CHAT_LIMITS` |
| `src/lib/chat/types.ts` | `ChatMessageDto`, `ChatListResponse`, `ChatPostResponse` |
| `src/server/chat/chat.ts`, `src/server/chat/sql.ts` | `postMessage`, `listMessages` |
| `src/server/chat/chat.db.test.ts` | DB integration tests |
| `src/app/api/rooms/[id]/chat/route.ts` (+ `route.test.ts`) | GET, POST |
| `src/lib/api/error.ts` | `not_checked_in_here`, `too_many_messages`, `invalid_message` |
| `src/server/rooms/rooms.ts` | comment only: chat step in the lock-order comment |

### Tests added / changed
- `src/lib/validate/chat.test.ts`, `chat-query.test.ts`, `src/lib/chat/rate.test.ts`: all cases of the plan's Tests table.
- `src/app/api/rooms/[id]/chat/route.test.ts`: GET 404/400/200/503; POST 400, 422 invalid_message, 404, 201, 429 + Retry-After, 401, 503.
- `src/server/chat/chat.db.test.ts`: post (ids increase; all `not_checked_in_here` cases with 0 rows; no audit), org scope, rate (incl. concurrent and cross-room), retention (500 bound, refusal deletes nothing), list (paging, 7-day edge, deleted/author/deactivated, canPost), cascade.
- `scripts/schema-check.mjs` §16.

### Checks (actual output summary)
DATABASE_URL = local Postgres (exported in the shell only).
- format:check: All matched files use the correct format.
- typecheck: `next typegen && tsc --noEmit` exit 0
- check:layers: 1088 files, no violations
- test: Test Files 422 passed | 1 skipped; Tests 4220 passed | 7 skipped
- build: exit 0
- migrate:smoke: migrate smoke ok
- schema:check: schema check ok (incl. "1 later run applies room_chat" and 13 `16 ...` checks)
- test:db: Test Files 25 passed; Tests 397 passed

### Out-of-plan files
- `src/ui/copy/api.ts`: `apiCopy.errors` is `satisfies Record<ApiErrorCode, string>` and `auth.test.ts` requires copy for every code, so the three new codes need English messages (D36). Without it typecheck and test fail.

### Follow-ups (noticed, not done)
- SIM-081.2: DELETE + audit, `deletedAfter`/`deletedIds`, mark read, unread (contract in plan.md).
- No idempotency key on POST (A13).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan except the copy file above.
- Diff size: ~+1,500 lines including tests; no deletions beyond formatting.
