## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/seat-sets/shape.ts` (new) | `SeatShape`, `SeatShapeRef`, `STANDARD_SEAT_SHAPE`, `anchorKey`, `toSeatShape` (AC1, AC5) |
| `src/lib/sprites/frame-key.ts` (new) | `ROTATION_TO_DIR` and `resolveFrameKey` moved out of `placement.ts` (avoids a cycle); re-exported from `placement.ts` |
| `src/lib/sprites/seat-parts.ts` (new) | `chairFor` moved here with an optional chair key; new `seatParts` (desk, chair, spot, box per mode) |
| `src/lib/sprites/placement.ts` | seat loop driven by `seatParts`; `art.shapes`; spot and dir replace the chair key; no device sprites on chair-only |
| `src/lib/sprites/avatar.ts` | `facingView(dir)` |
| `src/lib/validate/layout.ts` | seat `shape?`, per-shape sprite rule, bounds/overlap via `seatParts`, `fixturesOnDesks` skips chair-only, pre-check accepts desk/chair groups |
| `src/lib/sprites/resolve-layout.ts` | `StoredSeat.shape?`, `take()` via `seatParts`, chair-only sprite = chair key, shape-aware fallback slot |
| `src/lib/sprites/default-layout.ts` | seats may carry `shape?` (anchor key, rotation 180 for chair-only); literal removed |
| `src/lib/sprites/walk-path.ts`, `walk.ts` | `walkGrid(..., shapes)`, new `spots`; `pathFromDoor` and `plan()` use spots and `facingView` |
| `src/lib/sprites/item-art.ts` | `placedArtEntries(..., shapes)` per mode |
| `src/lib/sprites/layout.ts`, `map-view.ts` | `LayoutResponse.seatShapes`; `MapView.seatShapes` parsed defensively |
| `src/server/layout/layout.ts` | seat select left-joins the seat's set (or org default); shapes to `resolveLayout`; catalog keys and `used` from shapes; `seatShapes` in the response |
| `src/server/layout/save.ts` | one locked `for share` seat-sets read after the seat lock; per-seat shapes into `checkLayoutRules`; 422 `layout_item_hidden` for a stored-unplaced seat of a hidden set; `desk.single` exemption dropped |

### Tests added / changed
- `seat-sets/shape.test.ts` (toSeatShape modes and refusals; anchorKey; STANDARD mirrors the migration seed)
- `sprites/seat-parts.test.ts` (Standard, desk-only, chair-only x 4 rotations, chairFor default key)
- `validate/layout.test.ts` (desk-only bounds/overlap, chair-only, anchor sprite rule, parseLayoutSave chair group)
- `sprites/resolve-layout.test.ts`, `default-layout.test.ts`, `placement.test.ts` (Standard identity, desk-only, chair-only, custom chair row), `avatar.test.ts`, `walk-path.test.ts`, `walk.test.ts`, `item-art.test.ts`, `map-view.test.ts`
- `server/layout/save.test.ts`: `"seat sets"` step added to the three call-sequence arrays and one regex to `kinds()` (A8); new hidden-set, chair-only and lock-order cases
- `server/layout/layout.db.test.ts`: seatShapes, chair-only/desk-only items, hidden seat set (ran locally with `pnpm test:db`)
- Existing expectations are unchanged apart from the save.test.ts step above.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: `1313 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 509 passed | 1 skipped (510)`, `Tests 5039 passed | 7 skipped (5046)`
- test:db (local Postgres 16, inline `DATABASE_URL`): `Test Files 31 passed (31)`, `Tests 500 passed (500)`
- build: `Compiled successfully`, exit 0
- AC5 grep `rg -n '"desk\.single|"chair\.office' src --glob '!**/*.test.*'`: remaining hits are only in `shape.ts`, `keys.json`, `map-items/library.ts` and the A1 lists (editor files of SIM-108, `signin-scene.ts`, `small-world-scenes.ts`, `dev/roommap/fixture.ts`). None in the files AC5 names.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- UI wiring of `seatShapes` into `RoomMap.tsx`, `CheckinPage.tsx` and the editor stays with SIM-108 and SIM-109 (A2/A3).
- AC5 wording should be amended per A1 (editor, demo scenes and library still hold the literals).
- Plan Q1 and Q2 followed as approved: non-blocking fixture may lie on a chair-only tile; a stored-unplaced seat of a hidden set blocks the save with 422.

### Scope self-check
- Could the diff be smaller? No. The split point (105a/105b) was not needed.
- Diff size: about +420 product lines (incl. 3 new files) plus tests; no migration.
