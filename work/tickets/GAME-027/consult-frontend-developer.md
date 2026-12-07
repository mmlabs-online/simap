# Consult — frontend-developer — GAME-027 (2026-12-07)

## Findings
- Spec settled: PRE-09 *Input* (docs/spec-v1.md 1541-1558), PRE-07 l.1395, OQ-118/119/122 (defaults in D152) match the ticket; no conflict.
- Skip rule: `isSkipEvent` (`src/lib/sprites/walk.ts:313`) true for any `pointerdown` and any non-modifier `keydown`; `src/ui/roomlayout/useWalks.ts:60-71` attaches both on `window`. Conflicts with PRE-09 (every click/arrow would cancel the walk just ordered). `walk.test.ts:462-469` encodes the old behaviour and must be rewritten.
- Drag-pan (`src/ui/roomlayout/useDragPan.ts`): pointer-down capture + `exceedsDragThreshold`; after a drag a one-shot capture-phase `click` blocker (`swallowClick`, 165-178). Reuse: move intents come from `click`, not pointerdown/up; the blocker then covers moves and seat detail. Drag-pan is "with the mouse"; touch relies on native scroll, and browsers fire no `click` after a scroll — check at 390 px.
- Seat click: `SeatOverlay.tsx:203` calls `onSelect` from its own `onClick`; the seat button is above the tile layer, so tile-click handling must ignore seat clicks (`closest("[data-seat]")` or `stopPropagation`), or resolve the tile from coordinates and let GAME-025's grid decide (free / sit spot / seat spot).
- Keyboard: `useDragPan.ts:215-253` has a window `keydown` (Space-to-pan, editor). VIS-05 arrow-pan not located here (planner: grep; it is in `useCameraEase.ts`).

## Recommendations
1. Skip rule (AC3) in lib: `isSkipEvent(e) = e.type === "keydown" && e.key === "Escape"`; drop the `pointerdown` listener. Tests: Esc skips; Esc + modifier decided and tested; arrows, clicks, Shift do not skip; decide Esc inside inputs (ignoring it there is consistent with "map or page focused").
2. Pure intent mapping in `src/lib/` (R1): `clickToIntent({tile, target, dragged, checkedInRoom, grid})` → `{kind:"move"|"sit"|"seat"|"cant_reach"|"none"}`; `keyToIntent({key, shiftKey, repeat, focusInEditable, mapFocused, inCheckInRoom})` → `{move: dir} | {pan: dir} | none`. Gate on `activeCheckInRoomId === shownRoomId` first: browse mode, another room, super-admin, not checked in → `none` (AC5).
3. Keyboard focus: focusable labelled map frame (`tabIndex=0`); arrows on the frame's `onKeyDown`, not `window`; guard `target.closest("input, textarea, [contenteditable]")`; `preventDefault` only when consumed; Shift+arrow → existing pan; plain arrows outside the check-in room keep panning. Repeat: ignore `e.repeat` as trigger; 357 ms/tile cadence from the move state (next step when the previous tile finishes), not the OS repeat rate.
4. Input layer only emits intents (`onMoveIntent(dest)`); GAME-028 moves, GAME-030 writes. Intent type agreed with GAME-025 (tile `{x,y}`, optional `sitSpot`, `source: "click"|"key"`); reuse GAME-025's grid, no second free-tile test.
5. "Can't reach" cue (AC1): tile outline or X glyph + visually hidden `aria-live` text; copy in `src/ui/copy/<feature>.ts` (D36); only on no path / taken spot; local; reduced motion → static, brief.
6. "Sit here" (real `<button>` in the own active check-in seat's detail, only when away) and "Back to my seat" (real `<button>` beside Check out, only while away and checked in) emit the move-to-own-seat intent; `away` prop stubbed until GAME-025/028 expose it.
7. Live region "You are at …" after a move: confirm whether GAME-028 owns it; GAME-027 can leave it out.

## Risks
- Touch click vs drag: confirm `swallowClick` covers touch or native scroll suppresses `click`; test at 390 px.
- Tile click vs seat button double handling: a seat click yields exactly one event (detail, no move).
- Esc on `window` with input focus; a global Esc while a modal is open may close it and skip the walk (acceptable, note it).
- Focusable map adds a tab stop; must not trap Tab.
- Arrow keys on a focused `<select>`/slider in the frame (zoom stepper) must not be hijacked: handle only frame-target keys.
- GAME-025 grid API changes shift the mapping signatures; keep the mapping thin.

## Open questions
- Esc with modifiers skips? (Spec: "Esc alone".)
- VIS-05 arrow-pan location: window or frame? Decides its "in the check-in room" gating.
- Camera-follow near the edge (OQ-118) in GAME-028? Say so in the plan.
- GAME-025 free-tile / free-sit-spot predicates and "taken" state (server-derived, GAME-030; a prop defaulting to false here)?
