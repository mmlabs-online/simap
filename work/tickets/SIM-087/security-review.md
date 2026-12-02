# Security review — SIM-087

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only; Read/Grep/Glob only, no diff or checks run). No 🔴, no 🟡.

- **Authorization (R7): OK.**
  - The disable, enable and disable-impact routes use the wrapper tier `manager`, then return 422 `not_allowed` for a non-admin before any DB access.
  - The D86 grant comes through `ctx.tier`.
- **Org scoping (R6): OK.** Every query in `rooms/disable.ts` and `visibility.ts` goes through `orgQuery` with `org_id`. The triggers join on `org_id`. A room from another org returns 404.
- **SQL injection: none.** `visibleRoomSql` and `COUNTED_ROOM_SQL` only interpolate a literal alias from fixed call sites.
- **User read paths that could show a disabled room: none found.**
  - These apply the rule for a User: rooms, seats, seat, layout, presence, chat, events and search.
  - The Dashboard and the seats CSV leave the room out for every tier.
  - Device search and the devices CSV are safe because a disabled room has no placed devices (trigger-enforced).
- **Write guards: OK.** Assign, request create and approve, placement, check-in (self, move, provider) and chat post check the room under its lock. The trigger errors map to 422.
- **Secrets: none.**

💭 notes (follow-ups, not blockers):
1. `src/server/rooms/visibility.ts:12`: the rule fails open for a future tier. Suggested: `atLeast(tier, "manager") ? "true" : filter`.
2. User writes return 422 `room_disabled` while User reads return 404, which tells a User the room exists. This is intended by the acceptance criteria and assumption 1 (approved).
3. `src/app/api/rooms/[id]/events/route.ts:22`: visibility is checked only when the stream opens. An open User stream keeps receiving data-free signals until the token expires.
4. `db/migrations/20261201150000_room_disable.sql:9,26,45`: the trigger functions don't pin `search_path`. Harden in a later forward-only migration.

## Attempt 2
Agent: security-ai-generated-code-auditor (read-only). Scope: the attempt 2 change to `src/server/rooms/disable.db.test.ts` only; attempt 1's production-code result stands. No 🔴, no 🟡.

💭 note (test-only hardening; not a blocker):
- **Where:** `src/server/rooms/disable.db.test.ts:409-418`. The reset `set session_replication_role = origin` sits in `try`, not `finally`.
- **Risk:** if the UPDATE throws, the connection goes back to the pool still in `replica` mode, so later tests in that file could run with triggers off. This only happens in the throwaway test DB and only on a failure path.
- **Fix:** use `set local` inside a transaction, move the reset into `finally`, or call `c.release(true)`.

Checked, no issue:
- Replica mode is confined to the dedicated client and appears nowhere else in the repo.
- No privilege change for the production role.
- The fixture date is a bound parameter (`$4::date`).
- No secrets.
