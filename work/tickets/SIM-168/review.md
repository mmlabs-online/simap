## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 1921 files, no violations"
- `pnpm test`: exit 0, "Test Files 757 passed | 1 skipped (758); Tests 7715 passed | 7 skipped (7722)"
- `pnpm build`: exit 0
- `pnpm schema:check` (local PG16, throwaway DB): exit 0, "schema check ok". Includes "1 later run applies missions", section 2 (org_id / FK / unique key checks) and all six section 35 lines.
- `pnpm test:db` (local PG16, throwaway DB): exit 0, "Test Files 60 passed (60); Tests 901 passed (901)" (60 = every `*.db.test.ts`, including `missions.db.test.ts`)
- The reviewer's results match impl-log.md attempt 1.

### Acceptance criteria
- [x] Migration applies forward-only, expand only. Evidence: `db/migrations/20261210090000_missions.sql` has only `create table` / `create index`, with no alter or drop of existing objects. schema:check prints "pass: 1 later run applies missions" and "1 second run is up to date". test:db builds its database through the migrator.
- [x] Every check and the unique key reject bad rows in `test:db`. Evidence: `missions.db.test.ts:106-270`. Each of the 7 missions checks and 3 claims checks asserts SQLSTATE and constraint name. The unique key test (`:255`) also covers a re-claim after withdraw. Valid boundary values are accepted (100-character Vietnamese title, 1,000-character description, reward 1/1000, note 200, approved claim with null `decided_by`).
- [x] Every table has `org_id` and cross-org references are impossible. Evidence: schema:check section 2 passes. `missions.db.test.ts:272-305` asserts 23503 for all four composite FKs.
- [x] `pnpm schema:check` passes. Evidence: the output above.
- Ming verification after merge: none (as the plan states).

Scope: all 5 changed code/doc files are in the plan's file list, plus the ticket's own work files. High path `db/migrations/**` is named in the plan, and the plan was approved in batch 2026-12-09-2.

### Issues
#### Issue 1 — 🔴 blocker — correctness / pagination bounds (Domain focus)
- **Where**: `src/server/points/missions-sql.ts:137-138` (`listOpenMissions` keyset cursor subquery)
- **Expected**: Paging continues after the cursor's position when the mission used as cursor (the last item of the previous page) was closed between the two requests. Closing a mission is a normal action (PTS-06: "The creator edits or closes it").
- **Actual**: The cursor subquery filters `c.status = 'open'`. Once the cursor mission is closed, the subquery returns no row and `(m.created_at, m.id) < (NULL)` is null. The next page comes back as `{ items: [], nextCursor: null }`, so the list silently ends early and every older open mission becomes unreachable through paging. A mutable status is what makes this different from `history.ts`, which uses the same pattern on an immutable ledger.
- **Fix instruction**: In the cursor subquery, remove `and c.status = 'open'` and keep `c.org_id = $1 and c.id = $4::uuid` (still org-scoped, R6). Add a case to `missions.db.test.ts` › "listOpenMissions…" (or a new `it`): load page 1 with `limit: 2`, close the `nextCursor` mission (`update missions set status='closed', closed_at=now() where id = …`), then request page 2 with that cursor and assert it still returns the older open mission (`M1`).

### Rules (CLAUDE.md)
No violations found.
- R1: `missions-sql.ts` starts with `import "server-only"` and imports only `@/server/*` and `@/lib/*`. check:layers is clean.
- R2: one new forward-only migration that only adds new objects.
- R6: both tables have `org_id`. All FKs are composite with `org_id`, and all unique keys start with `org_id`. Every helper query goes through `orgQuery` with `<alias>.org_id = $1`, and joins match on `org_id`.
- R3 and R7: not applicable (no config, no route).
- R5: new logic has db tests.

### Blockers from review agents
None.

### Nits (do not block)
- `missions.db.test.ts:349`: `takenCount` is exercised only with pending (counted) and rejected/withdrawn (not counted). An approved claim, which is also counted, has no case.
- `scripts/schema-check.mjs` section 35: the title and FK refusal cases use `tx(…)` with the default `commit = true`. If the check ever regresses, the bad row would be committed to the throwaway DB instead of rolled back. Passing `false` would match the duplicate-claim case. The throwaway DB limits the impact.

### Follow-ups (out of scope)
- SIM-169: take the max-claimants check under `select … for update` on the mission row (plan Assumption 5). Cancel a removed member's pending claims (plan Assumption 8).
