
## Attempt 1

### Files touched
- `src/lib/lottery/panel.ts`: added `kioskNearFor` and `kioskFaceDir` (required because: derive near from the last tile, and face only from an integer rest tile).
- `src/lib/lottery/panel.test.ts`: tests for both helpers (required because: regression tests).
- `src/lib/sprites/move.test.ts`: one case, face during a walk is ignored, then applies after settle (required because: pins the contract the fix relies on; no source change).
- `src/ui/checkin/CheckinPage.tsx`: `kioskNear` flag replaced by `ownTile` state; near derived with `kioskNearFor`; `setKioskNear(false)` removed from the reset effect; face effect re-runs on each tile report and sends `face` when `kioskFaceDir` is non-null; unused `kioskRef`, `dirToward` import and one eslint-disable removed.
- `move.ts` and `ownMove.ts` untouched (no walk-end signal needed, see below).

### Regression tests failed before the fix (helpers absent on main)
`pnpm exec vitest run src/lib/lottery/panel.test.ts src/lib/sprites/move.test.ts`:
```
FAIL  src/lib/lottery/panel.test.ts > kioskNearFor (BUG-035 A) > near right after check-in, no later tile report
TypeError: kioskNearFor is not a function
FAIL  ... > kioskNearFor (BUG-035 A) > false when not steering, tile from another room, no kiosk, or far tile
TypeError: kioskNearFor is not a function
FAIL  ... > kioskFaceDir (BUG-035 B) > null for a fractional (mid-walk) tile, direction for the integer rest tile
TypeError: kioskFaceDir is not a function
FAIL  ... > kioskFaceDir (BUG-035 B) > null when not near or without a tile or kiosk
FAIL  ... > kioskFaceDir (BUG-035 B) > direction per side (n/s/e/w) and diagonal tie
Test Files  1 failed | 1 passed (2)
Tests  5 failed | 53 passed (58)
```
The `move.test.ts` case passes on main by design (contract test). After the fix: 58 passed.

### One-off scripted check (CheckinPage wiring has no harness)
Temporary vitest probe (deleted afterwards) calling `walkFrame` for a 3-segment path ending at (3,2), 7 ms steps:
- stand ending: last frames `[483,3,2,true] [490,3,2,true] [497,3,2,true]`: the final reported tile is the exact integer destination, `done: true`.
- sit ending (tailMs 200): 37 integer-tile frames (the tail "trans" frames, still walking) precede the final frame, all with the same tile (3,2).
Plan assumption verified: the final report is an exact integer, so no walk-end signal is added. Finding: for a sit ending the tail frames already report the same integer tile while the walk still runs, so deduping integer reports by tile would drop the post-walk re-send. Therefore `onKioskTile` dedupes only fractional (mid-walk) reports by rounded tile and always stores a new state for an integer tile. Cost: re-renders per frame only during a sit-ending tail (about 200 ms), nothing at rest or mid-walk between tile crossings. Also `RoomMap.tsx:247-250` re-reports the rest tile on settle. The real-browser look (steps A and B) is left to Ming after merge, per the plan.

### Checks
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0 (a first run failed on `roomId: string | null`; fixed by allowing null in `kioskNearFor` and the state type).
- `pnpm check:layers`: "check-layers: 2469 files, no violations"
- `pnpm test`: "Test Files 974 passed | 1 skipped (975); Tests 10065 passed | 7 skipped (10072)"
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- None.

### Scope self-check
Only the plan's four files changed; no new strings, no API or data changes; facing stays local (`face` intent path unchanged).
