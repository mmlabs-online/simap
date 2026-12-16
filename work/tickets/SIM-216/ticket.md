# SIM-216: Configurations → Gaming page with the SiLoteri section (GAM-01)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | api, ui, ux |
| Gate | none |
| Depends on | SIM-215 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T09:55Z |
| PR | — |

## Goal
Admins configure SiLoteri on a new Gaming sub-page of Configurations: switch, draw interval, ticket price, starting jackpot, ticket cap and winner names.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Nav entry Gaming after Cookies (`src/lib/nav.ts`, rail and mobile per SHL-05); page in `src/ui/configurations/`, copy in `src/ui/copy/`.
- GET/PUT settings API (Admin only via org_roles and the D86 grant), validator in `src/lib/validate/`, audited; changes apply from the next draw (price and cap snapshot per draw).
- Status block (current draw, jackpot) and the hint when no kiosk is placed.

## Out of scope
- Other games.

## Acceptance criteria
- [ ] Only an Admin sees and saves the page; others get the API refusal before any write (R7).
- [ ] Out-of-range values are refused (422) with field messages; saves are audited.
- [ ] Turning off stops new purchases only; the open draw still settles (D210).
- [ ] No kiosk placed: the page shows the hint.

## Technical notes
- —
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: validator, page state.
- API: Admin vs Manager, ranges.
- Manual: change interval and price; see them apply next draw.

## Notes / answers from Ming
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
