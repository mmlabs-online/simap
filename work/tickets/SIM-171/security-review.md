# SIM-171 security review

## Attempt 1

## Security review: SIM-171 (kudos schema and API), attempt 1. Verdict: PASS (no blockers)

I found no 🔴 or 🟡 findings. Every point you asked me to check holds. I read the code only and did not run the checks; R5 still needs green checks from the orchestrator.

### What I checked and how it holds

**R6 (org scoping):**
- Every SQL statement in `/home/user/simap-wt171/src/server/points/kudos.ts` goes through `orgQuery` with `org_id = $1`.
- Both joins bind the org: `t.org_id = k.org_id` at lines 200 and 335.
- The keyset subquery is scoped too: `c.org_id = $1 and c.from_member_id = $2` at line 338.
- The advisory-lock keys include the org id (lines 70 and 82).
- The migration's primary key is `(org_id, id)`, and both foreign keys are `(org_id, member)`, so the database also refuses a cross-org recipient (migration lines 26–28).
- No query reads or sums across orgs. The test at line 279 confirms the budget is per org.

**R7 (no 401/403 after side effects):**
- The route handlers in `/home/user/simap-wt171/src/app/api/kudos/{route.ts,budget/route.ts,sent/route.ts}` never return 401 or 403.
- `sendKudos` returns only 200, 201, 404, 409 or 422.
- After the insert, only the ledger row, the notification and the budget read run. A failure there throws, the transaction rolls back and the caller gets 500.
- 401 and 403 come only from `withAuth`, before the handler runs.

**Sender identity:**
- The sender is resolved only from `ctx.sub` of the verified token (`senderOf`, kudos.ts:55–56).
- `validateKudosBody` (`/home/user/simap-wt171/src/lib/validate/points.ts:113`) requires exactly `memberId, reason, requestId`. The request cannot carry a sender, an amount or a points value.
- The points come from settings, and the ledger `actor` is `ctx.sub`.
- A super_admin with no member row gets 422 `no_linked_member`.

**Race safety (budget and pair limits):**
- Lock order is: sender advisory lock (kudos.ts:189), then the member `for key share` locks, then the pair advisory lock on the sorted pair (kudos.ts:231). Both counts run after that.
- A→B and B→A take different sender locks and the same pair lock, so there is no lock cycle.
- `for key share` locks on members do not conflict with each other.
- The db tests cover parallel sends for both limits (kudos.db.test.ts:241 and 252).

**Replay and idempotency:**
- The request id is the kudos primary key within the org.
- A reused id from another sender returns 409 `not_allowed` and does not return the prior row's content (kudos.ts:206–207; tested at db.test:171).
- If two senders race on the same id, `on conflict do nothing` makes the loser re-run the replay. That runs in a fresh READ COMMITTED snapshot, so the loser gets 409 (kudos.ts:268–272).
- The ledger key `(member, kudos, ref)` cannot collide across senders.

**PTS-10 (reason kept out of logs, audit and notifications):**
- The notification payload is `{amount, sender display name}` only (`/home/user/simap-wt171/src/lib/notifications/build.ts:179–180`).
- No audit row is written (OQ-147).
- `withAuth` logs only the event name and the error code, never the body or the database error detail (with-auth.ts:117).
- The reason is stored in `points_ledger.reason`. Only the recipient's own history and the admin-tier member history (`/home/user/simap-wt171/src/app/api/admin/points/members/[id]/history/route.ts:24`) read it, which matches the ticket.
- The manager `granted` views filter `source in ('grant','mission')` (history.ts:212, grants.ts:37), so kudos never leak there.

**Append-only:**
- Triggers refuse update, delete and truncate (migration lines 43–50; tested at db.test:360).
- The migration header documents the known bypasses (table owner, `session_replication_role`), the same as for `points_ledger`.
- The constraints `kudos_not_self_check`, `kudos_reason_check` and `kudos_week_check` back up the app-level checks.

### Findings

- 💭 kudos.ts:214 vs 227: the replay check runs before the sender-active check (`notActive(sender)`). A sender with `left_org_at` or `removal_requested_at` set who replays their own earlier request id gets 200 with the original result. Nothing is written, so this is harmless, and a deactivated member is already stopped by `withAuth`. Fix if you want strictness: run `notActive(sender)` right after `senderOf`, before `replay()`.
- 💭 kudos.ts:195–212: a replay with the same id but a different `memberId` or `reason` silently returns the first send's result. This is the standard D168 idempotency behaviour and not a security issue; a route test pinning it would document the intent.
- 💭 kudos.ts:206: the 409 for a foreign sender reveals that a request id exists. Request ids are random browser UUIDs, so they cannot practically be guessed. No action needed.
- 💭 kudos.ts:265: `created_at` and `week` come from the app clock, not the database's `now()`. `kudos_week_check` keeps them consistent with each other. Clock drift between app instances could place a send just across a week or month boundary. That is a correctness edge, not a security issue.

### Follow-ups (out of scope)
- When an org purge is built, its migration must explicitly handle the `kudos` append-only triggers. The migration header already says so.
