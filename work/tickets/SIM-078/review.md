## Attempt 1 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format" (1104 files).
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1047 files, no violations".
- `pnpm test`: exit 0, "Test Files 406 passed | 1 skipped (407); Tests 4081 passed | 7 skipped (4088)". Same numbers as impl-log.
- `pnpm build`: exit 0, "Compiled successfully".
- `pnpm test:db`: not run (CI-only; no schema, query or API change).

### Browser check (reviewer, Playwright Chromium)
This used a fresh vite harness that renders the real `RoomMap` (`src/ui/roomlayout/RoomMap.tsx`) from this branch. A second build of the same harness used `origin/main`'s `src` (`git archive`) for the before/after comparison. Room: 40 x 30 tiles, 5 seats (one far seat Z9 at 36,26), a door, plants, a carpet zone, Vietnamese names. Presence mode is on for the walk and tag checks. Scripts and output are in the scratchpad (`rev78/run.cjs`, `rev78/run2.cjs`, `rev78/out*.json`, `rev78/shots/`). No page errors.
- **Whole zooms identical to before**: the canvas size and an FNV hash of every RGBA byte match `origin/main` at x1 (1280x960), x2 (2560x1920) and x3 (3840x2880). The seat button boxes are also identical. A request for 4 now clamps to x3.6 (4608x3456) instead of x3, because the budget now stops at the last fitting tenth (intended).
- **Sharp, no seams**: tested at x1.1, x1.3, x1.7, x2.7 and x3.3. Canvas CSS size equals the backing size equals the layout rect (for example 1664x1248 at x1.3). No pixel has alpha < 255. Every colour also appears at x1, except 1 / 3 / 9 pixels of rgb(54,57,62) at x1.1 / x1.3 / x3.3. That colour exists in the atlas (8 px), so it is a covered sprite pixel showing through at an overlap (the D88 uneven-pixel effect), not a blended or blurred colour. The 14 implementer screenshots in `shots78/` were all viewed: no visible blur or seams.
- **Seats at x1.3**: every seat box equals `round(x1 box * 1.3)` on all four edges. Clicking the centre of A1, A2, B1 and B2 selects that seat.
- **Name tags at x1.3**: the 4 tags (Nguyễn Thị Ánh, Trần Bảo, Lê Văn Cường, Far Seat) are centred over their seat within 0.5 px and sit 2 px above it. Diacritics render correctly.
- **Walk-in at x1.3**: the walk canvas is 1664x1248 and its CSS size and position equal the room canvas. The walker's columns at the end of the walk (room px 422.3–441.5) equal the columns of the seated avatar painted afterwards. The seated result in room px is the same at x1, x1.3, x2 and x2.7, and matches main at x1 and x2.
- **Ctrl + wheel anchor over the far seat Z9** (region scrolled to the bottom-right): stepping 1.0→1.6→1.0 and 2.6→3.2→2.6, one notch = one 0.1 step. The seat centre moves at most 2.5 px, and `elementFromPoint` under the cursor is Z9 at every step. A plain wheel does not zoom (stays x1.0).
- **"Zoom limited" at a non-integer cap**: an 80x80 room stops at x1.6 (4096x4096) and a 70x70 room at x1.8 (4032x4032). `+` is disabled at the cap, the note shows, and requesting 4 clamps to the cap. The 40x30 room also shows the note (x4 would be 5120x3840, over the area budget). This is the same as on main.
- **Drag-pan (SIM-077) at x2.2**: dragging by (150, 100) scrolls by exactly (150, 100) and does not select a seat.
- I did not redo the editor x2.7 place / move / marquee check. The implementer's harness run (impl-log) and `canvas-point.test.ts › canvasCell at a fractional zoom` cover it, and the edit screenshots look right.

### Acceptance criteria
- [x] +/- and Ctrl + wheel step 0.1 on all three maps, the label shows one decimal, the ends are disabled. Evidence: `zoom.test.ts › stepZoom / wheelZoomStep / formatZoom`, `useWheelZoom.test.ts › fractional`, `RoomMap.test.tsx › ZoomStepper`; impl-log harness on the three maps; reviewer wheel steps (x1.0→x1.6, x2.6→x3.2) and `+` disabled at the caps.
- [x] Never over the canvas budget; a large room stops earlier. Evidence: `zoom.test.ts › allowedZooms` (2400² → 1.7, prefix, fits rounded) and `isZoomLimited`; reviewer 80x80 → x1.6 and 70x70 → x1.8 with the note.
- [x] Sharp at fractional zoom; seats, overlays, tags and walks line up; a seat click opens the right seat. Evidence: `paint.test.ts` fractional cases, `SeatOverlay.test.tsx` at 1.3; reviewer pixel checks, seat boxes, clicks, tags and walk alignment above.
- [x] Editor place / move / marquee / snapping at fractional zoom. Evidence: `canvas-point.test.ts › canvasCell at a fractional zoom` (1.1/1.3/2.7/3.3, bounds 0 and -40), `tiles.test.ts › fractional zoom`, `LayoutEditorViews.test.tsx` GestureOverlay at 2.7; impl-log harness at x2.7 (ghost contains the pointer across 8 tiles, place / drag / marquee).
- [x] The cursor point stays under the cursor after a wheel zoom (within one tile). Evidence: `zoom.test.ts › anchorScroll fractional`; reviewer far-seat check (≤ 2.5 px, the seat stays under the cursor).

Ming verification after merge (not reviewer-verified, carry to the PR):
- A real trackpad pinch on macOS (Safari and Chrome): one 0.1 step per 150 ms; is it too slow?
- The feel of uneven pixel widths at non-integer zoom on his display (D88).

### Scope (R4): implementer deviations
- **`clampZoom` floors to the tenth (with a 1e-6 tolerance) instead of `roundZoom`**: accepted. The plan contradicted itself here: its approach said "round", but its own test (`1.25 → 1.2`) and the doc contract ("largest allowed level at or below") require a floor. The change stays inside a planned file and is logged.
- **No `setTransform` in `paintRoom`**: accepted. `paintRoom` always assigns `canvas.width`/`height` (paint.ts:72-73), and that resets the context transform, so the call would do nothing. Leaving it out keeps the "smoothing off is the first call" test valid.
- **`src/ui/roomlayout/index.ts` (`ZoomControl` → `ZoomStepper` export)**: accepted. This change was required: the plan deletes `ZoomControl`, so the barrel re-export would not compile. It is a one-line change. It should have been listed under Out-of-plan files (nit).
- **`src/ui/auth/SignInScene.test.ts` and `src/ui/auth/SmallWorld.test.tsx`**: accepted, and justified in impl-log. They only remove `toContainEqual(["scale", 1, 1])`, an assertion on a `paintRoom` call that this plan deliberately removes. The size and smoothing-first assertions stay. Sign-in output at zoom 1 is unchanged: the reviewer's x1 canvas hash is identical to main, and it is the same painter. These are not High paths, and the security review found nothing. Small inaccuracy: SmallWorld lost two lines, not "one" (nit).
- There are no other unplanned files. No High path was touched.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the new code is lib (`zoom.ts`, `canvas-point.ts`) and ui → lib, and `check:layers` is clean. R5: the new math, painter, hit-testing and controls have tests. D36: the copy lives in `src/ui/copy/roomlayout.ts`. R2/R3/R6/R7 are not touched. The spec LAY "Visual style" and LAY-05 are amended, with a D88 change-log row.

### Blockers from review agents
None (security-review.md attempt 1: no findings).

### Nits (do not block)
- impl-log "Out-of-plan files" should list `src/ui/roomlayout/index.ts`, and should say that `SmallWorld.test.tsx` lost two assertion lines.
- `WalkLayer.tsx:104-105` calls `canvasSize(bounds, zoom)` twice. One `const` would do.
- The `docs/spec-v1.md` LAY-05 bullet line is now much longer than the surrounding wrap width.

### Follow-ups (out of scope)
- At non-integer zoom, where sprites overlap, a covered sprite pixel can show through: 1–9 px per map in the test room, all atlas colours. This is accepted by D88. If Ming finds it visible, a fix would be to snap each frame's texel grid to a shared global grid.
- The items already in impl-log: wheel-gate tuning, press-and-hold, a dpr-aware backing store.
