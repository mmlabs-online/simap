# GAME-042: Hearts when someone clicks a pet

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-041 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/507 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Clicking or tapping a pet shows a short code-drawn hearts overlay (VIS-08 phase 2).

## Scope reference
Spec VIS-08 phase 2; D208 (Ming: "ok" for phase 2).

## Scope
- Pets become reachable by click/tap and keyboard on the check-in map; hearts overlay; reduced motion: a static heart.
- Decide at planning whether hearts are local only (default) or shared with the room (would add api and security).

## Out of scope
- Pet names typed by members; sounds.

## Acceptance criteria
- [ ] Click, tap or keyboard on a pet shows hearts above it for a short time.
- [ ] Reduced motion respected; no data stored (D78).
- [ ] Seat clicks and walking still work as before.

## Technical notes
- Open question at planning: local vs shared hearts.

## Test plan
- Unit: hit testing and overlay timing.
- Manual: mouse, touch, keyboard.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-17-3). Ming: "Duyệt theo mặc định"; Decisions 1–4 take their defaults; push of `ticket/GAME-042` allowed.
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
- 2026-12-17 — claude — PLANNING in batch 2026-12-17-3; fast lane (Size S, Gate none): no consult, planner only.
- 2026-12-17 — claude — plan READY (medium); approved in batch round. Waits for GAME-041.1 to be built first, then rebases on it.
- 2026-12-17 — claude — IN_PROGRESS; rebased on GAME-041.1 (PR #506, not merged yet), so this PR carries its commits until #506 merges.
- 2026-12-17 — claude — REVIEW attempt 1: REWORK (🔴 with reduced motion or failed idle animation, seated pets are drawn on the static canvas and get no button, so they cannot be clicked). Browser check with motion on: all behaviours OK (pet click no walk, floor click walks, seats win, keyboard). Full test suite green. Rework 1 dispatched.
- 2026-12-17 — claude — REVIEW attempt 2: REWORK. Attempt 1 blocker fixed (static pets clickable with reduced motion, verified in browser). New 🔴 from the skip-unchanged nit: with motion on, pet buttons stay at the old place after zoom (PetHearts.tsx:28-37). Rework 2 (last) dispatched.
- 2026-12-17 — claude — REVIEW attempt 3: PASS (attempt 2 blocker fixed; browser checked both motion modes, zoom 2↔1, pet click/floor click/seat overlap/keyboard; all checks green, 10339 tests). Tier medium. Agent calls: planner 1, implementer 3, reviewer 3.
- 2026-12-17 — claude — DONE; PR #507 opened (base main; merge #506 first, then this branch is rebased onto main). Claim cleared. Follow-ups: reusable RoomMap pets dev page; jsdom decision; nits (unused store.boxes, statics written in render, unstable ref callback).
- 2026-12-17 — claude — MERGED: Ming merged PR #507 into main.
