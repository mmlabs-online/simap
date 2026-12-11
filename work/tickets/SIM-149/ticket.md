# SIM-149: My Portal Points tab and grant dialog

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-146 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | [#385](https://github.com/mmlabs-online/simap/pull/385) |

## Goal
Show each member their points and history in My Portal, and let Manager+ grant and Admins review and reverse points from the member page.

## Scope reference
`docs/spec-v1.md` §6 PTS-05, PTS-03 (UI), PTS-10, POR-01 (fourth tab); D161, D163, D167; OQ-142, OQ-144, OQ-149.

## Scope
- My Portal → Points tab (`?tab=points`), shown only while points are on: card (spend balance, earned this month, the "never used to evaluate your work" line) and paged history.
- Grant dialog on the member page or card for Manager+, with reason and remaining monthly budget; request id generated per submit (D168).
- Admin member points view with history and per-row reverse (reason required).

## Out of scope
- Own rank and cross-org total (P4, SIM-154).
- Missions and kudos actions.

## Acceptance criteria
- [ ] The tab and every points control are hidden for every tier while points are off.
- [ ] History shows date (UTC+7; early check-in rows show the work date only), +/− points, source label, reason and granter, newest first, paged.
- [ ] A Manager+ grants from the member page; limit and self-grant refusals show their messages and the remaining budget.
- [ ] An Admin sees any member's balance and history and reverses one row with a reason; a Manager sees only rows they made (OQ-144).
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

## Technical notes
- Files: `src/app/(app)/portal/**`, member page, `src/ui/points/*`, `src/ui/copy/points.ts`.

## Test plan
- Unit: history row formatting (UTC+7 dates, source labels).
- Manual: as User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
Points phase P1 (spec §6 PTS), proposed in mmlabs-online/simap#351 (2026-12-08).

- Plan approved (2026-12-09, batch 2026-12-09-1); blocking questions answered with their defaults (Ming: "câu hỏi theo mặc định").
- Merge approved (2026-12-09, batch 2026-12-09-1).

## Handoff

### 2026-12-09 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-1; build waits until SIM-146 is merged (SIM-146 waits for SIM-145, PR #380).
- Next: `/run-batch --resume`.

### 2026-12-09 — claude — DONE
- Implemented per plan; security review clean (no 🔴/🟡); review REWORK 1 (dialog order, superAdmin tests, load-more error kept rows) fixed; re-review PASS.
- Out-of-plan (justified in impl-log): `superAdmin?: true` session flag so the profile-check call is skipped for super-admins.
- Tier: medium. Merge approved in batch 2026-12-09-1.
- Follow-ups: hide Grant on own row; SIM-148 save should call `usePointsGate().refresh()`; lock grant form after unknown outcome; Esc during grant submit; reverse reason via `pointsReason`; super-admin with linked member row.
- Agent calls: 8 (3 consult/plan, implementer, security, reviewer, rework, re-review); tokens ~705k.
- Next: PR, CI, merge under the batch merge rule.

### 2026-12-09 — claude — MERGED
- PR [#385](https://github.com/mmlabs-online/simap/pull/385) CI green (ci, image, tier), clean, risk:medium, merge approved → squash-merged by agent (64ebe4f).
