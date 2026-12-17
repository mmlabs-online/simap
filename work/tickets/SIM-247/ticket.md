# SIM-247: Drop lottery_settings.draw_interval_hours: contract migration (GAM-02, D222)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | S |
| Areas | db, api |
| Gate | plan-approval |
| Depends on | SIM-245 |
| Needs Ming | SIM-243 to SIM-245 deployed and live (no image that reads draw_interval_hours still runs) |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T16:15:43Z |
| PR | — |

## Goal
Finish the expand/contract change: the interval lives only in minutes.

## Scope reference
Spec GAM-02 *Migration*; OQ-322. Decision D222. R2.

## Scope
- App code stops reading and writing `draw_interval_hours`; public settings drop `intervalHours` (clients use `intervalMinutes`).
- Forward-only contract migration: make `draw_interval_minutes` not null (with default 240) and drop `draw_interval_hours` and its check.
- Schema check and DB tests updated.

## Out of scope
- Any behaviour change.

## Acceptance criteria
- [ ] No code reads `draw_interval_hours` or `intervalHours` (grep clean).
- [ ] After the migration `draw_interval_minutes` is not null with default 240 and the hours column is gone.
- [ ] `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` for lottery pass.

## Test plan
- DB: schema test for the dropped column and the not-null minutes.

## Notes / answers from Ming
- 2026-12-17 (D222): "thêm 1 ticket, cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật". OQ-321 to OQ-327 accepted with their defaults ("Duyệt mặc định D222").

- 2026-12-17 Ming: "Đã deploy, chạy SIM-247" — SIM-243 to SIM-245 (and the rest of main up to #538) are deployed; the Needs Ming condition is met.

## Handoff
