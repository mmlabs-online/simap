## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed: commit ac365fa6 (`git show ac365fa6`), branch `claude/quirky-allen-7ggpiy`. Code files changed:
`src/lib/sprites/sit-spots.ts` (new), `src/lib/sprites/sit-spots.test.ts` (new), `src/lib/sprites/walk-path.ts`,
`src/lib/sprites/walk-path.test.ts`, plus `work/tickets/GAME-025/impl-log.md`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1705 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1599 files, no violations"
- `pnpm test` — exit 0, "Test Files 631 passed | 1 skipped (632)", "Tests 6500 passed | 7 skipped (6507)" (matches impl-log)
- `pnpm build` — exit 0

### Acceptance criteria
- [x] Destination check returns allowed / not allowed for free tile, blocked tile, out of bounds, own seat spot, another member's seat spot, free sit spot — evidence: `walkTarget` at walk-path.ts:168-182 (order: out_of_bounds → own_seat → seat → sit/taken → free → blocked, as planned); test walk-path.test.ts:261 "walkTarget: kinds of destination" covers all six kinds plus `taken` (passes).
- [x] A path to a sit spot ends on the spot with the spot's facing; no path crosses a blocking tile — evidence: `pathTo` walk-path.ts:188-202 builds walls = `!free` (blocked, sit tiles and every seat spot), so only the goal (findPath walk-path.ts:139 `next !== target`) may be non-free; tests walk-path.test.ts:276 "pathTo ends on a sit spot with its facing; own seat gives its spot dir" and :285 "pathTo never crosses a blocked tile, a sit tile or another seat spot" (incl. walled-in → `unreachable`) pass; :311 start on a seat / sit tile still routes.
- [x] A sofa of width N exposes N sit spots on its seating row; its back row stays blocked — evidence: `sitSpotsOf` sit-spots.ts:21-41 (one spot per tile of the facing edge); tests sit-spots.test.ts:5 (2x1 → 2 spots, dir s), :11 (w=4 → 4), :14 (3x2 → only y=2 row). Back row stays blocked because `sofa` has `blocks: true` (keys.json:3238) and walk-path.ts:75 fills the full footprint; spots keyed by tile `"x,y"` (walk-path.ts:78), not fixture id.
- [x] Existing PRE-07 walk-in/out paths unchanged — evidence: `findPath` and `pathFromDoor` (walk-path.ts:115-158) untouched in the diff; existing walk-path.test.ts cases unmodified (diff only extends the import list and appends a new `describe`); all pass. `blocked` only gains sit tiles, which for `sofa` are already blocked (keys.json:3238), so `blocked`/`entries` are unchanged for today's layouts.

### Contract check (GAME-026/027/028 depend on it)
Names and shapes match plan.md step 3 and the dependent plans:
- `SitRule = { dir: Direction | "rotation" }`, `SitSpot = { x; y; dir }`, `SIT_RULES` keyed by library key with `sofa: { dir: "s" }`, `sitSpotsOf(libraryKey, x, y, fw, fh, rotation)` — sit-spots.ts:6-21 (GAME-026 plan.md:65,140 adds `"chair.public": { dir: "rotation" }`; the rotation branch is tested at sit-spots.test.ts:22).
- `WalkGrid.free: Uint8Array`, `WalkGrid.sitSpots: Record<"x,y", SitSpot>` — walk-path.ts:23-26.
- `WalkWho = { ownSeatId?: string | null; takenSitSpots?: ReadonlySet<string> }` — walk-path.ts:161 (GAME-027 plan.md:145, GAME-028 plan.md:148).
- `WalkTarget` ok kinds `"free" | "sit" | "own_seat"` with `dir?`/`pose?`, refusal reasons `"out_of_bounds" | "blocked" | "seat" | "taken"` — walk-path.ts:163-165 (GAME-027 `clickAction` mapping plan.md:119).
- `pathTo(grid, starts, dest, who?)` → `{ path; target }` | `{ path: null; reason | "unreachable" }` — walk-path.ts:188-202 (GAME-028 plan.md:148,163).

### Scope
Every changed code file is in plan.md's file list; `keys.json` / `registry.ts` / `item-spec.ts` not touched, as planned. No High path changed. No out-of-plan files.

### Batch answers
Questions 1–3 (work/batches/2026-12-07-2.md:21-23, defaults): sofa faces south with bottom row as seating row (sit-spots.ts:15, :34-36); taller sofa gives spots on the bottom row only (sit-spots.test.ts:14); sit tiles block pass-through and are reachable only as the last step (walk-path.ts:79, :198-200). All implemented as answered.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: new lib file imports only `./layout`, `./frame-key`, `./types` (sit-spots.ts:1-3); `check:layers` clean. R4: inside plan. R5: checks green, new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- sit-spots.test.ts:22-29 mutates the exported `SIT_RULES` object to test the `"rotation"` branch (restored in `finally`). It works, but once GAME-026 adds `chair.public` that test can use the real entry instead of the cast-and-mutate.
- walk-path.ts:173 scans `Object.values(grid.spots)` on every `walkTarget` call; fine at room sizes, but a tile-keyed index on the grid would make it O(1) if GAME-027 calls it on pointer move.
- walk-path.ts:76-80 `sitSpotsOf` runs even if a fixture's spec does not block (e.g. a future catalog row with `blocks: false` but `libraryKey: "sofa"`); then sit tiles block but the back row would not. Not reachable today; consider it when GAME-026 touches catalog blocking.

### Follow-ups (out of scope)
- None.
