# SIM-093 security review (security-ai-generated-code-auditor)

## Attempt 1

**Verdict: no blockers.** One 🟡 should-fix (input validation) and four notes. Read-only review; checks were not run by this agent.

### Findings

1. 🟡 **Cursor validator accepts dates Postgres rejects → 500 instead of 400.** `src/lib/validate/notifications.ts:5,16`: `AT_RE` checks shape only and `Date.parse` is lenient; year `0000` and impossible days such as `2026-02-30T00:00:00.000000Z` pass, then fail the `$4::timestamptz` cast in `src/server/notifications/read.ts:56`, so `src/app/api/me/notifications/route.ts:15` answers 500 instead of 400 `invalid_request`. Low impact (signed-in, read-only, no leak) but breaks the plan's 200/400/404/503 contract. Fix: require a round-trip (`new Date(at).toISOString().slice(0,23) === at.slice(0,23)`) and year ≥ 1; add `0000-…` and `2026-02-30…` test cases.
2. 💭 SQL text interpolation (`write.ts:54` `NOTIFICATION_LIMITS.cleanupBatch`, `read.ts:20-21` `ISO`) uses compile-time constants only; every request value is a bound parameter. Safe.
3. 💭 Mark-all (`read.ts:129-136`) has no row cap; bounded by the caller's own rows and the 30-day window, returns only a count. Acceptable.
4. 💭 `manage.ts:537-544` sends `pg_notify` for a member being deactivated (D125/A6). Payload is ids + kind only. The SIM-093.4 stream must refuse deactivated members and close their streams.
5. 💭 The 1024-byte payload check (`db/migrations/20261203150000_notifications.sql:24-25`) relies on app-enforced code lengths (`src/lib/validate/room.ts:1`); the DB has no length check on `seats.code`/`rooms.code`. Follow-up for SIM-094 import.

### Checks that passed
- R6 org scoping: every query through `orgQuery` with `org_id = $1`; recipients only from a join on `members` of the token's org (`write.ts:33-34`); retention scoped (`write.ts:51-54`); wired paths keep org filters (`requests.ts:186-188,283-289`, `disable.ts:145-150`, `rooms.ts:262-275`, `manage.ts:436-438`).
- R6 member scoping: member resolved from verified `sub` (`read.ts:31-36`); list/count/mark filter `member_id` and the cutoff; mark-one non-uuid → 404 before DB (`[id]/read/route.ts:12`); other member/org/expired → 404 (`read.ts:110-115`).
- R7: handlers return only 200/400/404/503; validation before DB; mark-one idempotent via `coalesce(read_at, …)`.
- R3: payload is seat code, room code, fixed reason only (`build.ts:13-16`); DTO drops unknown keys (`build.ts:83-102`); signal is `{org, member, kind}` (`src/lib/realtime/signal.ts:22-27`); no new logs or env.
- Same transaction: calls inside the caller's `inTx`, after audit rows.
- Input bounds: `limit` 1–50, repeated params refused, cursor ≤ 80 chars with canonical uuid, `limit + 1` query, retention ≤ 200 rows with `skip locked`.
- Migration: expand-only, `org_id not null`, indexes lead with `org_id`, checks on kind/entity type/payload; no `member_id` FK is safe given the same-org join and members never deleted.

### Follow-ups (out of scope)
- `deleteSeat` drops pending requests and releases without notifications (already in plan follow-ups).
- SIM-093.4: member stream must check deactivation and org/member keys.
- SIM-094: bound seat/room code length before import.
