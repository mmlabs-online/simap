# GAME-027: Check-in map input model for free movement

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-025 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/PRNUM |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-027` from `origin/main`; PR into `main`.

## Goal
On the check-in view a member can tell their character where to go by click, tap or arrow keys without breaking seat detail, panning or chat typing.

## Scope reference
Spec PRE-09 *Input*; PRE-07 skip (Esc only); OQ-118, OQ-119, OQ-122 (D152). Decision D152.

## Scope
- Click/tap on a free tile or free sit spot → move intent; click on a seat still opens seat detail; a drag that pans never moves.
- Arrow keys move one tile when the map is focused in the room of the active check-in (repeat at 357 ms/tile); Shift + arrows pan there; arrows pan elsewhere as today; ignored while focus is in an input/textarea/contenteditable.
- Replace the window-level skip in `useWalks.ts`: Esc alone skips PRE-07 walks.
- "Sit here" in the own checked-in seat's detail; "Back to my seat" beside Check out while away; "can't reach" cue (not colour alone).
- UI copy in `src/ui/copy/`.

## Out of scope
- Moving the character (GAME-028).
- Server writes (GAME-030).

## Acceptance criteria
- [ ] A click on a free tile emits a move intent; a click on any seat opens its detail; a pan drag emits neither.
- [ ] Arrow keys emit one-tile intents only when the map has focus in the check-in room; Shift + arrows pan; typing in chat never moves.
- [ ] Only Esc skips running walks; clicks, taps, arrows and drags never skip.
- [ ] "Sit here" and "Back to my seat" show only in the stated conditions and are keyboard-operable and labelled.
- [ ] Members not checked in (or in another room) get no move intents.

## Technical notes
- Files: `src/ui/roomlayout/useWalks.ts`, `RoomMap.tsx`, `useDragPan.ts`, `SeatOverlay.tsx`, check-in view, copy file.
- Risks: click vs drag on touch; keyboard focus handling.

## Test plan
- Unit: intent mapping (tile/seat/drag/key) and skip rule.
- Manual: desktop + 390 px.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-2). Ming: "duyệt hết; cho merge GAME-025, 027, 028; câu hỏi theo mặc định" (batch questions 1–14 at their defaults).
- Merge approved (2026-12-07, batch 2026-12-07-2).
—

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 6 (PLAN: frontend-developer×1 33k, ux-architect×1 36k, planner×1 94k + amend 105k; build: implementer×1 73k, reviewer×1 ~60k).
- Done: implemented attempt 1 (f3bbdf0e); reviewer PASS; PR https://github.com/mmlabs-online/simap/pull/PRNUM (Medium, merge approved).
- Next: CI, squash-merge; then GAME-028 (fills `handle.current`, wires `onRelease`, calls `onAwayChange`).
- Notes for GAME-028: any arrow keyup triggers `onRelease` (also when its keydown was ignored); MoveCue's `role="status"` mounts with text (a persistent empty live region would announce more reliably).
