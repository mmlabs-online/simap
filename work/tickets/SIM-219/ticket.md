# SIM-219: SiLoteri panel at the kiosk and read-only section in My Portal (GAM-05)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-217, SIM-218 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#489](https://github.com/mmlabs-online/simap/pull/489) |

## Goal
Clicking the kiosk opens the SiLoteri panel; the Buy area shows only when the member stands near it; My Portal → Cookies shows a read-only section.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Panel: jackpot, countdown from server time, commit hash, my tickets this draw, last 10 results with verify, number picker and random, Buy area only when near (otherwise "Walk to the kiosk").
- `lottery` room signal + refetch with polling fallback; state after switch-off ("No new tickets; draw #N still settles at …").
- My Portal → Cookies: read-only SiLoteri card; copy in `src/ui/copy/`.

## Out of scope
- Map art and animations (SIM-220).

## Acceptance criteria
- [ ] Anyone viewing can open the panel; only a near, checked-in member sees Buy.
- [ ] Buying updates jackpot and my tickets for everyone viewing within a few seconds.
- [ ] Keyboard and screen-reader accessible; works at 390 px.

## Technical notes
- —
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: panel state, near/far, countdown.
- Manual: buy as two members; mobile.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-3). Merge approved (2026-12-16, batch 2026-12-16-3).
- 2026-12-16 Split approved: My Portal → Cookies card moved to SIM-219.2.
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).

### 2026-12-16 — claude — DONE
- Agent calls: 5, tokens ~0.53M (consult frontend-developer×1 64k, ux-architect×1 46k, planner×1 171k, implementer×1 139k, reviewer×1 82k)
- Done: slice 1 — lottery state layer (clock/panel/picker), kiosk click target and overlay, SiLoteri panel with Buy, lottery signal wiring; reviewer PASS attempt 1.
- In progress / next: PR, CI, merge (Merge approved, batch 2026-12-16-3). My Portal card is SIM-219.2.
- Gotchas: reviewer should-fix — CheckinPage.tsx:475-479 reset effect can hide Buy for a member who checks in at a seat within 2 tiles until they move; second polite live region in LotteryBuyForm.

### 2026-12-16 — batch 2026-12-16-3 — MERGED
- PR [#489](https://github.com/mmlabs-online/simap/pull/489) squash-merged by Ming (medium; merged by Ming before the agent's CI wait ended).
