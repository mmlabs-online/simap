# SIM-077: Drag with the mouse to pan the room maps

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-076 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/178 |

## Goal
Let a member move the view of a zoomed room map by grabbing it with the mouse and dragging, instead of only the
scroll bars and the wheel, on the check-in map, the room detail map and the layout editor canvas.

## Scope reference
- `docs/spec-v1.md` LAY-05 (editor: "zoom 2×/3×/4× and pan"), LAY "Room view (all roles)" (`/rooms/<code>`: "zoom and
  pan"), PRE-01 (check-in room map: zoom, pan). The spec names pan without fixing the input; no conflict.
- Ming, 2026-11-30: "drag and drop bằng chuột để di chuyển map".
- SIM-076 listed "pan by drag" as out of scope; this ticket adds it.

## Scope
- Check-in map and room detail map (`RoomMap.tsx`): press the primary mouse button on the map and drag to move the
  frame's `scrollLeft`/`scrollTop` with the pointer. The cursor is `grab`, and `grabbing` while dragging.
- A press that moves less than a small threshold (about 4 px) is still a click: a seat click/keyboard focus opens the
  seat detail as today. A real drag never opens a seat.
- Layout editor (`EditorCanvas.tsx`): a left drag already places, moves and marquee-selects, so pan uses a separate
  gesture: hold Space and drag, or drag with the middle mouse button (planner default; confirm with Ming).
- Pan stops at the frame's scroll edges; it works at every zoom and does not change the zoom.
- The pan math (pointer delta to clamped scroll) is a pure function in `src/lib/` with unit tests.

## Out of scope
- Touch drag on phones (the frame already scrolls natively there); keyboard pan; fractional zoom (SIM-078).

## Acceptance criteria
- [ ] On the check-in map and the room detail map, pressing and dragging the mouse moves the view with the pointer,
      shows a grab/grabbing cursor and stops at the edges.
- [ ] A click without real movement still opens the seat detail; a drag never opens it.
- [ ] In the layout editor, Space + drag (and middle-button drag) pans; a plain left drag still places, moves and
      marquee-selects as today, and panning adds no undo step.
- [ ] Wheel scroll, Ctrl + wheel zoom (SIM-076) and the zoom controls keep working; at 390 px touch scrolling is
      unchanged.

## Technical notes
- Files: `src/ui/roomlayout/RoomMap.tsx`, `src/ui/roomlayout/EditorCanvas.tsx`, a shared hook (e.g.
  `src/ui/roomlayout/useDragPan.ts`), a pure helper in `src/lib/sprites/` or `src/lib/layout-editor/`, tests.
- Use pointer events with `setPointerCapture`; mouse only (`pointerType === "mouse"`), so touch keeps native scroll.
- Space must not pan while a text field (palette search, SIM-074) has focus.

## Test plan
- Unit: drag delta to scroll, clamped at the edges; click-vs-drag threshold.
- Browser (Playwright): drag pans each map; a short click opens a seat; editor Space + drag pans and a left drag
  still moves an item.

## Notes / answers from Ming
- 2026-11-30 Ming: "thêm tính năng tôi muốn drag and drop bằng chuột để di chuyển map".
- 2026-11-30 Ming (batch 2026-11-30-4): "duyệt, theo mặc định, cho merge SIM-077" — Plan approved (2026-11-30, batch 2026-11-30-4). Merge approved (2026-11-30, batch 2026-11-30-4). Questions 1–2: defaults (Space + drag and middle-button drag; no DOM test library, Playwright check at review).

## Handoff

### 2026-11-30 — claude — DONE
- Agent calls: 5, tokens ~269k total (planner×1 sonnet 35k, implementer×2 69k+35k, reviewer×2 78k+52k)
- Done: fast-lane plan (batch 2026-11-30-4, plan + merge approved), attempt 1 REWORK (lost press when released outside the frame), attempt 2 PASS; PR #178.
- In progress / next: CI, then squash-merge under the merge rule; then plan SIM-078.
- Gotchas: review harness in the session scratchpad `rev77/`.
