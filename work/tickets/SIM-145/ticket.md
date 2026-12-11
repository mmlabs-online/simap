# SIM-145: Points ledger and settings schema

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security, architecture |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/380 |

## Goal
Lay the data base for the points feature: an append-only, org-scoped points ledger and the per-org points settings, so every later points ticket can write and read points safely.

## Scope reference
`docs/spec-v1.md` §6 PTS-01 (ledger), PTS-02 (settings storage), §4 PointsSettings and PointsLedger rows; D160, D161, D162, D168; OQ-136, OQ-137, OQ-146, OQ-149; CLAUDE.md R2, R6.

## Scope
- Forward-only migration: `points_ledger` (org, member, amount, source, ref, reason, actor, reverses, earn month, created at) and `points_settings` (one row per org; no row = off).
- DB checks: `amount <> 0`, source in the known list, `reversal` needs `reverses`, unique (org, member, source, ref) for every source (D168); updates and deletes refused (rule or trigger as the plan chooses).
- Indexes for own history, balance sums and monthly ranking; `schema:check` updated.
- Server read helpers (org-scoped): spend balance, earned this month, earned all time.

## Out of scope
- Any API route or UI (SIM-146, SIM-148, SIM-149).
- Missions, kudos and wardrobe unlock tables (P2, P3, P5).

## Acceptance criteria
- [ ] `pnpm migrate` creates `points_ledger` and `points_settings` with `org_id` on both, forward-only and expand-safe (R2, R6).
- [ ] The DB refuses `amount = 0`, an unknown source, a `reversal` without `reverses`, a duplicate (org, member, source, ref), and any UPDATE or DELETE on the ledger (DB test).
- [ ] A missing `points_settings` row reads as points off with the spec defaults (cutoff 09:00 UTC+7, kudos budget 3, Manager limits per OQ-136).
- [ ] Balance helpers return spend balance (all rows), earned this month and earned all time (all rows except `purchase`), scoped to the token's org; a reversal counts in the month of the row it reverses (OQ-149).
- [ ] Unit and DB tests cover the sums, the reversal month rule and the idempotency key.

## Technical notes
- Files: `db/migrations/*`, `src/server/points/*` (new), schema check script.
- Risks: append-only enforcement choice (trigger vs. rule); keep the reversal month copy on the row (`earn_month`) as the architect consult suggested.

## Test plan
- Unit: balance and month sums.
- DB (`pnpm test:db`): constraints, append-only, idempotency.
- Manual: `pnpm migrate` + `pnpm schema:check` on local Postgres.

## Notes / answers from Ming
Points phase P1 (spec §6 PTS), proposed in mmlabs-online/simap#351 (2026-12-08).

- Plan approved (2026-12-09, batch 2026-12-09-1); blocking questions answered with their defaults (Ming: "câu hỏi theo mặc định").

## Handoff

### 2026-12-09 — claude — DONE
- Agent calls: 6 (database-optimizer×1 100k, software-architect×1 53k, planner×1 93k, implementer×1 73k, reviewer×1 65k, security-ai-generated-code-auditor×1 46k).
- Done: points_ledger + points_settings migration (append-only, earn_month trigger, one reversal per row), lib/points + server/points read helpers, schema-check section 33, DB tests; spec §4 PointsLedger row aligned with D168; PASS attempt 1 (security PASS).
- Next: Ming reviews and merges the PR (High: migration); then `/run-batch --resume` builds SIM-146.
- Gotchas: SIM-146 adds the (org_id, actor, earn_month) index; ledger writers never take created_at from input; optional 💭: DB bound on |amount|, regex `\bgrant\b(?!')`.
