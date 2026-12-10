# SIM-174: Points tab: own total across all my orgs (browser-side)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, architecture, security |
| Gate | none |
| Depends on | SIM-149 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | claude@2026-12-10T04:25:20Z |
| PR | — |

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
