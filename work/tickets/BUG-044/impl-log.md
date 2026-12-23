# Implementation log — BUG-044

## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/presence/spawn.ts` | The fix: both spawn pools are limited to the largest 4-connected region of free tiles (tie: a region with a door entry, else first in row-major order). Signature unchanged; `null` only with no free tile. |
| `src/lib/presence/spawn.test.ts` | R1-R6 added; existing cases unchanged. |
| `src/app/dev/roommap-lobby/lobby-fixture.ts` | `POCKET_LOBBY_LAYOUT` and `pocketMemberId()` for the PR evidence. |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | "Pocketed door" toggle with one own member movable by click; the check-in/out buttons are disabled while it is on. Default view unchanged. |
| `work/tickets/BUG-044/screenshots/*` | PR evidence. |

### Tests added / changed
All in `src/lib/presence/spawn.test.ts`:
- R1 "a door entry closed off by furniture is never a spawn"
- R2 "all entries connected: today's tiles"
- R3 "no door: the largest region"
- R4 "every entry outside the largest region: a tile of the largest region"
- R5 "equal regions: the one with a door entry, else the first in row-major order"
- R6 "diagonal contact does not connect"

### Evidence

**R1 written first, failing on the unfixed `spawn.ts`** (`pnpm vitest run src/lib/presence/spawn.test.ts`):
```
 ❯ src/lib/presence/spawn.test.ts (6 tests | 1 failed)
     × a door entry closed off by furniture is never a spawn
AssertionError: expected [ Array(3) ] to deep equally contain { x: +0, y: +0 }
 ❯ src/lib/presence/spawn.test.ts:73:25   expect(connected).toContainEqual(spawn);
      Tests  1 failed | 5 passed (6)
```
With R2-R6 added, still before the fix: `Tests 5 failed | 6 passed (11)` (R2 and the 5 existing cases pass, so R2 pins
today's behaviour). After the fix: `Tests 11 passed (11)`.

**Dev demo** (`next dev`, `/dev/roommap-lobby`, "Pocketed door", Playwright, click on floor tile (7,2), same member both
times):

| Code | `[data-move-cue]` (red X) | `[data-move-marker]` | Result |
|---|---|---|---|
| fixed | 0 | 1 | Spawns beside the door on the floor side and walks to the tile. |
| old (`git stash push -- src/lib/presence/spawn.ts`, then `git stash pop`) | 1 | 0 | Spawns in the pocket above the door, does not move, red X on the clicked tile. |

The stash was popped and the stash list is empty. Frames were looked at by eye for both runs.

- `screenshots/lobby-pocket-walk.gif` (84 KB): the walk after check-in. The orange ring is the normal destination marker.
- `screenshots/lobby-pocket-walking.png`: one mid-walk still.

The dev server was stopped by the process ids of its own session.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0 (`next typegen && tsc --noEmit`)
- check:layers: exit 0, "2632 files, no violations"
- test: exit 0 in two shards: 519 files passed, 1 skipped (5819 tests passed, 1 skipped); 520 files passed (5444 passed, 6 skipped)
- build: exit 0
- test:db: not run (CI-only; no DB or server code changed)
- risk tier (`risk_tier.py --files`, final file list): `medium`

### Out-of-plan files
None.

### Divergences from the plan
- None in behaviour or file list. The evidence also includes one still PNG next to the GIF.

### Follow-ups (noticed, not done)
- From the plan: a layout edit can still wall in a member who is already standing or sitting; relocate a member whose tile is no longer connected to the main region.
- From the plan: the layout editor has no warning for a door entry tile that is closed off.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +164 / -24 lines in 4 source files (fix, tests, demo)
