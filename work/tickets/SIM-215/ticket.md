# SIM-215: SiLoteri draw engine: settle on request, split, ceiling, commit-reveal

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | architecture, api, security |
| Gate | none |
| Depends on | SIM-214 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#484](https://github.com/mmlabs-online/simap/pull/484) |

## Goal
Settle due draws on request (no scheduler) under a per-org lock: pick the number, pay winners, roll or reset the jackpot and open the next draw.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Pure lib `src/lib/lottery/`: draw slots aligned to 00:00 UTC+7, commit and verify (SHA-256, crypto RNG, rejection sampling), jackpot maths (carry, floor split, remainder carried, 99,999,999 ceiling), catch-up of missed draws.
- Server `settle.ts`: try-advisory lock per org, `clock_timestamp()`, idempotent (status guard + ledger key per member and draw), prizes as `lottery_prize` rows, next draw from current settings, one result notification per ticket holder (system actor so the winner is notified too), `lottery` room signal.
- Triggered from every SiLoteri request and from `GET /api/points/me`; while off, a draw with tickets still settles and pays (D210), no new draw opens.
- Deactivated members' tickets play and are paid (D210).

## Out of scope
- Buying (SIM-217), settings page (SIM-216), UI.

## Acceptance criteria
- [ ] Concurrent requests settle a draw exactly once; no double payout (db test).
- [ ] Split, remainder carry, reset to the starting jackpot after a win, rollover without a winner and the ceiling are unit-tested.
- [ ] A published commit hash verifies against the revealed number (unit test); the seed is never logged (R3).
- [ ] Missed periods settle in order; empty periods collapse without changing the jackpot.

## Technical notes
- Security review applies.
- Positions/settle never return 401/403 after a write (R7).
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- Unit: lib maths and commit-reveal.
- DB: concurrent settle, idempotent payout, off-while-open.

## Notes / answers from Ming
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).
- 2026-12-16 Batch 2026-12-16-2 approval round (Ming): "1. đóng bán trước 1 phut 2. Không tối đa vé bán. Tối đa 500 vé trên mỗi người. CÒn lại mặc định 3. giữ 4. ok" — sales close 1 minute before the draw (OQ-261); no Admin cap, fixed 500 tickets per member per draw (OQ-257); `price_changed` kept; SIM-214 may be merged by the agent under D19. Plan approved as amended for these answers (2026-12-16, batch 2026-12-16-2).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
- 2026-12-16 — claude — batch 2026-12-16-2: plan (consults architecture, api) amended for Ming's answers (1-minute close, no cap, 500/member constant); implemented after SIM-214 merged (lib/lottery, server/lottery settle/state/kiosk/secret, GET /api/lottery, settle hook in /api/points/me, lottery_result notification, lottery signal); review PASS, security PASS (notes: lock-order reliance for SIM-217, Postgres statement logging → M-214). Checks green (test 9776, test:db 1350, build). → DONE; PR next (Medium; merge needs Ming's 'cho merge').

### 2026-12-16 — batch 2026-12-16-2 — MERGED
- PR [#484](https://github.com/mmlabs-online/simap/pull/484) squash-merged by Ming.
