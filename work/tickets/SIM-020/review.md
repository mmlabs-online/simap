# Review — SIM-020 (slice 1: members sync)

## Attempt 1 — 2026-11-30
Verdict: PASS

Scope judged: slice 1 of `plan.md` (members sync, plan ACs 1-11 = ticket AC1 and AC3). Ticket AC2 (remove from org)
is SIM-020.1 by the approved split (M-103) and is not judged here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 97ms on 1117 files".
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1060 files, no violations".
- `pnpm test` — exit 0, "Test Files 411 passed | 1 skipped (412)", "Tests 4130 passed | 7 skipped (4137)" (matches impl-log).
- `pnpm build` — exit 0; afterwards `grep -rl mmak_ .next/static` finds nothing.
- `pnpm schema:check` — run by the reviewer against a throwaway local Postgres 16 (system binaries, port 5433, no
  Docker): exit 0, "schema check ok"; "later run applies member_sync" plus 4 block-15 passes (left_org_at nullable,
  valid/null last_result accepted, bad last_result 23514 `org_member_sync_result_check`, second row 23505).
- `pnpm test:db` — run by the reviewer against the same database: exit 0, "Test Files 24 passed (24)", "Tests 383 passed (383)" (matches impl-log).

### Acceptance criteria
- [x] 1 Members appear before first visit after a sync (AC1) — `sync.db.test.ts:68` "creates members for upstream active users with no row; listed, and first visit returns the same row"; `route.test.ts:87` "Manager POST runs a sync and returns counts"; both pass.
- [x] 2 Absent members marked `left_org_at`, never deleted, reappearing clears it, seats/devices untouched — `sync.db.test.ts:133`; `sync-diff.test.ts:64`, `:69`; `sync.ts` only updates `left_org_at` (no seat/device query).
- [x] 3 Failed/partial/over-cap/rate-limited read changes no member row — `sync.db.test.ts:186` (page-2 failure, lease released, last_result recorded); `org-members.test.ts:71` (cap), `:82`, `:87`, `:117`.
- [x] 4 D17 display names (Identity name or email default for new rows; confirmed / Manager-edited names never overwritten; NFC) — `sync-diff.test.ts:26`, `:32`, `:42`, `:48`, `:52`, `:104`.
- [x] 5 Credential never in browser, response, error, log or audit (AC3) — `org-members.test.ts:133`, `route.test.ts:172`, `config.test.ts:91`/`:96` (canary); static: variable read only at `src/server/identity/config.ts:58`, no `NEXT_PUBLIC_` variant, no `mmak_` in `.next/static` (reviewer grep); `route.ts` logs only event/result/ran; `org-members.ts` logs only status/upstreamCode/pages/durationMs.
- [x] 6 Feature off when unset (GET enabled false, POST 409 `sync_disabled`, UI hidden) — `route.test.ts:104`; `MembersView.test.tsx:237`; `useMemberSync.ts` returns null when `!state.enabled`.
- [x] 7 Manager+ only, org from token, no 401/403 except `withAuth` — `route.test.ts:64`, `:69` (401/403 from withAuth before any sync), `:127` (upstream refusals map to 502/409/429); `sync.db.test.ts:316` (two orgs); both handlers use `{ tier: "manager" }`; every query in `sync.ts` goes through `orgQuery` with `org_id = $1`.
- [x] 8 Single flight + auto/now freshness — `sync.db.test.ts:249` (lease), `:271` (concurrent syncs), `:291` (auto 24 h / now 60 s).
- [x] 9 Deploy writes the key from `SIMAP_MMLABS_ORG_MEMBERS_CREDENTIAL`; unset = absent; malformed = fail naming only the secret; never printed — `scripts/deploy-envfile.test.ts:182`, `:188`, `:200`; workflow diff validates before the temp file and the error line carries only the secret name.
- [x] 10 Schema objects with constraints — `pnpm schema:check` block 15 and `pnpm test:db` (reviewer runs above).
- [x] 11 Checks green — see Checks.

Ming verification after merge (not verified here; carry into the PR):
- Copy `deploy/deployment-repo/.github/workflows/deploy-simap.yml` and the README paragraph into the deployment repo,
  release simap, rerun `deploy-simap` (`workflow_dispatch` from `main`).
- Production: as a Manager open Members; auto sync runs (or press "Sync from Identity"); people with an org role who
  never opened simap appear in the list and the seat-assign picker; "Last synced" shows the time.
- Production logs: `member_sync` entries carry result/status codes only; no `mmak_` string, no email.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/server/identity/org-members.ts` and `sync.ts` start with `import "server-only"`; only `src/app/api/members/sync/route.ts` imports them; validator and diff are pure `src/lib`; `check:layers` clean.
- R2: `db/migrations/20261130120000_member_sync.sql` is expand-only (nullable column, new table); no applied migration edited.
- R3: env name in `.env.example` with no value; read only in `config.ts`; errors carry no value.
- R6: `org_member_sync.org_id` is the key; every statement in `sync.ts` is `orgQuery`-scoped by `ctx.scope`; `orgId` never taken from the request.
- R7: the route returns only 400/409/429/502/503 itself; 401/403 come only from `withAuth`; upstream 401/403/404 are mapped to 502/409.
- R4: every changed file is in the plan table, except `src/ui/members/member-form.test.ts` (justified in impl-log: fixture needs `leftOrgAt` to typecheck) and workflow bookkeeping (`work/ming-todo.md` M-103, ticket/plan/consult files).
- R5: checks green; new logic has unit, route and DB tests.

### Blockers from review agents
None reported to the reviewer (the orchestrator adds `security-review.md` findings, if any).

### Nits (do not block)
- 💭 `src/ui/members/useMemberSync.ts:29`/`:49`/`:58`: the shared `live` ref is set back to `true` by the next effect run, so under React Strict Mode (dev double-invoke) or an `api` identity change the first IIFE still continues and a second `auto` call starts; the loser gets 409 `sync_in_progress` and briefly shows the error line. A per-effect `let cancelled = false` flag would avoid it. Production impact: an extra skipped call at most.
- 💭 `src/server/identity/sync.ts:99`: freshness is keyed only on `last_success_at`, so while Identity keeps failing (or answers 429), every Manager opening Members triggers a new upstream read. Consider backing off `auto` on a recent `last_attempt_at` failure.

### Follow-ups (out of scope)
- SIM-020.1 remove from org (ticket AC2), as outlined in plan.md.
- From the plan: scheduled daily sync; refuse assignment to members with `left_org_at`; Identity invitations (USR-31); `name` claim (USR-32).
- `auto` back-off after a failed attempt (see nit above).
