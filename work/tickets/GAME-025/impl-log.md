## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/sit-spots.ts (new) | `SIT_RULES`, `SitRule`, `SitSpot`, `sitSpotsOf` |
| src/lib/sprites/sit-spots.test.ts (new) | AC 3 |
| src/lib/sprites/walk-path.ts | `walkGrid` adds `free`/`sitSpots` and blocks sit tiles; `WalkWho`, `WalkTarget`, `walkTarget`, `pathTo`; `findPath`/`pathFromDoor` unchanged |
| src/lib/sprites/walk-path.test.ts | AC 1, 2, 4 (existing cases untouched) |

### Tests added / changed
- sit-spots.test: sofa 2x1, resized w=4, 3x2 front row only, rotation rule, unknown key
- walk-path.test: free set, walkTarget kinds, pathTo sit facing / own seat, no crossing + unreachable, start on seat

### Checks (actual output summary)
- typecheck: pass; check:layers: 1599 files, no violations
- format:check: all matched files use the correct format
- test: 6500 passed | 7 skipped
- build: pass

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +300 lines incl. tests, 0 removed
