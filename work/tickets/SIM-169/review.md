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
