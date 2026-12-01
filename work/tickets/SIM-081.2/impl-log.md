
# Impl log — SIM-081.2 — attempt 1

## Files touched
- `src/server/chat/chat.ts` — `lockRoom` extracted (used by `postMessage`); `deleteMessage`, `markRead`, `unreadState`; `listMessages` adds deletions, cursor, unread, lastReadId; `Refusal` + `not_allowed`. Required because: scope.
- `src/lib/chat/types.ts` — new response fields and DTOs. Required because: shared DTOs.
- `src/lib/validate/chat-query.ts` — `deletedAfter`. Required because: deletion cursor parsing.
- `src/lib/validate/chat.ts` — `parseMarkRead`. Required because: mark-read validator.
- `src/app/api/rooms/[id]/chat/[messageId]/route.ts` (new), `src/app/api/rooms/[id]/chat/read/route.ts` (new). Required because: routes.
- Tests: `chat.db.test.ts`, `chat-query.test.ts`, `chat.test.ts`, `chat/route.test.ts`, `[messageId]/route.test.ts` (new), `read/route.test.ts` (new).

## Deviation from plan
- The mark-read clamp uses `case when count(*) > 0 then least($4::bigint, max(id)) end` instead of plain `least(...)`: Postgres `least` ignores NULL, so an empty room would have stored the requested id. Caught by the DB test.

## Checks
- format:check: exit 0, all files formatted
- typecheck + check:layers: exit 0, "no violations"
- test: 424 files passed, 4235 tests passed, 7 skipped
- test:db: 25 files, 410 tests passed
- build: exit 0; schema:check: exit 0

## Out-of-plan files
None.

## Follow-ups
- Invisible-only chat bodies in `normalizeChatBody` (decision 3).

## Scope self-check
Only plan files touched; no migration; no refactor beyond `lockRoom`.
