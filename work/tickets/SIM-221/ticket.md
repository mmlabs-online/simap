# SIM-221: SiLoteri results: notifications, celebration, history labels, rules row (GAM-06)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-215 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#488](https://github.com/mmlabs-online/simap/pull/488) |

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

### 2026-12-16 — claude — DONE
- Agent calls: 4, tokens ~0.25M (planner×1 sonnet 78k, implementer×1 67k, reviewer×1 44k, security×1 57k)
- Done: celebration line for lottery_prize, own-history lottery labels, SiLoteri rules row; reviewer PASS attempt 1; security no 🔴.
- In progress / next: PR, CI, merge (Merge approved, batch 2026-12-16-3).
- Gotchas: security 🟡 — history.db.test.ts uses the same number for the draw and the ticket, so it cannot catch selecting d.number; recorded as follow-up.

### 2026-12-16 — batch 2026-12-16-3 — MERGED
- PR [#488](https://github.com/mmlabs-online/simap/pull/488) squash-merged by the agent (medium; Merge approved 2026-12-16, batch 2026-12-16-3).
