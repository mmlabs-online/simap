# SIM-173: Monthly ranking: top 10 earned this month and own rank

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-146, SIM-149, SIM-170 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/400 |

## Goal
Members see a friendly monthly top 10 by points earned, inside their own org only.

## Scope reference
`docs/spec-v1.md` PTS-08 bullets 1–2 (P4; D141); OQ-151; PTS-10; R6.

## Scope
- `GET` ranking for the current UTC+7 calendar month (and the previous month, OQ-151): top 10 by points **earned** (spending never lowers rank), plus the viewer's own rank and points; ties share a rank and are ordered by display name; 0 earned, deactivated and super-admin accounts excluded. Token's org only.
- Ranking view reached from the Points tab and the Missions list: rank, pixel head, display name, points; own row highlighted by text, not colour alone.
- Visible to every member while points are on; never exported or on the Dashboard.

## Out of scope
- Cross-org total (SIM-174).

## Acceptance criteria
- [ ] The API returns the top 10 and the viewer's own rank with the tie and exclusion rules, unit-tested.
- [ ] Earned sums ignore spending and reversals count as the ledger defines.
- [ ] The view shows current and previous month, reachable from both entry points.
- [ ] No cross-org query; another org's data never appears (R6).
- [ ] Keyboard-operable, labelled, usable at 390 px.

## Technical notes
- Files: `src/app/api/points/ranking/**`, `src/server/points/ranking.ts`, `src/lib/points/ranking.ts` (tie rule), `src/ui/points/Ranking*.tsx`, copy (+ tests).
- Risks / open questions: Whether reversals of earned points reduce the month's earned total (default: yes, as the ledger sum).

## Test plan
- Unit: Pure tie and exclusion helpers; `test:db` for the query; view markup.
- Manual: Ranking view in `pnpm dev`.

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
Plan approved (2026-12-10, batch 2026-12-10-2; Ming: "duyệt hết; cho merge SIM-172, SIM-173, SIM-174; câu hỏi theo mặc định") — all questions take their defaults.
Merge approved (2026-12-10, batch 2026-12-10-2).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 6, tokens ~364k (api-platform-engineer×1 opus 61k, frontend-developer×1 opus 47k, planner×1 opus 95k, implementer×1 opus 81k, reviewer×1 opus 64k, security-ai-generated-code-auditor×1 opus 51k)
- Done: plan approved in batch 2026-12-10-2 (Q12–15 defaults); implemented attempt 1, review PASS, security no blockers; PR https://github.com/mmlabs-online/simap/pull/400 (medium, merge approved).
- In progress / next: CI, then agent merge under the batch merge rule.
- Gotchas: reviewer should-fix items ("(You)" truncation, duplicate row key) are follow-ups; super-admin with a member row is ranked as a member.
