# SIM-223.1: Tidy the SiLoteri kiosk info panel layout (GAM-05)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-223 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T16:43Z |
| PR | — |

## Goal
The kiosk info panel looks like a game screen, not a stack of plain text (Ming: "UI mua số quá xấu").

## Scope reference
Spec GAM-05 (*Panel*), D212. Split from SIM-223 at the batch 2026-12-16-6 approval (Ming: "duyệt, theo mặc định"); start from the split section of `work/tickets/SIM-223/plan.md` and `work/tickets/SIM-223/consult-ux-architect.md` (*Info panel*).

## Scope
- Hero card: jackpot large with the draw pill (draw no., time UTC+7) and the countdown; ticket price small on the card.
- Commitment hash collapsed in a `<details>` ("Fairness"), truncated, full value on expand.
- "My tickets this draw" as ball chips reusing SIM-223's ball style; results as a bordered list (verify details unchanged).
- The "Walk up to the kiosk to buy" line as a muted info row.
- Token cards only (no new hex); the My Portal card (SiLoteriCard) unchanged.

## Out of scope
- The Buy button and Buy sheet (SIM-223); data or API changes.

## Acceptance criteria
- [ ] The panel shows the hero card, folded commitment, ball chips and bordered results; content and verify details unchanged (view tests).
- [ ] The My Portal card is unchanged (its tests still pass untouched).
- [ ] Keyboard and screen-reader accessible; works at 390 px.

## Test plan
- Unit/view: panel sections and `<details>` commitment; SiLoteriCard tests untouched.
- Manual (Ming): open the kiosk panel on phone and desktop.

## Notes / answers from Ming
- 2026-12-16 Split approved (batch 2026-12-16-6, Q1 default). Plan approved (2026-12-16, batch 2026-12-16-6). Merge approved (2026-12-16, batch 2026-12-16-6).

## Handoff
- 2026-12-16 — claude — split from SIM-223 (batch 2026-12-16-6).
- 2026-12-16 — claude — plan READY (planner, sonnet; fast lane, no consult). Builds on SIM-223; build after SIM-223 merges.
