# SIM-146: Points core API: switch, settings, balance, history, grants and reversals

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | plan-approval |
| Depends on | SIM-145 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/381 |

## Goal
Give Admins the points switch and settings, give every member their balance and history, and let Manager+ grant and Admins reverse points within the spec limits.

## Scope reference
`docs/spec-v1.md` §6 PTS-02, PTS-03, PTS-05 (data side), PTS-10, NTF-01 (points), SYS-03; D161, D162, D163, D167, D168; OQ-136, OQ-141, OQ-142, OQ-143, OQ-144, OQ-147, OQ-149; CLAUDE.md R6, R7.

## Scope
- Admin read/write of points settings (422 on out-of-range values; audit row with old and new values); any member reads on/off and public values.
- Own balance and paged history; Admin reads any member's balance and history in the org; Manager sees only rows they made.
- Manager+ grant with reason, per-grant cap and Manager monthly budget (422 `grant_limit` with remaining budget, 422 `self_grant`); Admin reversal of one whole row with reason.
- Browser-generated request id as `ref` for grants and reversals; a repeat returns the first result (D168).
- Audit rows for grants and reversals; NTF-01 notification to the member (new notification kinds).

## Out of scope
- Auto rules (SIM-147).
- Settings and portal UI (SIM-148, SIM-149).
- Missions, kudos, ranking, shop.

## Acceptance criteria
- [ ] With points off every earning and spending path returns 409 `points_off` and data is kept (OQ-143).
- [ ] A Manager grant above the per-grant cap or the monthly budget is refused with 422 `grant_limit` and the remaining budget; a self grant is 422 `self_grant`; a grant to a deactivated member is refused (OQ-141).
- [ ] Only an Admin reverses, one whole row, reason required; a purchase row cannot be reversed; the balance may go below zero (OQ-149).
- [ ] Re-sending a grant or reversal with the same request id writes nothing new and returns the first result (D168).
- [ ] Every query is scoped by the token's org; 401/403 come only from the auth wrapper before any write (R6, R7).
- [ ] Each grant and reversal writes one audit row and one notification to the member; settings changes write one audit row.

## Technical notes
- Files: `src/app/api/points/**`, `src/app/api/admin/points/**` (as the plan names them), `src/server/points/*`, `src/lib/validate/points.ts`, notifications kind list (migration to replace the CHECK, expand-safe).
- Risks: grant/notification kind migration is a High path; `apiFetch` re-send handled by request id.

## Test plan
- Unit: limit and budget maths, validators.
- DB: grant/reversal flows, idempotent repeat, org scoping.
- Manual: curl as Manager and Admin.

## Notes / answers from Ming
Points phase P1 (spec §6 PTS), proposed in mmlabs-online/simap#351 (2026-12-08).

- Plan approved (2026-12-09, batch 2026-12-09-1); blocking questions answered with their defaults (Ming: "câu hỏi theo mặc định").

## Handoff

### 2026-12-09 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-1; build waits until SIM-146 is merged (SIM-146 waits for SIM-145, PR #380).
- Next: `/run-batch --resume`.

### 2026-12-09 — claude — DONE
- Agent calls: 6 (api-platform-engineer×1 66k, planner×1 145k, implementer×1 142k, reviewer×1 ~90k, security-ai-generated-code-auditor×1 85k; plus orchestrator).
- Done: settings read/write, own and Admin balance/history, limits, Manager granted list, grants (cap, budget, advisory lock, D168 replay), Admin reversals, notification kinds migration + budget index, schema-check section 34; both plan slices in one PR; PASS attempt 1 (security: no 🔴/🟡).
- Next: Ming reviews and merges the PR (High: migration + write path); then `/run-batch --resume` builds SIM-147, SIM-148, SIM-149.
- Gotchas: 💭 reversal replay with a different ledgerId returns the earlier reversal (200); copy "1 points"; members see the reversing Admin's name; mission approvals (PTS-06) must take the same advisory lock; flaky identity verify.test.ts (exp off by 1 s).
