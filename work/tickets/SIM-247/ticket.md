# SIM-247: Drop lottery_settings.draw_interval_hours: contract migration (GAM-02, D222)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | db, api |
| Gate | plan-approval |
| Depends on | SIM-245 |
| Needs Ming | SIM-243 to SIM-245 deployed and live (no image that reads draw_interval_hours still runs) |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T00:00Z |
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

- 2026-12-17 Ming: "Duyệt plan SIM-247" — plan approved with the defaults for questions 1–5 (two releases; NULL-minutes check before deploying step 1; form field `intervalHours` kept; reload kiosk tabs once; column default 240). Step 2 becomes SIM-247.1 (created after step 1 is live).

## Handoff

### 2026-12-17 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 opus 40k; api-platform-engineer×1 opus 37k; planner×1 opus 105k)
- Done: consults; plan.md READY for step 1 (app-only: stop reading/writing draw_interval_hours, drop public intervalHours); step 2 (contract migration) proposed as SIM-247.1 with full SQL and tests.
- In progress / next: Ming answers plan questions 1–5 (M-248); then implement step 1.
- Gotchas: dropping the column in the same deploy as the app change would break settle/state/admin save on the running image (42703).

### 2026-12-17 — claude — DONE
- Agent calls: 3 (implementer×1 55k; reviewer×1; security-ai-generated-code-auditor×1 42k)
- Done: step 1 implemented (6cddde72); review PASS attempt 1 (review.md); security review no blocking issues (security-review.md). Checks green incl. `pnpm build`, test:db lottery+points (411), schema:check.
- In progress / next: PR https://github.com/mmlabs-online/simap/pull/539; Ming runs the NULL-minutes count before deploy, deploys, says "step 1 live"; then create SIM-247.1 from plan `## Split proposal`.
- Gotchas: a row with NULL minutes and hours ≠ 4 would read 240 — the pre-deploy count query catches it.

- 2026-12-17 Ming: "Đã merge 539". Next: Ming runs the NULL-minutes count, deploys, says "step 1 live"; then SIM-247.1.
