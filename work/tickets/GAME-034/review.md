# Review — GAME-034

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
Run on `claude/admiring-rubin-i3zp9k` at `0a78a39`, after the implementer's two test-only type fixes.
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1767 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, route types generated, tsc clean; "check-layers: 1663 files, no violations"
- `pnpm test`: exit 0, "Test Files 660 passed | 1 skipped (661)", "Tests 6826 passed | 7 skipped (6833)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: runs in CI only. The ticket has no DB change.

### Acceptance criteria
- [x] AC1a: while a present member is away from their seat, the seat draws an empty chair with the monitor on. Evidence: `placement.test.ts › presence view (PRE-06) › vacant seat: no avatar frames, same furniture frames as away, same screen ops as present`, `› vacant seat: no idle entry with idle on; screen pulses equal present with ambient on`, `› vacant without avatarSeed draws no screen` (all pass). `walk.test.ts › drawPresence marks present off-seat seats vacant…` and `move.test.ts › seatLook: standing or sitting away, and a free move walk…` also pass. Code: `placement.ts:720` skips `vacant` like `away`, and `:839-861` turns the monitor on for `vacant`. `RoomMap.tsx` passes `drawn = drawPresence(presence, hidden, vacant)` into `buildDrawList` (`presence: drawn`, `:326`).
- [x] AC1b: no tag at the seat. Evidence: `SeatOverlay.test.tsx › vacant seat: no always-visible tag, no seat bubble, label ends "here, away from seat", no away ring`. Code: `SeatOverlay.tsx:177-181` (`named` drops vacant seats) and `:311` (no seat bubble).
- [x] AC1c: the tag and bubble draw above the character and follow it. Evidence: `follow.test.ts › followPoints: centre x and head top…(zoom 1 and 2)`, `› the head top follows the pose…; bob lifts it`, `› applyFollow writes translate3d…`, and `FollowTags.test.tsx` (3 tests). Code: `WalkLayer.tsx:135-144` calls `onFollow` with own and remote frames on every `draw()`, both on rAF frames and on the layout-effect draw. `RoomMap.tsx` `onFollow` filters to `vacant` and applies the positions. The `FollowTags` layout effect re-applies the last points after mount, because `WalkLayer`'s layout effect runs before `FollowTags`' refs attach. The Tailwind v4 `translate` utilities compose with the inline `transform`. Visual check: Ming, below.
- [x] AC2: seats hidden by other members' walk-in (PRE-07) still draw as `away`. Evidence: `walk.test.ts › drawPresence: away (walk-in) wins over vacant…` and `move.test.ts › seatLook: a check-in walk-in, a move-seat walk (hideSeat) and a walk-out or fade-out are away`. Code: `walkHidden` feeds only `hidden` in `RoomMap.tsx`, and `vacant` excludes `hidden`.
- [x] AC3a: keyboard reachable. The approved default for Q2 is a display-only follow tag, with the seat button as the keyboard target. Evidence: `SeatOverlay.test.tsx › vacant seat keeps its real seat button (data-map-seat, aria-haspopup)`. The focus tag still shows on `group-focus-visible` at the seat's side position.
- [x] AC3b: no React re-render per frame. Evidence: `FollowTags.test.tsx › markup carries no transform and starts invisible…`. Code read: the `onFollow` → `followPoints` → `applyFollow` path only writes `style.transform` and `style.visibility`. There is no `setState` on it in `RoomMap`, `WalkLayer` or `FollowTags`.

Ming verification after merge (carried from plan.md):
- Local or staging check-in view, at 1× and 2×: walk the own character away, stand, sit on a sofa spot, then use "Back to my seat". Each time, check for an empty chair with the monitor on, no tag at the seat, and the tag and chat bubble following the character.
- A second member walks away from their seat. The first viewer sees the same look, and the tag follows that character.
- A second member checks in. During the walk-in their seat stays empty with the monitor off.
- With reduced motion on, the tag jumps with the character.

### Issues
None.

### Scope
Every changed product and test file is in plan.md's file list. The `work/` changes for GAME-035, SIM-111.2, SIM-111.3, SIM-121, `backlog.md` and the batch file come from the orchestrator's batch commits, not from this implementation. No High path was touched.

### Rules (CLAUDE.md)
No violations found.
- R1: `follow.ts` is pure lib code (structural element type, no DOM import). `FollowTags.tsx` imports only `@/lib/**` and `./SeatOverlay`. `check:layers` is clean.
- D36: the new label text is in `src/ui/copy/roomlayout.ts`.
- R5: new logic has tests.
- Domain: the Vietnamese name and bubble text are covered in `FollowTags.test.tsx`.

### Blockers from review agents
None.

### Nits (do not block)
- `follow.ts` `applyFollow`: `Math.max(0, tagY - TAG_H - FOLLOW_GAP)` clamps the bubble's *bottom* edge, because the element carries `-translate-y-full`. Near the top of the room the cloud body can still be clipped above the area. The impl-log already lists this as a follow-up (no flip below).
- The follow bubble tail is fixed at the cloud centre, so near the clamped edges it does not point at the character. This is also in the impl-log follow-ups.

### Follow-ups (out of scope)
- Follow bubble: flip below near the top edge, and move the tail to point at the character when the bubble is clamped (from impl-log).
- `remoteHiddenSeats` in `remote.ts` is no longer used by `RoomMap`. GAME-035 should decide whether to remove it or route through `seatLook`.
