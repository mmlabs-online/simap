## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
Branch `ticket/SIM-093.6` @ da5cbe45, clean tree. DB checks ran against a throwaway local Postgres 16 cluster
(UTF8, 127.0.0.1:54417, `/var/tmp/simap-rev-0936`). The cluster was stopped and deleted afterwards. The pre-existing
`/var/tmp/simap-pg` (Nov 30) was not touched.
- `pnpm format:check`: exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: "check-layers: 1334 files, no violations"
- `pnpm test`: Test Files 519 passed | 1 skipped (520); Tests 5118 passed | 7 skipped (5125)
- `pnpm build`: exit 0
- `pnpm migrate`: exit 0, "applied 20261203180000_members_tier (2 ms)"
- `pnpm migrate:smoke`: "migrate smoke ok"
- `pnpm schema:check`: 196 pass, 0 fail, "schema check ok". All four section-21 items pass (exists/text/nullable;
  'owner' refused 23514 `members_tier_check`; user/manager/admin/null accepted; previous-image insert gives tier null).
- `pnpm test:db`: 3 full runs, each Test Files 32 passed (32), Tests 519 passed (519). The `manage.db.test.ts` flake
  the implementer reported did not reproduce in any of the 3 runs.
- All results match impl-log.md.

### Acceptance criteria
- [x] AC1: a new seat request, return or extension notifies each active Manager and Admin once. It never notifies the
  actor, a User, or a deactivated / left / removal-pending member. Evidence:
  - `src/server/notifications/notifications.db.test.ts:721` (seat request: exactly A, M1, M2; tier-null, User,
    deactivated, left, pending and other-org members get nothing; entity and payload checked).
  - `:739` (return by the owner, return by M1 with the actor dropped, extension).
  - Unit tests: `recipients.test.ts`, `notifications.test.ts`, `handoffs.test.ts` (fan-out after the audit; a refused
    start writes neither).
  - Code: `recipients.ts:11-20`. Wiring at `requests.ts:158-166` (inside `if (id)`) and `handoffs.ts:267-272` /
    `:331-336`.
- [x] AC2: a duplicate request adds nothing, another org is untouched, a failure rolls back, and 30-day retention
  applies. Evidence: `notifications.db.test.ts:779`. A duplicate (`created:false`) adds no row; the other org has none;
  a 31-day-old M1 row is deleted on the next write; a forced failure after the notifications insert leaves the count
  unchanged.
- [x] AC3: the tier is stamped on `/api/me`, refreshed on sync, and never used for authorization. Evidence:
  - Stamp, route side: `route.test.ts:99` (stamp), `:112` (no stamp for super_admin or after a refusal), `:122`
    (a stamp failure still returns 200 and logs the event only).
  - Stamp, DB side: `members.db.test.ts:166`.
  - Sync refresh: `sync.db.test.ts:395` and `:456` (silent and idempotent by xmin).
  - Guard: `tier-usage.test.ts`. I also grepped `src/app/api/**` and `src/server/**` myself: authorization reads only
    `ctx.tier` / `granted.tier` / the token tier. Nothing selects members with `*`, and `COLS` / `toDto` are unchanged.
- [x] AC4: the migration is expand-only and `pnpm schema:check` covers it. Evidence:
  `db/migrations/20261203180000_members_tier.sql` is one nullable `add column` (no default) plus a named check; there
  is no backfill, drop or rename. Section 21 is at `scripts/schema-check.mjs:1874` and passes (see Checks).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: layers clean. Parse, diff and builders are in lib; SQL is in server; the route only calls `stampTier`.
- R2: expand-only migration and README bullet.
- R6: every new query goes through `orgQuery` with `org_id = $1`. The CLAUDE.md R6 sentence matches the wording Ming
  approved (M-136).
- R7: the stamp runs after `withAuth` and after `getOrCreateMember` refusals, inside try/catch, so it never returns
  401/403. Notifications are written only on the success path inside the domain transaction.
- R3: the log line holds the event only.
- R4 (scope): every changed file is in the plan. `work/ming-todo.md` (M-136) and the ticket files are workflow
  records.

### Blockers from review agents
None. `security-review.md` has no 🔴 or 🟡 findings, only four 💭 notes.

### Nits (do not block)
- `src/server/members/tier-usage.test.ts:25-29`: the guard is a heuristic. It only catches `members` and `tier` in the
  same literal, and it cannot see a future read inside the three allowed files.
- `src/app/api/me/route.ts:34`: the failure log could include the SQLSTATE (still free of PII) so failures can be
  diagnosed.
- `src/lib/members/sync-diff.ts:32`: the edited doc-comment line runs past the usual ~120-column width (oxfmt
  accepts it).

### Follow-ups (out of scope)
- No backfill: Ming presses Sync now after deploy (listed under the plan's "Ming verification after merge").
- Ming verification after merge (from plan.md):
  - Sync now once.
  - Then, as a User, request a seat and start a return. Every Manager and Admin (not the User) sees both work
    notifications in the bell.
- Harden the tier guard: assert that `COLS` and the `toDto` keys never contain `tier`.
- Consider a pool `statement_timeout`, so a long sync cannot stall the `/api/me` stamp. Today the stamp only waits for
  the sync's row locks.
- Add `order by id` to the sync's `for update` select (pre-existing lock-order issue).
- Add an optional partial index for the Manager+ lookup if profiling shows a need.
- The `manage.db.test.ts` flake did not reproduce in 3 full runs. Keep watching CI.

### Review agents (attempt 1)
- `security-ai-generated-code-auditor` → `security-review.md`: no 🔴, no 🟡. 💭 tier-usage guard is a heuristic (assert `tier` never in `COLS`/DTO); 💭 stamp can wait on a running sync (consider pool `statement_timeout`); 💭 log SQLSTATE on stamp failure; 💭 demoted Manager keeps notifications until token expiry (accepted D7 lag).
