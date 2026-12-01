## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1076 files, no violations".
- `pnpm test` — exit 0, "Test Files 418 passed | 1 skipped (419); Tests 4190 passed | 7 skipped (4197)" (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, needs Postgres; no DB or SQL change in this diff).

Browser check (reviewer, scripted with Playwright + Chromium; the manual pass that impl-log left open): a throwaway
copy of the branch with a harness page (not committed, repo untouched) rendered `CheckinView` + `RoomMapSection`
with `fill`, `{...CHECKIN_MAP}` and `fitKey`, inside an `h-dvh` flex shell like `AppShellView`. Rooms (32 px
tiles): small 12x8, big 64x40, wide 64x8, tall 12x48. Results:
- 1280x800 (frame 880x732; 880x704 for big, where the existing "zoom limited" note takes a line): small x2.2
  (canvas 845x640), big x0.4 (819x525), wide x0.4 (819x116), tall x0.4 (154x627). No frame overflow
  (scrollWidth/Height == clientWidth/Height) in any case.
- 390x844 (frame width 338, 70vh cap 590): small x0.8 (307x233), big x0.1 (205x131), wide x0.1 (205x29), tall x0.3
  (115x470; 0.4 would be 627 > 588, so the 70vh cap rule from `frameInner` works). No overflow.
- No visible jump: a per-frame (rAF) sample of the stepper label shows loading → fit, and old room's fit → new
  room's fit on a switch, never an intermediate x1.0.
- Room switch re-fits (small→big→wide→tall→small, and back to big after a manual zoom → x0.4 / x0.1 again).
  Same-room reload keeps a manual zoom (x0.7 stays x0.7). Viewport resize keeps the zoom.
- Floor: big room, minus stops at the fit (x0.4 desktop, x0.1 at 390 px), minus disabled. Small room (fit 2.2):
  minus and Ctrl + wheel out stop at x1.0; at 390 px (fit 0.8) Ctrl + wheel out stays at x0.8.
- Click at the centre of seat A1's button at x0.4 and x0.1 selects A1; canvas `image-rendering: pixelated`;
  screenshot shows full-size name tags over a thumbnail map.

### Acceptance criteria
- [x] Fit zoom = largest 0.1 step that fits in width and height, 0.1x to the D88 cap — evidence: `src/lib/sprites/zoom.ts`
  `fitZoom` (uses `allowedZooms(bounds, 0.1)`, so cap = 4.0 or budget, rounded painted size); `zoom.test.ts` ›
  `fitZoom` › small room 3.1, big room 0.2, wide/tall 0.5, cap 4 and budget 1.7, exact fit, floor 0.1, null guard,
  "result fits and next level does not" — all green.
- [x] Check-in opens each room at its fit zoom, measured on first show, at desktop and 390 px — evidence:
  `RoomMapSection.test.tsx` › "fitToFrame with a fitKey renders RoomMap pending with minZoom 0.1"; `zoom.test.ts` ›
  `frameInner`; browser check above (both widths, no jump). `CheckinPage.tsx:203` passes `fitKey={map.roomId}`,
  the room of the loaded view (`useRoomLayout.ts`), so the fit never measures the previous room's layout.
- [x] Room switch recomputes; resize never changes the zoom — evidence: `RoomMapSection.test.tsx` › "fitPending: …";
  no `resize` listener or `ResizeObserver` in the diff (fit effect deps `[fitting, list]`, `RoomMap.tsx` fit
  layout effect); browser check (switch re-fits, resize and same-room reload keep the zoom).
- [x] Stepper and Ctrl/Cmd + wheel go to min(1.0, fit) and up to the cap; overlays, tags, click targets aligned below
  1.0; nearest-neighbour; normal tag size — evidence: `zoom.test.ts` › `fitFloor`, `zoomLevels(0.1)`,
  `allowedZooms(…, 0.4)`; `RoomMap.test.tsx` › "allowed from 0.4: minus disabled at 0.4…"; `useWheelZoom.test.ts` ›
  "below 1.0 …"; `SeatOverlay.test.tsx` › "at zoom 0.5 and 0.1 the seat button box equals screenRect", "tag classes
  at 0.5 and 0.1 equal those at 2", "always mode renders at zoom 0.1"; browser check (floors, seat click, pixelated).
- [x] `/rooms/<code>` and the layout editor unchanged — evidence: `RoomMapSection` passes no `minZoom`/`onFit` when
  `fitToFrame` is off (`fitProps = {}`), `RoomMap` defaults `minZoom = ZOOM_MIN`, `zoomLevels()`/`allowedZooms()`
  defaults unchanged (`zoom.test.ts` › "default is unchanged"); existing "defaults: RoomMap receives zoom 2 …" test
  green; `EditorCanvas.tsx`, `SeatsPage.tsx`, `LayoutEditorPage.tsx` not in the diff.

Ming verification after merge (from plan.md, not verified here): on a real phone (~390 px) Home opens each room with
the whole map inside the frame; switching rooms re-fits; rotating the phone does not change the zoom; big rooms look
like a thumbnail with full-size name tags (D91/D80 tradeoff).

### Issues
None.

### Scope
Product files changed are exactly the plan's list (`useRoomLayout.ts` is in the plan with its justification).
`ZoomControl.tsx` and `useWheelZoom.ts` from the ticket's file list are untouched, as the plan says (already
list-driven). `docs/spec-v1.md`, `work/decisions.md` (D91 commit) and `work/backlog.md` (start-planning row) are
workflow/context commits on the session branch, not product code. No High path changed.

### Rules (CLAUDE.md)
No violations found. R1: `src/lib/sprites/zoom.ts` stays pure; ui imports only `@/lib/sprites/zoom`
(`check:layers` clean). R2/R3/R6/R7 not touched (no DB, env, server or API change). R4: in plan. R5: new logic has
tests, checks green.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `SeatOverlay.test.tsx` "tag classes" test strips the edge-anchoring classes (` top-full` / ` bottom-full` split);
  justified in impl-log, but the split on a class-name substring is brittle if class order changes.
- `RoomMap.tsx` fit layout effect also re-runs (and re-calls `onFit`) if `list` changes while still pending; harmless,
  since the pending state ends on the first call.

### Follow-ups (out of scope)
- At 390 px a big room can land on x0.1 (64x40 room: 205 px wide in a 338 px frame, because 0.2 is 410 px); seat
  click targets there are about 7x4 px. Tags stay usable targets, but Ming may want a coarser floor or a
  "tap to zoom" affordance (ux-architect point 4).
- The existing "Larger zoom levels are off for this room…" note also shows on the check-in view for big rooms,
  where the map already opens far below the cap; consider hiding it on check-in.
