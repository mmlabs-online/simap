## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1286 files, no violations"
- `pnpm test`: exit 0, "Test Files 498 passed | 1 skipped (499) / Tests 4905 passed | 7 skipped (4912)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db` (local Postgres 16 cluster, reviewer's own local-only role and database, nothing committed): exit 0,
  "Test Files 31 passed (31) / Tests 497 passed (497)" (matches impl-log). A first run with a non-superuser role failed
  one pre-existing test (`src/server/rooms/disable.db.test.ts` › "moveSeat is refused ... trigger bypassed": `set
  session_replication_role` needs superuser); that file is not in this diff and passes with a superuser local role, as
  the compose dev role is. Environment only, not a finding.
- `pnpm migrate`: exit 0, "applied 20261203150000_notifications"
- `pnpm schema:check`: exit 0, "schema check ok"; section 20: 7 × pass (kind / entity_type / payload checks 23514 with
  constraint names, both indexes, row survives a member status change), 0 fail
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok"

### Acceptance criteria
- [x] Deciding a seat request creates one notification for the requester in the same transaction. Evidence:
  `src/server/notifications/notifications.db.test.ts` › "approve: one seat_request_approved for the subject, no
  seat_assigned; rivals get seat_request_rejected", "reject: one seat_request_rejected; subject = actor, repeat and
  no-op: none", "a rolled-back transaction writes no notification" (all pass). Code: `src/server/requests/requests.ts`
  approve/reject call `writeNotifications(c, ...)` with the tx client after the audit rows. Subject = requester (D23:
  users request only for themselves).
- [x] Assigning, moving or releasing a member's seat by someone else creates one notification for that member; own
  action creates none. Evidence: same file › "setOccupant assign / replace / remove" (incl. noop), "a member's own
  assign, clear and releaseSeat write none for them", "super-admin style actor (no member row) notifies the affected
  member", "disableRoom: ...", "deleteRoom(force) and a direct delete with pending requests only",
  "deactivateMember(release) and requestMemberRemoval: ...". Wiring checked in `seats.ts` (setOccupant, after
  `writeOccupant`; noop returns earlier), `rooms/disable.ts`, `rooms/rooms.ts` (reads before the cascading `delete
  from seats`), `members/manage.ts` (reads before the release update). Grep of `occupant_id` writes in `src/server`
  finds no other path that changes an occupant (`deleteSeat` refuses occupied seats).
- [x] A member reads only their own notifications in the token's org; unread count and mark-read work. Evidence:
  db › "list is newest first, keyset pages without gaps or duplicates (equal created_at too)", "member and org
  isolation for list, count, mark one and mark all", "mark one and mark all are idempotent; unread count follows";
  `src/app/api/me/notifications/notification-routes.test.ts` (6 tests: 200/400/404/503, `no-store`, scope + sub +
  access passed, 401 from the wrapper). Member resolved from verified `sub` in `ctx.scope` (`read.ts` `myMemberId`).
- [x] Rows older than 30 days are removed on write; auth refusals only from the auth wrapper (R7). Evidence: db ›
  "a write deletes the recipient's rows at or before now - 30 d, keeps now - 30 d + 1 ms, leaves others", "deletes at
  most cleanupBatch rows per write", "reads skip expired rows and an expired id cannot be marked";
  `src/lib/notifications/notifications.test.ts` (retentionCutoff UTC / UTC+7 boundary). R7: the 4 route files return
  only 200/400/404/503 themselves; 400/404 validation runs before the service; no status after a write.

Ming verification after merge (from plan): none for this slice; optionally confirm the `migrate` job applied
`20261203150000_notifications.sql`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: lib files pure, server files start with `import "server-only"`, routes are the only entry,
`check:layers` green. R2: one new expand-only migration, no applied migration edited, README entry with no-FK reason
and rollback note. R3: no new env; payload holds seat/room codes and reason only, the signal holds ids and kind only.
R4: every changed product file is in the plan's file list (`work/ming-todo.md` and ticket files are workflow
bookkeeping). R5: new logic has unit, route and DB tests. R6: every query goes through `orgQuery` with `org_id = $1`;
the insert joins recipients through `members` of the scope org; reads use the member from the verified `sub`;
super-admin access reads as no member. R7: see AC4.

### Blockers from review agents
Review trigger `security-ai-generated-code-auditor` applies (`src/server/`, `db/`, `**/*.sql` changed); its result is
added by the orchestrator. None from this reviewer.

### Nits (do not block)
- 💭 The rollback test calls `writeNotifications` directly inside `withTx` and throws, instead of failing a domain path
  after its insert; the plan allows "or a forced error", and every domain call site passes the tx client `c`.
- 💭 `src/server/notifications/read.ts` imports `ISO` from `src/server/requests/requests.ts`; a shared home would be
  tidier (already in impl-log follow-ups).
- 💭 `rejectRequest` skips the notification only when the seat row is missing (cannot happen under the FK); fine.

### Follow-ups (out of scope)
- `deleteSeat` cascades pending requests without notifying the requesters (plan and impl-log already list it).
- Future seat-changing paths (SIM-094 import first) must call `writeNotifications` (comment added in `rooms.ts`).
- SIM-093.4: member SSE stream; until then the `simap_member_events` signal has no listener.

### Review agents (attempt 1)
- `security-ai-generated-code-auditor` (`security-review.md`, Attempt 1): no 🔴. One 🟡 (cursor validator accepts dates Postgres rejects → 500 instead of 400) recorded as a follow-up.
