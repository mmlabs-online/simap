# SIM-174: Points tab: own total across all my orgs (browser-side)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, architecture, security |
| Gate | none |
| Depends on | SIM-149 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/401 |

## Goal
A member sees their own earned total across every org they belong to, without the server ever summing across orgs.

## Scope reference
`docs/spec-v1.md` PTS-08 bullet 3 (D161, OQ-148); R6 points rule in CLAUDE.md; AUT-06.

## Scope
- On the Points tab, "All my orgs: N earned": the browser lists the account's orgs (AUT-06), gets a token per org, calls each org's own-balance endpoint and sums in the browser.
- Orgs with points off or failing calls are skipped and named; nothing is stored or sent back.

## Out of scope
- Any server endpoint that reads more than one org.

## Acceptance criteria
- [ ] The total equals the sum of each org's own earned total, computed in the browser only.
- [ ] No server code reads or sums points across orgs (R6, D161); `check:layers` passes.
- [ ] A failing or points-off org is skipped with a note; no other person can see the total.
- [ ] Labelled and usable at 390 px.

## Technical notes
- Files: `src/ui/points/CrossOrgTotal.tsx`, `src/lib/points/cross-org.ts` (+ tests).
- Risks / open questions: Token minting per org reuses the org switcher's flow; how many orgs to call in parallel.

## Test plan
- Unit: Pure sum and skip logic with fake per-org results.
- Manual: An account in two orgs in `pnpm dev`.

## Notes / answers from Ming
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").
Plan approved (2026-12-10, batch 2026-12-10-2; Ming: "duyệt hết; cho merge SIM-172, SIM-173, SIM-174; câu hỏi theo mặc định") — all questions take their defaults.
Merge approved (2026-12-10, batch 2026-12-10-2).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 8, tokens ~320k (planner×1 sonnet 56k, implementer×3 opus 50k/31k/19k, reviewer×2 opus 48k/36k, security-ai-generated-code-auditor×2 opus 51k/34k)
- Done: fast-lane plan approved in batch 2026-12-10-2; attempt 1 REWORK (re-mint on every AuthGate re-render), attempt 2 PASS; security no blockers; rebased onto main after SIM-173 (PointsTabView conflict, both lines kept); PR https://github.com/mmlabs-online/simap/pull/401 (medium, merge approved).
- In progress / next: CI, then agent merge under the batch merge rule.
- Gotchas: section hidden under `pnpm dev`; manual check needs a two-org account.
