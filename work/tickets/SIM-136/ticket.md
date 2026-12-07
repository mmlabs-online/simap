# SIM-136: Store the org season and serve it through the API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/311 |

## Goal
Let an org Admin turn one seasonal colour theme on or off for their org, stored per org, so every member's app can
read it (no visual change in this ticket).

## Scope reference
`docs/spec-v1.md` §6 SHL-04 (Season list in code, Org setting, Change reaches members), §4 OrgSeason; D146
(answers OQ-103: manual only, no end date; OQ-105: read through `/api/me`, no realtime). R2, R6, R7.

## Scope
- Forward-only, expand-only migration: new per-org table (consult proposal: `org_settings`, `org_id` primary key,
  `season` text null with a format check, `updated_at`, `updated_by`). No DB enum of seasons.
- Season registry in `src/lib` (keys, `parseSeason`; Christmas only) and a body validator in `src/lib/validate/`.
- Server module under `src/server/` (`import "server-only"`), every query scoped by the token's `org`.
- `GET /api/org/settings` (any member) and `PUT /api/org/settings` (Admin, incl. D86 grant) with body `{ season }`.
- `GET /api/me` also returns the org's season.

## Out of scope
- CSS, first-paint script and client apply (SIM-137); Admin page (SIM-139); realtime push; end date.

## Acceptance criteria
- [ ] The migration only adds the new table (the previous image keeps working); `pnpm migrate:smoke` and
  `pnpm schema:check` pass.
- [ ] `PUT /api/org/settings` by an Admin sets the season (a listed key) or turns it off (`null`), returns the new
  value, and writes one audit row with the old and new key in the same transaction.
- [ ] A Manager or User gets 403 from the auth wrapper with no write; an unknown season key gets 422; a malformed body
  gets the project's validation error.
- [ ] `GET /api/org/settings` and `GET /api/me` return the season for the token's org only; no row, `null` or a stored
  key no longer in the list returns `null`.
- [ ] A failure reading the season never fails `/api/me` (season is `null` and the error is logged).
- [ ] Org isolation: a write in org A is not visible in org B (DB integration test).

## Technical notes
- Files: `db/migrations/<ts>_org_settings.sql`, `src/lib/season.ts`, `src/lib/validate/season.ts`,
  `src/server/org-settings/*`, `src/app/api/org/settings/route.ts`, `src/app/api/me/route.ts`,
  `src/lib/identity/flow.ts` (read the new field), audit via `src/server/audit/write.ts`.
- High path (migration). Architect consult (2026-12-06) notes: there is no org table, so a new table; one season
  column, not a flag per season; format check only so new seasons need no migration.
- Risks: `/api/me` is on the auth gate's critical path; keep the read best-effort.

## Test plan
- Unit: registry/validator; route tests (403 non-admin, 422 unknown key, 200 set/clear, `/api/me` field).
- DB (`pnpm test:db`): upsert, org isolation, audit row.
- Manual: set and clear with curl against `pnpm dev`.

## Notes / answers from Ming
Gate `plan-approval`: P1 (policy `high-paths+P1`).

Plan approved (2026-12-06, batch 2026-12-06-2): Ming, in the `/run-batch` call ("Duyệt plan rồi mở PR") and the follow-up answer "Already approved, go on" (approve plans without a separate round; stop only if a plan is BLOCKED).

## Handoff
- 2026-12-06 — claude (/run-batch 2026-12-06-2) — PLANNING → BACKLOG (plan READY, approved). Consults saved; plan.md committed; predicted tier high. Next: built on the session branch after the landing PR (tickets + plans) is merged; PRs one at a time in order SIM-136, SIM-137, SIM-138, SIM-139. Claim cleared while waiting.
### 2026-12-06 — claude — DONE
- Agent calls: 7 (database-optimizer ×1 41k, api-platform-engineer ×1 38k, planner ×1 82k, implementer ×1 57k, reviewer ×1 56k, security-ai-generated-code-auditor ×1 37k; total ≈ 311k).
- Done: attempt 1, Verdict PASS, security review no 🔴. `org_settings` migration, registry/validator, server module, GET/PUT /api/org/settings, season in /api/me; tests incl. DB tests (test:db 687/687 locally, migrate:smoke and schema:check green on a throwaway Postgres 16).
- Next: Ming reviews and merges the PR (High tier: migration). Then /run-batch --resume builds SIM-137.
- Gotchas: `scripts/ci-workflows.test.ts` has 2 failures that also fail on origin/main (release.yml runs-on), not from this ticket; `manage.db.test.ts` looked flaky once in the implementer's run.
