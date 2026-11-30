# SIM-075: Choose a room's floor in the layout editor

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-11-30 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/176 |

## Goal
Let an Admin pick the floor of a room (wood, carpet, carpet alt, lavender, with the catalog's names and art) in the
room's layout editor, so rooms can have different floors. Today every room keeps the default `floor.wood` and the
editor has no floor control.

## Scope reference
- `docs/spec-v1.md` LAY-01 (items include walls/floor, all from the org's map item catalog), LAY-03 (catalog seeded
  with every `floor.*` key), LAY-05 (editor controls; one layout save), LAY-07 (floor art: 32 x 32, fixed 1 x 1 size).
- D66 (walls, windows and floors are catalog rows), D67 (hidden items are not returned to non-Admins).
- Ming, 2026-11-30: there is no way to change a room's floor; pick option S (one floor for the whole room, chosen in
  the editor). Painting floor zones per area is not in this ticket.
- No spec conflict: layouts already store floor zones (`floors`, up to 64, `src/lib/validate/layout.ts`), the
  validator accepts any non-directional `floor` group sprite, and the save path already sends `floors`.
- Current state (2026-11-30): the "Add items" palette keeps only `seat` and `fixture` kinds
  (`src/lib/layout-editor/palette.ts:46`); a new room gets one full-room `floor.wood` zone
  (`src/lib/sprites/default-layout.ts:15`); a resize stretches or clips floors (`src/lib/layout-editor/draft.ts:218`).

## Scope
- A "Floor" control in the layout editor's side panel (near the room size controls): a list of the catalog's floor
  items (kind `floor`, not hidden), each with its name and a small swatch of its current art (custom image or sprite).
- The control shows the room's current floor: the sprite of its single full-room zone; "Mixed" when the layout has
  several zones or one that does not cover the room; "None" when it has no floor.
- Choosing a floor replaces the draft's floors with one full-room zone of that sprite. It is part of the draft: the
  map redraws at once, undo works like other edits, and it is saved with the normal layout save (no new API).
- A layout whose current floor item is hidden in the catalog keeps it; the control shows its name.
- UI copy in `src/ui/copy/roomlayout.ts` (D36).

## Out of scope
- Painting floor zones on part of a room (option M), new floor art or new floor library keys, the Map items page,
  the room form's `floor` text field (that is the building floor, not the tile floor).
- API, validator or schema changes (none needed).

## Acceptance criteria
- [ ] The layout editor shows a labelled "Floor" control listing the catalog's non-hidden floor items with name and
      swatch; it shows the room's current floor (or "Mixed" / "None").
- [ ] Choosing a floor redraws the map with that floor over the whole room, marks the layout as changed, and undo
      restores the previous floors.
- [ ] After save and reload the room shows the chosen floor in the editor, the room detail map and the check-in map.
- [ ] A room with several floor zones shows "Mixed"; choosing a floor replaces them with one full-room zone.
- [ ] Resizing the room after choosing keeps the floor over the whole room (existing stretch rule).
- [ ] The control works by keyboard and has an accessible name.

## Technical notes
- Files: `src/ui/roomlayout/LayoutEditor.tsx` (side panel), a new `src/ui/roomlayout/FloorPicker.tsx`,
  `src/lib/layout-editor/draft.ts` (a `setFloor(draft, sprite)` returning one full-room zone, with undo history),
  a pure `currentFloor(draft)` helper (single / mixed / none), `src/ui/copy/roomlayout.ts`, tests next to them.
- Swatches can reuse the catalog images the editor already loads (`useCatalogImages`) or the atlas frame.
- Risk: the draft history and dirty flag must treat a floor change like an item edit, or the save button stays off.

## Test plan
- Unit: `setFloor` (one full-room zone, replaces mixed zones, undoable); `currentFloor` (single, mixed, partial, none).
- Component: picker lists non-hidden floors, shows current, choosing marks dirty.
- Manual: change a room to carpet, save, reload; check the room detail and check-in maps.

## Notes / answers from Ming
- 2026-11-30 Ming: choose option S (one floor per room picked in the editor).
- 2026-11-30 Ming (batch 2026-11-30-2): "(b)" — Plan approved (2026-11-30, batch 2026-11-30-2). No merge approval given; questions answered by default (none changed). Batch questions 5–8: defaults.

## Handoff

### 2026-11-30 — claude — PLANNING (plan READY, waiting for approval)
- Agent calls: 1 (planner×1 sonnet, ~54k total, 34 tool uses)
- Done: fast-lane plan (no consult), batch 2026-11-30-2 with --plan-only; predicted tier medium.
- In progress / next: Ming answers the approval round (plan + "cho merge"), then `/run-batch --resume` builds it.
- Gotchas: build after SIM-074 merges (LayoutEditor.tsx side panel, copy/roomlayout.ts).

### 2026-11-30 — claude — DONE (waiting for Ming to merge)
- Agent calls: 2 this run (implementer×1 62k, reviewer×1 74k); with the earlier planner×1 sonnet 54k: 3 calls, ~190k total.
- Done: attempt 1 PASS (browser check of the real LayoutEditorPage + RoomMapSection in Playwright); PR #176.
- In progress / next: no "Merge approved" in batch 2026-11-30-2 → WAITING-MERGE; Ming merges #176, then `/run-batch --resume` closes the batch.
- Gotchas: floor harness in the session scratchpad `flr/`.
