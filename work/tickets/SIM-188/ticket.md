# SIM-188: Notify the claimant when their mission claim is approved or rejected

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-169, SIM-170 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/395 |

## Goal
A member learns from the bell (NTF-01) when a Manager or Admin approves or rejects their mission claim, without having to check My claims.

## Scope reference
`docs/spec-v1.md` notifications rules (line ~1271, "Points (PTS, OQ-142)": "a member is notified … when their mission claim is approved or rejected (PTS-06) … each links to My Portal → Points. Auto-rule credits (PTS-04), new missions and new claims notify nobody."); OQ-142 (D167). Ming, batch 2026-12-09-2 Q1 (2026-12-10): notify on decision in a follow-up ticket right after SIM-170. Follows the SIM-146 pattern for `points_granted` / `points_reversed`.

## Scope
- Forward-only migration adding two notification kinds for a mission claim decision (approved, rejected) to the notifications kind check, plus any entity type the builder needs (expand only).
- Notification builders in `src/lib/notifications/` (kinds, payload: mission title or id, amount on approve, decision note if any) and bell text.
- `decideClaims` (`src/server/points/missions.ts`) writes one notification per claim actually decided (`done`, not a `replay` and not `skipped`), in the same transaction, only while points are on.
- Link target: My Portal → Points (spec), unless the plan proposes the Missions page and Ming agrees.

## Out of scope
- Notifications for new missions or new claims (spec: none).
- Web Push wording changes beyond what the existing NTF-01 pipeline already does.
- Kudos notifications (SIM-171/172).

## Acceptance criteria
- [ ] Approving a claim writes exactly one notification of the approved kind to the claimant; rejecting writes one of the rejected kind; the decider is never notified about their own action.
- [ ] A re-sent decide (replay) and a skipped claim write no notification; the notification is written in the same transaction as the decision.
- [ ] The bell shows clear English text for both kinds (copy in `src/ui/copy/`), including the points amount on approve, and links to My Portal → Points.
- [ ] Notifications are org-scoped (R6) and carry ids only beyond the mission title and amount; nothing is written while points are off.
- [ ] The migration is expand-only and `pnpm schema:check` passes; `test:db` covers both kinds, replay and skip.

## Technical notes
- Files: `db/migrations/<ts>_mission_claim_notifications.sql`, `scripts/schema-check.mjs`, `src/lib/notifications/{types,build}.ts`, `src/server/points/missions.ts`, bell copy, tests.
- Risks / open questions: whether the decision note is shown in the notification (default: yes, truncated like other excerpts); exact link target (spec says My Portal → Points).

## Test plan
- Unit: builders and bell text for both kinds.
- DB: `test:db` for approve/reject writing one row each, replay and skip writing none, R6.
- Manual: approve and reject a claim in `pnpm dev`, check the claimant's bell.

## Notes / answers from Ming
Created 2026-12-10 at Ming's request ("tạo ticket báo cho người nhận khi duyệt/từ chối"), from batch 2026-12-09-2 Q1.
Plan approved (2026-12-10, Ming: "duyệt plan SIM-188 theo mặc định, chạy tiếp"): D-1 `points` + claim id, D-2 note shown (80 chars) on approve and reject, D-3 My Portal → Points, D-4 title only.

## Handoff

### 2026-12-10 — claude — BLOCKED
- Agent calls: 3, tokens ~182k (database-optimizer×1 opus 41k, api-platform-engineer×1 opus 51k, planner×1 opus 90k)
- Done: consult (db, api) and plan.md (Status READY, ~250 changed lines, migration `20261210150000_mission_claim_notifications.sql`).
- In progress / next: Ming approves the plan and decisions D-1..D-4 (plan.md → Decisions for Ming); then `/run SIM-188` implements.
- Gotchas: `notifications.test.ts:334-342` pins the kind list to the SIM-146 migration and must be rewritten; `toNotificationDto` must whitelist `mission`; schema-check section and README may collide with SIM-184/185 (rebase, re-check timestamp and section number). Web Push does not carry the new kinds (only chat_mention), so the note never reaches a lock screen.

### 2026-12-10 — claude — DONE
- Agent calls: 3 this run, tokens ~149k (implementer×1 opus 59k, reviewer×1 opus 51k, security-ai-generated-code-auditor×1 opus 39k); ticket total 6 calls ~331k.
- Done: implemented the approved plan (attempt 1, no rework); review PASS, security PASS with no blockers; rebased on main (SIM-184 merged), re-ran typecheck, notification tests and schema:check; PR https://github.com/mmlabs-online/simap/pull/395 (High tier).
- In progress / next: Ming reviews and merges PR #395.
- Gotchas: reviewer nits (the skip test never reaches `not_pending`; import order in notifications.test.ts); a claimant with a null `members.sub` gets no notification (all kinds).
