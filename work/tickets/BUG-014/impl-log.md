## Attempt 1 — 2026-12-06

### Files touched
| File | Required because |
|---|---|
| src/lib/sprites/placement.ts | New `tint` DrawOp; `mine` seat emits one rect over the whole seat box |
| src/lib/sprites/overlay.ts | `mine` no longer returns per-tile sprite overlays |
| src/ui/roomlayout/paint.ts | Paints the `tint` op as one see-through fill; removed dead `.tint` frame branch |
| src/lib/sprites/placement.test.ts, overlay.test.ts, ui/roomlayout/paint.test.ts | Regression test + updated per-tile assertions |

### Tests added / changed
- placement.test.ts › `mine tint is one continuous rect over the whole seat box` (new; written first). Failed before the fix: "expected [] to have a length of 1" (no `tint` op, two `state.mine.tint` frames). Passes after.
- placement.test.ts › avatar mine seat, atlas state sprites, overlays per mode (updated)
- overlay.test.ts › mine returns [] (updated)
- paint.test.ts › `paints the mine tint as one see-through fill` at zoom 1, 2, 3.5 (replaced)

### Checks (actual output summary)
- typecheck / check:layers: pass
- format:check: pass
- test: Test Files 607 passed | 1 skipped; Tests 6094 passed | 7 skipped
- build: pass

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `state.mine.tint` atlas key and placeholder are now unused; remove in a repack ticket.

### Scope self-check
- Could the diff be smaller? No.
