# SIM-223.1: Tidy the SiLoteri kiosk info panel layout (GAM-05)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-223 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#499](https://github.com/mmlabs-online/simap/pull/499) |

## Goal
The kiosk info panel looks like a game screen, not a stack of plain text (Ming: "UI mua số quá xấu").

## Scope reference
Spec GAM-05 (*Panel*), D212. Split from SIM-223 at the batch 2026-12-16-6 approval (Ming: "duyệt, theo mặc định"); start from the split section of `work/tickets/SIM-223/plan.md` and `work/tickets/SIM-223/consult-ux-architect.md` (*Info panel*).

## Scope
- Hero card: jackpot large with the draw pill (draw no., time UTC+7) and the countdown; ticket price small on the card.
- Remove from the kiosk panel the "Just for fun. Cookies have no cash value." line and the open draw's commitment hash (D213); the My Portal card keeps the disclaimer, and no SHA-256 hash, salt or "how to check" anywhere in the UI: result rows no longer expand (D213 amended). API unchanged.
- "My tickets this draw" as ball chips reusing SIM-223's ball style; results as a bordered list (verify details unchanged).
- The "Walk up to the kiosk to buy" line as a muted info row.
- Token cards only (no new hex); the My Portal card (SiLoteriCard) unchanged.

## Out of scope
- The Buy button and Buy sheet (SIM-223); data or API changes.

## Acceptance criteria
- [ ] The panel shows the hero card, ball chips and bordered results, with no disclaimer line and no hash, salt or "how to check" anywhere (D213); result rows still show draw no., time, number, winners and prize (view tests).
- [ ] The My Portal card is unchanged (its tests still pass untouched).
- [ ] Keyboard and screen-reader accessible; works at 390 px.

## Test plan
- Unit/view: panel sections; the panel has neither the fun line nor the open-draw commitment; SiLoteriCard tests untouched.
- Manual (Ming): open the kiosk panel on phone and desktop.

## Notes / answers from Ming
- 2026-12-16 Split approved (batch 2026-12-16-6, Q1 default). Plan approved (2026-12-16, batch 2026-12-16-6). Merge approved (2026-12-16, batch 2026-12-16-6).
- 2026-12-16 Ming (screenshot of the panel, both lines marked): "bỏ 2 dòng text này" → D213: drop the "Just for fun…" line and the commitment hash from the kiosk panel. Added to this ticket's scope.
- 2026-12-16 Ming: "ẩn tất cả SHA hash khỏi UI k để user thấy" → D213 amended: no hash, salt or how-to-check anywhere in the UI.

## Handoff
- 2026-12-16 — claude — split from SIM-223 (batch 2026-12-16-6).
- 2026-12-16 — claude — plan READY (planner, sonnet; fast lane, no consult). Builds on SIM-223; build after SIM-223 merges.
- 2026-12-16 — claude — scope amended with D213; plan amended (section *Amendment D213*, overrides the Fairness fold).
- 2026-12-16 — claude — scope and plan amended again (D213: hide every hash).
2026-12-16 — claude — batch 2026-12-16-6, attempt 1: planner (sonnet) → implementer → reviewer PASS (no 🔴/🟡; nits: duplicate list label per ticket group, bg-surface cards). Scope amended twice by Ming (D213). Checks: format, typecheck, layers 2476, tests 10123 pass. Next: PR, CI, merge (Merge approved, batch 2026-12-16-6).

### 2026-12-16 — batch 2026-12-16-6 — MERGED
- PR [#499](https://github.com/mmlabs-online/simap/pull/499) squash-merged by the agent (medium; Merge approved (2026-12-16, batch 2026-12-16-6)).
