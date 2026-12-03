## Attempt 1 — 2026-12-03

D-number re-checked: D131 was the last row, so D132 is used. Migration timestamp re-checked: latest existing was `20261204090000`, so `20261204120000` is used.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261204120000_notification_chat_mention.sql` (new) | widen kind and entity type checks (High path, approved) |
| `db/migrations/README.md` | migration entry with rollback note |
| `scripts/schema-check.mjs` | check 20 uses `bogus_type`; new section 24 |
| `src/lib/notifications/types.ts`, `build.ts` | kind, entity type, payload keys, `chatMention` builder, DTO whitelist |
| `src/server/notifications/write.ts` | extract `signalMembers` (behaviour unchanged) |
| `src/server/notifications/chat-mention.ts` (new) | unsend drop (A1) and read-up-to (A2) |
| `src/server/chat/chat.ts` | write in `postMessage` tx, drop in `deleteMessage`, read in `markRead` |
| `src/server/notifications/read.ts` | `countMyUnreadByKind`; `countMyUnread` delegates |
| `src/app/api/me/notifications/unread-count/route.ts`, `src/app/api/me/unread-summary/route.ts` | additive `chatMention`; summary excludes chat_mention (D132) |
| `src/ui/notifications/notifications-api.ts`, `NotificationsProvider.tsx`, `notifications-state.ts` | `chatMention` count, `unreadChatMention` state, href case, `countKind` |
| `src/ui/copy/notifications.ts` | `kinds.chat_mention` text |
| `src/lib/tab-title.ts`, `src/ui/shell/useTabTitle.ts` | tab bell term excludes chat_mention while visible |
| `docs/spec-v1.md`, `work/decisions.md` | NTF-01, PRE-08, §4, change log; D132 |
| test files (see below) | R5 |

### Tests added / changed
- `src/lib/notifications/notifications.test.ts` › "chatMention (SIM-130)" (5 cases: fan-out shape, dedupe, caps, 4-byte worst case under 1024 bytes, DTO whitelist)
- `src/ui/notifications/notifications-state.test.ts` › "chat_mention (SIM-130)" (text, link, countKind)
- `src/ui/notifications/NotificationBellView.test.tsx` › "a chat_mention row renders as a link with its text and time"
- `src/ui/notifications/notifications-api.test.ts` › unreadCount with chatMention / missing / non-number
- `src/lib/tab-title.test.ts` › bellForTab subtracts chat_mention; combined one-mention-counts-once
- `src/app/api/me/unread-summary/route.test.ts`, `src/app/api/me/notifications/notification-routes.test.ts` (updated mocks, new case, additive field)
- `src/server/chat/chat.db.test.ts` › "chat (db): mention notifications" (8 cases), `src/server/notifications/notifications.db.test.ts` › "chat mention count (SIM-130)"
- `scripts/schema-check.mjs` section 24 (3 checks)
- NOT RUN here: the DB tests and schema-check need Postgres (none in this container). They are written but unexecuted; CI `pnpm test:db` must confirm them.

### Checks (actual output summary)
- format:check: "All matched files use the correct format."
- typecheck: exit 0; check:layers: "1381 files, no violations"
- test: Test Files 537 passed | 1 skipped (538); Tests 5374 passed | 7 skipped (5381)
- build: exit 0
- `pnpm migrate:smoke`: needs `DATABASE_URL` ("DATABASE_URL is not set"), not run. `pnpm test:db`, `pnpm schema:check`, `pnpm migrate`: not run (no Postgres/Docker).

### Out-of-plan files
None. `NotificationBellView.tsx` needed no change.

### Follow-ups (noticed, not done)
- UI grouping of many unread mentions per room if spam shows up (A5).
- SIM-127 (DONE, not merged) also touches `build.ts`/`write.ts` callers; expect a trivial rebase (A10).

### Scope self-check
- Could the diff be smaller? No; every file is in the plan.
- Diff size: see `git diff --stat` of the commit (product code well under the 450-line stop threshold).

## Attempt 3 (REWORK 2)
Fixes for the 3 failing tests in `src/server/chat/chat.db.test.ts` > "chat (db): mention notifications" (test-only change):
- Room-disable update now sets `disabled_by` (pair check); it uses a fresh empty room (R3) because `world()`'s R2 has an occupant and the empty-room trigger refuses to disable it.
- Posts by the same author spaced >= 2 s apart (unsend and markRead tests) so the 1/s chat rate limit is not hit; delete/read times moved after the posts.
- Out-of-plan files: none. Follow-ups: none. Security-review warning left untouched (awaits Ming).
- Checks: `pnpm test:db` 36 files, 589 passed; `pnpm test` 5374 passed, 7 skipped; format:check, typecheck, check:layers (no violations) green.
