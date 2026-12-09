# SIM-169: Missions API: create, edit, close, claim, withdraw and bulk decide

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-168, SIM-146 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | [#390](https://github.com/mmlabs-online/simap/pull/390) |

## Goal
Managers create missions and approve claims; members claim them and earn points through the ledger.

## Scope reference
`docs/spec-v1.md` PTS-06 bullets 1–4; PTS-03 (per-grant cap, Manager monthly budget); PTS-10; D163, D165; OQ-142, OQ-150; R6, R7.

## Scope
- Manager+ create and edit (reward within the creator's per-grant cap) and close; never delete; audited.
- List open missions for active members, own claims, and for the creator / Admins pending claims per mission plus a waiting count.
- Claim (**Done**): one pending claim per member per mission; creator cannot claim own; full, closed or past due → 409 `mission_closed`. Withdraw own pending claim.
- Bulk decide (creator or any Admin): approve/reject several with one optional note; each approval writes one `mission` ledger row (ref = claim id) and counts against the approver's Manager monthly budget; over-budget claims are skipped with a reason, the rest apply (DEV-14 pattern). Claims stay decidable after close.
- Every route refuses while points are off (as SIM-146 defines).

## Out of scope
- The UI (SIM-170).
- Notifications per claim (OQ-142: none).

## Acceptance criteria
- [ ] Create/edit/close work for Manager+, a User is refused by the auth wrapper (403 `forbidden`, tier manager; a non-creator Manager gets 409 `not_allowed`), and each change writes one audit row with ids only.
- [ ] Claim rules hold: one claim per member, no self-claim, 409 `mission_closed` for full, closed or past-due missions; withdraw works only on own pending claims.
- [ ] Bulk approve writes exactly one ledger row per approved claim (re-sending is harmless), respects the monthly budget with per-claim skip reasons, and works after close.
- [ ] Another org's mission or claim id answers 404; a Manager cannot decide another creator's mission unless Admin.
- [ ] 401/403 only from the auth wrapper (R7); domain refusals are 409/422.

## Technical notes
- Files: `src/app/api/missions/**`, `src/server/points/missions.ts`, `src/lib/validate/missions.ts`, `src/lib/api/error.ts`, `src/ui/copy/api.ts` (+ tests).
- Risks / open questions: Bulk decide in one transaction or per claim (default: one transaction, per-claim skip result); the per-grant cap applies at create and edit only (spec).

## Test plan
- Unit: Validators; route tests for each refusal code; `test:db` for ledger idempotence, budget skip and R6.
- Manual: —

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
- Plan approved (2026-12-10, batch 2026-12-09-2). Merge approved (2026-12-10, batch 2026-12-09-2). Ming: "duyệt hết; cho merge SIM-169, SIM-170; câu hỏi theo mặc định".
- Q1 default: the claimant is notified on approve/reject, in a follow-up ticket right after SIM-170; SIM-169 writes no notification and adds no migration.
- Q2 default: a User is refused create/edit/close/decide with 403 `forbidden` from the auth wrapper; AC wording corrected on 2026-12-10.
- Plan status BLOCKED only on Q1–Q2; both answered with the plan's defaults, so the plan is READY without re-plan. Built in two cycles (slice A missions and claims, slice B bulk decide and shared budget lock).

## Handoff

### 2026-12-10 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-2 (merge approved); build waits until SIM-168 (PR #388, High) is merged by Ming.
- Next: `/run-batch --resume`.

### 2026-12-10 — claude — DONE
- Agent calls: 11, tokens ~731k (api-platform-engineer×1 40k, planner×1 132k, implementer×3 123k+78k+26k, reviewer×3 84k+68k+26k, security-ai-generated-code-auditor×3 74k+57k+23k).
- Done: missions API in two slices on one plan. Slice A: list, manage, my-claims, detail, create, edit, close, claim (mission row locked, count after lock), withdraw; uuid ids → 404; links via `new URL` (https, no userinfo, ≤ 2048). Slice B: bulk decide (conditional update before the ledger write, replay with the same ledger id, per-claim skips `not_found`/`not_pending`/`own_claim`/`member_not_assignable`/`over_budget`), `lockGrantor`/`usedInMonth` exported from grants.ts and shared. Review: slice A PASS; slice B REWORK 1 (decide missing from the points-off test; own_claim by sub for super-admins) fixed; re-review PASS. Security: no 🔴/🟡.
- Ming's answers applied: no notification in this ticket (Q1, follow-up ticket); User refused by the wrapper with 403 (Q2).
- Tier: medium; merge approved in batch 2026-12-09-2.
- Follow-ups: ticket for claimant notification on approve/reject (Q1); a reject of one's own claim is allowed (guard is approve-only) — confirm intent; per-grant cap not re-checked at decide (spec); SIM-170 renders links with `rel="noopener noreferrer"` and shows the host.
- Next: PR, CI, merge under the batch merge rule; then SIM-170.

### 2026-12-10 — claude — MERGED
- PR [#390](https://github.com/mmlabs-online/simap/pull/390) CI green (ci, image, tier), clean, risk:medium, merge approved → squash-merged by agent (f2e121d).
