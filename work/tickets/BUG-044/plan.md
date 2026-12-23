Status: READY

# Plan — BUG-044: A lobby member can spawn in a closed pocket and then cannot walk anywhere

## Scope summary
Ticket, *Fix direction*: "In `spawnTile`, keep only spawn candidates that lie in the largest connected region of free tiles: the door entries in that region first, else any tile of that region. Return null only when there is no free tile." and "Keep the result deterministic per member."

Spec PRE-16 *On the map* (`docs/spec-v1.md:2606`): "Walk-in: the character appears at the lobby's nearest `door` tile (PRE-07), else at any free walkable tile (LAY-01), and stands there; then it moves freely as PRE-09". OQ-289 (`docs/spec-v1.md:5330`): 409 `lobby_no_space` only for "a lobby with no door and no free walkable tile". No conflict with the ticket.

### Root cause (confirmed)
- `src/lib/sprites/walk-path.ts:99-107`: `entries` is every non-blocked 4-neighbour of every door tile, with no connectivity check.
- `src/lib/presence/spawn.ts:12-21`: picks `fnv1a(memberId) % pool.length` from the free entries, again with no connectivity check. The pick depends only on the member id and the grid, so the same member lands in the same pocket each time.
- `src/lib/sprites/walk-path.ts:198-201`: `pathTo` searches only free tiles from the current tile, so every click outside the pocket returns `unreachable` (`src/lib/sprites/move.ts:250-254`).
- `src/server/presence/spawn.ts:23-26`: the server calls the same function, and `presence.ts:241, 430, 538` only test it for `null`.

The hypothesis is correct. One refinement: the fallback pool (no free entry, `spawn.ts:14-19`) has the same defect, because it takes any free tile, including one in a pocket.

### Step rule that defines "connected"
`goto`, `step`, `sit` and "back" all go through `pathTo` → `findPath` (`move.ts:250`, `walk-path.ts:115-149`). The rule is 4-neighbour only (`STEPS`, `walk-path.ts:34-39`: N, W, E, S). There are no diagonals, so corner cutting does not exist. Regions are therefore 4-connected components of `grid.free`.

- Door tiles are always blocked (`walk-path.ts:74-75`, `fill` when `isDoor`), so `free = 0`. **A door tile cannot join two regions.**
- Seat spots and sit spots are also not free. `pathTo` allows a sit spot or the own seat only as the last step, so they do not join regions for a single click. They are not counted in regions.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "A lobby whose door has an entry tile closed off by furniture never spawns a member there. The member spawns on an entry connected to the main floor and can walk to any free tile of that region." | `spawn.test.ts` › R1 (regression, fails before the fix), which uses the real `walkGrid` and `pathTo`. |
| 2 | "Lobbies where every entry is connected keep today's spawn tiles, where possible (tests pin this)." | `spawn.test.ts` › R2 pins `entries[fnv1a(id) % entries.length]` on a connected layout. Existing cases in `spawn.test.ts`, `home.test.ts`, `move.test.ts`, `remote.test.ts`, `ownMove.test.ts` and `remoteMove.test.ts` pass unchanged. |
| 3 | "A lobby with no door spawns in the largest free region." | `spawn.test.ts` › R3. |
| 4 | "Seat rooms are unchanged." | The diff does not touch `walk-path.ts`, `walk.ts`, `move.ts`, `remote.ts` or anything under `src/server/**`. Every `spawnTile` call is behind a seatless condition (table under *Approach*). `pnpm test` passes with the walk goldens unchanged. |

## Ming verification after merge
In the production lobby from the report: reload the page, check in as the member who reported it, and click a free floor tile. The character walks, with no red X.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/spawn.ts` (lines 4-22) | Add a private 4-connected region search over `grid.free`; restrict both pools to the chosen region; update the doc comment. Signature unchanged. | The fix. Shared by client and server. | No |
| `src/lib/presence/spawn.test.ts` | Add R1-R6. Keep the existing cases unchanged. | Regression and pins. | No |
| `src/app/dev/roommap-lobby/lobby-fixture.ts` | Add `POCKET_LOBBY_LAYOUT` (`LOBBY_LAYOUT` plus two `plant.large` at (1,0) and (1,1)) and `pocketMemberId()`. `LOBBY_LAYOUT` and `lobbyIds()` stay as they are. | PR evidence. | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | Add a "Pocketed door" toggle that shows the pocket layout with one own member who can move. The default view is unchanged. | The demo passes no `move` prop today (`LobbyDemo.tsx:79-104`), so nobody can walk in it. | No |
| `work/tickets/BUG-044/screenshots/*` | GIF of the member walking after check-in. | CLAUDE.md: "UI PRs ... the PR body shows screenshots of the changed screen (a GIF for motion)". | No |

**Risk tier:** the planner has no shell, so `python3 -I .github/scripts/risk_tier.py --files ...` was **not run**. A manual match against `.github/risk-tiers.yml` finds no High path: `spawn.ts` and the two demo files fall under the default (`medium`), and `spawn.test.ts` and `work/**` are `low`. Expected tier: Medium. The implementer or orchestrator should run the script on the final file list.

**Review triggers:** none of the security paths change.

## Data model / migration
None.

## API contract
None. No endpoint, request, response or code changes. `lobbySpawn` is `null` in exactly the same cases as before (no free tile), so 409 `lobby_no_space` is unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/presence/spawn.test.ts` › R1 **(write first; must fail before the fix)** "a door entry closed off by furniture is never a spawn" | `walkGrid` of a 6 x 4 room, fixtures `door` at (0,1) (1 x 2) and `plant.large` at (1,0), no seats. Entries are (0,0), (1,1), (1,2), (0,3), and (0,0) is a one-tile pocket. For ids `m0`…`m199`: the spawn is never (0,0), is one of the other three entries, and `pathTo(grid, [spawn], t).path` is non-null for every free tile `t` except (0,0). |
| `spawn.test.ts` › R2 "all entries connected: today's tiles" | Same room without the plant: `spawnTile(g, id)` equals `g.entries[fnv1a(id) % g.entries.length]` for ids that include Vietnamese diacritics. |
| `spawn.test.ts` › R3 "no door: the largest region" | `grid(5, 1, [1,0,1,1,1])`: the result is always x = 2..4. |
| `spawn.test.ts` › R4 "every entry outside the largest region: a tile of the largest region" | `grid(5, 1, [1,0,1,1,1], [{x:0,y:0}])`: the result is in x = 2..4. |
| `spawn.test.ts` › R5 "equal regions: the one with a door entry, else the first in row-major order" | `grid(3, 1, [1,0,1], [{x:2,y:0}])` gives (2,0). Without entries it gives (0,0). With one entry in each region it gives (0,0). |
| `spawn.test.ts` › R6 "diagonal contact does not connect" | A 3 x 2 grid where a two-tile region touches a one-tile region only at a corner: every id lands in the two-tile region. |
| Existing: "no door and no free tile: null" | Null only with no free tile. |

Not needed: a new server or DB test. `lobby-read.db.test.ts:363` already checks that the client and server pick the same tile.

## Approach
1. Write R1 and see it fail. Then write R2 and see it pass on the current code (it pins today's behaviour).
2. In `spawn.ts`:
   - Label the 4-connected components of `free === 1` by scanning in row-major order, using an index queue (no `shift`).
   - Choose the region with the most tiles. On a tie, prefer a region that contains a door entry. If still tied, take the one found first (lowest row-major tile).
   - `pool` = `grid.entries` that lie in that region (they are already row-major). If there are none, use all tiles of the region in row-major order.
   - Return `null` only when there is no region; otherwise `pool[fnv1a(memberId) % pool.length]`.
3. Add the demo fixture and toggle, then record the GIF:
   - Pocket layout: the pocket is {(0,0), (0,1)}, and entry (0,1) is the first of four entries, so `pocketMemberId()` is the first `lobby-demo-N` with `fnv1a(id) % 4 === 0`. The old code puts this member in the pocket.
   - `<RoomMap key=...>` so that switching layouts remounts the map.
   - `move={{ ownSeatId: null, ownMemberId: id, onAwayChange: () => {}, handle }}` with `handle = useRef(null)`, no `positions` for that member, and the same member as the only `lobby` entry.
   - Run `next dev`, open `/dev/roommap-lobby`, toggle, click a far floor tile, and capture with Playwright.
4. Run the Checks from `loop.config.md`.

Rules: R1 layers (pure code stays in `src/lib`; the demo page imports only ui and lib), R4 (diff stays in the files above), R5 (new logic has tests). R2, R3, R6 and R7 are not affected.

### Callers of `spawnTile` (all seatless only)
| Caller | Guard | Effect |
|---|---|---|
| `src/lib/presence/home.ts:23` `lobbyHome` → `ownMove.ts:230` | `ownSeatId === null && lobbyWho` | Fixed (own character). |
| `src/lib/sprites/remote.ts:134` `homeOf` | `entry.seatId === null` | Fixed (other lobby members). |
| `src/lib/sprites/walk.ts:270` `planWalk` | `intent.seat === null` | Fixed (walk-in and walk-out). |
| `src/lib/sprites/move.ts:389` `revalidate` | `m.seatId === null` | Fixed (layout change for a member at home). |
| `src/lib/sprites/move.ts:435` `presenceMove` | `seat === null` | Fixed. |
| `src/server/presence/spawn.ts:23` `lobbySpawn` | lobby rooms only | Same null/non-null result as before. |
| `src/server/lottery/near.ts:61` | `a.seat_id === null` | Kiosk reach uses the new tile, matching where the client draws the member. |
| `src/app/dev/roommap-lobby/lobby-fixture.ts:32` | dev lobby | `LOBBY_LAYOUT` is connected, so no change. |

Indirect effects:
- Pets rest relative to the owner, so they follow the new spawn.
- When the pool falls back to non-entry tiles, `planWalk` (`walk.ts:272-284`) usually finds no door path and shows the existing fade.
- Sit and leave-seat logic (`walkTarget`, `pathTo`, `sit-fallback.ts`) and `positions.ts` call neither `spawnTile` nor `entries`, and do not change.

### Users of `grid.entries` (none change, because `walkGrid` does not change)
- `walk-path.ts:155-156` `pathFromDoor` (seat walk-in).
- `walk.ts:272` (lobby door walk).
- `move.ts:471` (walk-out).
- `layout-editor/reachability.ts:32` `lobbyNoDoor` (editor warning); `reachability.ts:21` uses it through `pathFromDoor`.
- `presence/home.ts:21` (type only).

`layout-ai/walls.ts` has an unrelated local variable called `entries`.

The filter goes in `spawnTile` and not in `walkGrid`: filtering `entries` there would change seat-room walk-ins and the editor warnings.

### Client/server agreement, mixed versions, cost
- Both sides build the grid with `walkGrid` from the same layout, catalog specs and seat shapes, and call the same pure function, so they agree.
- During a deploy, an old tab can draw an affected lobby member on the old tile while the new server uses the new one. The only server-visible effect is the kiosk reach check for a member with no stored position (a possible 422 `too_far` until the tab reloads). The position write does not check the path from the spawn (`positions.ts:179-187`). Lobbies where every entry is connected and the floor is one region give identical results in both versions.
- Cost: O(w x h) per call, with the room capped at 64 x 64 = 4096 tiles (`LAYOUT_LIMITS.grid`, `src/lib/validate/layout.ts:28`). It runs at most once per lobby member per sync or layout change. No cache.

## Specialist input used
None (fast lane: Size S, no `consult-*.md`).

## Assumptions
- **Members who are already standing somewhere can still be enclosed. This is out of scope**, because the ticket is about spawn.
  - A layout edit can wall in a standing or sitting member: `revalidate` (`move.ts:394-396`) and the server only check that the tile is still allowed, not that it is connected. A stored position survives reload and reconnect. "Back to my seat" does not exist in a lobby, so the way out is check out and check in, or another layout edit.
  - A member at home (no position) is covered, because their spawn is recomputed.
  - Positions are held in server memory only, so the deploy's server restart drops any position stored inside a pocket before the fix.
  - Follow-up: relocate a member whose tile is no longer connected to the main region.
- The ticket's rule is followed literally: if a door-less area is larger than the area beside the door, members spawn in the larger area. This also applies when every entry is connected to the others but sits in a smaller region, which is the "where possible" limit of AC2.
- In a lobby that does have a pocketed entry, members who were on a good entry may get a different good entry, because the modulus changes. AC2 covers only fully connected lobbies.
- A sit spot bordering two regions lets a member cross by sitting and then standing. It does not count as a connection, because one floor click across it is still refused.
- The layout editor gets no new warning for a pocketed door entry (follow-up).
- **Gate:** the ticket says Gate `none`, but `loop.config.md` has policy `high-paths+P1` and this ticket is P1. The orchestrator should apply the plan-approval gate.
- **Overlap with SIM-264 to SIM-267:** no file in this plan is expected to collide.
  - SIM-266 names `src/ui/roomlayout/RoomMap.tsx` and `src/lib/sprites/pet.ts`, which this plan does not edit.
  - SIM-264's ticket says it reuses `src/server/lottery/near.ts` for distance. This plan does not edit that file. A reach helper built on it picks up the fix through `spawnTile`; if SIM-264 writes its own, it should call `spawnTile` too.
  - `work/backlog.md` is shared as usual.

## Blocking questions
None.

## Split proposal
None (about 100 changed lines including tests and demo).
