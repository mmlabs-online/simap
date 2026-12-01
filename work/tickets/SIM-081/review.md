## Attempt 1 — 2026-12-01
Verdict: PASS

Scope reviewed: the approved SIM-081.1 slice only (migration for both tables, validator, query parser, rate limit,
retention, GET/POST `/api/rooms/[id]/chat`). DELETE + audit, deletion reporting, mark read and unread are SIM-081.2
(approved split, M-104) and are not judged here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc).
- `pnpm check:layers` — exit 0, "check-layers: 1088 files, no violations".
- `pnpm test` — exit 0, "Test Files 422 passed | 1 skipped (423); Tests 4220 passed | 7 skipped (4227)".
- `pnpm build` — exit 0; route `ƒ /api/rooms/[id]/chat` listed.
- `pnpm migrate:smoke` (local Postgres) — exit 0, "migrate smoke ok".
- `pnpm schema:check` (local Postgres) — exit 0, "schema check ok"; "pass: 1 later run applies room_chat" and 13
  `pass: 16 …` lines.
- `pnpm test:db` (local Postgres) — exit 0, "Test Files 25 passed (25); Tests 397 passed (397)" (25 = 24 on
  origin/main + `src/server/chat/chat.db.test.ts`).
All match impl-log.md attempt 1.

### Acceptance criteria
- [x] 1 POST without an active check-in in that room → 422 `not_checked_in_here`, nothing written; auth codes only from
  the wrapper — evidence: `chat.db.test.ts` "is refused 422 not_checked_in_here with no row" (no presence, other room,
  super-admin with a member row, no member row, seat released, checked out, yesterday's open row UTC+7; final count 0);
  `route.test.ts` "maps refusals; … never 401/403 from the handler", "401 without a token, service not called";
  `src/app/api/rooms/[id]/chat/route.ts` returns only 400/404/422/429/503/200/201.
- [x] 2 Body NFC, trimmed, 1–500 code points, emoji ZWJ/VS16, newlines kept, other controls refused (422) — evidence:
  `src/lib/validate/chat.test.ts` (Vietnamese, NFD→NFC with 500 NFC code points, ZWJ/VS16/skin tone/keycap/tag flag,
  500/501, 250×😀, empty/spaces/newlines, CRLF/CR, NUL/BEL/TAB/DEL/C1/ZWSP/RLO/isolate/inner FEFF/LS/lone surrogate);
  `route.test.ts` "refused body -> 422 invalid_message, service not called"; DB backstop schema-check §16 (empty / 501
  refused, 500 two-unit emoji accepted).
- [x] 3 >1/s or >20/min → 429 `too_many_messages` with `Retry-After` — evidence: `src/lib/chat/rate.test.ts` (4 tests);
  `chat.db.test.ts` "1 per second …", "20 per minute …", "two concurrent posts …: one 201, one 429", "counts across
  rooms"; `route.test.ts` asserts `retry-after: 3`.
- [x] 4 List: last 7 days only, latest 50, `after`/`before` paging — evidence: `chat.db.test.ts` "latest 50 ascending
  with hasMore; before pages older; after returns newer", "the 7-day window: exactly now-7d excluded, now-7d+1s
  included"; `chat-query.test.ts` (bounds, bigint max, duplicates, both cursors, blank = absent).
- [x] 5 Expired rows deleted in the POST transaction, bounded 500, no cron — evidence: `chat.db.test.ts` "a post deletes
  at most 500 of the room's expired rows; others untouched" (600 → 100 → 0, room B's 3 kept, refused post deletes
  nothing); `src/server/chat/chat.ts` cleanup inside `inTx` after the insert.
- [x] 6 Org scope, 404 for another org's room, room delete cascades, chat not in exports/search/dashboard — evidence:
  `chat.db.test.ts` "another org's room and an unknown room are 404 with no row" (member and super-admin POST, GET),
  "deleteRoom(force) removes the room's chat_message and chat_read rows only"; every statement in `chat.ts` goes
  through `orgQuery` with `org_id = $1`; grep `chat_message|chat_read` in src/scripts/db → only the migration, its
  README entry, `scripts/schema-check.mjs`, `src/server/chat/**`.
- [x] 7 Posts not audited — evidence: `chat.db.test.ts` "writes no audit row".
- [x] 8 Migration forward-only, expand-only, passes the org rule — evidence: `db/migrations/20261201120000_room_chat.sql`
  only creates a sequence, two tables, indexes; all FKs org-inclusive; `migrate:smoke` and `schema:check` (§1, §2
  catalogue, §16) green.

Ming verification after merge (not verified here, carry into the PR):
- On production: check in to a room, POST one message with the token via dev tools / `curl`, read it back with GET.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `chat.ts`/`sql.ts` start with `import "server-only"`; only the route imports `@/server/chat`; `check:layers` green.
- R2: new expand-only migration, no edit to an applied migration; README entry added.
- R3: no config or env added.
- R4: every changed product file is in the plan's file list; `src/ui/copy/api.ts` is justified under `Out-of-plan
  files` (`satisfies Record<ApiErrorCode, string>` forces copy for the three new codes, D36). `work/**` changes are
  board/ticket bookkeeping for the approved split (SIM-081.2 ticket, SIM-082 dependency, M-104).
- R5: checks green; new logic covered by unit, route and DB tests.
- R6: every query scoped by `org_id = $1` via `orgQuery`; insert uses the guarded select form; super-admin cannot post.
- R7: handler emits no 401/403; all refusals happen before or roll back with the write (`Abort` inside `inTx`).

### Blockers from review agents
None (orchestrator to fill from `security-review.md` if the security trigger runs).

### Nits (do not block)
- `src/lib/validate/chat.ts:19` — the ZWJ in `REFUSED` is a literal invisible U+200D character inside the class
  `[‍\u{E0020}-\u{E007F}]`; write it as `‍` so the exception is visible and survives editors that strip
  zero-width characters.
- `src/server/chat/chat.db.test.ts` retention test checks that a refused 422 post deletes nothing, but not a refused
  429 post (plan Tests row says "422/429"). Behaviour is correct by construction (cleanup runs after the rate check in
  the same transaction).
- `src/server/chat/chat.ts` `postMessage`: `created_at` is the `now` taken before the transaction waits on the member /
  advisory locks, so under contention a higher id can carry a slightly earlier `created_at`. Harmless for cursors (they
  use ids); only affects which row falls out of the 7-day window first by milliseconds.

### Follow-ups (out of scope)
- SIM-081.2: DELETE + audit, `deletedAfter`/`deletedIds`, mark read, unread (contract fixed in plan.md).
- Optional idempotency key on POST (A13) if duplicate messages after network retries become a problem.
