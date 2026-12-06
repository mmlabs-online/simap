## Attempt 1 — 2026-12-06
Verdict: PASS

Reviewed: branch `claude/ecstatic-brahmagupta-ufx14d`, diff `origin/main...HEAD` (merge base `6321b80a` = `origin/main`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted.
- `pnpm typecheck && pnpm check:layers` — exit 0; `check-layers: 1554 files, no violations`.
- `pnpm test` — exit 1: `Test Files 1 failed | 611 passed | 1 skipped (613)`, `Tests 2 failed | 6301 passed | 7 skipped`. Both failures are
  `scripts/ci-workflows.test.ts > workflows runner choice (D84)` (release.yml runs-on). Pre-existing: the diff touches no
  file under `.github/` and not that test (`git diff origin/main HEAD --stat -- .github scripts/ci-workflows.test.ts` is empty), and the
  orchestrator reproduced the same 2 failures on `origin/main`. Not caused by this ticket; every test this ticket adds or changes passes.
- `pnpm build` — exit 0.
- `pnpm test:db` (fresh local Postgres 16, port 55433) — exit 0, `Test Files 45 passed (45)`, `Tests 687 passed (687)` (includes
  `src/server/org-settings/org-settings.db.test.ts`). Matches impl-log (687).
- `pnpm migrate:smoke` — `migrate smoke ok`.
- `pnpm schema:check` — `schema check ok`; section 28 all pass (columns, null/christmas/new-year-2027 accepted, six bad keys refused
  `23514 org_settings_season_check`, duplicate org refused `23505 org_settings_pkey`); stage 1 "later run applies org_settings" passes.

### Acceptance criteria
- [x] Migration only adds the new table; migrate:smoke and schema:check pass — evidence: `db/migrations/20261206150000_org_settings.sql`
  is one `create table` plus `lock_timeout`; README bullet with rollback note; both scripts green (above).
- [x] Admin PUT sets / clears, returns the new value, one audit row with old and new key in the same tx — evidence:
  `src/server/org-settings/org-settings.ts:18-48` (`withTx`, ensure row, `for update`, update, `writeAudit`); route.test "admin sets
  christmas -> 200", "admin turns it off with null"; db test "set then clear ... {from,to}", "a failed write leaves no org_settings row and
  no audit row", "two concurrent first writes: the audit metas chain".
- [x] Manager / User 403 from the wrapper with no write; unknown key 422; malformed body 400 — evidence: `route.ts` has no role check
  (`withAuth` `tier: "admin"`); route.test "user and manager -> 403 forbidden, setOrgSeason not called", "unknown key -> 422
  invalid_season", "malformed body -> 400 invalid_request"; `src/lib/validate/season.test.ts`.
- [x] GET settings and GET /api/me return the token org's season only; no row / null / unlisted -> null — evidence: route.test and
  me/route.test assert scope `orgId: "o1"`; db tests "no row -> null", "stored unlisted key -> null"; `flow.test.ts` readMeResult season case.
- [x] Season read failure never fails /api/me — evidence: `src/app/api/me/route.ts` `readSeason` try/catch logs
  `{event:"org_season_read_failed"}` without error text; me/route.test "getOrgSeason throws -> 200 with season null ... logged".
- [x] Org isolation (DB test) — evidence: db test "org isolation: A's write is not visible in B and B's write does not change A" (green).

Ming verification after merge: none (per plan).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new server module starts with `import "server-only"`, only the route handlers import it, lib files are pure
(check:layers green). R2: forward-only, expand-only migration with README entry. R6: every statement goes through `orgQuery` with
`org_id = $1` from `ctx.scope`; `org_id` is the PK; season never used for authorization. R7: 403 only from `withAuth`; 400/422 before any
DB call; 503 after validation. R3: no new env, no PII in logs or audit meta. R5: tests cover the new logic. Scope: every changed product
file is in plan.md's file list; `work/backlog.md`, `work/batches/2026-12-06-2.md`, ticket.md and impl-log.md are loop bookkeeping.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/schema-check.mjs` section 28 column count queries `information_schema.columns` by `table_name` only (no `table_schema`
  filter); fine on a dedicated database, would miscount if another schema had an `org_settings` table.
- `setOrgSeason` returns `parseSeason(r.rows[0]?.season)` rather than `season`; equivalent today, just an extra hop.

### Follow-ups (out of scope)
- `scripts/ci-workflows.test.ts` fails on `main` (release.yml runs-on, D84); needs its own ticket.
- impl-log reports a flaky `src/server/members/manage.db.test.ts` device visibility test (did not reproduce in this review's run).
