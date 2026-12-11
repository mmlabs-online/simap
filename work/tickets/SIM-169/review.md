Verdict: PASS
## Attempt 1 — slice A — 2026-12-10

Scope of this review: slice A only (missions and claims; plan "Split proposal" → Slice A: Approach 1, 2, 3 types move, 4, 5, 6, 7, 9 and the seven slice A routes). Slice B (bulk decide, `lockGrantor` / `usedInMonth` export, decide route and tests, AC 3) is not built yet and is not judged here; AC 3 and the decide parts of AC 4 / AC 5 stay open for the slice B review.

### Checks (run by reviewer, worktree /home/user/simap-wt169, HEAD 3440bef3)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean).
- `pnpm check:layers` — exit 0, "1936 files, no violations".
- `pnpm test` — exit 0, 760 files passed / 1 skipped; 7735 tests passed / 7 skipped.
- `pnpm test:db` (`DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`) — exit 0, 61 files passed, 912 tests passed.
- `pnpm build` — exit 0; `/api/missions`, `/manage`, `/my-claims`, `/[id]`, `/[id]/close`, `/[id]/claims`, `/[id]/claims/mine` listed.
- All match impl-log "Attempt 1 — slice A".

### Acceptance criteria (slice A)
- [x] AC 1 Create/edit/close for Manager+; a User gets 403 `forbidden` from the wrapper (Q2 answer); non-creator Manager gets 409 `not_allowed`; one audit row per change, ids only — evidence: routes use `{ tier: "manager" }` (`src/app/api/missions/route.ts:72`, `[id]/route.ts:46`, `[id]/close/route.ts:25`, `manage/route.ts:21`); `missions-routes.test.ts` › "a User gets 403 forbidden on create, edit, close and manage; services not called"; `missions-api.db.test.ts` › "create" (audit `mission.create`, `meta: null`, 2 rows for 2 creates), › "edit" (meta `{ changed: ["title","rewardPoints"] }`, no-op writes nothing, other Manager `not_allowed`, Admin edits with Admin cap, closed → `mission_closed`), › "close" (one `mission.close` row, repeat no-op, other Manager `not_allowed`, row kept). Decide part of AC 1 is slice B.
- [x] AC 2 Claim rules and withdraw — evidence: `missions-api.db.test.ts` › "claim" (already_claimed, also after withdraw; own_mission; closed / due yesterday UTC+7 → mission_closed; due today ok; max 1 full → mission_closed, freed after reject), › "removal-pending member and memberless caller are refused", › "race: two members claim the last slot in parallel; one wins" (exactly 1 row), › "withdraw" (pending → withdrawn, repeat 200, approved → claim_not_pending, none → not_found).
- [ ] AC 3 Bulk approve — slice B, not judged.
- [x] AC 4 (slice A part) Another org's mission id answers 404 — evidence: › "R6": detail, edit, close, claim, withdraw all `{ ok:false, status:404, code:"not_found" }`, no audit/claim written in org B, org A list empty. Decide part (claim ids, non-creator Manager decide) is slice B.
- [x] AC 5 (slice A routes) 401/403 only from the wrapper; domain refusals 409/422 — evidence: no 401/403 in `src/app/api/missions/**` or `src/server/points/missions.ts` (grep); every refusal in `missions.ts` returns before the first write in its transaction (create :218–230, edit :303–322, close :365–369, claim :432–465, withdraw :486–503); › "each service refusal maps to its status and code" + grant_limit body.

### SIM-168 security follow-ups carried
- Claim locks the mission row `for update` (`src/server/points/missions.ts:450–456`) and reads `acceptsClaimsSql` in a separate statement after the lock (:457–462), so the taken count comes from a fresh READ COMMITTED snapshot; the parallel race test passes. Confirmed.
- Non-canonical UUID path id → 404 before `getPool()` in every `[id]` route; › "non-UUID [id] answers 404 without touching the pool". Confirmed.
- Link: `startsWith("https://")` (case-sensitive, matches `missions_link_check`), whitespace/control/format refused, `new URL()` parse, protocol `https:`, empty username and password, hostname required, ≤ 2,048 (`src/lib/validate/missions.ts:46–58`); validator tests cover http, uppercase scheme, no host, whitespace, userinfo, 2,049 and 2,048 exactly. Confirmed.

### Scope
- Every changed file is in the plan's file list, except `src/app/api/missions/respond.ts`, justified under impl-log "Out-of-plan files" (shared refusal / validator response mapping; api layer, not a route). Accepted.
- `src/server/points/grants.ts` not touched (slice B), as planned. No High path changed; no migration.
- Merged SIM-168 differences (function `missionColumns`, `now` params, nullable `displayName`, local `MissionWithClaim`, new exports `MISSION_JOIN`/`page`/`toMission`) are recorded in impl-log and follow plan Assumption 1.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean, server file starts with `import "server-only"`, UI-facing types live in `src/lib/points/missions.ts`. R6: every query goes through `orgQuery` with `org_id = $1`; member id comes from `sub` in the scope org; roles from token tier only (`mayManageMission`). R7: see AC 5. R2/R3: no schema or config change. R5: new logic has unit, route and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `claimMission` reads `acceptsClaims` before the `own_mission` / `already_claimed` checks (`missions.ts:457–465`); the result order is still as planned, just one extra query on refusal paths.
- `editMission` checks the reward cap even when `rewardPoints` equals the stored value (an Admin-set reward above a Manager creator's cap blocks that creator from re-sending the same value). Harmless for the UI, which sends only changed fields.
- Route test "a User gets 403…" will need the decide route added in slice B (plan's test name includes decide).

### Follow-ups (out of scope)
- Slice B: decide validator and types, `lockGrantor` / `usedInMonth` export, `decideClaims`, `[id]/claims/decide` route, decide/budget/race/R6 claim-id tests (AC 3, AC 4 decide part).
- Q1: claim decision notifications ticket after SIM-170 (Ming's answer).

## Attempt 1 — slice B — 2026-12-10
Verdict: REWORK

Scope of this review: slice B (diff `4d528426..HEAD`, HEAD 4cc8e29c) and the whole ticket's acceptance criteria (diff `origin/main...HEAD`).

### Checks (run by reviewer, worktree /home/user/simap-wt169, HEAD 4cc8e29c)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "1937 files, no violations".
- `pnpm test` — exit 0, 760 files passed / 1 skipped; 7742 tests passed / 7 skipped.
- `pnpm test:db` (`DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`) — exit 0, 61 files passed, 921 tests passed.
- `pnpm build` — exit 0; `/api/missions/[id]/claims/decide` listed.
- All match impl-log "Attempt 1 — slice B".

### Acceptance criteria (whole ticket)
- [x] AC 1 Create/edit/close for Manager+, User 403 `forbidden` from the wrapper, non-creator Manager 409 `not_allowed`, one audit row per change — evidence: slice A review; decide added to `missions-routes.test.ts` › "a User gets 403 forbidden on create, edit, close, decide and manage; services not called"; decide route `{ tier: "manager" }` (`src/app/api/missions/[id]/claims/decide/route.ts:37`).
- [x] AC 2 Claim rules, withdraw — evidence: slice A review; plus `missions-api.db.test.ts` › claim › "a deactivated member is refused" (security 💭2 fix, `missions.ts:447-455`).
- [x] AC 3 Bulk approve: one ledger row per approved claim, harmless re-send, budget with per-claim skip reasons, after close — evidence: › decide › "approve writes one ledger row per claim; a re-send replays with the same ledger ids" (3 rows, `source mission`, ref = claim id, reason = title, actor = sub; replay `[true,true,true]`, same ledger ids, still 3 ledger / 3 audit rows); › "budget: over-budget claims are skipped…" (260 used, reward 20 → done 2, `over_budget` for the 3rd, remaining 0; Admin remaining null; older month not counted); › "budget race: a parallel grant and an approval cannot overspend"; › "claims stay decidable after the mission closes"; › "reject writes no ledger row; decisions are final". Code: conditional update `status = 'pending' returning id` before the ledger write (`missions.ts:624-633`), `insertLedgerRow` then `findLedgerRowByKey`, throw if neither (`:635-646`), replay reads the stored row and writes nothing (`:588-598`).
- [x] AC 4 Another org's mission or claim id → 404 / skip; non-creator Manager cannot decide unless Admin — evidence: › R6 adds decide with an org B mission id → 404, nothing written; › decide › "a claim id of another mission or another org is skipped not_found, the rest apply"; › "permissions…" (other Manager 409 `not_allowed`, nothing written; demoted creator `not_allowed`; other Admin applies; own claim `own_claim`; memberless super-admin → decided_by null, ledger actor = sub).
- [x] AC 5 401/403 only from the wrapper; domain refusals 409/422 — evidence: no 401/403 in the decide route or `decideClaims`; route returns 404/400/422/503 before the pool/service; service refusals (`points_off`, `not_found`, `not_allowed`) all return before the first write (`:537-553`; the advisory lock is not a write); per-claim refusals are 200 report entries (DEV-14, plan AC 4 note). › "decide: validator errors map to 400 / 422, success returns the report no-store".

### Shared budget lock (focus)
- `lockGrantor` and `usedInMonth` are exported from `src/server/points/grants.ts:27,47`; the lock SQL was moved, not copied; `grantPoints` calls `lockGrantor` (`:114`) as its first statement, unchanged behaviour. `src/server/points/grants.db.test.ts` unchanged and green in `test:db`. `missions.ts` imports both (no SQL copy).
- Lock order: advisory lock (`:537`) → mission `for share` (`:547`; `for share` under READ COMMITTED returns the latest row version after waiting on an edit, so reading reward/title in the same statement is fine) → claims `for update of k ... order by k.id` (`:564-567`). Checked against edit/close (mission `for update`), claim (member `key share` → mission `for update`), withdraw (claim only) and grant (advisory first): no cycle.

### Issues
#### Issue 1 — 🔴 blocker — R5 / plan test table: points-off test misses decide
- **Where**: `src/server/points/missions-api.db.test.ts:66-85` (describe "points off").
- **Expected**: plan verification table (plan.md:212) — "points off: every service returns 409 points_off; nothing written"; ticket Scope "Every route refuses while points are off"; PTS-02 "Turning points off stops every earning … path". `decideClaims` is the only mission path that writes ledger rows, so its off branch needs evidence.
- **Actual**: the test lists the nine slice A services; `decideClaims` (`missions.ts:538-539`) is not called, so its `points_off` branch is untested.
- **Fix instruction**: add `await decideClaims(pool, s.scope, mgr(s.creator), id, { decision: "approve", claimIds: [randomUUID()], note: null })` to the `rs` array in that test, and assert `await count(s.orgId, "points_ledger")` is 0 alongside the existing counts.

#### Issue 2 — 🟡 should-fix — PTS-03 self-grant: `own_claim` misses a super-admin's own member row
- **Where**: `src/server/points/missions.ts:564` (claim select) and `:605` (`k.member_id === me`).
- **Expected**: a decider never approves their own claim (PTS-03 "A member never grants to themselves"), with the same guard strength as `grantPoints`, which compares by sub (`grants.ts`, `member.sub === ctx.sub`).
- **Actual**: for `access === "super_admin"`, `myMemberId` returns null, so a super-admin whose sub still has an active member row with a pending claim in that org can approve it (security-review slice B 💭1).
- **Fix instruction**: add `mb.sub as member_sub` to the claim select at `:564`; skip `own_claim` when `k.member_id === me || k.member_sub === ctx.sub`; never put the sub in the report or audit. Add one db test in › decide › "permissions": a super-admin ctx whose `sub` equals the sub of a member with a pending claim gets `own_claim` and no ledger row.

### Rules (CLAUDE.md)
No violations found besides Issue 1 (R5). R1: `check:layers` clean; route is the only entry into the service. R6: every decide query goes through `orgQuery` with `org_id = $1`, join pairs `org_id`, claim select also bound to `mission_id`; tier from the token only. R7: see AC 5. R2/R3: no schema or config change. R4: every slice B file is in the plan's file list; no High path changed.

### Blockers from review agents
None (security-review.md slice B: 0 🔴, 0 🟡, 2 💭; 💭1 is raised here as Issue 2, 💭2 is the planned spec behaviour).

### Nits (do not block)
- Plan step 8.5 asks for a fresh statement to read reward/title; the implementation reads them in the `for share` statement. Correct under READ COMMITTED row-lock semantics; no change needed.
- Budget test helper `spend(s, 200, 1)` inserts at `now() - 2 months` (`monthsAgo * 2`), not "last month"; the assertion still holds but the name misleads.
- Budget race test uses `spent <= 300` over all months; it is meaningful only because the setup org is fresh. Fine as is.

### Follow-ups (out of scope)
- Per-grant cap is not re-checked at approval (spec: create and edit only); security noted it for Ming's awareness.
- Q1: claim decision notifications ticket after SIM-170.
- SIM-170: render `mission.link` safely (slice A security follow-up).

## Attempt 2 — slice B rework 1 — 2026-12-10
Verdict: PASS

Scope: rework diff `62f4915f..HEAD` (HEAD 7ff133bf), on top of the slice A PASS and the slice B attempt 1 findings. This verdict closes the whole ticket (both slices).

### Checks (run by reviewer, worktree /home/user/simap-wt169, HEAD 7ff133bf)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "1937 files, no violations".
- `pnpm test` — exit 0, 760 files passed / 1 skipped; 7742 tests passed / 7 skipped.
- `pnpm build` — exit 0; `/api/missions/[id]/claims/decide` listed.
- `pnpm test:db` (`DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`) — exit 0, 61 files, 922 tests passed (921 + the new one).
- All match impl-log "Rework 1".

### Attempt 1 issues
- [x] Issue 1 (🔴, points off misses decide) — fixed: `missions-api.db.test.ts:80-84` calls `decideClaims` in the `rs` array (expects 409 `points_off`) and `:89` asserts `points_ledger` count 0.
- [x] Issue 2 (🟡, `own_claim` for super-admins by sub) — fixed: claim select returns `mb.sub` (`missions.ts:565`), guard `k.member_id === me || (k.sub !== null && k.sub === ctx.sub)` (`:606`). The sub is used only in the comparison; it is not in the report, audit payload or ledger row. New test `› decide › "super-admin whose sub owns a member row cannot approve that member's own claim"` (`missions-api.db.test.ts:511-525`): `own_claim`, ledger count 0. Reviewer reverted the guard locally to the old `k.member_id === me` and ran that test alone: it fails (1 failed), then restored the file; the test proves the fix.

### Acceptance criteria
AC 1-5 as in "Attempt 1 — slice B"; the AC 3 / PTS-02 points-off gap is closed by Issue 1. No regressions: full unit and DB suites green.

### Scope and rules
Changed files: `missions.ts`, `missions-api.db.test.ts` (both in the plan), `impl-log.md`, `ticket.md`. No out-of-plan files, no High path beyond the plan. R1/R2/R3/R6/R7 unchanged from attempt 1 (no new query, the select stays `org_id`-scoped through `orgQuery`). R5 met.

### Nits (do not block)
- Attempt 1 nits stand (helper name `spend(…, 1)`, race test assertion); not addressed, fine.
- Working tree has an uncommitted change to `work/tickets/SIM-169/security-review.md` not made by this review; the orchestrator should commit or drop it.

### Follow-ups (out of scope)
As in attempt 1 (per-grant cap at approval for Ming's awareness; Q1 decision notifications after SIM-170; SIM-170 safe `mission.link` rendering).
