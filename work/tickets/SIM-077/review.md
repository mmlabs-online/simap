# Review — SIM-077

## Attempt 1 — 2026-11-30
Verdict: REWORK

Branch `claude/modest-allen-yru4g8`, diff `origin/main...HEAD`. The `-s ours` merge 14134c3 changes no files, so I ignored it.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1047 files, no violations"
- `pnpm test`: exit 0, "Test Files 406 passed | 1 skipped (407); Tests 4062 passed | 7 skipped (4069)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: not run. It is CI-only, and the ticket changes no server, SQL or migration code.

#### Browser check (run by the reviewer)
I rebuilt the SIM-076 harness from HEAD and ran it in Playwright Chromium (1440 x 900, mocked API, one seat `C302-01`).
The check-in map was zoomed with the stepper (x3) and the room detail and the editor with the `3x` button. On the check-in
harness, `onSelect` writes to `window.__sel`. Harness and results:
`/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/rev77/` (`main.tsx`, `rev.cjs` with results in
`out.json` for the editor, `rev2.cjs` with results in `out2.json` for the check-in map and room detail). There were no page
errors.

| Step | Check-in | Room detail | Editor |
|---|---|---|---|
| Drag -60,-40 from 100,100 | 160,140, cursor `grabbing`; `grab` after release | 160,140, same cursors | plain left drag does not pan (n/a) |
| Ctrl+wheel during the pan | zoom unchanged (2880px) | unchanged | middle-button pan: unchanged |
| Ctrl+wheel when idle | 2880 -> 3840px | 2880 -> 3840px | 2880 -> 3840px |
| Plain wheel | scrollTop 140 -> 260 | 140 -> 260 | — |
| Drag to the far corner | stops at 0,0; three drags the other way stop at max 2056,1152 | stops at 0,0 | — |
| 3 px press on the seat | opens (`__sel` = C302-01) | opens (`seat=C302-01`) | — |
| Drag that starts on the seat | pans 60,60 -> 100,90, does not open | same | — |
| Plain click on the seat after a drag | opens | — | — |
| Press 3 px inside the right edge, move 30 px out of the frame, release, then hover with no button | **map pans 100,100 -> 200,40 and stays `grabbing`; the next seat click does not open** (Issue 1) | **same** | not affected (the editor captures on press) |
| Drag on the horizontal scroll bar thumb (classic scroll bars) | native scroll wins (0 -> 354) | thumb outside the viewport in the harness, not tested | — |
| Middle-button drag -50,-30 | — | — | 150,130, `grabbing`, undo stays disabled |
| Space held (nothing focused), then left drag +20,+10 | — | — | cursor `grab`; pans to 130,120; undo stays disabled; page does not scroll |
| Space + drag with the frame focused | — | — | pans; page `scrollY` stays 0 |
| Type "a b " in palette search, hold Space, left drag | — | — | the value keeps the spaces, cursor stays `pointer`, no pan |
| Plain left drag on a fixture | — | — | no pan, item moves, undo becomes enabled |

Touch at 390 px was not run in a browser. The unit test `touch and pen are ignored` covers the handler. That item stays on
Ming's list.

### Acceptance criteria
- [ ] Check-in and room detail maps: press and drag moves the view with the pointer, grab/grabbing cursor, stops at the
      edges. FAILED, see Issue 1. The normal path works: `pan.test.ts`, `useDragPan.test.ts › mouse drag scrolls the
      frame, capped at the edges`, and the browser rows above, including the check-in map, which the implementer did not
      run. But a release outside the frame leaves the map panning on hover.
- [ ] A click without real movement still opens the seat; a drag never opens it. FAILED, see Issue 1: after the stale
      press, a plain seat click is swallowed. The normal path works: browser rows "3 px press" and "Drag that starts on
      the seat" on both maps, and `useDragPan.test.ts › a short press keeps the click; a long drag swallows it`.
- [x] Editor: Space + drag and middle-button drag pan; plain left drag still places/moves; panning adds no undo step.
      Evidence: the browser rows above, `useDragPan.test.ts › immediate: starts on the press…` and the `space tracker` tests.
      Marquee was not observable in the harness. The left-drag path is unchanged when `shouldStart` is false (no
      `stopPropagation`, `useDragPan.ts:85-89`), and the existing EditorCanvas/gesture tests are green.
- [x] Wheel scroll, Ctrl+wheel zoom and the zoom controls keep working; touch unchanged. Evidence: the browser rows
      "Ctrl+wheel when idle" and "Plain wheel" on all three maps, Ctrl+wheel swallowed during a pan
      (`canStep: () => !isPanning()`, `RoomMap.tsx`; `EditorCanvas.tsx` `canStep`), the existing `useWheelZoom` tests are
      green, and the touch/pen unit test.

Deviation from the plan (jsdom component tests replaced by handler-level tests plus a browser check): accepted on Ming's
basis (D2, no DOM library). The browser check now covers the check-in map too.

### Issues
#### Issue 1 — 🔴 blocker — correctness (stuck press makes hover pan and eats the next click)
- **Where**: `src/ui/roomlayout/useDragPan.ts:75` (`if (!frame || press) return;`), `:93` (`move` does not check that a
  button is still down), `:170-171` (`pointermove`/`pointerup` listen only on the frame, and nothing captures the pointer
  before the threshold).
- **Expected**: when a press ends anywhere (inside or outside the frame), the press is cleared. Moving the mouse with no
  button down never scrolls the map, and the next click on a seat opens it.
- **Actual**: press inside the frame near its edge (or move less than 4 px inside) and leave the frame before a move
  crosses the threshold. The frame then gets no more `pointermove`, nothing has captured the pointer, and the `pointerup`
  outside the frame never reaches `el`, so `press` stays set. Later: (a) every new `pointerdown` is ignored (`:75`);
  (b) the first hover move over the map (mouse `pointerId` is always the same) crosses the threshold from the old origin,
  captures the pointer and scrolls the map with no button pressed, with the cursor stuck on `grabbing`; (c) the click that
  ends this phantom pan is swallowed, so the user's seat click does nothing. Reproduced on both the check-in map and the
  room detail map (scenario E in `rev2.cjs`: 100,100 -> 200,40 on hover; the next seat click does not open).
- **Fix instruction**: make a press always end. (1) Add `buttons: number` to `PanEvent`, and at the top of `move`, if the
  press's button bit is no longer set in `e.buttons` (primary = 1, middle = 4), call a reset that clears `press`. If the
  pan had started, it also releases the pointer and sets panning false. It must not call `swallowClick` here. Then return.
  (2) In `down`, a new press replaces a stale, not yet active press instead of returning early. (3) Optionally, also listen
  for `pointerup` on `window` while a press is pending. Add unit tests to `useDragPan.test.ts`: "down, then (no up) a move
  with `buttons: 0` does not scroll and clears the press"; "a second down after a lost up starts a fresh press from the
  new origin". Re-run the browser scenario E (press 3 px inside the right edge, move 30 px out, release, hover back, then
  click the seat) and record it in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: the hook is in `src/ui/`, the helper is in `src/lib/sprites/`, and `@/` imports are used.
`check:layers` is clean. R4: every changed file is in the plan. The `.ts` test name (not `.tsx`) is the accepted D2
deviation. R5: new logic has tests, apart from the gap in Issue 1.

### Blockers from review agents
None (no review trigger matched: no server, auth, SQL or workflow paths).

### Nits (do not block)
- `RoomMap.tsx` frame: `cursor-grab` is shown even when the map fits the frame and nothing can pan. You could add it only
  when `scrollWidth > clientWidth || scrollHeight > clientHeight`, but that is optional.
- While panning over a seat, the seat button's own `cursor-pointer` may win over the frame's `grabbing`
  (`elementFromPoint` reported `pointer` on the seat). Headless runs cannot confirm what cursor is really drawn, so Ming
  should check it by eye.
- `swallowClick` (the capture-phase click blocker plus the `setTimeout 0` cleanup) is covered only by the browser check
  (also noted in impl-log).

### Ming verification after merge (carry to the PR)
- Real-mouse feel of the drag on the check-in map, room detail and editor (Space and middle button). On Windows, check that
  a middle press does not start the browser's autoscroll.
- On a phone at 390 px, touch scrolling is unchanged.

### Follow-ups (out of scope)
- None.
