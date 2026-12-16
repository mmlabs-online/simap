# SIM-221: SiLoteri results: notifications, celebration, history labels, rules row (GAM-06)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-215 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T14:08Z |
| PR | — |

## Goal
Ticket holders learn the result, winners get the cookie celebration, and the Cookies history and rules page explain SiLoteri.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- NTF-01 result notification copy (win or not); PTS-14 line kind for `lottery_prize` in `CELEBRATED_SOURCES`; PTS-05 history labels for both sources; PTS-13 SiLoteri row while on.

## Out of scope
- Map confetti (SIM-220).

## Acceptance criteria
- [ ] Each ticket holder gets one result notification per draw; winners see the celebration once.
- [ ] History shows ticket and prize rows with clear labels; prizes never raise earned totals or ranking (test).

## Technical notes
- —
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: celebration lines, labels.
- Manual: win a draw on a test org.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-3). Merge approved (2026-12-16, batch 2026-12-16-3).
- 2026-12-16 Accepted: the rules page reads GET /api/lottery (may settle a due draw).
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
