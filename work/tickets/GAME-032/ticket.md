# GAME-032: Other members' characters: drawing and sync

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-029, GAME-031 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/340 |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-032` from `origin/main`; PR into `main`.

## Goal
Everyone viewing a room sees other checked-in members walk and sit where they chose, smoothly and consistently.

## Scope reference
Spec PRE-09 *Shared positions*, *Drawing*; OQ-126 (D152). Decision D152.

## Scope
- Client sends its own move intents to the position API (one write per walk start, reset on room open).
- On room open read the positions; on each `positions` signal re-read and walk each changed character along its grid path at PRE-07 speed (jump with reduced motion).
- Full re-sync on stream `ready`, on 429 and on reconnect; several tabs of one member: last write wins, other tabs draw the server position.

## Out of scope
- Sit spot conflicts (GAME-033).

## Acceptance criteria
- [ ] Member A's walk appears on member B's map within about a second and ends on the same tile and pose.
- [ ] A cleared position (check-out, new day, layout save) puts the character back at its seat on every viewer.
- [ ] After a reconnect every viewer shows the server positions.
- [ ] Viewers who are not checked in see the characters but get no move controls.
- [ ] With reduced motion, others' characters jump.

## Technical notes
- Files: check-in view, `src/ui/roomlayout/*` (new hook), `src/lib/realtime/*`, `apiFetch` client calls.
- Risks: refetch load (signal coalescing caps it); a remote walk arriving mid-local walk of the same member in another tab.

## Test plan
- Unit: reconciliation (diff of two position snapshots → walks).
- Manual: two browsers, same room.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-3)
- Merge approved (2026-12-07, batch 2026-12-07-3)
- Batch questions 11–17: defaults (Ming, 2026-12-07: "duyệt hết; cho merge GAME-029…033; câu hỏi theo mặc định")

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 4 build (+3 plan phase earlier), tokens ~277k build (implementer×2 opus 135k + 33k; reviewer×2 opus 74k + 34k)
- Done: attempt 1 REWORK (missed reset when steer turns on after open; missing unreachable-target tests), attempt 2 PASS; PR https://github.com/mmlabs-online/simap/pull/340 (Medium, merge approved in batch 2026-12-07-3).
- In progress / next: CI, merge rule, then GAME-033.
- Gotchas: no DOM test library, so the hook logic lives in `createPositionsSync`; double-draw on check-in-then-move goes to GAME-035.
