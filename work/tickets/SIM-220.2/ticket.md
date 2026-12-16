# SIM-220.2: SiLoteri winner moment on the map and the buying pose (GAM-04)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-220 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T15:34Z |
| PR | — |

## Goal
When names are shown, a winner's character in the kiosk's room gets confetti and a "+1,234 cookies!" bubble; the buyer's character faces the kiosk while buying.

## Scope reference
Spec GAM (§6 Games, GAM-04, GAM-05), D210 (amended 2026-12-16). Split from SIM-220 at the batch 2026-12-16-3 approval (Ming: "duyệt hết, theo mặc định"); the files are listed in the split section of `work/tickets/SIM-220/plan.md` (branch `ticket/SIM-220`).

## Scope
- `winnerSeats` (exact display-name match among room members; a name two present members share is skipped), confetti one-shot per seat, prize bubble; buying pose via a `face` intent on the own move store.

## Out of scope
- Anything already shipped by SIM-220.

## Acceptance criteria
- [ ] With names shown, the winner's character gets confetti and the prize bubble once; with names hidden, nothing reveals the winner.
- [ ] Duplicate names never put the effect on the wrong person (test).
- [ ] Reduced motion: no confetti, bubble only; the own character faces the kiosk while the Buy area is shown.

## Technical notes
- Start from the split section of SIM-220's plan.

## Test plan
- Unit: as listed in the split section.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-4). Merge approved (2026-12-16, batch 2026-12-16-4).
- 2026-12-16 Accepted defaults: prize bubble = prize per ticket × name count (follow-up: winner member ids in the DTO); buying pose local only.
- 2026-12-16 batch 2026-12-16-3: split approved with the planner's default.

## Handoff
- 2026-12-16 — claude — BACKLOG; split from SIM-220 (batch 2026-12-16-3).
