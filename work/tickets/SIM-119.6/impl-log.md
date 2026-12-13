# Impl log - SIM-119.6

## Attempt 1

### Files touched
- `db/migrations/20261213150000_room_plan_image.sql` (new): the table. Timestamp is 150000, not the plan's 100000, because SIM-205 adds `20261213140000_ai_call_log.sql` and the migrator refuses an older file (orchestrator instruction). plan.md updated to match.
- `src/lib/validate/static-image.ts` (new), `chat-image.ts`: shared validator; chat delegates, exports unchanged.
- `src/lib/validate/plan-image.ts` (new): limits, types, opacity constants, `parsePlanOpacity`.
- `src/lib/sprites/layout.ts`: `PlanImageMeta`, optional `planImage` on `LayoutResponse`.
- `src/server/layout/plan-image.ts` (new): set / read / opacity / remove / meta.
- `src/server/layout/layout.ts`: admin read adds `planImage`.
- `src/app/api/rooms/[id]/plan-image/route.ts` (new): PUT, GET, PATCH, DELETE, all `tier: "admin"`.
- `scripts/schema-check.mjs`: section-1 line and section **44** (SIM-205 takes 43; the orchestrator resolves the append conflict).
- `db/migrations/README.md`: entry appended after the AI layout runs entry (append conflict with SIM-205 expected).
- `docs/spec-v1.md`: ROO-01 delete bullet mentions the plan image cascade (plan item).
- `src/server/layout/layout.db.test.ts`: admin statement count 7 -> 8, user read 7.
- `work/tickets/SIM-119.6/plan.md`: migration file name and section number.

### Tests added
`static-image.test.ts`, `plan-image.test.ts` (lib; includes the SQL drift guard), `plan-image/route.test.ts`, `plan-image.db.test.ts` (11 tests; concurrent-PUT test loops 10 rounds inside; the file was run 10x, all green).

### Check results (logs in the session scratchpad, `impl-SIM-119.6-*.log`)
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- `pnpm test`: Test Files 899 passed | 1 skipped; Tests 9331 passed | 7 skipped
- `pnpm build` exit 0
- `pnpm test:db` (full): Test Files 78 passed; Tests 1216 passed
- `pnpm schema:check`: "schema check ok"; `pnpm migrate:smoke`: "migrate smoke ok"

### Out-of-plan files
None (plan.md edit is bookkeeping for the renamed migration).

### Follow-ups
- As in the plan: version restarts at 1 after remove + re-upload; SIM-119.6b should drop its cache entry when `planImage` is null, SIM-119.6d should compare sha256 as well as version.

### Scope self-check
Only plan files touched; no stack, env or error-code changes.
