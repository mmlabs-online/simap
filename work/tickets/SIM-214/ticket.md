# SIM-214: SiLoteri schema: settings, draws, tickets, ledger sources, kiosk seed

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, architecture, security |
| Gate | plan-approval |
| Depends on | SIM-213 |
| Needs Ming | — |
| Attempts | 3 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#482](https://github.com/mmlabs-online/simap/pull/482) |

## Goal
Add the expand-only schema SiLoteri needs: per-org settings, draws, tickets, the two new ledger sources, the kiosk catalog item and the one-kiosk-per-org rule.

## Scope reference
Spec GAM (§6 Games, GAM-01..GAM-07), PTS amendments, LAY-07 *SiLoteri kiosk*, SHL-05 Gaming; D210 (amended 2026-12-16).

## Scope
- Tables `lottery_settings` (enabled off by default, interval, price, starting jackpot, cap, show winner names), `lottery_draws` (seq, opens/closes, carry-in, commit hash, seed/salt, status open|settled, result columns; one open draw per org), `lottery_tickets` (number 0–999, price snapshot, ledger link; unique per org, draw, member, number). Composite org keys (R6).
- Ledger: widen source, sign and trigger checks with `lottery_ticket` (−) and `lottery_prize` (+), copying every existing source (music, checkin…); `src/lib/points/sources.ts` lists (not earned, not reversible).
- Notifications: widen `notifications_kind_check` with the SiLoteri result kind.
- `kiosk.lottery` built-in map item: redefine `map_items_seed` + backfill (jukebox pattern, name-clash note); partial unique index so at most one placed kiosk per org.
- `scripts/schema-check.mjs`, `db/migrations/README.md`, db tests.

## Out of scope
- Settlement logic, buying, UI (SIM-215 onward).

## Acceptance criteria
- [ ] Migration is forward-only; the previous image keeps working (it never writes the new sources or sprite) (R2).
- [ ] Checks: interval in 1, 2, 3, 4, 6, 8, 12, 24; price 1–1000; starting jackpot 0–100,000; cap 1–100; jackpot ≤ 99,999,999.
- [ ] Two placed kiosks in one org are refused by the DB; another org's rows are invisible (R6 db tests).
- [ ] Existing ledger sources and signs keep working (db test); `pnpm schema:check` and `pnpm migrate:smoke` pass.

## Technical notes
- High path (`db/migrations`): plan approval; Ming merges (D19).
- Take the pre-release DB backup first; check production has no layout duplicates (none possible before the item exists).
- Open questions with defaults: spec §11 OQ-257…OQ-279 (OQ-258, OQ-263, OQ-271, OQ-274 answered in D210).

## Test plan
- DB: constraints, partial unique index, ledger widen, R6.
- Manual: none.

## Notes / answers from Ming
- 2026-12-16 Ming answered OQ-258 "ok", OQ-263 "chọn kiến trúc sư", OQ-271 "ok", OQ-274 "kiến trúc sư", jackpot ceiling "trần là 99999999" (D210).
- 2026-12-16 Batch 2026-12-16-2 approval round (Ming): "1. đóng bán trước 1 phut 2. Không tối đa vé bán. Tối đa 500 vé trên mỗi người. CÒn lại mặc định 3. giữ 4. ok" — sales close 1 minute before the draw (OQ-261); no Admin cap, fixed 500 tickets per member per draw (OQ-257); `price_changed` kept; SIM-214 may be merged by the agent under D19. Plan approved as amended for these answers (2026-12-16, batch 2026-12-16-2).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea GAM SiLoteri (D210).
- 2026-12-16 — claude — batch 2026-12-16-2: plan (consults architecture, db, api) amended for Ming's answers; implemented (migration 20261216110000_lottery_schema.sql, schema-check §45, db tests); review PASS r1, security 🟡×2 fixed in rework 1 (draws guard, ticket↔debit tie), rework 2 let settlement fill a provisional carry; review r3 PASS, security resolved. Checks green (test 9741, test:db 1316, schema:check 655 ok). → DONE; PR next (High, D19 by Ming 2026-12-16).

### 2026-12-16 — batch 2026-12-16-2 — MERGED
- PR [#482](https://github.com/mmlabs-online/simap/pull/482) squash-merged by the agent (high; D19, Ming 2026-12-16 "4. ok").
