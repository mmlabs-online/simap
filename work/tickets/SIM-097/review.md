# Review — SIM-097

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1677 files, no violations".
- `pnpm test` — exit 0, Test Files 667 passed | 1 skipped (668); Tests 6869 passed | 7 skipped (6876). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (no Postgres in this sandbox; CI runs it). Read `manage.db.test.ts:662-672`: the new case
  sets `tier = 'admin'` on the target and checks `isAdmin` on detail and list; the SQL (`manage.ts:133`) is correct for it.

### Acceptance criteria
- [x] A Manager deactivating or reactivating an Admin gets `not_allowed` and nothing changes. Evidence:
  `src/app/api/members/admin-target-routes.test.ts` › "Manager on an Admin target -> 409 not_allowed, nothing written"
  (both routes, domain function not called); `src/server/members/admin-guard.test.ts` › "Manager: target Admin per
  Identity -> 409 not_allowed"; guard runs before the domain call in `deactivate/route.ts:22` and `reactivate/route.ts:16`.
- [x] An Admin can still deactivate and reactivate Admins and everyone else. Evidence: route test "Admin on an Admin
  target -> 200 with no Identity read"; "Manager on a User target -> 200"; `src/lib/members/admin-guard.test.ts`
  (Manager/User/unknown/null targets allowed).
- [x] The Members page does not offer the action to Managers on Admin rows. Evidence: `MembersView.test.tsx` › "Admin
  rows: no Deactivate/Reactivate for a Manager, still Edit; Admin viewer sees them"; `MembersView.tsx:247`,
  `MembersPage.tsx:62`. The only UI entry to the deactivate/reactivate dialogs is that row button (grep).

Ming verification after merge (carry into the PR): Members page as Manager (no Deactivate/Reactivate on Admin rows)
and as Admin (shown); confirm the org members credential is set in the hosted env, otherwise Managers cannot
deactivate/reactivate anyone (guard fails closed with `not_allowed`).

Fail-closed cases verified by test: Identity read failure → 502 `identity_unavailable`; credential unset → 409
`not_allowed`; unknown id → 404 before any Identity read; unreadable `org_roles` → refuse for a non-Admin.

### Issues
#### Issue 1 — 🔴 blocker — R6 / D127 snapshot use not covered by its guard test, conflict not flagged
- **Where**: `src/server/members/manage.ts:133` (`coalesce(m.tier = 'admin', false) as is_admin`);
  `src/server/members/tier-usage.test.ts:5-9,21-35`.
- **Expected**: CLAUDE.md R6 and spec line 90-91 / D127 say the `members.tier` snapshot is "used only to choose
  notification recipients". The plan (Assumption 1) widened that to a UI display hint "only if Ming agrees", and the
  repo has a guard test that is supposed to list every file naming the column in SQL. A new read of the snapshot
  must be visible to that guard and the wording conflict must reach Ming.
- **Actual**: `manage.ts` now reads the snapshot, but the D127 guard does not see it: the `memberSelect` template
  literal contains nested backticks, so the literal fragment holding `m.tier` (`... as email, ..., is_admin, ...`)
  does not also contain the word `members`, and the test passes while its title ("named in SQL only by members.ts,
  sync.ts and recipients.ts") is now false. Reproduced by applying the test's own regex to `manage.ts`: the only
  `tier` literal has `hasMembers=false`. Impl-log records the spec clarification as "skipped as optional" and does not
  flag the R6 wording conflict for the PR; no Ming agreement to Assumption 1 is recorded.
- **Fix instruction**:
  1. Add `"src/server/members/manage.ts"` to `ALLOWED` in `src/server/members/tier-usage.test.ts` with a comment
     `// is_admin: display hint to hide Deactivate/Reactivate (D122, SIM-097); never authorization` and update the
     test title to list manage.ts. List the file under `Out-of-plan files` in impl-log with that reason.
  2. Make the guard stop depending on literal layout for this case: in `tier-usage.test.ts`, also flag any
     non-allowed file whose literal matches `/\bm\.tier\b/` (alias form), so a future `m.tier` read elsewhere cannot
     slip through the same way. Keep it a test-only change.
  3. In impl-log `Follow-ups`, add an explicit PR item for Ming: "R6/D127 say `members.tier` is used only for
     notification recipients; SIM-097 also uses it as a UI hint (`MemberDto.isAdmin`) to hide Deactivate/Reactivate.
     Authorization stays on the live Identity read. Ming to confirm and amend spec §2 line 90 / R6 wording, or reject
     (then the button stays visible and the server 409 applies)." Do not edit CLAUDE.md or the spec yourself.

### Rules (CLAUDE.md)
- R6: see Issue 1 (wording; no authorization reads the snapshot — `src/server/members/admin-guard.ts` selects only
  `sub`, scoped by `org_id = $1` via `orgQuery`, and its test asserts no query text contains `tier`).
- R1: server guard imported only from `src/app/api/**`; pure decision in `src/lib`; UI imports only types.
  `check:layers` clean. No violation.
- R7: new refusals are 404/409/502 domain codes, emitted after `withAuth` and before any write. No violation.
- R3: reuses existing `loadOrgMembersCredential` / `loadIdentityConfig`; no new env, no credential logged. No violation.
- R2: no schema change. R4: only the out-of-plan test edit in `route.test.ts` (justified). R5: tests present.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/members/admin-guard.ts:21-31` duplicates the sync route's config reading instead of a shared helper (plan
  said "extract a small shared helper rather than duplicating"); behaviour differs slightly (malformed config → "off"
  → 409 here, 503 in sync, with no log). Acceptable, but a one-time log on malformed config would help ops.
- Route tests cover Manager→User but not Manager→Manager or the 502 path at route level (covered in lib/server unit tests).

### Follow-ups (out of scope)
- Each Manager deactivate/reactivate does a full Identity members read (up to 50 pages); revisit if the action
  becomes frequent.

## Attempt 2 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1677 files, no violations".
- `pnpm test` — exit 0, Test Files 667 passed | 1 skipped (668); Tests 6869 passed | 7 skipped (6876). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (no Postgres here; CI runs it). No DB code changed since attempt 1.

### Attempt 1 Issue 1 — resolved
- Fix 1: `src/server/members/tier-usage.test.ts:9-10` lists `manage.ts` in `ALLOWED` with the requested comment; title
  updated. `tier-usage.test.ts` listed under impl-log Attempt 2 `Out-of-plan files` with the reason.
- Fix 2: `tier-usage.test.ts:31` also flags `/\bm\.tier\b/` literals. Verified it is effective: with `manage.ts`
  temporarily removed from `ALLOWED`, the test fails with `expected [ 'src/server/members/manage.ts' ] to deeply equal []`
  (file restored, working tree clean).
- Fix 3: impl-log Attempt 2 `Follow-ups` carries the R6/D127 PR item for Ming, wording as requested. CLAUDE.md and spec
  untouched.

### Acceptance criteria
Unchanged from Attempt 1 (all met, evidence there); the rework touched only a test file.

Ming verification after merge (carry into the PR): Members page as Manager (no Deactivate/Reactivate on Admin rows)
and as Admin (shown); confirm the org members credential is set in the hosted env (otherwise Managers cannot
deactivate/reactivate anyone; guard fails closed with `not_allowed`); confirm or reject the R6/D127 wording item
(`members.tier` used as the `MemberDto.isAdmin` UI hint).

### Issues
None.

### Rules (CLAUDE.md)
R1, R2, R3, R6 (authorization stays on live Identity read; snapshot use now visible to the D127 guard and flagged for
Ming), R7, R4 (out-of-plan test edit justified), R5 — no violation.

### Nits (do not block)
- Carried from Attempt 1: duplicated config reading in `src/server/members/admin-guard.ts`; no route-level
  Manager→Manager / 502 tests.

### Follow-ups (out of scope)
- Carried from Attempt 1: full Identity members read per Manager deactivate/reactivate.
