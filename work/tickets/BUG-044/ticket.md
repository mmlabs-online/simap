# BUG-044: A lobby member can spawn in a closed pocket and then cannot walk anywhere

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S2 |
| Priority | P1 |
| Size | S |
| Areas | ui |
| Gate | plan-approval |
| Found in | production (user report via Ming, 2026-12-18) |
| Introduced in | SIM-228 / SIM-229.3 (PRE-16 lobby spawn, `spawnTile`) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/578 |

## Report
Ming, 2026-12-18: "user checkin được nhưng click di chuyển vào trong sảnh thì hiện đỏ". The user checks in to the lobby fine. After that, every click to move on the lobby floor shows the red refusal cue (the red X square in the screenshot) and the character does not walk.

## Environment
- Production lobby with a door on the right wall. Furniture stands next to the door: benches (blue mats) to its left and a cactus and a tall plant below it. Christmas decor is in the middle of the room.

## Steps to reproduce
1. Make a lobby whose door has a free neighbour tile that furniture closes off from the rest of the floor.
2. Check in as a member whose `fnv1a(memberId)` picks that tile from `grid.entries`.
3. Click any free floor tile.

## Expected
The member appears on a door tile that is connected to the lobby floor and can walk to any free tile.

## Actual
The member appears in the closed pocket. Every `goto` is refused as `unreachable` and the red cue shows (`RoomMap.tsx` `onStageClick`, `move.ts` `refuse("unreachable")`). The spawn depends only on the member id, so the same member lands in the same pocket on every check-in.

## Root cause (hypothesis, to confirm in PLAN)
- `walkGrid` (`src/lib/sprites/walk-path.ts:99-107`) counts every unblocked neighbour of every door tile as an entry. That includes tiles that furniture closes off from the rest of the floor.
- `spawnTile` (`src/lib/presence/spawn.ts`) then picks one of those entries by `fnv1a(memberId)` without checking that it connects to the floor.
- The server uses the same `spawnTile` only to decide whether the lobby has space (`src/server/presence/spawn.ts`), so it never refuses this case.

## Fix direction
- In `spawnTile`, keep only spawn candidates that lie in the largest connected region of free tiles: the door entries in that region first, else any tile of that region. Return null only when there is no free tile.
- Client and server share this function, so both get the fix.
- Keep the result deterministic per member.

## Acceptance criteria
- [x] A lobby whose door has an entry tile closed off by furniture never spawns a member there. The member spawns on an entry connected to the main floor and can walk to any free tile of that region.
- [x] Lobbies where every entry is connected keep today's spawn tiles, where possible (tests pin this).
- [x] A lobby with no door spawns in the largest free region.
- [x] Seat rooms are unchanged.

## Test plan
- Unit (Vitest) for `spawnTile`: a pocketed entry is skipped; connected entries behave as before; no-door case; no free tile gives null.
- Manual: a dev demo lobby with a pocketed door entry (or a fixture in `/dev/roommap-lobby`), with a GIF of the member walking after check-in.

## Notes / answers from Ming
- 2026-12-18 — Ming reported it with a production screenshot (red X cue in the lobby).
- Plan approved (2026-12-23, Ming: "Duyệt plan BUG-044")

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 1, tokens about 131k total as reported (planner×1 sonnet).
- Done: plan.md READY, root cause confirmed, no blocking questions.
- In progress / next: Ming approves the plan (M-B44), then IMPLEMENT with the regression test R1 first.
- Gotchas: works on branch `claude/epic-newton-sebipk`. Batch 2026-12-23-2 (SIM-264 to SIM-267) runs in another session; no file overlap expected.

### 2026-12-23 — claude — DONE
- Agent calls: 3, tokens about 201k reported for planner×1 sonnet (131k) and implementer×1 (70k); reviewer×1 not reported.
- Done: spawn limited to the largest connected region; review attempt 1 PASS, 0 reworks.
- In progress / next: Ming merges the PR, then tries the production lobby from the report.
- Gotchas: a layout edit can still wall in a member already standing in the lobby (follow-up).
