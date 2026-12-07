## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/export.ts | New pure helpers: exportFileName, exportZoom, seatLabels |
| src/lib/sprites/export.test.ts | Unit tests of those |
| src/ui/roomlayout/paint.ts | paintExport (paintRoom + seat label plates) |
| src/ui/roomlayout/paint.test.ts | paintExport tests |
| src/ui/roomlayout/exportPng.ts | downloadRoomPng (offscreen canvas, toBlob, anchor download) |
| src/ui/roomlayout/RoomMap.tsx | exportName prop, Export PNG button, failure alert |
| src/ui/roomlayout/RoomMapSection.tsx | pass exportName through |
| src/ui/checkin/CheckinPage.tsx | only check-in opts in |
| src/ui/copy/roomlayout.ts | copy strings |
| src/ui/roomlayout/RoomMap.test.tsx, RoomMapSection.test.tsx | button / gating tests |

### Tests added / changed
- export.test.ts: exportFileName, exportZoom, seatLabels
- paint.test.ts: paintExport (labels after ops; false over budget)
- RoomMap.test.tsx: export button present/labelled with exportName, absent without it or while loading
- RoomMapSection.test.tsx: export gating (loading/error/empty/atlas not ready)
- Not covered: click -> download helper and failure alert (the suite uses static markup only, no DOM); verify manually.

### Checks (actual output summary)
- typecheck: pass (next typegen + tsc)
- format:check: All matched files use the correct format.
- check:layers: pass
- test: Test Files 641 passed | 1 skipped (642); Tests 6651 passed | 7 skipped
- build: pass

### Out-of-plan files
None (screen-tokens.test.ts needed no change).

### Follow-ups (noticed, not done)
- Button hidden while the map is pending its fit (`onFit`), by design.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +330 / -0 lines

## Attempt 2 — 2026-12-07

Fixes review Attempt 1 Issue 1 (blocker) and the dead-comment nit.

### Files touched
| File | Required because |
|---|---|
| src/ui/roomlayout/exportPng.test.ts | New: tests for downloadRoomPng (Issue 1), `./paint` mocked, document/URL stubbed |
| src/lib/sprites/export.ts | Dropped dead eslint-disable comment (nit) |

### Tests added
- exportPng.test.ts: success (ok, `A-101.png`, one click, `image/png`, revoke after timer); toBlob null -> failed, no click; toBlob throws -> failed; bounds too large -> failed, no canvas created.
- No RoomMap click test: button wiring (`RoomMap.tsx:469-472`) is checked by code reading.

### Checks
- format:check: All matched files use the correct format.
- typecheck: pass; check:layers: 1624 files, no violations
- test: Test Files 642 passed | 1 skipped (643); Tests 6655 passed | 7 skipped (6662)

### Out-of-plan files
exportPng.test.ts is a new test file for a planned file (exportPng.ts), as the review required.

### Scope self-check
- Could the diff be smaller? No.
