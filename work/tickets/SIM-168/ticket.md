# SIM-168: Missions schema: missions and mission claims

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | SIM-145 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | [#388](https://github.com/mmlabs-online/simap/pull/388) |

## Goal
Store missions and member claims so the missions API (SIM-169) can create, claim and decide them.

## Scope reference
`docs/spec-v1.md` §4 Mission and MissionClaim rows; PTS-06 (P2; D163, D165); PTS-10; R2, R6.

## Scope
- Forward-only migration: `missions` (org, title, description, link, reward points, max claimants, due date, status open/closed, created by, created at, closed at) and `mission_claims` (org, mission, member, status pending/approved/rejected/withdrawn, note, decided by, decided at, created at).
- DB checks: title 1–100, description ≤ 1,000, link `https://` only, reward ≥ 1, max claimants ≥ 1 when set; unique (org, mission, member) (OQ-150); foreign keys include `org_id`.
- Indexes for the open list, a member's own claims and pending claims per mission; `schema:check` updated.
- Server read helpers (org-scoped) the API will use.

## Out of scope
- Any route or UI (SIM-169, SIM-170).
- Ledger writes (SIM-169).

## Acceptance criteria
- [ ] The migration applies forward-only on a copy of the current schema; the previous image keeps working (expand only).
- [ ] Every check and the unique (org, mission, member) key reject bad rows in `test:db`.
- [ ] Every table has `org_id`, and cross-org references are impossible by foreign key.
- [ ] `pnpm schema:check` passes against the new schema.

## Technical notes
- Files: `db/migrations/<ts>_missions.sql`, `scripts/schema-check*`, `src/server/points/missions-sql.ts` (+ db test).
- Risks / open questions: Whether the creator-cannot-claim rule is a DB check or API-only (claims reference members, missions reference the creator member: a check across tables needs a trigger; default API-only).

## Test plan
- Unit: `test:db` for checks, uniqueness and org foreign keys.
- Manual: `pnpm migrate` on a local DB.

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
- Plan approved (2026-12-10, batch 2026-12-09-2). Ming: "duyệt hết; cho merge SIM-169, SIM-170; câu hỏi theo mặc định".
- Q3 default: a member who withdrew cannot claim the same mission again (one claim per member per mission, OQ-150).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 8, tokens ~359k (database-optimizer×1 33k, planner×1 81k, implementer×2 59k+27k, reviewer×2 58k+32k, security-ai-generated-code-auditor×2 43k+26k).
- Done: migration `20261210090000_missions.sql` (missions, mission_claims; 19 named constraints, 4 indexes, composite org FKs), org-scoped read helpers in `src/server/points/missions-sql.ts`, `test:db` matrix, schema-check section 35. Review REWORK 1 (open-list cursor stopped when the cursor mission closed) fixed; re-review PASS; security no 🔴/🟡.
- Tier: high → Ming merges the PR.
- Follow-ups for SIM-169: lock the mission row `for update` on claim insert; decide with `update … where status = 'pending' returning` before the ledger write; validate uuid shape and parse links with `new URL()` (refuse userinfo). Later ticket: cancel removed members' pending claims (they count toward max claimants). Optional: test a cross-org cursor id.
- Next: PR, then batch stops until Ming merges it (`/run-batch --resume`).

### 2026-12-10 — claude — MERGED
- PR #388 merged by Ming (1e96678).
