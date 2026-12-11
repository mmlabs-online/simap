# SIM-200: Cookie rules entry points

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-199 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | — |

## Goal
Members reach the Cookie rules page from the header cookie balance, the cookie card and the Missions page.

## Scope reference
`docs/spec-v1.md` PTS-13, PTS-05, SHL-01; OQ-208; D185.

## Scope
- The header cookie balance (SHL-01, BUG-024) links to `/missions/rules` instead of My Portal → Cookies (OQ-208 alternative (b)).
- A **Cookie rules** button on the cookie card in My Portal → Cookies (next to the Ranking link).
- A **Cookie rules** link beside Ranking on the Missions page.
- Both hidden while points are off. Copy in `src/ui/copy/`.

## Out of scope
- The page itself (SIM-199).

## Acceptance criteria
- [ ] The header cookie balance links to `/missions/rules`; its label names the rules page.
- [ ] The cookie card and the Missions page show a Cookie rules link to `/missions/rules` while points are on, none while off.
- [ ] Links are 44 px touch targets, keyboard-operable and labelled; work at 390 px.

## Technical notes
- Files: `src/ui/AppShellView.tsx` (header chip, tests `src/ui/AppShellView.test.tsx`), `src/ui/copy/shell.ts`, `src/ui/points/PointsTabView.tsx`, `src/ui/points/RankingLink.tsx` or a sibling link, the Missions view, `src/ui/copy/`.
- Risks / open questions: none.

## Test plan
- Unit: render tests for the link with points on and off.
- Manual: follow both links in `pnpm dev`.

## Notes / answers from Ming
Ming, 2026-12-11: "theo mặc định hết": OQ-205 to OQ-211 answered with their defaults (D185).
Ming, 2026-12-11: "b": OQ-208 alternative (b), the header cookie balance links straight to the rules page (D185).

## Handoff
