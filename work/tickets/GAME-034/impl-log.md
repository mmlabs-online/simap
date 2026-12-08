# Impl log — GAME-034

## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/placement.ts` | `DrawnPresence`; vacant seats draw no character, monitor and pulse on, no idle entry (AC1a) |
| `src/lib/sprites/walk.ts` | `drawPresence` third set (`vacant`), away wins (AC1, AC2) |
| `src/lib/sprites/move.ts` | `seatLook`: free movement is vacant, walk-in, move-seat and walk-out are away (Q1) |
| `src/lib/sprites/follow.ts` (new) | pure `followPoints` / `applyFollow` (AC1c, AC3b) |
| `src/ui/roomlayout/FollowTags.tsx` (new) | display-only follow tag and bubble, positioned imperatively |
| `src/ui/roomlayout/WalkLayer.tsx` | `onFollow` called on every draw for own and remote characters |
| `src/ui/roomlayout/SeatOverlay.tsx` | `vacant` prop (no tag, no bubble, label); exported `CloudBody`, `CloudTail`, `bubbleWidth` |
| `src/ui/roomlayout/RoomMap.tsx` | away/vacant split via `seatLook`, `drawPresence` with vacant, follow store, `FollowTags` |
| `src/ui/copy/roomlayout.ts` | seat label "here, away from seat" (D36) |
| tests: `placement.test.ts`, `walk.test.ts`, `move.test.ts`, `follow.test.ts` (new), `FollowTags.test.tsx` (new), `SeatOverlay.test.tsx` | R5 |

### Tests added / changed
- placement.test.ts: vacant seat (frames, idle, pulses, no avatarSeed)
- walk.test.ts: drawPresence vacant; away wins / same object
- move.test.ts: seatLook (3 tests)
- follow.test.ts: followPoints (2), applyFollow
- FollowTags.test.tsx: 3 tests
- SeatOverlay.test.tsx: 2 vacant tests
- One test name differs from the plan: "the head top follows the pose (stand and sit differ); bob lifts it" (the sit frame's head top is higher on screen than stand, not lower; plan.md name updated to match).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` 0 errors; `pnpm check:layers`: 1663 files, no violations
- format:check: exit 0
- test: `pnpm test` Test Files 660 passed | 1 skipped; Tests 6826 passed | 7 skipped (before the last two test-only type fixes; `vitest run src/lib/sprites src/ui/roomlayout` after: 1078 passed)
- build: `pnpm build` exit 0

### Out-of-plan files
None (plan.md: only the one test name in the verification table).

### Follow-ups (noticed, not done)
- The follow bubble tail is fixed at the bubble centre; at the area edges the tail does not point at the character.
- The follow bubble is clamped to y >= 0 and does not flip below near the top edge.
- `remoteHiddenSeats` in `remote.ts` is now unused by `RoomMap` (kept for GAME-035).

### Scope self-check
- Could the diff be smaller? No.
