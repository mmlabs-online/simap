# SIM-223: SiLoteri Buy button on top of the kiosk and a Vietlott-style Buy sheet (GAM-04, GAM-05)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-219, SIM-220.2, BUG-035 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#498](https://github.com/mmlabs-online/simap/pull/498) |

## Goal
Buying a SiLoteri ticket feels like a lottery game, not a form: walking up to the kiosk shows a **Buy** button on top of it, and that button opens a Vietlott Max 3D-style number picker.

## Scope reference
Spec GAM-04 (*Buy button*, *Buying pose*), GAM-05 (*Buy sheet*), GAM-03 (*Where*, limits); D212 (2026-12-16); D210.

## Scope
- **Buy button on the map:** a small pixel-styled **Buy** button floating above the kiosk sprite, shown only on the near, checked-in member's own screen while a draw is selling (the existing `buyGate` / `kioskNearFor` from SIM-219 and BUG-035); hidden when they walk away or sales close. Keyboard-reachable; does not move the character.
- **Buy sheet** (dialog): jackpot, draw no. and countdown at the top; the ticket being built as three large balls; three rows of ten balls 0–9 (hundreds, tens, units) to pick each digit; **Random** (a number not already held or on the slip); **Add ticket** to a ticket slip (each ticket removable, leading zeros kept, duplicates refused); total in cookies and balance; **Buy** with the existing buy flow (requestId, `draw_closed` → next draw, `too_far`, `number_taken`, `ticket_cap`, short balance). Success shows the bought numbers and updates "my tickets".
- **Kiosk panel:** remove the Buy area; keep jackpot, countdown, commitment, my tickets, results; when the member is not near, keep the line "Walk up to the kiosk to buy". Tidy its layout (Ming found it plain).
- Buying pose (SIM-220.2 / BUG-035) keys off the Buy sheet being open instead of the panel's buy mode.
- Copy in `src/ui/copy/lottery.ts`.

## Out of scope
- Server/API changes (the buy API stays as is), the My Portal card, map art changes to the kiosk sprite, sounds.

## Acceptance criteria
- [ ] The Buy button appears on top of the kiosk only for a checked-in member within reach while a draw is selling, and only on their own screen; walking away hides it.
- [ ] The Buy sheet picks each digit from rows of 0–9 balls, supports Random and several tickets on a slip, and buys them in one request; refusals show clear messages and keep the slip.
- [ ] The kiosk panel has no Buy area; everyone can still open it from the kiosk.
- [ ] Keyboard and screen-reader accessible (each ball row is a labelled radio group); works at 390 px; reduced motion respected.

## Technical notes
- Reuse SIM-219's `useLotteryBuy`, `lottery-buy-flow`, `picker.ts`, `buyGate`; SIM-220's `list.kiosk` rect / `KioskOverlay` for positioning the button above the sprite.
- Ming's screenshot (2026-12-16) shows the current panel with the Buy form inline; that is what this replaces.

## Test plan
- Unit: digit-row picking and slip rules (pure), Buy button visibility, panel without Buy, sheet view tests.
- Manual (Ming): walk up to the kiosk, see the button, buy two tickets on a phone and on desktop.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-6). Merge approved (2026-12-16, batch 2026-12-16-6). Defaults: panel restyle split to SIM-223.1; digit rows (hundreds/tens/units); flat pixel balls.
- 2026-12-16 "UI mua số quá xấu, Khi user move lại gần thì trên top của kiosk hiện nút Buy. Mở nút buy hiện UI chọn số như Vietlot". Answers: picker "3 cột bóng 0–9"; panel "Giữ, bỏ phần mua"; Buy button "Chỉ người đứng gần" (D212).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from Ming's feedback on the kiosk panel (D212).
2026-12-16 — claude — batch 2026-12-16-6, attempt 1: implementer (opus) → reviewer PASS (no 🔴, 1 🟡: highlight dot hidden on the big balls, folded into SIM-223.1). Agents: ux-architect, frontend-developer, planner, implementer, reviewer. Checks: format, typecheck, layers 2473, tests 10098 pass. Next: PR, CI, merge (Merge approved, batch 2026-12-16-6).

### 2026-12-16 — batch 2026-12-16-6 — MERGED
- PR [#498](https://github.com/mmlabs-online/simap/pull/498) squash-merged by Ming (medium; merged by Ming himself).
