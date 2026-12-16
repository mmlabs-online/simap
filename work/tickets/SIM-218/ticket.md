# SIM-218: Layout: one SiLoteri kiosk per org (LAY-07)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | api, ui |
| Gate | none |
| Depends on | SIM-214 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#483](https://github.com/mmlabs-online/simap/pull/483) |

## Goal
Admins place the kiosk from the map item palette, and a second kiosk anywhere in the org is refused.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Validator rule and 422 `kiosk_limit` (per room in the validator, org-wide via the unique index mapped from 23505 in `save.ts`); compile-gate and save-error copy; AI layout generation never places a kiosk.
- Palette group "games" with placeholder art until SIM-220.

## Out of scope
- Kiosk art and LED (SIM-220).

## Acceptance criteria
- [ ] Placing a kiosk in a second room is refused with 422 `kiosk_limit` and a clear message in the editor.
- [ ] Moving the kiosk within its room or to another room (after removing it) works.
- [ ] LAY-08 AI output never contains a kiosk (test).

## Technical notes
- —
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: validator, save errors.
- DB: concurrent saves in two rooms.

## Notes / answers from Ming
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).
- 2026-12-16 Batch 2026-12-16-2 approval round (Ming): "1. đóng bán trước 1 phut 2. Không tối đa vé bán. Tối đa 500 vé trên mỗi người. CÒn lại mặc định 3. giữ 4. ok" — sales close 1 minute before the draw (OQ-261); no Admin cap, fixed 500 tickets per member per draw (OQ-257); `price_changed` kept; SIM-214 may be merged by the agent under D19. Plan approved as amended for these answers (2026-12-16, batch 2026-12-16-2).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
- 2026-12-16 — claude — batch 2026-12-16-2: fast-lane plan (no consult); implemented after SIM-214 merged (kiosk registry + placeholder frame, per-room validator rule, 23505 → 422 kiosk_limit, AI exclusion, SIM-214 exemptions removed); review PASS, security PASS (notes N1/N2 for later). Checks green (test 9776, test:db 1323, schema:check ok, build). → DONE; PR next (Medium; merge needs Ming's 'cho merge').

### 2026-12-16 — batch 2026-12-16-2 — MERGED
- PR [#483](https://github.com/mmlabs-online/simap/pull/483) squash-merged by Ming.
