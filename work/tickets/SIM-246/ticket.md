# SIM-246: SiLoteri kiosk and panel at short intervals (GAM-04, GAM-05, D222)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-244 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/534 |

## Goal
The kiosk and panel stay calm and accessible when draws run every few minutes.

## Scope reference
Spec GAM-04, GAM-05; OQ-323, OQ-324. Decision D222.

## Scope
- Kiosk LED keeps its countdown formats; lights blink faster in the last 5 minutes, or in the last fifth of the interval when the interval is under 25 minutes (12 s at 1 minute).
- The draw moment (roll plus bubble) never delays the next draw; the bubble ends when the next moment starts.
- Screen-reader cues: "5 minutes" only when the interval is over 10 minutes, "1 minute" only at 10 minutes or more; the result is still announced once per draw.
- PR screenshots or a GIF from a dev demo page.

## Out of scope
- Server schedule (SIM-244); settings field and wording (SIM-245).

## Acceptance criteria
- [ ] At a 1-minute interval the fast blink starts 12 s before the draw; at 4 hours, 5 minutes before.
- [ ] At a 1-minute interval no "5 minutes" or "1 minute" cue is announced; at 4 hours both are.
- [ ] A result bubble never overlaps the next draw's moment; reduced motion keeps the static result.

## Test plan
- Unit: blink window and cue selection helpers for 1, 9, 10, 24, 25 minutes and 4 hours.

## Notes / answers from Ming
- 2026-12-17 (D222): "thêm 1 ticket, cho phép config custome time cho mỗi kì quay, có thể cách nhau 1 phút"; answers "Giờ + phút", "Ngừng bán 10 giây trước", "Tính từ lúc bật". OQ-321 to OQ-327 accepted with their defaults ("Duyệt mặc định D222").

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 64k; implementer×1 opus 62k; reviewer×1 opus 47k)
- Done: blink window min(5 min, interval/5), interval-aware screen-reader cues, moment tests, dev page /dev/kiosk, screenshots + GIF. Review attempt 1 PASS. PR https://github.com/mmlabs-online/simap/pull/534.
- In progress / next: Ming merges #534. SIM-247 (contract) waits until SIM-243..245 are live in production.
- Gotchas: src/server/identity/verify.test.ts "happy path" is flaky at second boundaries (pre-existing).
