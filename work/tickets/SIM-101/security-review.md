# SIM-101 — security review

## Attempt 1

Verdict: **PASS from a security standpoint.** No blockers, no should-fix items, two notes.

Limit: the auditor had no Bash; it reviewed the seven key files plus `src/server/request/read-json.ts`, `src/server/request/read-bytes.ts` and the DB tests. Other changed files were not reviewed.

### Focus areas
1. **Org scoping of mention ids: sound.** `src/server/chat/chat.ts:123-131` counts distinct ids with `org_id = $1 and id = any($2::uuid[]) and status = 'active'` via `orgQuery`; unknown, other-org and deactivated ids all get the same 422 `invalid_mention`. Room check first (`chat.ts:117-121`). DB layer: composite FKs `(org_id, member_id) → members(org_id, id)` and `(org_id, message_id) → chat_message(org_id, id)` (`db/migrations/20261202150000_chat_mentions.sql:11-13`); insert takes `org_id` from scope (`chat.ts:159-162`); read join scoped (`src/server/chat/sql.ts:13-17`). Test `chat.db.test.ts:693`.
2. **Validation before writes: sound.** Route order UUID → `readJson` → `parseChatPost` → normalise → `checkChatMentions`, all before the pool/transaction (`route.ts:32-40`). `parseChatPost` exact keys, canonical UUIDs, safe integers, ≤ 20 ranges (`src/lib/validate/chat.ts:13-42`). `checkChatMentions` ≤ 5 distinct, in-bounds code-point ranges, ≥ 2 cp, non-overlapping (also same start), starts with `@` (`chat.ts:53-69`). DB check repeats range rules (`migration:14`). In-tx member check precedes rate limit, insert and notify; refusals `Abort` and roll back. R7 holds (400/404/422/429/503 from the handler; auth codes only from `withAuth`).
3. **XSS: safe.** `src/ui/checkin/RoomChat.tsx:32-53` renders React text children in `<span>`/`<bdi>`, no `dangerouslySetInnerHTML`, no `href`. `mentionSegments` (`src/lib/chat/mentions.ts:20-38`) drops malformed ranges. Displayed name is the server's current `display_name`. Deleted messages: body cleared, `mentions: []` (`chat.ts:75`), rows deleted (`chat.ts:355-360`).
4. **Request size: adequate.** `readJson(req, 8192)` (`route.ts:33`) caps declared and streamed length (tests `read-json.test.ts:34,63,70,82`). DB work bounded (≤ 5 ids, ≤ 20 rows).

### Findings
- 🟢 **Text inside a mention range is hidden from readers** (`src/lib/validate/chat.ts:63-66`, `src/lib/chat/mentions.ts:31-33`). The server only checks the range starts with `@`, so a crafted client can cover arbitrary text with one range; readers (incl. a moderating Admin) see only `@Alice` while `body` keeps the text. Hides content, not XSS, no cross-org. Optional fix (spec decision): cap range length (e.g. `end - start <= 1 + display-name max`) or forbid `\n` in a range; or accept under D106.
- 🟢 **Race between the active-member check and the insert** (`chat.ts:125-131`). No row lock, so a member deactivated at the same moment could be mentioned once; org boundary still enforced by FK. Optional: `select id … for share` instead of `count(*)`, or accept.

No secrets/env exposure (R3); `RoomChat.tsx` imports only `@/lib` and ui modules (R1).

### Follow-ups (out of scope)
- `src/server/chat/chat.ts:111-116`: `postMessage` does not apply `visibleRoomSql(tier)` to the room lookup, while `listMessages`, `deleteMessage` and `markRead` do. A user who knows a hidden (e.g. disabled) room's id may be able to post to it. Unclear whether pre-existing; check against the room-visibility rule and ticket it if unintended.

## Attempt 2

Verdict: **PASS for security; attempt 2 changes nothing in the attempt-1 verdict.** No 🔴, no 🟡; both 🟢 notes stand.

Limit: no Bash; the auditor re-checked the lines cited in attempt 1 and found them unchanged: org-scoped member count (`src/server/chat/chat.ts:128`), composite FKs (`db/migrations/20261202150000_chat_mentions.sql:11-13`), org-scoped read join (`src/server/chat/sql.ts:13-17`), `readJson(req, 8192)` (`src/app/api/rooms/[id]/chat/route.ts:33`), no `dangerouslySetInnerHTML` in `src/ui/checkin/RoomChat.tsx`; `visibleRoomSql` still at `chat.ts:205,329,401`, not in the `postMessage` room lookup (attempt-1 follow-up).

Changed test `src/server/chat/chat.db.test.ts:720-732` ("a rename after posting…"): test-only change; the current `display_name` comes from the org-scoped join (`sql.ts:16`); showing a deactivated member's name on an old message is intended display behaviour.

### Findings
- 🟢 (unchanged) Text inside a mention range is hidden from readers (`src/lib/validate/chat.ts:63-66`, `src/lib/chat/mentions.ts:31-33`). Optional: cap range length, or accept under D106.
- 🟢 (unchanged) Race between the active-member check and the insert (`src/server/chat/chat.ts:125-131`). Optional: `select … for share` instead of `count(*)`.

### Follow-ups (out of scope, carried over)
- `postMessage` looks up the room without `visibleRoomSql(tier)`; check against the room-visibility rule.
- Orchestrator: confirm the merge changed nothing in the SIM-101 files beyond the ticket's own changes.
