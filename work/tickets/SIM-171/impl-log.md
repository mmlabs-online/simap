
## Attempt 1

### Files touched
- `db/migrations/20261211090000_kudos.sql` (new): kudos table, 3 indexes, append-only triggers, `notifications_kind_check` + `kudos_received`. Required because: schema (R2).
- `db/migrations/README.md`: migration documented. Required because: every migration is listed there.
- `scripts/schema-check.mjs`: section 38. Required because: `schema:check` covers each migration.
- `src/lib/points/kudos.ts`, `kudos.test.ts` (new): week/month windows, limit check, DTO types.
- `src/lib/validate/points.ts`, `points.test.ts`: `validateKudosBody`.
- `src/server/points/kudos.ts`, `kudos.db.test.ts` (new): `sendKudos`, `readKudosBudget`, `listSentKudos`.
- `src/app/api/kudos/route.ts`, `budget/route.ts`, `sent/route.ts`, `kudos-routes.test.ts` (new).
- `src/lib/api/error.ts`, `src/ui/copy/api.ts`: `self_kudos`, `kudos_budget`, `kudos_pair_limit`.
- `src/lib/notifications/types.ts`, `build.ts`, `notifications.test.ts`, `src/ui/copy/notifications.ts`, `src/ui/notifications/notifications-state.ts`, `notifications-state.test.ts`: `kudos_received`.

### Tests added
Unit: kudos helpers, validator, builder, notification text/href, route tests. DB: `kudos.db.test.ts` (14 tests: atomicity/rollback, no audit, replay, budget, self, pair, both parallel cases, GET = send, R6, inactive, points off, super-admin, sent list, append-only). schema-check section 38 (8 checks).

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: ok. `pnpm check:layers`: 1992 files, no violations.
- `pnpm test`: Test Files 778 passed | 1 skipped; Tests 7962 passed | 7 skipped (before the db test file; unit tests only).
- `pnpm test:db`: Test Files 64 passed (64); Tests 1008 passed (1008).
- `pnpm schema:check`: schema check ok (38 checks pass). `pnpm migrate:smoke`: migrate smoke ok. `pnpm build`: ok.
- `rg "console\.|log\(" src/server/points/kudos.ts src/app/api/kudos`: empty.

### EXPLAIN (empty local table, seqscan off, literal ids)
- Budget count: `kudos_org_from_week_idx` (bitmap index scan).
- Pair count: `Index Scan using kudos_org_pair_created_idx`, Index Cond uses the `LEAST/GREATEST` expressions and the created_at range.
- Sent list: `Index Scan using kudos_org_from_created_idx`.

### Out-of-plan files
None.

### Follow-ups
- SIM-172 removes `pointsCopy.kudosNote`.
- If SIM-175 widens `notifications_kind_check`, its list must include `kudos_received`.

### Scope self-check
Only plan files changed; no audit row, no console/logging, no new env, no `src/server/http/**` change.

## Rebase onto main (after SIM-173)
- `git rebase origin/main`: one conflict, `src/lib/validate/points.test.ts` (SIM-173 `validateRankingQuery` tests vs SIM-171 `validateKudosBody` tests, both add-only). Kept both describe blocks; no other conflicts, no other code changes.
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` (2004 files, no violations): pass.
- `pnpm test`: 781 files passed, 1 skipped; 7993 tests passed, 7 skipped.
- `pnpm schema:check` (local DB): exit 0. `pnpm test:db`: 65 files, 1020 tests passed.
