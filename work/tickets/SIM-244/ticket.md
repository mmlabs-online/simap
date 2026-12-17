# SIM-244: SiLoteri schedule counted from enabling; 10-second sales close under 10 minutes (GAM-02, D222)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | api, architecture, security |
| Gate | none |
| Depends on | SIM-243 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/530 |

## Goal
Draws run at any interval from 1 minute to 24 hours, evenly spaced from the moment SiLoteri was turned on, and short draws stop selling 10 seconds before the draw.

## Scope reference
Spec GAM-02 *Schedule*, *Short intervals*, *Migration* (read/write rule), GAM-07; OQ-261 (amended), OQ-267 (superseded), OQ-321, OQ-326, OQ-327. Decision D222.

## Scope
- Pure lib (`src/lib/lottery/`): anchor slots (anchor + k × interval, k ≥ 1), anchor rounded up to the next whole minute, first slot more than the sales-close window away, sales-close window (10 s under 10 minutes, else 60 s), fixed per draw when it opens.
- Server: the effective interval is `draw_interval_minutes` (fallback hours × 60). Enabling (and re-enabling, and points coming back on) sets the anchor to the save moment rounded up; an interval change sets it to the open draw's time, or the save moment rounded up when no draw is selling; a still-selling pre-switch-off draw at re-enable keeps its time and becomes the anchor.
- Settings save writes minutes, and also hours when the value is one of the old allowed values (else leaves hours as it was).
- Lazy opening unchanged: a long idle gap opens no catch-up draws, the next draw lands on an anchor slot.

## Out of scope
- Admin field and player wording (SIM-245); kiosk/panel behaviour at short intervals (SIM-246); dropping the hours column (SIM-247).

## Acceptance criteria
- [ ] Enabled at 09:17:40 with 90 minutes → draws 10:48, 12:18, 13:48; with 1 minute → 09:19, 09:20, ….
- [ ] A draw whose interval is under 10 minutes closes sales 10 s before its time; at 10 minutes or more, 1 minute before.
- [ ] Changing the interval keeps the open draw's time; the next draw is that time + the new interval.
- [ ] After an idle gap the next draw opens on an anchor slot, with no empty draws in between.
- [ ] A settings row with only hours (anchor null) keeps working, and the previous image can still read and write settings.

## Test plan
- Unit: anchor slots for 1 min, 9 min, 10 min, 1 h 30 min and 24 h; rounding; idle gap; interval change; across UTC+7 midnight; sales-close boundary.
- DB: enable / re-enable / interval change set the anchor; a buy after the 10 s close goes to the next draw.

## Notes / answers from Ming
- 2026-12-17 (D222): "thêm 1 ticket, cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật". OQ-321 to OQ-327 accepted with their defaults ("Duyệt mặc định D222").

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 6 (api-platform-engineer×1 opus 65k; software-architect×1 opus 78k; planner×1 opus 81k; implementer×1 opus 86k; reviewer×1 opus 55k; security-ai-generated-code-auditor×1 opus 55k)
- Done: anchor-based schedule (pure lib), 10 s / 60 s close stored per draw, anchor on enable / interval change / points back on, minutes written (hours only for legacy values). Review attempt 1 PASS; security no blockers. PR https://github.com/mmlabs-online/simap/pull/530.
- In progress / next: Ming merges #530; then SIM-245 (Admin hours + minutes field, public intervalMinutes, wording).
- Gotchas: NULL anchor falls back to the latest draw time (old orgs keep their grid); the API is still hours until SIM-245.
