# BUG-039: A character's name tag is clipped at the map's left or right edge

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | main after SIM-229.3 (#531), seen in work/tickets/SIM-229.3/screenshots/lobby-idle.png |
| Introduced in | unknown (pre-existing for seated characters walking to a wall; frequent in lobbies since SIM-229.3) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/579 |

## Report
SIM-229.3 review (2026-12-17): in `lobby-idle.png` the tag "Trần Đức Anh" of a lobby character at a left-wall door is cut off at the map edge.

## Environment
- main (local dev / tests); not a production report.

## Steps to reproduce
1. Open `/dev/roommap-lobby` (dev).
2. Look at the character standing at the left-wall door.

## Expected
- The name tag (and status pill) stays fully inside the map area, as seat tags do (`tag-layout`).

## Actual
- The tag is centred on the character and its left part is cut off by the map edge.

## Root cause
**suspected**: `applyFollow` in `src/lib/sprites/follow.ts` clamps only the chat bubble horizontally, never the name tag (SIM-229.3 review.md, Attempt 1 nits).

## Scope
- Fix the cause above; nothing else.

## Acceptance criteria
- [x] A follow tag (name + status pill) of a character next to the left or right edge is fully inside the map.
- [x] Bubbles keep their current clamp.
- [x] Seated tags and the placement golden snapshot are unchanged.

## Technical notes
- Files: `src/lib/sprites/follow.ts`, `src/ui/roomlayout/FollowTags.tsx`

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 3, tokens about 181k reported for planner×1 sonnet (93k) and implementer×1 (87k); reviewer×1 sonnet not reported.
- Done: follow tag and status pill clamped to the map with the tag's real width; review attempt 1 PASS, 0 reworks.
- In progress / next: Ming merges the PR.
- Gotchas: the emote and the pill still use the estimated tag width (160 px cap), so at a wall a longer name covers most of the emote badge (follow-up).
