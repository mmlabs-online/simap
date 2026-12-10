# SIM-171: Kudos schema and API: send Thanks with budget and pair limit

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | SIM-146 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/402 |

## Goal
A member thanks a colleague with a reason; the recipient earns the org's kudos points within budget limits.

## Scope reference
`docs/spec-v1.md` PTS-07 (P3; D166); §4 Kudos row; PointsSettings kudos fields; NTF-01; OQ-137, OQ-145; PTS-10.

## Scope
- Forward-only migration: `kudos` (org, from member, to member, reason 1–200 NFC, points, week UTC+7 ISO, created at) with a `from <> to` check and org foreign keys.
- `POST` send: active sender and recipient in the token's org; recipient gets one `kudos` ledger row (ref = kudos id); the sender's balance does not change.
- Limits from points settings: weekly budget (default 3 per UTC+7 Monday–Sunday week) → 422 `kudos_budget`; self → 422 `self_kudos`; pair limit in the pair window, both directions → 422 `kudos_pair_limit`; limits counted under a lock so two parallel sends cannot exceed them.
- `GET` remaining budget for the dialog.
- Recipient notification (NTF-01); kudos visible to sender, recipient (history) and Admins in the member's history only.

## Out of scope
- The Thanks dialog and entry points (SIM-172).
- A public kudos feed (OQ-145: none).

## Acceptance criteria
- [ ] Send writes one kudos row and one ledger row in one transaction; the recipient is notified.
- [ ] Budget, self and pair limits refuse with their codes and hold under parallel sends.
- [ ] The remaining-budget read matches what send enforces.
- [ ] Another org's member answers 404; a deactivated sender or recipient is refused; points off refuses (as SIM-146).
- [ ] No kudos reason or member pair in logs or audit meta beyond ids and amounts (PTS-10).

## Technical notes
- Files: `db/migrations/<ts>_kudos.sql`, `src/app/api/kudos/**`, `src/server/points/kudos.ts`, `src/lib/points/kudos.ts` (week and limit logic), validators, error codes (+ tests).
- Risks / open questions: Pair window length and pair limit come from settings (OQ-137); the notification kind name.

## Test plan
- Unit: Pure week and limit helpers; route tests; `test:db` for limits under concurrency and R6.
- Manual: —

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
Plan approved (2026-12-10, batch 2026-12-10-2; Ming: "duyệt hết; cho merge SIM-172, SIM-173, SIM-174; câu hỏi theo mặc định") — all questions take their defaults.

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 7, tokens ~485k (database-optimizer×1 opus 54k, api-platform-engineer×1 opus 50k, planner×1 opus 121k, implementer×2 opus 114k/21k, reviewer×1 opus 75k, security-ai-generated-code-auditor×1 opus 51k)
- Done: plan approved in batch 2026-12-10-2 (Q1–5 defaults); attempt 1 PASS, security no blockers; rebased after SIM-173 (points.test.ts conflict, both kept) and SIM-174; PR https://github.com/mmlabs-online/simap/pull/402 (High).
- In progress / next: Ming merges PR #402; then SIM-175 (migration 20261211100000) and SIM-172 build on it.
- Gotchas: SIM-175 must keep `kudos_received` if it ever widens the notification kind check; SIM-172 removes `pointsCopy.kudosNote`.
