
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

# Impl log — SIM-081.2 — attempt 2 (REWORK)

## Fix
- Issue 1: `src/server/chat/chat.db.test.ts` audit test now orders by `(meta->>'messageId')::bigint` instead of the random uuid `id`. Test-only change.

## Checks
- format:check: exit 0
- typecheck + check:layers: exit 0, "1092 files, no violations"
- test: 424 files passed | 1 skipped; 4235 tests passed | 7 skipped
- build: exit 0
- test:db after fix: 6 runs, all exit 0, "Test Files 25 passed (25) / Tests 410 passed (410)" each time.
- Before the fix (first mistaken edit hit the wrong line, no change), 5 of 6 runs failed: 4x the chat audit test, 1x once `manage.db.test.ts > members (db): device visibility > getMember as user ...` ("expected [ Array(1) ] to deeply equal [ …(2) ]"). That members failure did not recur in 6 runs after the fix; it is outside this ticket (possible separate flake).

## Out-of-plan files
None.

## Scope self-check
One test query line changed.
