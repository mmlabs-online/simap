# SIM-078: Zoom the room maps in 0.1 steps instead of fixed 1x–4x levels

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux, architecture |
| Gate | none |
| Depends on | SIM-077 |
| Needs Ming | M-100 (done) |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/179 |

## Goal
Let a member zoom the room maps finely, in steps of 0.1 (x1 → x1.1 → x1.2 …), instead of only the whole levels
1x, 2x, 3x and 4x, on the check-in map, the room detail map and the layout editor.

## Scope reference
- `docs/spec-v1.md` LAY-05 (editor: "zoom 2×/3×/4×"), LAY "Room view (all roles)" and PRE-01 (zoom), LAY-06 (custom
  images and sprites drawn with **nearest-neighbour** zoom).
- Ming, 2026-11-30: "k cố định các mức zoom x1 x2 mà độ chia nhỏ nhất nên là 0.1. ví dụ x1 -> x1.1 -> x1.2,...".
- **Spec conflict (flagged, M-100):** LAY-05 names fixed levels "2×/3×/4×" and the code uses integer levels
  (`ZOOM_LEVELS = [1, 2, 3, 4]`, `src/lib/sprites/layout.ts:6`). At a non-integer zoom, nearest-neighbour pixel art
  cannot keep every source pixel the same size (some pixels draw one screen pixel wider than others). Ming's request
  wins over the ticket default once M-100 records it as a decision and amends LAY-05.

## Scope
- Zoom becomes a number from the lowest to the highest allowed level, in steps of 0.1 (planner default: 1.0 to 4.0,
  still capped by the canvas budget `allowedZooms` / `MAX_CANVAS_AREA`, `src/lib/sprites/zoom.ts`).
- Controls: the check-in stepper `- x1 +` (SIM-072) steps 0.1 and shows one decimal (`x1.1`); the room detail and
  editor 1x–4x buttons become the same stepper (planner default; confirm with Ming).
- Ctrl/Cmd + wheel and trackpad pinch (SIM-076) step 0.1 per gate interval; the cursor anchor keeps working.
- Drawing stays nearest-neighbour (no blur); seat overlays, name tags, walks, hit testing and the editor's tile
  snapping use the fractional zoom correctly.
- Zoom math (step, clamp, round to one decimal) is pure, in `src/lib/sprites/zoom.ts`, with unit tests.

## Out of scope
- Smooth (blurred) scaling; zoom below 1x; touch pinch on phones; drag to pan (SIM-077).

## Acceptance criteria
- [ ] On all three maps, `+` / `-` and Ctrl + wheel change the zoom by 0.1 (x1 → x1.1 → x1.2 …), and the control
      shows the level with one decimal; the ends are disabled / do nothing.
- [ ] The zoom never goes over the canvas budget for the room (a large room stops earlier, as today).
- [ ] At any fractional zoom the map stays sharp (nearest-neighbour), and seats, overlays, name tags and walks line
      up with the tiles; clicking a seat opens the right seat.
- [ ] In the editor, placing, moving, marquee and tile snapping land on the right tile at a fractional zoom.
- [ ] The point under the cursor stays under it after a wheel zoom (within one tile).

## Technical notes
- `Zoom` is a union type of 1–4 today and is used across `src/ui/roomlayout/*` (RoomMap, RoomMapSection, SeatOverlay,
  GestureOverlay, EditorCanvas, EditorToolbar, ZoomControl, paint.ts, WalkLayer), `src/lib/layout-editor/tiles.ts`
  and `canvas-point.ts`. Expect a size M; the planner may propose a split (math + map views, then the editor).
- Canvas size at a fractional zoom: round the backing store to whole device pixels.

## Test plan
- Unit: 0.1 step and rounding (no float drift: 1.1 + 0.1 = 1.2), clamp to the budget, anchor at fractional zoom,
  pointer-to-tile at fractional zoom.
- Browser (Playwright): step through x1.0–x1.5 on each map; click a seat at x1.3; place an item in the editor at x2.7.

## Notes / answers from Ming
- 2026-11-30 Ming: zoom steps of 0.1 (x1 → x1.1 → x1.2 …), not fixed x1/x2.
- 2026-11-30 Ming: "M-100 đồng ý" — recorded as D88 (0.1 steps, 1.0–4.0 capped by the canvas budget, stepper on every map, nearest-neighbour). This ticket also amends LAY-05 in `docs/spec-v1.md` with a change-log line.
- 2026-11-30 Ming (batch 2026-11-30-4): "duyệt, theo mặc định, cho merge SIM-078" — Plan approved (2026-11-30, batch 2026-11-30-4). Merge approved (2026-11-30, batch 2026-11-30-4). Questions 3–7: defaults.

## Handoff

### 2026-11-30 — claude — DONE
- Agent calls: 6, tokens ~465k total (frontend-developer×1 46k, ux-architect×1 42k, planner×1 95k, implementer×1 120k, reviewer×1 138k, security-ai-generated-code-auditor×1 24k)
- Done: consult, plan (one PR, batch 2026-11-30-4, plan + merge approved), attempt 1 PASS (Playwright: byte-identical at whole zooms, no seams at fractional zooms); PR #179.
- In progress / next: CI, then squash-merge under the merge rule.
- Gotchas: review harness in the session scratchpad `rev78/`.
