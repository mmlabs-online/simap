## Attempt 1 — 2026-12-23
Verdict: REWORK

The code is correct and every check is green. The one blocker is the collision with SIM-269, which has since merged to
`main` as D242: the decision number is taken and the branch conflicts. No behaviour change is requested.

### Checks (run by reviewer)
Run on the branch as it is (merge base `d936384e`), not on a merge with the current `origin/main`.
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2689 files, no violations
- `pnpm test` — exit 0, 11446 passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm migrate` (local throwaway DB) — exit 0, `up to date` (the implementer had already applied it)
- `pnpm schema:check` — exit 0, `schema check ok`
- `pnpm test:db` — exit 0, 1794 passed (same as impl-log)

### Acceptance criteria
- [x] Manager and User get 403 `org_maintenance` from the wrapper before any side effect; Admin and D86 pass — evidence:
  `with-auth.ts:89-103`; `with-auth.test.ts` › maintenance matrix, user on an admin route (handler and access audit not
  called)
- [x] Tier only from the token; another org not affected — evidence: `gate.ts` selects only `status` and
  `maintenance_enabled`, scoped by `org_id = $1`; `gate.db.test.ts` › two orgs
- [x] Only an Admin changes it; one audit row per change with old and new value — evidence:
  `api/org/maintenance/route.test.ts`; `org-settings.db.test.ts` › maintenance (5)
- [x] Maintenance screen with its three actions; an open page moves there at its next API call — evidence:
  `views.test.tsx`, `fetch.test.ts`, `flow.test.ts`, `maintenance-recheck.test.ts`, mobile screenshot; `AuthGate.tsx` by
  code trace (below)
- [x] A refusal from another org's token does not move the current org — evidence: `useCrossOrgTotal.ts` builds its own
  `apiFetch` without `onMaintenance`; `useCrossOrgTotal.test.ts` › an org in maintenance is failed
- [x] After it is off, "Try again" lets the member in without a new sign-in — evidence: code trace only. `check()` calls
  `/api/me` and never touches the token store's session; the gate reads the switch uncached on each request. The browser
  run named in the plan was not done, by the implementer or by me.
- [x] Expand-only migration; a failed read answers 503 — evidence: migration file, `schema:check`; `with-auth.test.ts` ›
  gate throws gives 503

**`AuthGate.tsx` trace (no component test)**
- Re-check: runs only from `ready`, under a new epoch, so sign-out, an org switch or a remote sign-out drops its answer.
  Its own refusal arrives while `running` is true, so it cannot loop. A late refusal from a previous org only re-asks
  `/api/me` for the current org; a `ready` answer keeps the generation, so the page is not remounted.
- Restore: the refusal arrives in `checking`, so the handler ignores it. `runCheck` maps the thrown error through
  `meErrorView` to `maintenance`, and `fetchOrgs()` then fills `orgs`. If the list fails, "Switch organization" stays
  hidden until "Try again".
- Org switch: opens `orgPicker` under a new epoch, then `pickOrg` → `selectAndCheck`. It does not go through `enterOrg`,
  so the same org is not entered automatically.

### Issues
#### Issue 1 — 🔴 blocker — decision number collision and merge conflicts with `main`
- **Where**: `work/decisions.md:249`; `docs/spec-v1.md:1538`, `:1647`, `:5648`; `db/migrations/README.md:605`;
  `db/migrations/20261223160000_org_settings_maintenance.sql:1`
- **Expected**: a free decision number (plan: "check that the number is still free") and a branch that merges into `main`.
- **Actual**: SIM-269 merged to `origin/main` (`2e2742f5`) and uses D242 for the event cookie hold. `git merge-tree`
  reports conflicts in `db/migrations/README.md`, `docs/spec-v1.md` and `work/decisions.md`. This must be fixed before
  merge: once the migration is applied, its D242 comment can no longer be edited (R2, the migrator compares checksums).
- **Fix instruction**:
  1. Bring in the current `origin/main`. Keep both sides in the three files, with the SIM-269 entries first in
     `README.md` and `decisions.md`. Leave SIM-269's own D242 references as they are.
  2. Change this ticket's D242 to D243 (free on `origin/main` at review time; check again) in the six places above. In
     `impl-log.md`, note that the D242 in `plan.md` became D243.
  3. Keep the migration version `20261223160000`: it sorts after SIM-269's `20261223150000`.
  4. The migration's checksum changes, so recreate the local throwaway database before `pnpm migrate`. Then re-run all
     Checks, `pnpm schema:check` and `pnpm test:db` on the merged tree.

### Rules (CLAUDE.md)
No violations found in the code (R1, R2, R3, R5, R6, R7 checked). Scope (R4): every changed file is in the plan or is a
ticket or board file. Changed High paths are the ones the plan names.

### Blockers from review agents
None. `security-review.md` 🟡 1 (migration order against SIM-269) no longer applies: SIM-269 is already on `main` with
the lower version. It still has to be released first or together with this ticket, which the merge order ensures.

### Nits (do not block)
- 💭 `src/server/members/gate.ts:25`: throwing when `rows[0]` is missing would fail closed if the SQL is ever reshaped
  (also `security-review.md` 2).
- 💭 `AuthGate.tsx` re-check: a network error or 5xx from the re-check's `/api/me` replaces the open page with the "Try
  again" screen. Same behaviour as "Refresh permissions"; acceptable.
- 💭 `src/lib/api/fetch.ts:42`: the doc comment line is very long; wrap it.
- 💭 `work/backlog.md` and `work/ming-todo.md` changed on this branch, although the board changes only on `main`.
  `ticket.md` records why (the session may push only this branch). For the orchestrator, not the implementer.

### Ming verification after merge (for the PR)
- After SIM-271.1: turn maintenance on in a test org and check with one Admin and one User account. Reviewer's addition:
  turn it off again and press "Try again" as the User (criterion 6 has only a code trace).
- "Switch organization" with a real account that belongs to several orgs.
- PR notes: run `migrate` before the new image, or every request answers 503. Rolling the image back opens an org that
  is in maintenance.

### Follow-ups (out of scope)
- A component test for `AuthGate.tsx` (re-check, restore, org switch).
- `org_settings.season_set` has no label in `src/ui/copy/audit.ts` (from impl-log).

## Attempt 2 — 2026-12-23
Verdict: PASS

Reviewed: merge commit `30d032fc` (parents `71000967` and `572c2eb3`, the current `origin/main`; branch 0 commits
behind). Issue 1 of attempt 1 is fixed.

### Checks (run by reviewer)
Run on the merged tree.
- `pnpm format:check` — exit 0, all files formatted
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2697 files, no violations
- `pnpm test` — exit 0, 11459 passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm migrate` (local throwaway DB) — exit 0, `up to date`: the implementer had already recreated and migrated it, so
  the recorded checksums match the edited file. The apply itself is covered by `schema:check`.
- `pnpm schema:check` — exit 0, `schema check ok`, with both the SIM-269 (51) and the SIM-271 (28c) checks
- `pnpm test:db` — exit 0, 1810 passed (same as impl-log)

### Issue 1 of attempt 1
- [x] D243 at all six places (`work/decisions.md:250`; `docs/spec-v1.md:1538`, `:1647`, `:5654`;
  `db/migrations/README.md:612`; migration line 1). SIM-269's D242 references are unchanged. `impl-log.md` records the
  renumbering; `plan.md` and the attempt 1 notes keep the old number on purpose.
- [x] Nothing from `main` was lost: `git diff origin/main HEAD` holds only this ticket's files. In `docs`, `db`,
  `scripts` and the shared `work` files, the only lines replaced are the two planned ones (spec §4 OrgSeason row,
  `schema-check.mjs` column count 5 → 6).
- [x] Conflict resolution (`git show --remerge-diff`): both sides kept in the three files; no other change in the merge
  except the renumbering and `impl-log.md`.
- [x] Migration order: `20261223150000` (SIM-269), then `20261223160000` (this ticket).

### Acceptance criteria
- [x] All seven — evidence as in attempt 1. This ticket's application code and tests did not change since then; the tests
  pass on the merged tree. Criterion 6 still has only a code trace.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None (`security-review.md`, attempt 1).

### Nits (do not block)
- The attempt 1 nits remain open; none needs a change in this ticket.

### Ming verification after merge (for the PR)
- As listed in attempt 1, including "Try again" as a User after maintenance is turned off. The PR notes there still
  apply (run `migrate` before the new image; an image rollback opens an org that is in maintenance).

### Follow-ups (out of scope)
- As in attempt 1.
