# BUG-035: SiLoteri kiosk: Buy area can stay hidden after check-in near the kiosk, and the buying pose is skipped after a walk

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | unknown (found in review, not yet released) |
| Introduced in | SIM-219 (#489), SIM-220.2 (#494) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | [#496](https://github.com/mmlabs-online/simap/pull/496) |

## Report
Ming, 2026-12-16: "có, tạo ticket gộp hai lỗi đó" — the two should-fix findings from the SIM-219 and SIM-220.2 reviews, merged into one ticket.

## Environment
- Check-in map, a room with the SiLoteri kiosk placed (GAM-05, GAM-04); any browser.

## Steps to reproduce
1. (A) Check in at a seat within 2 tiles of the kiosk, then open the kiosk panel without moving.
2. (B) Start walking toward the kiosk before opening the panel; open the panel while the character is still walking; let it stop next to the kiosk.

## Expected
- (A) The Buy area shows as soon as the member is checked in near the kiosk (GAM-05).
- (B) The character faces the kiosk while the Buy area is shown (GAM-04 buying pose), however it got there.

## Actual
- (A) The Buy area can stay hidden ("Walk up to the kiosk to buy") until the member moves.
- (B) The character keeps its last walking direction; it does not turn to the kiosk.

## Root cause
- (A) **suspected** — `src/ui/checkin/CheckinPage.tsx:475-479` (SIM-219): a reset effect on `roomId`/`steer` change sets `kioskNear` to false after RoomMap's layout effect has already reported the own tile in the same render, overwriting a fresh "near". Fix direction from the review: derive near from the last reported tile (e.g. `steer && nearKiosk(tile, kiosk)`) instead of resetting a flag.
- (B) **suspected** — `src/ui/checkin/CheckinPage.tsx:518-528` (SIM-220.2): the `face` intent is sent when "near" flips, which happens per walk frame; `move.ts` ignores `face` during a walk, and the effect does not run again when the walk stops. The plan intended a re-send when the tile changes / the walk ends.

## Scope
- Fix both causes above in `CheckinPage` (and the smallest helper change they need); nothing else.

## Out of scope
- Other SiLoteri follow-ups (winner member ids in the result DTO, history test numbers, LED "0" when switched off, eslint-disable leftovers, card a11y nits).

## Acceptance criteria
- [ ] A regression test for (A) fails on `main` before the fix and passes after: checked in at a seat within reach of the kiosk, the Buy gate is shown without any move.
- [ ] A regression test for (B) fails on `main` before the fix and passes after: a walk that ends next to the kiosk while the Buy area is shown results in the character facing the kiosk.
- [ ] The facing stays local (no position write, no announcement); the server stays authoritative for buying.
- [ ] All checks pass.

## Technical notes
- Files: `src/ui/checkin/CheckinPage.tsx`; possibly `src/lib/lottery/panel.ts` (near helper) and `src/lib/sprites/move.ts` / `src/ui/.../ownMove.ts` if the face intent must be re-applied at walk end.
- Test level: the bug test level in `.claude/loop.config.md` (Vitest unit test); a one-off scripted check recorded in impl-log when that level cannot see the bug.
- Reviews: `work/tickets/SIM-219/review.md`, `work/tickets/SIM-220.2/review.md`.

## Notes / answers from Ming
- 2026-12-16 Ming asked for one ticket covering both bugs.
- 2026-12-16 Plan approved (2026-12-16, batch 2026-12-16-5). Merge approved (2026-12-16, batch 2026-12-16-5).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from the SIM-219 and SIM-220.2 review should-fix findings.

### 2026-12-16 — claude — DONE
- Agent calls: 3, tokens ~0.16M (planner×1 sonnet 48k, implementer×1 57k, reviewer×1 ~55k)
- Done: near derived from the last reported own tile (no reset to false), face intent re-sent on each integer rest tile near the kiosk; helpers kioskNearFor/kioskFaceDir with regression tests (failed before the fix); scripted walk check confirmed integer final tile; reviewer PASS attempt 1.
- In progress / next: PR, CI, merge (Merge approved, batch 2026-12-16-5).
- Gotchas: no CheckinPage harness — Ming checks (A) and (B) in a real browser after merge.

### 2026-12-16 — batch 2026-12-16-5 — MERGED
- PR [#496](https://github.com/mmlabs-online/simap/pull/496) squash-merged by the agent (medium; Merge approved 2026-12-16, batch 2026-12-16-5).
