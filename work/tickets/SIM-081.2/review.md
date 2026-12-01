## Attempt 1 — 2026-12-01
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1092 files, no violations".
- `pnpm test` — exit 0; "Test Files 424 passed | 1 skipped (425)", "Tests 4235 passed | 7 skipped (4242)".
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — **exit 1**; "Test Files 1 failed | 24 passed (25)", "Tests 1 failed | 409 passed (410)":
  `FAIL src/server/chat/chat.db.test.ts > chat (db): delete > exactly one chat.message.delete audit row with three meta
  keys and no body` — `expected { own: false, … } to deeply equal { messageId: '769', … }` at chat.db.test.ts:485.
  This contradicts impl-log ("test:db: 25 files, 410 tests passed"): the test is order-dependent (Issue 1).

### Acceptance criteria
- [x] AC1 DELETE rights, idempotency, 7-day 404 — evidence: chat.ts `deleteMessage` (already-deleted return before the
  permission check; `atLeast(tier, "admin")` or own; window filter on the select); DB tests "the author not checked in
  deletes…", "an Admin and a super-admin delete another's message", "Manager and User … 422 not_allowed; row and audit
  unchanged", "second delete -> 200 …", "404 and nothing written: …" — all passed in my run; route test "maps 404 and
  422 not_allowed; never 401/403 from the handler" passed.
- [ ] AC2 one audit row per deletion, no body — implementation is correct (`writeAudit` with exactly
  `messageId, authorId, own`, entity `room`), but its DB test is flaky and failed in my run; see Issue 1. "post: writes
  no audit row" stays green.
- [x] AC3 `deletedAfter` reporting, cap 200, window — evidence: chat-query.test.ts "parseChatListQuery deletedAfter";
  DB tests "reports deleted ids in deletion order; cursors per rules", "201 deletions: first poll 200 ids …", "expired
  and other rooms' deletions are not reported"; GET route test "deletedAfter=0 is passed to the service; a bad one ->
  400".
- [x] AC4 mark read forward-only, clamped, super-admin no write — evidence: chat.test.ts "parseMarkRead"; DB tests
  "stores the id; lower id is a no-op; higher id clamps …" and "super-admin and a sub without a member row …";
  read/route.test.ts. The `case when count(*) > 0` deviation is justified in impl-log and is correct (Postgres `least`
  ignores NULL).
- [x] AC5 unread formula, 0 for super-admin — evidence: DB test "unread counts the window of others' live messages
  after the read id; GET and mark-read agree" (expired, own, deleted, other room excluded; super-admin and no member
  row → 0/null).
- [x] AC6 org scope — evidence: every new statement goes through `orgQuery` with `org_id = $1`; DB test "another org's
  room or message -> 404, nothing written"; `routes-guarded.test.ts` green inside `pnpm test`.

### Issues
#### Issue 1 — 🔴 blocker — flaky test / red check
- **Where**: `src/server/chat/chat.db.test.ts:478` (query) and :485-486 (assertions).
- **Expected**: the audit test passes deterministically, so `pnpm test:db` (CI) is green.
- **Actual**: the rows are read with `order by id`, but `audit_log.id` is `uuid default gen_random_uuid()`
  (`db/migrations/20261120150000_init.sql:210`), so row order is random; the test fails about half the time (failed in
  my run: rows[0] was the Admin's `own: false` row).
- **Fix instruction**: order deterministically, e.g. `order by (meta->>'messageId')::bigint` (`mine` is seeded before
  `theirs`, so its id is lower), or drop the ordering and assert with `expect(rows.map(r => r.meta)).toEqual(
  expect.arrayContaining([...]))` plus `toHaveLength(2)`. Do not order by `created_at` alone. Re-run `pnpm test:db`
  a few times and record the real result in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: routes import only server/lib, `chat.ts` keeps `import "server-only"`, check-layers clean.
R2: no migration. R4: changed files match the plan's list (plus the usual board/ticket bookkeeping). R5: blocked by
Issue 1 (a check is red). R6: all new SQL scoped by `org_id = $1` via `orgQuery`; permissions from `ctx.tier`/
`ctx.access` only. R7: handlers return only 400/404/422/503; the 422 refusal aborts before the update and audit.

### Blockers from review agents
None.

### Nits (do not block)
- `chat.db.test.ts` unread test: `expect(b.id).toBeDefined()` is only there to use `b`; a comment or asserting the
  count explicitly would read better.

### Follow-ups (out of scope)
- Invisible-only chat bodies in `normalizeChatBody` (decision 3, already listed in impl-log).
