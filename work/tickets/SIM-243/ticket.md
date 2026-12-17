# SIM-243: SiLoteri interval in minutes and schedule anchor: expand migration (GAM-01, GAM-02, D222)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T12:09:04Z |
| PR | — |

## Goal
The database can hold a draw interval from 1 minute to 24 hours and the moment draw times are counted from, while the previous image keeps working.

## Scope reference
Spec §4 LotterySettings; GAM-02 *Migration*; OQ-322. Decision D222. R2.

## Scope
- Forward-only expand migration on `lottery_settings`: nullable `draw_interval_minutes` (check 1–1,440) and nullable `schedule_anchor_at` (timestamptz); backfill `draw_interval_minutes = draw_interval_hours * 60`.
- Keep `draw_interval_hours` and its check untouched (contract later, SIM-247).
- Schema check script and DB tests cover the new columns.

## Out of scope
- Reading or writing the new columns from the app (SIM-244, SIM-245); dropping the hours column (SIM-247).

## Acceptance criteria
- [ ] After the migration every existing row has `draw_interval_minutes = draw_interval_hours * 60`; `schedule_anchor_at` is null.
- [ ] Inserting 0 or 1,441 minutes fails the check; 1 and 1,440 pass.
- [ ] The previous image's reads and writes of `lottery_settings` still work (hours column and check unchanged).
- [ ] `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass.

## Test plan
- DB: schema test for the columns, checks and backfill; migrator smoke.

## Notes / answers from Ming
- 2026-12-17 (D222): "thêm 1 ticket, cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật". OQ-321 to OQ-327 accepted with their defaults ("Duyệt mặc định D222").

## Handoff
