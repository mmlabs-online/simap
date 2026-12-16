# SIM-119.6b: Plan image background in the layout editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-119.6 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-13 |
| Claimed by | — |
| PR | — |

## Goal
In the Admin layout editor, an Admin can upload, replace or remove the room's floor-plan image and see it as a background fitted to the grid, with an opacity slider and a show/hide toggle (LAY-08 phase 2, D200).

## Scope reference
- `docs/spec-v1.md` LAY-08 Phase 2: image input (floor plan or sketch); §4 Room plan image and AiLayoutRun rows; §8 Config.
- `work/decisions.md` D200 (OQ-228 to OQ-239 at their defaults), D20, D110–D117, D121, D192 (Postgres image precedent); R1, R2, R6, R7.

## Scope
- "Floor plan" control: upload (browser downscale to ≤ 2,048 px long edge, PNG kept if it fits, else JPEG), replace, remove; helper text that a PDF must be exported to PNG or JPEG first.
- Background drawn "contain" and centred on the grid area (`grid_w × 32` by `grid_h × 32` room px), above the floor layer and below walls, fixtures, desks and grid lines; follows zoom and pan; refits on grid size change.
- Opacity slider (0–100 %, step 10) saved to the room; toolbar show/hide toggle per browser (not stored, default shown).
- Load failure: the editor works without it and shows "Floor plan could not be loaded". Copy in `src/ui/copy/`.

## Out of scope
- Never on the check-in map, room view, exports or member screens (OQ-231).
- AI dialog wiring (SIM-119.6e). Manual offset/scale handles (OQ-239).

## Acceptance criteria
- [ ] An Admin uploads, replaces and removes the image from the editor; the browser downscales before upload and shows the 422 refusals with clear copy.
- [ ] The background is drawn fitted "contain" on the grid, above the floor layer and below walls, fixtures, desks and grid lines, and follows zoom, pan and grid resizes.
- [ ] The opacity slider saves to the room; the toggle hides or shows the background per browser.
- [ ] The image is not part of the layout: `RoomLayout`, `checkLayoutRules`, undo, save and the layout version ignore it, and it takes no pointer input.
- [ ] The check-in map, room view and exports never draw it.
- [ ] All checks pass.

## Technical notes
- `src/ui/roomlayout/EditorCanvas.tsx`, `paint.ts` (shared with RoomMap and export: pass the image only from the editor), `src/lib/sprites/zoom.ts` `screenRect` with `bounds` offsets.
- Browser re-encode: reuse the chat/photo canvas helpers (`src/ui/checkin/chat-image-canvas.ts`, `src/ui/portal/photo-canvas.ts`). Fetch through `apiFetch` to a blob URL (R1).
- Architect note: an overlay `<img>` above the canvas would avoid touching the shared painter but tints furniture; the spec (D200) places it above the floor layer, below everything else.

## Test plan
- Unit: fit/placement math; paint order (image only when passed, between floor and walls); state for toggle and opacity.
- Manual: Ming checks after merge where the ticket changes what Admins see.

## Notes / answers from Ming
- 2026-12-13 Ming: "OQ theo mặc định, commit spec rồi tạo ticket luôn" — OQ-228 to OQ-239 at their defaults (D200); LAY-08 phase 2 split into SIM-119.6 (storage and API), SIM-119.6b (editor background), SIM-119.6c (provider image input), SIM-119.6d (AI steps, server), SIM-119.6e (AI dialog).
- Plan approved (2026-12-14, batch 2026-12-14-1); Merge approved (2026-12-14, batch 2026-12-14-1). Ming: "duyệt hết, theo mặc định; cho merge cả 5" — batch questions at their defaults (D204).

## Handoff
Reviewer PASS (attempt 1), build green; no security trigger (UI only). Nits for follow-up: apiFetch no-store means each plan version downloads in full; delayed opacity save after remove can show a stale error; stray eslint-disable comment. Agents: frontend-developer 1, ux-architect 1, planner 1, implementer 1, reviewer 1.

### 2026-12-14 — orchestrator (batch 2026-12-14-1)
- PR https://github.com/mmlabs-online/simap/pull/471 merged by agent (squash 2cc0a8a): CI green, risk:medium, Merge approved (D204). State MERGED.
