Status: READY

# Plan — SIM-075: Choose a room's floor in the layout editor

## Scope summary
From `ticket.md` (Ming, 2026-11-30: option S, one floor for the whole room, chosen in the editor):
- "A 'Floor' control in the layout editor's side panel (near the room size controls): a list of the catalog's floor items (kind `floor`, not hidden), each with its name and a small swatch of its current art (custom image or sprite)."
- "Choosing a floor replaces the draft's floors with one full-room zone of that sprite. It is part of the draft: the map redraws at once, undo works like other edits, and it is saved with the normal layout save (no new API)."
- "'Mixed' when the layout has several zones or one that does not cover the room; 'None' when it has no floor." A hidden current floor keeps showing its name.
- Spec: LAY-01, LAY-03, LAY-05, LAY-07; D66, D67; D36 (copy in `src/ui/copy/roomlayout.ts`). No spec conflict (ticket states the validator already accepts any non-directional `floor` group sprite and the save path already sends `floors`).
- Out of scope: painting zones, new floor art or keys, the Map items page, the room form's `floor` text field, API/validator/schema.

Code facts checked (2026-11-30):
- `draft.ts:44,64` the draft carries `floors`; `resizeRoom` (`draft.ts:211-231`) already stretches a full-room zone, so criterion 5 needs no new code.
- `editor-state.ts:160-175` `applyEdit` commits to history, so undo and the dirty flag (`editorFlags`) follow once the new action uses it. `what` is a union at `editor-state.ts:34` and `:163`.
- `LayoutEditor.tsx:206-243` side panel: PlacePanel, Palette, EditorInspector (contains `RoomSizeForm`, `EditorInspector.tsx:110`), ShortcutList.
- `FramePreview` (`src/ui/mapItems/FramePreview.tsx`) draws an atlas frame; `thumbSprite` / `libraryFrameKey` (`src/ui/mapItems/map-item-art.ts:88,99`) give the frame key; `useAtlas` (`src/ui/roomlayout/useAtlas.ts`) loads the atlas.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The layout editor shows a labelled "Floor" control listing the catalog's non-hidden floor items with name and swatch; shows the current floor (or "Mixed" / "None"). | `FloorPicker.test.tsx` › "lists non-hidden floors with names", "marks the current floor", "shows Mixed", "shows None"; `floor-options.test.ts`; local run: Floor group visible in the side panel. |
| 2 | Choosing a floor redraws the map with that floor over the whole room, marks the layout changed, and undo restores the previous floors. | `draft.test.ts` › `setFloor` cases; `editor-state.test.ts` › "floor action is dirty and undoable"; local run: pick carpet, map redraws, Save enables, Undo restores wood. |
| 3 | After save and reload the room shows the chosen floor in the editor, room detail map and check-in map. | Covered by existing save path (`floors` in payload): `save-plan.test.ts` › new case "floor change is part of the layout save". Full flow is a manual local run (see Ming verification). |
| 4 | A room with several floor zones shows "Mixed"; choosing a floor replaces them with one full-room zone. | `draft.test.ts` › `currentFloor` mixed; `setFloor` replaces several zones. |
| 5 | Resizing after choosing keeps the floor over the whole room. | `draft.test.ts` › "setFloor then resizeRoom keeps one full-room zone" (uses existing `resizeRoom`). |
| 6 | Works by keyboard and has an accessible name. | `FloorPicker.test.tsx` › "is a labelled radio group" (fieldset + legend "Floor", native radio inputs so arrows/space work), "disabled while frozen". |

## Ming verification after merge
- On the hosted app, change a real room to carpet, save, reload; check the editor, the room detail map and the check-in map show carpet. Check a floor with a custom image shows its image as the swatch and on the map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/draft.ts` | Add `setFloor(draft, sprite, lookup?)` (one full-room zone `{sprite,x:0,y:0,w:draft.w,h:draft.h}`, run through `checked`) and `currentFloor(draft)` returning `{kind:"single",sprite}` / `{kind:"mixed"}` / `{kind:"none"}`. | Pure logic, tech notes. | no |
| `src/lib/layout-editor/draft.test.ts` | New cases. | R5. | no |
| `src/lib/layout-editor/floor-options.ts` (new) | Pure `floorOptions(catalog, layoutItems, currentSprite)`: catalog items with kind `floor` and not `hidden`, plus the current floor's item when hidden or missing from the catalog (layout rows win, as `names` does). Sorted like the catalog (already sorted). | Keeps hidden-current rule testable; separate file so it does not collide with SIM-074 edits to `palette.ts`. | no |
| `src/lib/layout-editor/floor-options.test.ts` (new) | Tests. | R5. | no |
| `src/lib/layout-editor/editor-state.ts` | New action `{ type: "floor"; sprite: string }` (guard `frozen`; no-op if `currentFloor` already single with that sprite; else `applyEdit(state, setFloor(...), "floored")`); add `"floored"` to both `what` unions. | Undo, dirty flag, notice. | no |
| `src/lib/layout-editor/editor-state.test.ts` | New cases. | R5. | no |
| `src/ui/roomlayout/FloorPicker.tsx` (new) | `<fieldset>` with `<legend>` "Floor", radio per option: swatch + name; a "Mixed"/"None" status line when no radio matches. Props: `options`, `current`, `disabled`, `atlas`, `catalogImages`, `onPick(sprite)`. Swatch = custom image drawn on a small canvas via `catalogImages.source(itemImageId(key,"s"), imageVersion)` when `art.s.hasImage`, else `FramePreview` with `thumbSprite(item) ?? libraryFrameKey(item,"s")`; blank box when neither is ready. | The control. | no |
| `src/ui/roomlayout/FloorPicker.test.tsx` (new) | Static-markup tests (pattern of `LayoutEditorViews.test.tsx`). | R5. | no |
| `src/ui/roomlayout/LayoutEditor.tsx` | Compute `currentFloor(draft)` and `floorOptions(...)` with `useMemo`; render `<FloorPicker>` as ONE new JSX block directly after `<EditorInspector .../>` (before `<ShortcutList />`); call `useAtlas()` here. Include floor options with a custom image in the entries passed to `onArtEntries` (so `useCatalogImages` loads their images) only if the existing loader cannot otherwise reach them (see Approach 6). | Wires the control. Hotspot with SIM-074. | no |
| `src/ui/copy/roomlayout.ts` | Add `editor.floor` (`heading: "Floor"`, `mixed: "Mixed"`, `none: "None"`, `current` (sr text), `swatchLabel(name)`), and `done.floored: "Floor changed."`. | D36. | no |

## Data model / migration
None.

## API contract
None (the normal layout save already sends `floors`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `draft.test.ts` › `setFloor` replaces one zone with a full-room zone of the sprite | criterion 2 |
| `draft.test.ts` › `setFloor` replaces several zones (mixed) with one | criterion 4 |
| `draft.test.ts` › `setFloor` on a room with no floors adds one | edge: none |
| `draft.test.ts` › `setFloor` rejects an unknown or non-floor sprite (e.g. `desk.single`, a directional sprite) and leaves the draft unchanged | validator rule via `checked` |
| `draft.test.ts` › `setFloor` then `resizeRoom` keeps one full-room zone, new size | criterion 5 |
| `draft.test.ts` › `currentFloor`: single full-room, several zones, one partial zone, none | criterion 1/4 |
| `floor-options.test.ts` › only `floor` kind and not hidden; hidden current floor is kept; current floor missing from catalog is kept via layout row; non-floor kinds excluded | hidden rule, D67 |
| `editor-state.test.ts` › `floor` action marks dirty, enables save, undo restores previous floors | criterion 2 |
| `editor-state.test.ts` › `floor` action with the same single floor is a no-op (no history entry, not dirty) | avoids false dirty |
| `editor-state.test.ts` › `floor` action ignored while saving or read-only | frozen guard |
| `save-plan.test.ts` › changed floors are part of the saved layout payload | criterion 3 |
| `FloorPicker.test.tsx` › lists options with names, current is checked, "Mixed" and "None" shown, legend "Floor", all radios disabled when `disabled` | criteria 1, 6 |

Include Vietnamese diacritics in one floor-name test string (Domain focus), e.g. a catalog floor named "Sàn gỗ".

## Approach
1. `draft.ts`: add `setFloor` and `currentFloor`. `setFloor` returns `checked({...draft, floors:[{sprite,x:0,y:0,w,h}]}, lookup)`; confirm in `src/lib/validate/layout.ts` that an unknown sprite is refused (else add an explicit `spriteInfo(sprite)?.group === "floor"` check inside `setFloor`, not in the validator). `currentFloor`: `floors.length===0` is none; exactly one zone with `x=0,y=0,w=draft.w,h=draft.h` is single; everything else is mixed.
2. `floor-options.ts`: pure filter described above.
3. `editor-state.ts`: add the `floor` action and `"floored"` notice; check the status-line component (`EditorViews.tsx`, `EditorStatusLine`) renders `done.floored` from copy, and add the copy key.
4. Copy in `roomlayout.ts` (D36).
5. `FloorPicker.tsx`: pure presentational, radios inside a fieldset (native keyboard, accessible name from legend); swatch `aria-hidden` (the name text labels the radio). Use tokens already used in `Palette.tsx` for row styling.
6. Swatches for custom images: `useCatalogImages` only loads images for entries given by `onArtEntries` (placed items). If a floor with a custom image is not yet placed, add its `ItemArtEntry` (key, dir `s`, `imageVersion`) for the displayed options to the entries list in `LayoutEditor.tsx`; read `ItemArtEntry` at `src/lib/sprites/item-art.ts:16` for the exact shape. If this grows the diff beyond the budget, fall back to the atlas frame for the swatch and record the custom-image swatch as a follow-up in impl-log (the map itself still draws custom floors via the existing art path).
7. `LayoutEditor.tsx`: wire as in the file table. R1: only `src/ui` and `src/lib` imports; no server code. R5: run format, typecheck, check:layers, test, build.
8. Expected size: about 250-300 changed lines including tests; within one cycle.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- Builds on SIM-074 (search box in the "Add items" palette, `src/ui/roomlayout/Palette.tsx`, plan at `work/tickets/SIM-074/plan.md` once written; not available when this plan was written). Both tickets edit the editor side panel in `src/ui/roomlayout/LayoutEditor.tsx`. SIM-075 runs after SIM-074 in batch 2026-11-30-2, so branch from `main` after SIM-074 is merged, or rebase `ticket/SIM-075` onto SIM-074's branch if it is not merged yet. To avoid conflicts: SIM-075 adds only (a) hook/memo lines near the existing `groups` memo, and (b) one new JSX block after `<EditorInspector />`; it does not touch the `<Palette ...>` props, `Palette.tsx`, `palette.ts` or `palette.test.ts` (hence the separate `floor-options.ts`). If SIM-074 changes the order or wrapper of side panel children, keep the picker right after the inspector. The implementer re-reads `LayoutEditor.tsx` lines 206-243 after the rebase because line numbers will have moved.
- SIM-072 / SIM-073 (check-in page, room detail tabs, `RoomMapSection` / `ZoomControl`) are built in parallel by another session. SIM-075 does not edit `RoomMapSection*`, `ZoomControl*`, `RoomMap*` or the check-in files. The only shared file risk is `src/ui/copy/roomlayout.ts` (they may add copy); add the `floor` block and `done.floored` as separate small hunks to keep the rebase trivial.
- `src/ui/copy/roomlayout.ts`, `editor-state.ts`, `LayoutEditor.tsx` are hotspots; no High path is touched, so no Ming plan-approval gate (policy `high-paths+P1`; this ticket is P2).
- "Room detail map and check-in map show the floor" needs no change: they already paint `layout.floors` (assumed from the ticket's statement that the save path sends `floors`; implementer confirms with one local run).
- The 64-zone limit and the `floor` group rule are enforced by the existing validator, so `setFloor` produces at most one zone.
- A floor option whose catalog row is not yet loaded (`palette.status` loading/error) shows only the current floor, if any; the picker shows the palette's loading/error state through the options being empty and a short status text reusing `palette.loading` / `palette.failed` copy.

## Blocking questions
None blocking. Questions for Ming, each with the default the plan uses:
1. Should choosing a floor in a room that is "Mixed" ask for confirmation before it replaces the zones? Default: no confirmation; undo is available (matches ticket: "choosing a floor replaces them").
2. Should a hidden floor that is the room's current floor stay selectable in the list? Default: yes, shown with its name as the current choice; once another floor is picked it disappears from the list (D67: hidden items are not offered).
3. Swatch for a floor with a custom image: show the custom image (default) or always the library sprite? Default: custom image, with the sprite as fallback while the image loads.
4. Where in the panel? Default: directly under the selection/size inspector. Move above "Add items" if Ming prefers it near the top.

## Split proposal
None.
