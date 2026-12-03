# SIM-128 consult — api-platform-engineer

**Findings**
- Shown-room count (SIM-103): `useTabTitle` gets it from `useShownRoom().unread` (src/ui/shell/useTabTitle.ts:18). It is live while the check-in view is mounted and visible, and otherwise comes from a 60 s poll of `chatApi.list(id,{limit:1}).unread` (useTabTitle.ts:34-40). `unreadState` (src/server/chat/chat.ts:278-302) counts messages with `id > chat_read.last_read_id`, from other authors, not deleted, inside the 7-day `windowWhere` (src/server/chat/sql.ts:20).
- Mentions: `chat_message_mention` has the key (org_id, message_id, start_cp) and a member FK, with NO index on `member_id` (db/migrations/20261202150000_chat_mentions.sql:4-15). Rows are written in the message transaction (chat.ts:155-171). A member can be mentioned several times in one message, so a count must use distinct message ids. No endpoint reads mentions by viewer yet.
- Indexes: chat_message has (org_id,room_id,id) and (org_id,author_id,created_at). chat_read has unique (org_id,member_id,room_id) (db/migrations/20261201120000_room_chat.sql:24-40).
- Bell count: GET /api/me/notifications/unread-count (src/app/api/me/notifications/unread-count/route.ts:8-15) uses `withAuth({tier:"user"})` and `countMyUnread` (src/server/notifications/read.ts:85-93), with a partial unread index (db/migrations/20261203150000_notifications.sql:28). Its route test pins the body to exactly `{unread}` (notification-routes.test.ts:97).
- Member SSE carries only kind `notification` (src/lib/realtime/signal.ts:18). Clients ignore unknown kinds (src/app/api/me/events/route.ts:12; `memberKindOf` returns null for them). It is published via pg_notify in src/server/notifications/write.ts:60. Room `chat` signals are per room (chat.ts:171, 368) and the client only subscribes to the shown room, so no signal reaches it for a mention in another room.

**Recommendations**
1. New endpoint, not an extension of the bell route (that would break the pinned `{unread}` shape and mix domains): `GET /api/me/unread-summary?excludeRoom=<uuid>` (name open), returning `{ mentions, notifications }` with `Cache-Control: no-store`. One call serves the tab hook (one member lookup). The bell keeps its own fetch and SSE refresh. Hoisting the bell count into a shared context is a possible follow-up.
2. Avoid double counting: a mention in the shown room is already in the SIM-103 `unread`. The mention count must skip the shown room via `excludeRoom`; the client computes `unread + mentions + notifications`. This equals M-140 = C. Pass the shown `roomId` from ShownRoomProvider, and refetch when it changes. A bad uuid returns 422 using the validator pattern in src/lib/validate/.
3. Server:
   - New function under src/server/chat/ (`import "server-only"`), with a route under src/app/api/me/**.
   - Wrap it in `withAuth({tier:"user"})`. 401/403 then come only from the wrapper, before any side effect, and the endpoint is read-only (R7).
   - Resolve the member with `myMemberId` (src/server/notifications/read.ts:24); return 0 for null (super_admin), as chat does (chat.ts:397, 405).
   - Use `orgQuery` with `ctx.scope`, and repeat `org_id` on every join (R6; sql.ts:5).
   - Mention query: `count(distinct m.id)` over chat_message where `exists` a mention row (x.org_id=m.org_id, x.message_id=m.id, x.member_id=me), `left join chat_read` on org/member/room with `m.id > coalesce(last_read_id,0)`, `m.author_id <> me`, `deleted_at is null`, `windowWhere`, `m.room_id <> excludeRoom`, plus a join to `rooms` with `visibleRoomSql("rooms", tier)` (chat.ts:401) so disabled or hidden rooms don't count. `tier` comes from the auth ctx.
   - Inject `now` as the chat code does, so tests are deterministic.
4. Cost and migration: the query is bounded (7-day window, PK prefix org_id, unique-key chat_read lookup), so it is fine without a new index at this scale. NO migration is required, which avoids a High-path change. If a guaranteed seek is wanted, add an expand-only migration `create index on chat_message_mention (org_id, member_id, message_id)` (R2; the previous image ignores it). That makes the ticket touch a High path, so Ming must approve it. I'd defer it unless EXPLAIN in `pnpm test:db` shows a scan problem.
5. Live updates:
   - Minimum (same timing as SIM-103): refetch the summary on the 60 s poll, on shown-room change, when the tab becomes visible, on the member SSE `notification` signal, on SSE `onReady` (src/ui/notifications/useMemberEvents.ts:12, to cover gaps), and on shown-room `chat` signals and mark-read responses.
   - Optional and non-breaking: add a member kind `mention` (append to `MEMBER_SIGNAL_KINDS`, signal.ts:18). Emit it from sendMessage after the mention insert (chat.ts:171), using the pg_notify pattern at notifications/write.ts:60, for each mentioned member except the author, inside the org. Old clients already ignore unknown kinds. This makes the dot appear within seconds for mentions in non-shown rooms. Include it only if the plan wants live behaviour beyond SIM-103; otherwise leave it as a follow-up (R4).
   - Clearing a mention read in another tab lags up to 60 s (no signal exists).
6. Client: keep `createUnreadTitlePoll` for the shown room and add the summary fetch beside it. Put the sum in a pure function in src/lib/tab-title.ts (0, 1, 99+, a failed fetch keeps the last value), driving both the title prefix and the favicon. A failed summary fetch keeps the last mentions and notifications values.

**Risks**
- Double counting if `excludeRoom` is skipped. Add a test: a mention in the shown room counts once.
- Mention rules must match `unreadState` (read state, 7 days, not unsent, not own). Mentions in rooms the viewer cannot see must not count.
- PRE-08 and D104 need the M-140 amendment in docs/spec-v1.md and work/decisions.md; D74 also needs a note.
- Run `pnpm check:layers` (R1) for the new route and server function.
- The bell and the tab hook may briefly disagree on the bell count (cosmetic).

**Open questions**
- Is a `mention` member SSE kind wanted now, or is the 60 s poll enough for mentions in other rooms?
- Is the expand-only mention index wanted despite the High path, or deferred pending EXPLAIN?
- Endpoint name and location: /api/me/unread-summary, or /api/me/chat/mentions/unread-count with the bell fetched separately?
