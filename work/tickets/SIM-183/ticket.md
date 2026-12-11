# SIM-183: Music schema: track delete tombstone

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | SIM-153 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/393 |

## Goal
Store a soft-delete tombstone on music tracks so deleted tracks can be told apart from unknown ones and stop counting toward quota.

## Scope reference
`docs/spec-v1.md` PRE-13 *Delete*, data model MusicTrack row; OQ-182, OQ-183; D177; R2.

## Scope
- Forward-only expand migration: `deleted_at` and `deleted_by` (nullable) on `music_tracks`.
- Adjust the never-delete guard only as far as the tombstone needs (rows are still never removed).
- Index support for the per-member quota sum (`org_id, uploaded_by`) if the plan needs it.

## Out of scope
- Delete API and its behaviour (SIM-184).
- Member upload (SIM-185).

## Acceptance criteria
- [ ] The migration is forward-only and expand-safe: the previous image keeps working with the new columns.
- [ ] `deleted_at`/`deleted_by` are both null or both set (check constraint).
- [ ] Rows are still never removed from `music_tracks`.
- [ ] `pnpm migrate:smoke` and `pnpm schema:check` pass; `pnpm test:db` covers the constraint.

## Technical notes
- Files: `db/migrations/<new>.sql`, schema check script expectations.
- Risks / open questions: High path (db/migrations): Ming approves the plan.

## Test plan
- Unit: route handler and server tests for every acceptance criterion and refusal code; validators in `src/lib` touched by this ticket.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-09: accepted every default of OQ-178 to OQ-185 and raised the per-file limit to 15 MB (D177).
Ming, 2026-12-10 (batch 2026-12-10-1): "duyệt hết, theo mặc định; cho merge SIM-182, 184, 185, 186". Plan approved (2026-12-10, batch 2026-12-10-1). Q8 default accepted: the migration also adds `music_tracks.source text not null default 'admin' check (source in ('admin','lounge'))`; re-plan to include it. High tier: Ming merges.

## Handoff

### 2026-12-10 — claude — DONE (PR #393, batch 2026-12-10-1; waiting for Ming to merge)
- Agent calls: 6 (database-optimizer×1 ~40k, planner×2 ~65k + ~42k, implementer×1 ~46k, reviewer×1 ~51k, security-ai-generated-code-auditor×1 ~40k; ~284k subagent tokens)
- Done: tombstone columns, both-or-neither check, `source` column (Q8), partial index; README, schema-check 32b and test:db cases. Review PASS attempt 1; security 🟡 notes for SIM-184/185 only.
- In progress / next: High tier, so Ming merges PR #393; then `/run-batch --resume` builds SIM-184.
- Gotchas: ship before or with SIM-184; no image rollback past SIM-184 once tracks are deleted.
