# SIM-245: Gaming settings: SiLoteri draw interval as hours + minutes (GAM-01, PTS-13, D222)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | api, ui |
| Gate | none |
| Depends on | SIM-244 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/532 |

## Goal
The Admin sets the draw interval as hours and minutes (1 minute to 24 hours), and players see it in plain words.

## Scope reference
Spec GAM-01, PTS-13; OQ-325, OQ-326. Decision D222.

## Scope
- Admin settings read/write: interval as whole minutes 1–1,440, else 422 `invalid_settings` with field `drawInterval`; audited like the other fields.
- Gaming page: two number fields, hours (0–24) and minutes (0–59), default 4 h 0 min; 24 h only with 0 min. Hint: "Sales close 10 seconds before each draw" under 10 minutes, else "Sales close 1 minute before each draw"; under 10 minutes also "Every member who buys gets a result message after each draw".
- Public lottery settings add `intervalMinutes` next to `intervalHours` (kept until SIM-247).
- Player wording helper (OQ-325): "every 4 hours", "every hour", "every 90 minutes", "every 5 minutes", "every minute", "every 2 h 30 min"; used on the Cookie rules page and the panel rule line.
- Copy in `src/ui/copy/gaming.ts` / `lottery.ts` (D36); screenshots in the PR.

## Out of scope
- Schedule engine (SIM-244); kiosk at short intervals (SIM-246).

## Acceptance criteria
- [ ] 0 h 0 min and 24 h 1 min are refused with field `drawInterval`; 0 h 1 min and 24 h 0 min save.
- [ ] The hint switches between the 10-second and 1-minute text at 10 minutes, and shows the notification note only under 10 minutes.
- [ ] The wording helper returns the OQ-325 forms for 1, 5, 60, 90, 150 and 240 minutes.
- [ ] Public settings expose `intervalMinutes`; `intervalHours` remains for the previous client.

## Test plan
- Unit: validator ranges, wording helper, Gaming form hint.
- DB: settings save with minutes, audit row.

## Notes / answers from Ming
- 2026-12-17 (D222): "thêm 1 ticket, cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật". OQ-321 to OQ-327 accepted with their defaults ("Duyệt mặc định D222").

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 4 (planner×1 sonnet 91k; implementer×1 opus 94k; reviewer×1 opus 73k; security-ai-generated-code-auditor×1 opus 45k)
- Done: Admin API in minutes (1–1440), hours + minutes fields with the sales-close hint, public intervalMinutes, OQ-325 wording on Cookie rules, screenshots. Review attempt 1 PASS; security no blockers. PR https://github.com/mmlabs-online/simap/pull/532.
- In progress / next: Ming merges #532; then SIM-246 (kiosk/panel at short intervals). SIM-247 (contract) only after SIM-243..245 are live.
- Gotchas: the Admin API no longer accepts intervalHours (a stale Gaming tab gets 400 until reload).
