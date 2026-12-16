# SIM-219.2: SiLoteri read-only card in My Portal → Cookies (GAM-05)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-219 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#493](https://github.com/mmlabs-online/simap/pull/493) |

## Goal
My Portal → Cookies shows a read-only SiLoteri card: jackpot, next draw and countdown, my tickets, my last results, a link to the kiosk; no buying.

## Scope reference
Spec GAM (§6 Games, GAM-04, GAM-05), D210 (amended 2026-12-16). Split from SIM-219 at the batch 2026-12-16-3 approval (Ming: "duyệt hết, theo mặc định"); the files are listed in the split section of `work/tickets/SIM-219/plan.md` (branch `ticket/SIM-219`).

## Scope
- `SiLoteriCard` (no Buy form import), `lottery` slot in `PointsTabView`, `useLotteryState` polling in `PointsTab`, card copy in `src/ui/copy/lottery.ts`.

## Out of scope
- Anything already shipped by SIM-219.

## Acceptance criteria
- [ ] The card shows while SiLoteri is on, or while I hold tickets in a pending draw after switch-off.
- [ ] No Buy control in My Portal (test); the kiosk link is hidden when no kiosk is placed or its room is closed.
- [ ] Keyboard and screen-reader accessible; works at 390 px.

## Technical notes
- Start from the split section of SIM-219's plan.

## Test plan
- Unit: as listed in the split section.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-4). Merge approved (2026-12-16, batch 2026-12-16-4).
- 2026-12-16 batch 2026-12-16-3: split approved with the planner's default.

## Handoff
- 2026-12-16 — claude — BACKLOG; split from SIM-219 (batch 2026-12-16-3).

### 2026-12-16 — claude — DONE
- Agent calls: 3, tokens ~0.15M (planner×1 sonnet 49k, implementer×1 51k, reviewer×1 ~50k)
- Done: read-only SiLoteri card in My Portal → Cookies (SiLoteriCard, lottery slot in PointsTabView, polling in PointsTab); reviewer PASS attempt 1.
- In progress / next: PR, CI, merge (Merge approved, batch 2026-12-16-4).
- Gotchas: none.

### 2026-12-16 — batch 2026-12-16-4 — MERGED
- PR [#493](https://github.com/mmlabs-online/simap/pull/493) squash-merged by the agent (medium; Merge approved 2026-12-16, batch 2026-12-16-4).
