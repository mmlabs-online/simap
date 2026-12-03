Status: READY

# Plan — SIM-130: Bell notification when a member is mentioned in room chat

Gate: **plan-approval** (High path: `db/migrations/**`). Ming confirms assumptions A1–A9 below (answers to the ticket's
open questions 1–5 and the consults' open questions) when approving this plan.

## Scope summary
- Ticket goal: "A member mentioned in room chat always finds out, even with Web Push off or not configured: the mention
  also lands in their in-app bell (NTF-01) and links to that room's chat."
- `docs/spec-v1.md` NTF-01 *Events* (l.1019): "one notification per recipient, written in the same transaction as the
  domain change, SYS-02". This ticket adds a fifth bullet (chat mention).
- NTF-01 *Rules* (l.1037-1041): "Every row is org-scoped (R6); a member reads and marks only their own notifications";
  "Notifications are kept 30 days"; "No email, no push (Web Push stays limited to chat mentions, D105)". Unchanged.
- PRE-08 *Mentions and push* (l.1228-1236): "Mentions are stored as member ids with the message (at most 5 distinct
  per message; unknown or deactivated ids are refused with 422) … An unsent message drops its mentions." and "A
  mentioned member (not the author) gets a Web Push notification …". Push stays as is (ticket *Out of scope*).
- PRE-08 *Read state* (l.1256-1266) / D131: the tab total = "(a) the unread count of the room last shown … (b) unread
  chat messages that mention the viewer in any other room … (c) the viewer's unread bell notifications (NTF-01)". This
  ticket fixes how (b) and (c) avoid counting one mention twice (AC5).
- `work/decisions.md` D105 (push, unchanged), D106 (max 5 mentions, active members only), D118 (NTF-01 events, 30 days,
  SSE signal), D131 (tab total).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Message mentioning A and B (author C) creates exactly one `chat_mention` for A and one for B, none for C, same transaction; a failed post creates none | `pnpm test:db`: `chat.db.test.ts` › "chat (db): mention notifications" › "fan-out: A and B get one chat_mention each, the author none; entity = (room, room id), payload has sender, room code, excerpt, messageId" and › "a refused post (429, invalid_mention, room_disabled) writes no notification"; code read: `writeNotifications` is called inside `postMessage`'s `inTx` (chat.ts), not in the route's `after()` |
| 2 | Same member mentioned twice → one notification | `chat.db.test.ts` › "a member mentioned twice in one message gets one notification"; unit `notifications.test.ts` › "chatMention dedupes member ids" |
| 3 | Org-scoped (R6); only active members of the author's org can be targeted; recipient reads only their own rows | `chat.db.test.ts` › "other-org or deactivated mention → 422 invalid_mention and no notification row"; › "self-mention writes no notification"; › "the recipient lists the row; another member and another org do not see it" (uses `listMyNotifications`) |
| 4 | Bell shows sender, room and time; clicking marks it read and opens that room's chat | Unit: `notifications-state.test.ts` › "chat_mention text names sender, room and excerpt; falls back without them" and › "chat_mention links to /checkin?roomId=<entity id>; a non-room or bad id falls back to /checkin"; `NotificationBellView.test.tsx` › "a chat_mention row renders as a link with its text and time". Read-on-open is the existing provider behaviour (NotificationsProvider.tsx:226-259). Manual: Ming verification below |
| 5 | Tab count never counts one mention twice; rule fixed here and tested | Rule (A4): a mention is counted in the tab only through the chat read state (D131 (a)/(b)); `chat_mention` rows are excluded from the tab's bell term (c), in both the hidden (summary route) and visible (provider) paths. Tests: `tab-title.test.ts` › "bellForTab subtracts the provider's chat_mention unread while visible; clamps at 0; hidden uses the polled value"; `unread-summary/route.test.ts` › "notifications excludes chat_mention rows"; `notifications.db.test.ts` › "countMyUnreadByKind splits chat_mention from the total" |
| 6 | Unit tests for text and link; DB tests for fan-out, duplicate, self, other org | Tests listed under *Tests to write*; `pnpm test` and `pnpm test:db` green (CI) |
| — | Unsend rule (A1) and read rule (A2) from the ticket's test plan | `chat.db.test.ts` › "unsend deletes the recipients' unread chat_mention rows for that message and keeps read ones and other messages' rows"; › "markRead past the message marks its chat_mention read; a later message's row stays unread; a no-op read changes nothing" |
| — | Migration is expand-only and correct | `pnpm migrate` then `pnpm schema:check` locally: section 24 checks pass; updated check 20 still refuses an unknown entity type |

## Ming verification after merge
- Two accounts in the same org, Web Push off on both. A posts "@B …" in room R. Within seconds B's bell count goes up and
  the list shows "A mentioned you in R: "…"" with the time; clicking it opens `/checkin` on room R with the Chat tab
  shown. With R's chat already open and scrolled to the bottom on B's screen, the item appears and then becomes read
  on its own within a few seconds (read rule A2).
- The tab title of B on another page shows the mention once (not 2) before B opens anything.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261204120000_notification_chat_mention.sql` (new; re-check that no later timestamp exists) | Widen `notifications_kind_check` (+`chat_mention`) and `notifications_entity_type_check` (+`room`); see *Data model* | NTF-01 kind; entity ref must be a uuid | **yes** |
| `db/migrations/README.md` | Entry after l.149-152 (same shape as the device-import entry) with rollback note | Migration docs convention | no |
| `scripts/schema-check.mjs` | l.1829-1832: the "unknown entity type refused" check uses `"bogus_type"` instead of `"room"` (room becomes valid). New section `// 24 notification chat mention (SIM-130)` after l.2036 (checks under *Tests to write*) | R2 scripted schema check | no |
| `src/lib/notifications/types.ts` | Add `"chat_mention"` to `NOTIFICATION_KINDS`, `"room"` to `NOTIFICATION_ENTITY_TYPES`; `NotificationPayload` gains `sender?: string; excerpt?: string; messageId?: string`; update the l.1 doc comment | Kind/entity lists mirror the checks | no |
| `src/lib/notifications/build.ts` | New `chatMention(memberIds, roomId, ref: { room: string; sender: string; body: string; messageId: string })` returning one event per **distinct** id, payload `{ room, sender (≤80 code points), excerpt: excerpt(body), messageId }` (`excerpt` from `@/lib/push/payload`); `toNotificationDto` keeps `sender`/`excerpt` when strings and `messageId` when it matches `/^\d{1,19}$/` | AC1, AC2, payload whitelist | no (hotspot, see A10) |
| `src/lib/notifications/notifications.test.ts` | Unit cases (below) | R5 | no |
| `src/server/notifications/write.ts` | Extract the `pg_notify` block (l.57-66) into exported `signalMembers(c, scope, memberIds)`; `writeNotifications` calls it (behaviour unchanged) | Reused by unsend/read clears | no |
| `src/server/notifications/chat-mention.ts` (new, `import "server-only"`) | `dropUnsentMentionNotifications(c, scope, roomId, messageId, memberIds)` and `readMentionNotificationsUpTo(c, scope, memberId, roomId, lastReadId, now)`; each one statement + `signalMembers` for changed recipients | A1, A2 | no |
| `src/server/chat/chat.ts` | `postMessage`: `me` select also returns `display_name` (l.104-109), room select also returns `code` (l.111-116); after the mention insert (l.155-170) and before `notifyRoom` (l.171) call `writeNotifications(c, scope, sub, chatMention(distinct, roomId, …), now)` when `distinct.length > 0`. `deleteMessage`: mention delete (l.355-360) gets `returning member_id`, then `dropUnsentMentionNotifications`. `markRead`: upsert (l.406-419) gets `returning last_read_id::text`; when a row is returned call `readMentionNotificationsUpTo`. Update the doc comments | AC1-3, A1, A2 | no |
| `src/server/chat/chat.db.test.ts` | New `describe("chat (db): mention notifications")` (cases below) | R5, AC1-3, A1, A2 | no |
| `src/server/notifications/read.ts` | New `countMyUnreadByKind(db, scope, sub, access, now): Promise<{ unread: number; chatMention: number }>` (one query, `count(*) filter (where kind = 'chat_mention')`); `countMyUnread` returns its `.unread` | AC5 | no |
| `src/server/notifications/notifications.db.test.ts` | Case for the split count (below) | R5 | no |
| `src/app/api/me/notifications/unread-count/route.ts` | Response `{ unread, chatMention }` (additive) via `countMyUnreadByKind` | AC5 visible path | no |
| `src/app/api/me/notifications/notification-routes.test.ts` | Mock `countMyUnreadByKind`; assert the additive field | R5 | no |
| `src/app/api/me/unread-summary/route.ts` | `notifications = unread - chatMention` via `countMyUnreadByKind`; doc comment states the D132 rule | AC5 hidden path | no |
| `src/app/api/me/unread-summary/route.test.ts` | Mock `countMyUnreadByKind`; new case | R5 | no |
| `src/ui/notifications/notifications-api.ts` | `unreadCount` returns `{ unread, chatMention }`; `chatMention` = 0 when absent or not a finite number (old server) | AC5 | no |
| `src/ui/notifications/notifications-api.test.ts` | Update l.27-33 cases; add absent-field case | R5 | no |
| `src/ui/notifications/NotificationsProvider.tsx` | State gains `unreadChatMention`; set from `refreshCount`; on mark-on-open decrement it by the marked rows whose `kind === "chat_mention"` (and add back on failure); `markAll` sets 0 and restores on failure | AC5 visible path | no |
| `src/ui/notifications/notifications-state.ts` | `notificationHref` `case "chat_mention"` (A6); helper `countKind(items, ids, kind)` for the provider | AC4 | no |
| `src/ui/notifications/notifications-state.test.ts` | Unit cases (below) | R5 | no |
| `src/ui/notifications/NotificationBellView.test.tsx` | One chat_mention row case | R5 | no |
| `src/ui/copy/notifications.ts` | `kinds.chat_mention` (forced by `satisfies`, l.62) | AC4, D36 | no |
| `src/lib/tab-title.ts` | `bellForTab` input gains `providerChatMention: number`; visible → `max(0, provider - providerChatMention)`; doc comments on l.29 and l.34 cite D132 | AC5 | no |
| `src/lib/tab-title.test.ts` | Update l.49-53; new cases | R5 | no |
| `src/ui/shell/useTabTitle.ts` | Pass `providerChatMention: useNotifications()?.unreadChatMention ?? 0` (l.33, l.98); doc comment l.21-26 | AC5 | no |
| `docs/spec-v1.md` | NTF-01 *Events*: new bullet "Chat mention" (after l.1034); §4 Notification row l.153: entity ref may be a room (message id in the payload); PRE-08 *Mentions and push* (after l.1236): bell bullet; PRE-08 tab total (l.1262): "(c) … except chat-mention notifications, which (a)/(b) already count"; change-log row (l.1658) | Spec is source of truth | no |
| `work/decisions.md` | New row **D132** (next free at the time of writing; re-check and take the next free number if another ticket added one) recording A1–A5 and A6 | Ticket scope | no |

No other file. If `NotificationBellView.tsx` needs a change for the row to render (it should not: it uses
`notificationHref`/`notificationText`, l.61-92), record why in impl-log.

## Data model / migration
`db/migrations/20261204120000_notification_chat_mention.sql` (forward-only, expand-only):

```sql
-- SIM-130 (NTF-01, PRE-08, D132): bell notification for a chat mention. Entity = the room (chat_message ids are
-- bigint, entity_id is uuid); the message id travels in the payload. Expand-only: both checks accept a superset of the
-- previous values, and the previous image never writes the new kind or entity type.
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned',
  'chat_mention'));
alter table notifications drop constraint notifications_entity_type_check;
alter table notifications add constraint notifications_entity_type_check check (
  entity_type in ('seat', 'seat_request', 'device', 'device_handoff', 'room'));
```

- No new column, no data change, **no new index** (A8): the read-rule update is member-scoped and uses
  `notifications_member_unread_idx (org_id, member_id, created_at) where read_at is null`; the unsend delete is
  restricted to `member_id = any(<mentioned ids>)` (≤ 5) taken from the `chat_message_mention … returning member_id`,
  so it uses the same index.
- Row shape: `kind 'chat_mention'`, `entity_type 'room'`, `entity_id` = room uuid, `payload`
  `{"room": "<room code>", "sender": "<display name>", "excerpt": "<≤80 code points>", "messageId": "<bigint as string>"}`.
  Worst case size: sender 80 code points × 4 B + excerpt 79 × 4 B + "…" + code 32 B + id 19 B + keys ≈ 720 B < 1024 B
  (`notifications_payload_check`). Unit-tested with 4-byte characters.
- Downgrade / rollback note (README): the previous image never writes the kind; it shows an unknown kind as
  "You have a new notification." with no link (`notificationText`/`notificationHref` default, notifications-state.ts:48-61)
  and `isNotificationItem` accepts any `entity.type`. If the feature is withdrawn, a later migration deletes the
  `chat_mention` rows and narrows both checks.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/chat` | unchanged | unchanged | unchanged (201, 400, 404, 422, 429, 503); a DB failure inside the notification write rolls back the post (500) | unchanged (user) |
| DELETE / POST read | existing chat unsend and read routes | unchanged | unchanged | unchanged | unchanged |
| GET | `/api/me/notifications` | unchanged | items may have `kind: "chat_mention"`, `entity: {type: "room", id}`, payload keys `room`, `sender`, `excerpt`, `messageId` (additive) | unchanged | user (own rows) |
| GET | `/api/me/notifications/unread-count` | — | `{ unread: number, chatMention: number }` (`chatMention` additive) | 200, 503, auth codes from `withAuth` only | user |
| GET | `/api/me/unread-summary` | unchanged | same shape `{ mentions, notifications }`; `notifications` now excludes unread `chat_mention` rows (D132) | unchanged | user |

R7: no new 401/403 anywhere; refusals stay before any write (chat.ts:117-146), the notification write comes after them.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/notifications/notifications.test.ts` › "chatMention: one event per distinct member, kind chat_mention, entity (room, roomId), payload room/sender/excerpt/messageId" | AC1, AC2 |
| › "chatMention dedupes member ids" | AC2 |
| › "chatMention excerpt collapses whitespace and cuts at 80 code points; sender capped at 80 code points" | payload cap |
| › "chatMention worst-case payload (4-byte characters, Vietnamese diacritics) stays under 1024 UTF-8 bytes as JSON" | payload CHECK risk |
| › "toNotificationDto keeps sender, excerpt and a numeric messageId; drops a non-numeric messageId and stray keys" | DTO whitelist |
| `src/ui/notifications/notifications-state.test.ts` › "chat_mention text names sender, room and excerpt; falls back without them" | AC4, AC6 |
| › "chat_mention links to /checkin?roomId=<entity id>; a non-room entity or a bad id falls back to /checkin" | AC4, AC6 |
| › "countKind counts only the given ids of that kind" | AC5 (provider) |
| `src/ui/notifications/NotificationBellView.test.tsx` › "a chat_mention row renders as a link with its text and time" | AC4 |
| `src/ui/notifications/notifications-api.test.ts` › "unreadCount reads {unread, chatMention}; a missing chatMention is 0; a non-number unread is internal" | AC5, rollout |
| `src/lib/tab-title.test.ts` › "bellForTab subtracts the provider's chat_mention unread while visible; clamps at 0; hidden uses the polled value" | AC5 |
| › "one unread mention in another room: tabUnreadTotal(mentions 1, bell from bellForTab with provider 1 / chatMention 1) is 1, visible and hidden" | AC5 combined formula |
| `src/app/api/me/unread-summary/route.test.ts` › "notifications excludes chat_mention rows (unread 3, chatMention 1 → 2)" | AC5 hidden path |
| `src/app/api/me/notifications/notification-routes.test.ts` › "unread-count returns {unread, chatMention}" | AC5 visible path |
| `src/server/notifications/notifications.db.test.ts` › "countMyUnreadByKind splits chat_mention from the total; read and expired rows are not counted" | AC5 |
| `src/server/chat/chat.db.test.ts` › "chat (db): mention notifications" › "fan-out: A and B get one chat_mention each, the author none; entity = (room, room id), payload has sender, room code, excerpt, messageId" | AC1 |
| › "a member mentioned twice in one message gets one notification" | AC2 |
| › "self-mention writes no notification" | AC1, AC3 |
| › "other-org or deactivated mention → 422 invalid_mention and no notification row" | AC3 |
| › "a refused post (429, room_disabled) writes no notification" | AC1 |
| › "the recipient lists the row; another member and another org do not see it" | AC3 |
| › "unsend deletes the recipients' unread chat_mention rows for that message and keeps read ones and other messages' rows" | A1 |
| › "markRead past the message marks its chat_mention read; a later message's row stays unread; a no-op read changes nothing; another room's rows stay" | A2 |
| `scripts/schema-check.mjs` › "24 chat_mention with entity type room accepted", › "24 every previous kind and entity type still accepted", › "24 unknown kind and entity type still refused (23514)"; check 20 updated to `"bogus_type"` | Migration |

## Approach
1. Migration + README + schema-check (above). Run `pnpm migrate` and `pnpm schema:check` on the local compose DB.
2. `types.ts`, `build.ts` (`chatMention`, DTO whitelist), copy entry, unit tests.
3. `write.ts`: extract `signalMembers` (pure refactor). `chat-mention.ts`:
   - `dropUnsentMentionNotifications`: `delete from notifications where org_id = $1 and member_id = any($2::uuid[]) and
     kind = 'chat_mention' and entity_type = 'room' and entity_id = $3 and read_at is null and
     payload->>'messageId' = $4 returning member_id`, then `signalMembers` on the distinct ids.
   - `readMentionNotificationsUpTo`: `update notifications set read_at = $5 where org_id = $1 and member_id = $2 and
     kind = 'chat_mention' and entity_type = 'room' and entity_id = $3 and read_at is null and
     (payload->>'messageId')::bigint <= $4::bigint returning id`, then `signalMembers([memberId])` if any row changed.
     All org-scoped through `orgQuery` (R6).
4. `chat.ts`: wire the three call sites inside the existing transactions. Post: after the mention insert, before
   `notifyRoom`; actor = `sub`, so the author's own mention is dropped by write.ts:34. Lock order unchanged
   (`writeNotifications` takes no row lock; consult-database-optimizer 5-6). Unsend: after `lockRoom`, with the ids
   from the mention delete. Read: only when the upsert returned a row (the read actually advanced).
5. `read.ts` split count, the two routes, `notifications-api.ts`, provider, `tab-title.ts`, `useTabTitle.ts`, tests.
6. `notificationHref` case + `countKind`, bell tests.
7. Spec and D132 row. Run every check of `loop.config.md`.

Rules: R1 (lib → lib only: `build.ts` imports `@/lib/push/payload`; `notifications-state.ts` imports
`@/lib/push/open-room`; server files start with `import "server-only"`; `pnpm check:layers`). R2 (one forward-only,
expand-only migration). R6 (every query via `orgQuery`, recipients joined through `members` of the scope org, mention
targets validated by D106). R7 (no new auth responses; notification write after all refusals; a failure rolls back the
post as SYS-02 requires — do not wrap it in try/catch, consult-api-platform-engineer R7). R3 n/a. R5 tests above.
Domain focus: Vietnamese diacritics and 4-byte characters in sender/excerpt; no PII in logs (no new logging).

## Specialist input used
- database-optimizer 1-2 (entity = room uuid, message id in payload, widen both checks): **adopted**.
- database-optimizer 3-6 (bounded fan-out, author filtered by write.ts, call inside `inTx` before `notifyRoom`, no lock
  change): **adopted**.
- database-optimizer recommendation Q1 (delete unread on unsend, signal recipients): **adopted**; filter by the
  mentioned member ids instead of a new index.
- database-optimizer Q2 (mark read in `markRead` only when `last_read_id` advanced, bigint cast): **adopted**.
- database-optimizer partial index `notifications_chat_mention_unread_idx`: **rejected for now** (A8): both statements
  are member-scoped and hit `notifications_member_unread_idx`; keeps the High-path migration constraint-only.
- database-optimizer Q5 (one row per message): **adopted** (A5). README entry: **adopted**. Byte-cap risk: **adopted**
  (test with 4-byte characters; the cap is met by construction, see *Data model*).
- api-platform-engineer 1-5 (entity, DTO whitelist, `excerpt()` reuse, copy `satisfies`, dedupe in builder): **adopted**.
- api-platform-engineer link form: **adopted the uuid form** `?roomId=` (A6) — rename-safe and CheckinPage.tsx:161-167
  switches to the Chat tab, which `?room=` does not.
- api-platform-engineer Q4 (keep the mention term, exclude `chat_mention` from the tab bell term in both paths, additive
  `chatMention` in the count response): **adopted** (A4).
- api-platform-engineer Q3 (no suppression; auto-clear relies on the open chat panel marking read): **adopted**;
  confirmed in code: `useChatPanel.ts:81-105` calls `markRead` when the Chat tab is open, visible and at the bottom.
- api-platform-engineer compatibility (old image tolerates unknown kinds; no zod enum on `kind` in
  `notifications-api.ts`): **confirmed** (`isNotificationItem` accepts any string, notifications-api.ts:16-29).

## Assumptions
Defaults for Ming to confirm at plan approval (recorded as D132):
- **A1 (ticket Q1, unsend):** unsending a message (author or Admin) deletes the recipients' **unread** `chat_mention`
  notifications for that message in the same transaction and signals them; **read** ones stay as history (the room link
  still works; the message shows "Message unsent").
- **A2 (ticket Q2, reading clears):** when a member's chat read state advances past a message (PRE-08 `/read`), their
  `chat_mention` notifications for that room with `messageId <= last_read_id` become read in the same transaction.
  Marking the bell item read does **not** mark the chat read.
- **A3 (ticket Q3, suppression):** no suppression while the member views the room. The row is written always; if the
  room's chat is open and at the bottom, A2 marks it read within ~3 s (throttle, `MARK_READ_MIN_MS`).
- **A4 (ticket Q4, tab double count):** keep D131's mention term (b) and the room term (a); the tab's bell term (c)
  excludes `chat_mention` rows (server-side in `/api/me/unread-summary`, client-side via the additive `chatMention`
  count while visible). The bell's own badge still counts them. So a mention counts once in the tab, through the chat
  read state, for as long as the message is unread (7-day chat window).
- **A5 (ticket Q5, spam):** one row per message, no grouping. Bounded by max 5 mentions per message (D106), the chat
  rate limit (`CHAT_LIMITS.perMinute`), the 30-day prune and A2. UI grouping is a follow-up if needed.
- **A6 (consult open question, link):** the bell item links to `/checkin?roomId=<room uuid>` (same as the push click,
  SIM-102.2), which opens the room's Chat tab and survives a room rename; a disabled/deleted room falls back to the
  default room (`pushRoomTarget` "drop").
- **A7 (consult open question, entity):** new entity type `room` with the message id in the payload is the only way to
  fit the bigint id into `entity_id uuid`; accepted as part of this High-path migration.
- **A8:** no new index (see *Data model*); add one later only if `EXPLAIN` shows a problem at real volume.
- **A9 (room name in the text):** the text uses the **room code** in `payload.room` (as every seat kind does,
  `copy/notifications.ts:7-8`), not the room name: bounded at 32 ASCII chars so the payload cannot exceed 1024 bytes,
  and consistent with other rows. It is a snapshot (a renamed code shows the old one); the link (A6) is unaffected.
  Text: `<Sender> mentioned you in <ROOM>: "<excerpt>"`, fallbacks without sender/room/excerpt.
- **A10 (hotspots):** SIM-127 (DONE, not merged) touched `src/lib/notifications/build.ts` (doc comment l.142) and calls
  `writeNotifications`; expect a trivial rebase. `write.ts` signature is unchanged by the `signalMembers` extraction.
- A11: the retention mismatch (notification 30 days, message 7 days) is accepted: an old item still opens the room;
  the spec bullet says so.
- A12: the D-number is **D132**, the next free one on 2026-12-03 (last row D131). The implementer re-checks
  `work/decisions.md` before writing and takes the next free number if it moved, updating plan references in impl-log.
- A13: the migration timestamp `20261204120000` is after the latest existing one (`20261204090000`); re-check before
  creating the file.

## Blocking questions
None.

## Split proposal
None. Estimate ~350 changed product lines plus tests (the tab-rule part, AC5, is ~80 of them). If the diff grows well
past ~450 product lines, the implementer stops and records it; the fallback split is SIM-130 (migration, write, unsend
and read rules, bell text/link) and SIM-130.1 (AC5 tab rule).
