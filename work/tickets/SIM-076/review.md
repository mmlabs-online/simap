# Review — SIM-076

## Attempt 1 — 2026-11-30
Verdict: PASS

Branch `claude/modest-allen-yru4g8`, diff `origin/main...HEAD`. The `-s ours` merge 733e27d changes no files, so I ignored it.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1043 files, no violations"
- `pnpm test`: exit 0, "Test Files 404 passed | 1 skipped (405); Tests 4050 passed | 7 skipped (4057)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: not run. It is CI-only, and the ticket changes no server, SQL or migration code.

#### Browser check (run by the reviewer)
I built the real components with Vite and ran them in Playwright Chromium (1440 x 900) against a mocked API. The room was
30 x 20 tiles with a wood floor and two `plant.large` items at (4,4) and (20,12), so the frame scrolls from 2x. The three
maps tested:
- Check-in: `CheckinView` + `RoomMapSection` with `fill` and `CHECKIN_MAP` (1x, `- x1 +` stepper), inside `AppShellView`.
- Room detail: the real `SeatsPage` at `?tab=map`.
- Layout editor: the real `LayoutEditorPage`.

The harness is in `/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/r76/h/` (`main.tsx`, `run.cjs`,
results in `out.json` and `out2.json`). A `wheel` listener on `window` (bubble phase, so it runs after the frame's listener)
recorded `defaultPrevented` for each event. There were no page errors and no console errors on any of the three maps.

| Step | Check-in | Room detail Map tab | Editor |
|---|---|---|---|
| Ctrl+wheel up, up | 1->2->3 (stepper "x2", "x3") | 2->3->4 (button "3x", "4x") | 2->3->4 |
| Meta+wheel down, up | 3->2->3 | 4->3->4 | 4->3->4 |
| Ctrl+wheel down to the low end, then once more | ->1, then stays 1 ("x1") | ->1 | ->1 |
| `defaultPrevented` on every Ctrl or Meta event over the frame | true (7/7) | true (7/7) | true (7/7) |
| Ctrl+wheel up at 4x | stays 4, prevented | stays 4, prevented | stays 4, prevented |
| Cursor tile drift, frame at scroll 0 | 0.00 | <= 0.01 | <= 0.01 |
| Cursor tile drift, frame scrolled to (150,120), 2->3 and 3->2 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.00 |
| 10 synthetic Ctrl wheel events in one task | 1->2, all prevented | 1->2, all prevented | 1->2, all prevented |
| Plain wheel | zoom unchanged, scrollTop 597->717, not prevented | same | same |
| Ctrl+wheel above the frame and at the page bottom | not prevented, zoom unchanged | same | same |

- Zoom-out drift at scroll 0 was 4.67 / 3.11 tiles on the room and editor maps, going 2->1 with the pointer at (300,200).
  This cannot be avoided: keeping that point fixed would need scroll -150, and `anchorScroll` clamps at 0 as the plan says.
  With room to scroll, drift is 0.00.
- Throttle: Playwright `mouse.wheel` events about 50 ms apart (10 in about 480 ms) and a pinch-like run (20 events in about
  1.15 s) each went 1->4. That is one level per 150 ms interval, as the gate is designed. Ctrl events at the ends still
  call `preventDefault`.
- Editor drag: I pressed on the plant at (4,4), moved 40 px, sent Ctrl+wheel up mid-drag, then moved on and released. The
  zoom stayed at 1x during the drag. The plant's selection box ended at 256px,192px, which is tile (8,6), so the drag
  completed, and Undo was enabled.
- Editor marquee: from (18,10) to (24,16) with Ctrl+wheel mid-marquee. The zoom stayed at 1x, and the marquee selected the
  plant at (20,12) (box at 640px,384px). The next Ctrl+wheel after the gesture zoomed 1->2.

### Acceptance criteria
- [x] Ctrl + wheel up/down steps one allowed level on the check-in map, room detail map and editor, and the page does not
  zoom over the map. Evidence:
  - Tests: `zoom.test.ts` › wheelZoomStep (direction, ends, limited `[1,2]`) and `useWheelZoom.test.ts` › ctrl wheel.
  - Code: native listener with `{ passive: false }` at `src/ui/roomlayout/useWheelZoom.ts:98`, wired at `RoomMap.tsx:154`
    and `:185`, `EditorCanvas.tsx:149`, `LayoutEditor.tsx:221`.
  - Browser: the table above; `defaultPrevented` was true on every event over the frame.
- [x] Cmd + wheel and trackpad pinch (a wheel event with `ctrlKey`) do the same. Evidence: `useWheelZoom.test.ts` › ctrl
  wheel (with `metaKey`), plus Meta+wheel in the browser on all three maps. Real macOS and Safari trackpad behaviour is in
  Ming's checks below.
- [x] The tile under the cursor stays under the cursor (within one tile). Evidence: `zoom.test.ts` › anchorScroll (1->2,
  2->3, 3->2, clamp, same level) and `useWheelZoom.test.ts` › "records the scroll anchor". In the browser, drift was <= 0.01
  tile wherever the frame could scroll, including from a scrolled frame.
- [x] One fast pinch or wheel spin moves one level per step interval. Evidence: `zoom.test.ts` › wheelGate and
  `useWheelZoom.test.ts` › burst. In the browser, 10 events in one task moved one level.
- [x] Plain wheel scrolls as before, and outside the map Ctrl + wheel zooms the page as before. Evidence:
  `useWheelZoom.test.ts` › plain wheel. In the browser, plain wheel scrolled the frame and was not prevented, and Ctrl+wheel
  outside the frame was not prevented.
- [x] The control shows the current level after a wheel zoom, and at the ends nothing changes and no error shows.
  Evidence: the stepper text read "x1"/"x2"/"x3"/"x4" and the pressed 1x-4x button followed each wheel step. The ends test
  is `useWheelZoom.test.ts` › ends. There were no page errors.

Ming verification after merge (not verified here; it should be listed in the PR): use a mouse and a trackpad pinch in Chrome
and Safari, and Cmd + wheel on macOS, on the check-in page, the room detail Map tab and the layout editor. Check that the
page does not zoom, the point under the cursor stays put, and one pinch moves about one level.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: ui imports only `@/lib/sprites/zoom` and `@/lib/sprites/layout` types; `check:layers` is clean.
- R4: every changed file is in the plan's file list. The optional `LayoutEditorViews.test.tsx` was not needed.
- R5: the new logic has unit and handler tests.
- No High path was touched.

### Blockers from review agents
None.

### Nits (do not block)
- On the check-in map, the `- x1 +` stepper sits over the map's bottom-left corner but outside the scroll frame
  (`RoomMap.tsx:239`). In the browser, Ctrl+wheel 20 px left of "Zoom in" was not prevented, so the page zooms there. This
  is within the plan (the listener is on the frame only), but it may surprise users.
- The throttle is time-only (allowed by the ticket and plan). A pinch that lasts about 0.5 s or longer still walks 1x->4x,
  one level per 150 ms.

### Follow-ups (out of scope)
- Consider swallowing Ctrl/Cmd+wheel on the stepper overlay too, or registering the listener on the stepper's wrapper.
- Consider an accumulated-delta threshold in addition to the time gate if Ming finds pinch zoom too fast on a real trackpad.
- From impl-log: a stale pending anchor could apply once if a parent ever refuses a zoom, and Safari `gesture*` events are
  not handled.
