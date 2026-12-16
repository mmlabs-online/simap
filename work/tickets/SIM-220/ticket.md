# SIM-220: SiLoteri kiosk art and the draw moment on the map (GAM-04)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-219 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#491](https://github.com/mmlabs-online/simap/pull/491) |

## Goal
The kiosk looks alive on the map: LED with jackpot and countdown, blinking lights, rolling digits at the draw and confetti for winners.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Claude-drawn kiosk sprite (D138) reviewed by Ming; code-drawn LED digits; lights near the draw.
- Rolling-digit animation keyed by draw id (viewers already in the room join the shared timeline; later viewers see the result in the panel only, spec GAM-04), result bubble, jackpot count-up. Winner confetti and prize bubble: SIM-220.2.
- Reduced motion: static; within the VIS-05 performance bar; editor canvas static.

## Out of scope
- Hand-held ticket prop, ticket-seller NPC, sounds (§10).

## Acceptance criteria
- [ ] Every viewer of the kiosk's room sees the same result at the same draw.
- [ ] Ming approves the kiosk art (recorded in the ticket).
- [ ] Reduced motion shows no animation; performance bar holds.

## Technical notes
- —
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: animation timing helpers.
- Manual (Ming): art review; watch a draw.

## Notes / answers from Ming
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-3). Merge approved (2026-12-16, batch 2026-12-16-3) — after Ming approves the kiosk art (Q4).
- 2026-12-16 Split approved: winner confetti/prize bubble and buying pose moved to SIM-220.2 (name-match default). Late viewers follow spec GAM-04 (panel only); ticket scope amended.
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).

### 2026-12-16 — claude — DONE
- Agent calls: 5, tokens ~0.48M (consult frontend-developer×1 43k, ux-architect×1 37k, planner×1 200k, implementer×1 130k, reviewer×1 67k)
- Done: slice 1 — Claude-drawn kiosk art (contact sheet work/tickets/SIM-220/kiosk-contact.png), code-drawn LED and lamps, rolling digits and result bubble, jackpot count-up, reduced motion; reviewer PASS attempt 1.
- In progress / next: PR open; merge waits for Ming's kiosk art approval (AC2, batch Q4). Winner moment and buying pose: SIM-220.2.
- Gotchas: atlas repacked with --keep-atlas, no frame moved (officeScene.ts untouched).

### 2026-12-16 — batch 2026-12-16-3 — MERGED
- PR [#491](https://github.com/mmlabs-online/simap/pull/491) squash-merged by Ming (medium; Ming merged #491, which records the kiosk art approval (AC2, M-220)).
