# SIM-130 security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers (no 🔴). One 🟡 for Ming (refines approved A1).**

- 🟡 Unsend leaves the unsent text in recipients' already-read bell items: `src/server/notifications/chat-mention.ts:22-24` deletes only `read_at is null` rows; payload carries `excerpt` (`src/lib/notifications/build.ts:166-171`, returned by `toNotificationDto` at `build.ts:214`). `deleteMessage` (`src/server/chat/chat.ts:369-376`) blanks the body, but read rows keep up to 80 code points for 30 days (outlives the 7-day prune, A11). Moderation case: an Admin unsends a pasted password or personal data; it stays in the targets' bells. Suggested fix in the same transaction: `update notifications set payload = payload - 'excerpt' where org_id = $1 and member_id = any($2::uuid[]) and kind = 'chat_mention' and entity_type = 'room' and entity_id = $3::uuid and read_at is not null and payload->>'messageId' = $4`; copy already falls back without an excerpt (`src/ui/copy/notifications.ts:65-67`). Add a db test case. Needs Ming's OK (A1).
- 🟢 R6: unsend delete (`chat-mention.ts:22-26`) org-scoped via `orgQuery`, room + messageId + member ids from the org-scoped mention delete (`chat.ts:377-382`), after the own-or-admin check (`chat.ts:367-368`); markRead update (`chat-mention.ts:46-50`) limited to the caller's member, only when the read state advanced (`chat.ts:451-453`); post write joins members of the scope org, author excluded (`write.ts:44-54`); `countMyUnreadByKind` (`read.ts:87-93`) own rows; `signalMembers` (`write.ts:10-26`) ids and kind only; messageId comparison safe (`chat-query.ts:12`).
- 🟢 R7: all writes inside existing `inTx` (`chat.ts:109`, `:340`, `:419`); refusals before them (404/422/429); routes unchanged in auth flow.
- 🟢 R2: migration `20261204120000_notification_chat_mention.sql:5-14` is a superset of kinds/entity types, `lock_timeout`, no data change; README rollback note.
- 🟢 Payload cap: sender ≤ 80 code points (`build.ts:168`), excerpt ≤ 80 (`push/payload.ts:24-36`), room code ≤ 32, messageId ≤ 19 digits → worst case ~850 bytes; unit test `notifications.test.ts:269-277`.
- 🟢 No content to the wrong member: only mentioned active members of the org; DTO key whitelist (`build.ts:202-229`). 💭 a User keeps the excerpt of a mention in a room disabled later (A11, acceptable).
- 🟢 Link: `notifications-state.ts:45-49` fixed relative path, strict UUID + `encodeURIComponent`, else `CHECKIN_PATH`; no `dangerouslySetInnerHTML`.
- 🟢 No secrets, no new logging.
- 💭 Optional: guard `(payload->>'messageId')::bigint` in `chat-mention.ts:48` with `payload->>'messageId' ~ '^[0-9]{1,19}$'`.

Follow-ups: DB-backed tests must pass (CI or local); if the 🟡 fix is adopted, record it under D132.

## Attempt 2

**Verdict: no 🔴. The fixture change does not weaken security-relevant coverage; all attempt-1 findings still stand (including the 🟡 awaiting Ming).**

- 🟢 Disabled-room case (`src/server/chat/chat.db.test.ts:837-851`): sets `disabled_by` with `disabled_at` as `rooms_disabled_pair_check` requires (`db/migrations/20261201150000_room_disable.sql:5`); fresh room R3; `room_disabled` is checked before the rate limit (`chat.ts:124` vs `:152`); exact `toEqual` and no-notification assertions kept; 429 branch unchanged.
- 🟢 Posts ≥ 2 s apart (`:93`, `:112`, `:200`, `:875-876`, `:895-897`) only keep the 1/s limiter out of the way; rate-limit tests (`:183-206`, `:208-217`, `:219+`) still post at 500 ms / same instant and expect 429.
- 🟢 Org scoping coverage unchanged (`:153-179`, `:486-506`, `:655-677`, `:704-718`, `:821-834`, `:854-870`).
- 🟢 Unsend (`:872-891`) and markRead (`:893-918`) still assert own/target rows only.
- 🟢 Failed posts write nothing (`:131-140`, `:187-193`, `:205`, `:216`, `:833-834`, `:851`).
- 💭 Optional: also assert no message/mention rows in the disabled-room case.
- 🟡 (still open, needs Ming, refines A1) Unsend keeps the excerpt in already-read bell items (`src/server/notifications/chat-mention.ts:22-24`); fix as in attempt 1.
- 💭 Still open: guard the `::bigint` cast at `chat-mention.ts:48`.
