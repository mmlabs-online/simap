# SIM-076: Ctrl + mouse wheel (and trackpad pinch) zooms the room maps

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-072, SIM-073, SIM-075 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/177 |

## Goal
Let a member zoom a room map with Ctrl + mouse wheel (Cmd + wheel on macOS, and a trackpad pinch) instead of only the
zoom buttons, on the check-in map, the room detail map and the layout editor. Today Ctrl + wheel zooms the whole
browser page.

## Scope reference
- `docs/spec-v1.md` LAY "Room view (all roles)" (`/rooms/<code>`: zoom and pan), PRE-01 (check-in room map: zoom,
  pan), LAY-05 (editor: zoom and pan, desktop only).
- Ming, 2026-11-30: Ctrl + mouse wheel zooms the map, on the check-in page, the room detail page and the layout editor.
- No spec conflict: the spec names zoom without fixing the input; levels stay the integer levels of `ZOOM_LEVELS`
  (1x–4x, pixel art drawn nearest-neighbour), limited by `allowedZooms` (canvas budget).

## Scope
- On the map's scroll frame (`RoomMap.tsx` and `EditorCanvas.tsx`): a `wheel` listener with `ctrlKey` or `metaKey`
  (a trackpad pinch arrives as a wheel event with `ctrlKey` in Chrome, Edge, Firefox and Safari) calls
  `preventDefault()` so the browser page does not zoom, and steps the zoom one allowed level: wheel up = in, down = out.
  The listener is registered with `{ passive: false }` (React's `onWheel` is passive and cannot prevent it).
- The point under the cursor stays under the cursor after the zoom (adjust the frame's `scrollLeft`/`scrollTop`).
- A burst of wheel events (trackpads send many) moves at most one level per short interval (about 150 ms) or by an
  accumulated delta threshold, so one gesture does not jump from 1x to 4x.
- Wheel without Ctrl/Cmd keeps scrolling the frame as today. At the lowest or highest allowed level, Ctrl + wheel
  still prevents the page zoom and does nothing.
- The zoom buttons (today's 1x–4x, and SIM-072's `- x1 +` stepper on the check-in page) show the new level.
- The level-step and scroll-anchor math is a pure function in `src/lib/sprites/` (or `src/lib/layout-editor/`)
  with unit tests.

## Out of scope
- New zoom levels or fractional zoom; touch pinch on phones (the browser's own page zoom stays there); keyboard
  shortcuts for zoom; pan by drag.

## Acceptance criteria
- [ ] On the check-in map, the room detail map and the layout editor canvas, Ctrl + wheel up zooms in one allowed
      level and Ctrl + wheel down zooms out one level; the browser page does not zoom while the pointer is over the map.
- [ ] Cmd + wheel on macOS and a trackpad pinch do the same.
- [ ] The tile under the cursor stays under the cursor after each step (within one tile).
- [ ] One fast trackpad pinch or wheel spin moves one level per step interval, not straight to the end.
- [ ] Wheel without Ctrl/Cmd scrolls the map frame as before; outside the map Ctrl + wheel zooms the page as before.
- [ ] The zoom control shows the current level after a wheel zoom; at the ends nothing changes and no error shows.

## Technical notes
- Files: `src/ui/roomlayout/RoomMap.tsx`, `src/ui/roomlayout/EditorCanvas.tsx`, a shared hook
  `src/ui/roomlayout/useWheelZoom.ts`, a pure helper (next level + scroll anchor) in `src/lib/sprites/zoom.ts`, tests.
- Depends on SIM-072 (check-in zoom stepper and default 1x), SIM-073 (room detail Map tab) and SIM-075 (editor side
  panel) only to avoid merge conflicts in the same files; run it after them.
- The editor canvas has its own pointer handlers (drag, marquee): the wheel listener must not start or end a drag.

## Test plan
- Unit: next level up/down with a limited `allowed`, ends; scroll anchor keeps the cursor point; burst throttling.
- Component: a Ctrl wheel event calls `preventDefault` and changes the level; a plain wheel event does neither.
- Manual: mouse and trackpad on Chrome and Safari, on all three maps.

## Notes / answers from Ming
- 2026-11-30 Ming: Ctrl + wheel zoom on the check-in, room detail and layout editor maps.
- 2026-11-30 Ming (batch 2026-11-30-3): "Duyệt plan." — Plan approved (2026-11-30, batch 2026-11-30-3). Questions 1–3: defaults. No merge approval given.

## Handoff

### 2026-11-30 — claude — DONE (waiting for Ming to merge)
- Agent calls: 3, tokens ~167k total (planner×1 sonnet 33k, implementer×1 51k, reviewer×1 83k)
- Done: fast-lane plan (batch 2026-11-30-3, plan approved), attempt 1 PASS (Playwright on the check-in map, SeatsPage Map tab and LayoutEditorPage); PR #177.
- In progress / next: no "Merge approved" → WAITING-MERGE; Ming merges #177, then `/run-batch --resume` closes the batch.
- Gotchas: wheel harness in the session scratchpad `r76/h/`.
