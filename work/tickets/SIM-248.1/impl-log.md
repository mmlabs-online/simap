# Implementation log — SIM-248.1

## Attempt 1

### Files touched
- `src/lib/sprites/move.ts`: new private `lobbyPet` helper; `planned()` applies it when `seat === null`. Required because AC1, AC2 (plan D-1, D-2, D-4).
- `src/lib/sprites/move.test.ts`: tests L1-L7 in `describe("SIM-248.1 lobby pet")` inside `lobby home (PRE-16)`; imports extended. Required because AC1-AC4.
- `src/app/dev/roommap-lobby/LobbyDemo.tsx`: `{"Check out the newest"}` button (D-5); doc comment; fixture change (see below). Required for the demo GIFs.
- `work/tickets/SIM-248.1/screenshots/walk-in-pet.gif`, `walk-out-pet.gif`: PR GIFs (Playwright, `/dev/roommap-lobby`, deviceScaleFactor 2, cropped to the canvas).
- `work/tickets/SIM-248.1/impl-log.md`: this file.

### Tests added
L1-L7 as in the plan. No regression test needed to fail first (not a bug ticket).

### Demo fixture change (logged per plan Approach 4)
With the original order, the first newcomer (spawn (1,2)) had its cat at (1,1), under its name label, and the second at (0,1) with the cat under the label too. `LobbyDemo` now orders the ids as `[a0, a2, a4, a1, a3]`. The three members already inside have set positions, so only the newcomers' spawn tiles change: the first newcomer spawns at (0,4) and its cat rests beside it at (1,4), clearly visible. `PETS` is unchanged. Product code is not touched for this.

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: 2572 files, no violations.
- `pnpm build`: exit 0.
- `pnpm test` (full): 10858 passed, 7 skipped (10865); exit 0.
- `git diff origin/main -- src/lib/sprites/walk.ts src/lib/sprites/pet-follow.ts`: empty; no snapshot files changed.

### Out-of-plan files
None.

### Follow-ups
- Same as the plan: `startWalks`/`planWalk` do not stamp lobby pets (no caller routes lobby intents there).
- Open UX question: a pet that rests behind a south-facing owner at some spawn tiles sits under the name label (seen in the original demo order).

### Scope self-check
Only the files in the plan changed, plus impl-log. The demo fixture reorder is inside `LobbyDemo.tsx`, which is in the plan.
