# GAME-002: Animation states on the map: stand, sit in 4 directions, 4-frame walk, type, blink

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-001 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/257 |

Track: GAME (D136). Branch `ticket/GAME-002` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Characters stand, walk with a 4-frame cycle, sit facing any chair direction, type and blink, instead of the 1 px bob.

## Scope reference
Spec VIS-02 P1 (D129, D137), PRE-06, PRE-07.

## Scope
- Pose model `{anim: stand|walk|sit|type|blink, dir, frame}`; walk 4 frames at about 90 ms keeping 357 ms per tile.
- Pure `typeFrame(now, seed)` and `blinkOn(now, seed)` in `idle.ts`, phase from `fnv1a(sub)`.
- Present at desk-and-chair seat = type + blink; chair-only = sit + blink; desk-only = stand + blink.
- Seated draw order: chair `s` before the desk, chair `n` after it; `e`/`w` chairs use `sit.e`/`sit.w`.
- Reduced motion: static `sit`/`stand`, no type, blink or walk frames.

## Out of scope
- `sit↔stand` transition (GAME-011).
- Real art.

## Acceptance criteria
- [ ] Walks start and end on `stand` and cycle 4 frames per direction.
- [ ] A side-facing chair shows `sit.e`/`sit.w`, not the front pose.
- [ ] Typing and blinking are out of sync between characters in one room.
- [ ] Desk-only seats stand and blink; chair-only seats sit and blink.
- [ ] With `prefers-reduced-motion` only static frames are drawn.

## Technical notes
- Files: `src/lib/sprites/idle.ts`, `walk.ts`, `placement.ts`, `seat-view.ts`, `src/ui/roomlayout/WalkLayer.tsx`.
- Risks / open questions: Overlay repaint frequency must stay bounded (only on frame change).

## Test plan
- Unit: pose selection per seat mode, frame timing functions, draw order by chair direction, reduced-motion path.
- Manual: check-in map with all four chair directions and the three seat modes.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).

### 2026-12-03 — claude — DONE
- Agent calls: 5 (frontend-developer×1 55k, ux-architect×1 26k, planner×1 180k, implementer×1 110k, reviewer×1 71k; default models; total ≈ 442k)
- Done: pose model with type/blink, seeded typing bursts and blink, 4-frame walk, rest poses per seat mode, seated draw order with desk mask, repaint only on frame change; review PASS on attempt 1.
- In progress / next: browser checks after merge; live desk-only/chair-only needs SIM-109; type/blink become visible with GAME-006/007 art.
- Gotchas: no new sprite keys, atlas unchanged; present characters are still (no bob) until the art lands.
