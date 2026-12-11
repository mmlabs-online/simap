## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0; "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1992 files, no violations".
- `pnpm test` — exit 0; Test Files 778 passed | 1 skipped; Tests 7962 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — exit 0; Test Files 64 passed (64); Tests 1008 passed (1008); `src/server/points/kudos.db.test.ts` is in the `src/**/*.db.test.ts` include.
- `pnpm migrate` — "up to date"; `pnpm schema:check` — "schema check ok" (8 `pass: 38 …` lines); `pnpm migrate:smoke` — "migrate smoke ok".
- `rg "console\.|log\(" src/server/points/kudos.ts src/app/api/kudos` — no matches.
All match impl-log.md.

### Acceptance criteria
- [x] Send writes one kudos row and one ledger row in one transaction; the recipient is notified — evidence: `kudos.db.test.ts` "writes one kudos row, one kudos ledger row (ref = kudos id) and one kudos_received notification; 201", "rollback: a pre-existing ledger row … leaves no kudos row and no notification", "the sender's balance is unchanged …"; `sendKudos` runs all writes inside one `withTx` (`src/server/points/kudos.ts`).
- [x] Budget, self and pair limits refuse with their codes and hold under parallel sends — evidence: unit `src/lib/points/kudos.test.ts` › `checkKudosLimits`; db tests "over budget -> 422 kudos_budget …", "self -> 422 self_kudos; … 23514 kudos_not_self_check", "pair limit counts both directions …", "parallel: 5 sends … exactly 3 succeed", "parallel A->B x2 and B->A x2 … exactly 2 succeed, no deadlock". Lock order sender → sorted pair, with no reverse acquisition, so no cycle.
- [x] The remaining-budget read matches what send enforces — evidence: db test "GET budget equals send enforcement after each send; the send's budget equals the next GET"; send and GET both call `budgetOf` → `kudosWindowsUtc7` + `countSentThisWeek` + `remainingKudos`.
- [x] Another org's member answers 404; a deactivated sender or recipient is refused; points off refuses — evidence: db tests "recipient in another org -> 404; the budget is per org", "inactive recipient or sender -> 422 member_not_assignable; no row written", "points off -> 409 points_off for send, budget and sent"; route test "a deactivated caller gets 403 member_deactivated and no server function runs".
- [x] No kudos reason or member pair in logs or audit meta (PTS-10) — evidence: db test "writes no audit row; the notification payload has no reason text" (payload keys exactly `amount`, `sender`); route test "kudos_budget and kudos_pair_limit bodies carry cap … no reason or ids"; no logging calls in the new files.

Ming verification after merge: none (plan).

### Scope
Every changed code file is in the plan's file table; impl-log "Out-of-plan files: None" holds. The only High path changed is `db/migrations/20261211090000_kudos.sql`, named in the plan and approved in batch 2026-12-10-2. No `src/server/http/**` or auth file changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: routes import server + lib only; `src/lib/points/kudos.ts` is pure; `src/server/points/kudos.ts` starts with `import "server-only"`; check:layers clean.
- R2: new forward-only, expand-only migration (new table + superset kind check, `lock_timeout`), the latest timestamp after `20261210150000`; README documented; schema-check section 38 added.
- R6: every query uses `orgQuery` with the scope org; sender comes from the token `sub`; PK `(org_id, id)` with org-scoped FKs; tests cover a foreign-org recipient and a per-org budget for the same sub.
- R7: handlers return only 400/404/409/422/503; 401/403 only from `withAuth`; replay makes an `apiFetch` re-send safe.
- R3: no new env, no logging. R5: checks green; new logic has unit, route and db tests.

### Blockers from review agents
None provided to this reviewer (the `security-ai-generated-code-auditor` trigger applies: `src/server/`, `db/`, `**/*.sql`; the orchestrator should merge its findings).

### Nits (do not block)
- The branch no longer merges cleanly with the current `origin/main` (SIM-173 merged after this branch): `git merge-tree` reports a content conflict in `src/lib/validate/points.test.ts` (both sides append tests). Rebase before the PR; it should be a trivial keep-both resolution.
- `sendKudos` takes the sender advisory lock before the `super_admin` / points-off checks. This is harmless (transaction-scoped, keyed per sub) but could move after the cheap refusals.
- A replay with the same `requestId` but a different `memberId`/`reason` returns the first kudos silently (D168 "returns the first result"). This is intended; the SIM-172 client should keep one `requestId` per dialog open.
- `listSentKudos` with an unknown `before` id returns an empty page (the keyset subquery yields null). This matches the existing history paging behaviour.

### Follow-ups (out of scope)
- SIM-172 removes `pointsCopy.kudosNote` and renders the sent list.
- Any later migration that widens `notifications_kind_check` (e.g. SIM-175) must keep `kudos_received`.
