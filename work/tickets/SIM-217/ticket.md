# SIM-217: Buy SiLoteri tickets at the kiosk (GAM-03)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-215 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#486](https://github.com/mmlabs-online/simap/pull/486) |

## Goal
A checked-in member standing within 2 tiles of the kiosk buys tickets with cookies, safely and exactly once.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- POST endpoint: settle if due, lock order (lottery lock, member row), gates (enabled, points on, open draw, sales close 5 min before), proximity via a pure `near` helper against the in-memory PRE-09 position or the member's seat, cap, distinct numbers, expected price, balance.
- One `lottery_ticket` ledger row per request (ref = request id) plus N ticket rows; a replay returns the same tickets; `lottery` room signal.
- Refusals 409/422 decided before any write (`lottery_disabled`, `not_near_kiosk`, `not_checked_in`, `draw_cap_reached`, `number_taken`, `not_enough_points`, `price_changed`).

## Out of scope
- The panel UI (SIM-219).

## Acceptance criteria
- [ ] Buying away from the kiosk or not checked in to its room is refused (422) (tests).
- [ ] A retried request never charges twice (db test); cap and duplicate numbers are enforced under concurrency.
- [ ] Balance never goes negative; another org's draw or kiosk is unreachable (R6).

## Technical notes
- Security review applies.
- Position trust: server stores the destination tile; documented as acceptable (consult).
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: near helper.
- DB/API: concurrency, replay, refusals.

## Notes / answers from Ming
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).
- 2026-12-16 Batch 2026-12-16-2 approval round (Ming): "1. đóng bán trước 1 phut 2. Không tối đa vé bán. Tối đa 500 vé trên mỗi người. CÒn lại mặc định 3. giữ 4. ok" — sales close 1 minute before the draw (OQ-261); no Admin cap, fixed 500 tickets per member per draw (OQ-257); `price_changed` kept; SIM-214 may be merged by the agent under D19. Plan approved as amended for these answers (2026-12-16, batch 2026-12-16-2).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
- 2026-12-16 — claude — batch 2026-12-16-2: plan ready and amended for Ming's answers; waits for SIM-215 ([#484](https://github.com/mmlabs-online/simap/pull/484)) to merge (no merge approval yet). Claim released; resume with `/run-batch --resume`.
- 2026-12-16 — claude — batch 2026-12-16-2: plan (consults architecture, api) amended for Ming's answers (500/member, no cap setting, 1-minute close, price_changed kept); implemented after SIM-215 merged (POST /api/lottery/tickets, near/buy/buy-plan/validator, lock order lottery→settle→member); review r1 REWORK (impl-log numbers, missing replay-after-close test), rework 1 (+ deflaked state.db test), review r2 PASS; security PASS (S1 rate limit → follow-up). Checks green (test 9832, test:db 1386, build). → DONE; PR next (Medium; merge needs Ming).

### 2026-12-16 — batch 2026-12-16-2 — MERGED
- PR [#486](https://github.com/mmlabs-online/simap/pull/486) squash-merged by Ming.
