# SIM-168: Missions schema: missions and mission claims

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | SIM-145 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | claude@2026-12-10T00:24+07:00 |
| PR | — |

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
