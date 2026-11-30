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

## Attempt 2 — 2026-11-30
Verdict: PASS

Branch `claude/modest-allen-yru4g8`, diff `origin/main...HEAD`. I ignored the `-s ours` merge 14134c3. The rework commit is
b74b176 (`useDragPan.ts`, `useDragPan.test.ts`, impl-log).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1047 files, no violations".
- `pnpm test`: exit 0, "Test Files 406 passed | 1 skipped (407); Tests 4065 passed | 7 skipped (4072)". This matches
  impl-log: 3 new tests on top of attempt 1's 4062.
- `pnpm build`: exit 0. I ran it because impl-log did not report a build this round.
- `pnpm test:db`: not run. It is CI-only, and the ticket changes no server, SQL or migration code.

#### Browser check (run by the reviewer, fresh bundle)
I rebuilt the harness bundle from HEAD with vite. The bundle contains the fix: `if(t.bit&&!(i.buttons&t.bit)){r(!1);return}`
and `window.addEventListener('pointerup',…)`. I ran it in Playwright Chromium (1440 x 900) and saw no page errors on any map.
Results are in `/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/rev77/out4.json` (`rev2.cjs`) and
`/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/rev77/out5.json` (`rev.cjs`).
- Scenario E (press 3 px inside the right edge, move 30 px out of the frame, release, hover back with no button, click the
  seat):
  - Check-in: scroll stays 100,100 (attempt 1: 200,40), cursor `grab`, and the seat click opens it (`__sel` = `C302-01`).
  - Room detail: scroll stays 100,100, cursor `grab`, and the seat click opens it (`seat=C302-01`).
- `rev.cjs` also shows the fix. In attempt 1, the "edge max" drag left a stale press on the check-in and room-detail runs.
  The cursor stayed `grabbing`, the idle Ctrl+wheel did not zoom and the short press on the seat did not open it. Now:
  cursor `grab`, Ctrl+wheel zooms (960 -> 1920px and 2880 -> 3840px), and the short press opens the seat on both maps.
- Unchanged from attempt 1:
  - Drag -60,-40 gives 160,140 with `grabbing`, and the cursor is `grab` after release.
  - Ctrl+wheel is swallowed during a pan. Idle Ctrl+wheel zooms (2880 -> 3840px). A plain wheel scrolls 140 -> 260.
  - Check-in edges: 0,0 and max 2056,1152.
  - A 3 px press opens the seat. A drag that starts on the seat pans (60,60 -> 100,90) and does not open it.
  - The native scroll bar thumb still scrolls (0 -> 354).
- The editor rows are the same as in attempt 1:
  - Middle-button drag ends at 150,130 with `grabbing`.
  - Space + drag ends at 130,120. It also works with the frame focused, and the page `scrollY` stays 0.
  - Undo stays disabled after the pans.
  - Space typed in the search field: no pan.
  - A plain left drag on a fixture moves it and enables undo.

### Acceptance criteria
- [x] Check-in and room detail maps: press and drag moves the view with the pointer, grab/grabbing cursor, stops at the
      edges. Evidence: `pan.test.ts`, `useDragPan.test.ts › mouse drag scrolls the frame, capped at the edges`, the browser
      rows above, and the attempt-1 blocker, now fixed. A press always ends: `useDragPan.ts:105-108` checks `buttons`,
      `:84` lets a new press replace a stale one, and `:187` listens for `pointerup` on `window`. Tests: `a move with the
      button gone (lost up) does not scroll and clears the press`, `a running pan whose button is gone ends without
      swallowing a click`, `a second down after a lost up starts a fresh press from the new origin`. Browser scenario E
      passes on both maps.
- [x] A click without real movement still opens the seat; a drag never opens it. Evidence: browser rows C and D on both
      maps, E (a click after a lost release opens the seat), `useDragPan.test.ts › a short press keeps the click; a long drag
      swallows it`. `finish(false)` never swallows a click on the lost-button path (`:75`, `:106`).
- [x] Editor: Space + drag and middle-button drag pan; plain left drag still places/moves; panning adds no undo step.
      Evidence: the `rev.cjs` editor rows (identical to attempt 1), `useDragPan.test.ts › immediate: …`, and the middle-button
      test, which now carries `buttons: 4`, so the bit check covers middle presses too.
- [x] Wheel scroll, Ctrl+wheel zoom and the zoom controls keep working; touch unchanged. Evidence: browser rows A on all
      maps, the existing `useWheelZoom` tests, and `touch and pen are ignored`.

Touch at 390 px stays on Ming's list, as in attempt 1.

I also checked the rework for side effects:
- A `pointerup` inside the frame now reaches `up` twice (frame, then window). The first call clears the press, so the
  second does nothing and the click is swallowed only once.
- When `finish` releases the capture, `lostpointercapture` fires and `cancel` finds no press, so it does nothing.
- `down` now clears a pending press even for a touch or pen `pointerdown`. That ends a mouse pan without swallowing a
  click, which is harmless.

### Issues
None.

### Rules (CLAUDE.md)
No violations found:
- R1: the changes are only in `src/ui/roomlayout/` and the layer check is clean.
- R4: the rework touches only `useDragPan.ts` and its test, both in the plan.
- R5: the new logic has unit tests.

### Blockers from review agents
None (no review trigger matched: no server, auth, SQL or workflow paths).

### Nits (do not block)
- impl-log titles the rework "Attempt 3 (REWORK 2)", but it is attempt 2 (rework 1). `ticket.md` says `Attempts | 1`.
- These attempt-1 nits still apply: `cursor-grab` shows even when the map fits the frame, and the seat button's
  `cursor-pointer` may win over `grabbing` while panning over a seat. `swallowClick` is covered only by the browser check.
- In the harness, the room-detail "toward max" drag and the "plain click after a drag" row do not move or open. This is a
  harness layout artefact: the results are the same as in attempt 1, and the check-in map covers both cases.

### Ming verification after merge (carry to the PR)
- Real-mouse feel of the drag on the check-in map, room detail and editor (Space and middle button). On Windows, check that
  a middle press does not start the browser's autoscroll.
- Release the mouse outside the map (or outside the browser window), then move back over the map: it must not pan, and
  the next seat click opens the seat.
- On a phone at 390 px, touch scrolling is unchanged.

### Follow-ups (out of scope)
- None.
