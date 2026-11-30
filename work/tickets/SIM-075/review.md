# Review — SIM-075

## Attempt 1 — 2026-11-30
Verdict: PASS

Branch `claude/modest-allen-yru4g8`, diff `origin/main...HEAD` (the `-s ours` merge 88cbcc3 changes no files and was ignored).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1098 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1041 files, no violations"
- `pnpm test`: exit 0, "Test Files 403 passed | 1 skipped (404); Tests 4036 passed | 7 skipped (4043)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI-only; the ticket changes no server, SQL or migration code)

Browser check (the reviewer did this; impl-log says the implementer did not). A Vite build of the real `LayoutEditorPage`, plus
`RoomMapSection` driven by `useRoomLayout`, ran in Playwright Chromium against a mocked API. The catalog was `LIBRARY_ITEMS`
with these changes: `floor.wood` was renamed "Sàn gỗ" and `floor.carpet` "Thảm", `floor.carpet.alt` was hidden, and
`floor.lavender` had a custom image (a solid red PNG served from `/api/map-items/floor.lavender/art/s/image`). The harness is
in `/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/flr/` (`main.tsx`, `run.cjs`). No page errors and
no console errors.
- Mixed start (wood on the left half, carpet on the right half): a fieldset with the legend "Floor" and the status "Mixed".
  It shows 3 radios (Thảm, floor lavender, Sàn gỗ), none checked. The hidden `floor.carpet.alt` is not listed. All 3
  swatches are painted: carpet 221,221,221; lavender's custom image 255,0,0; wood 180,120,82. Map pixels: left 181,121,83
  (wood), right 221,221,221 (carpet). Save and Undo are disabled.
- Keyboard: focus on the first radio, then Space. Carpet is checked, both map halves turn 221,221,221, "Floor changed."
  appears, and Save and Undo are enabled. ArrowDown moves focus to lavender and checks it, and the map turns 255,0,0, which
  is the custom image.
- Undo once gives carpet back. Undo again gives the original mixed zones (left wood, right carpet), the status "Mixed"
  returns, and Save is disabled again.
- Click "Thảm", then "Save layout". The PUT body has `floors: [{sprite:"floor.carpet",x:0,y:0,w:12,h:8}]`, "Saved."
  appears and Save is disabled. After a reload the editor has carpet checked and the map is carpet.
- `RoomMapSection` with `useRoomLayout` after the save shows carpet at both sample points. The room detail page
  (`src/ui/seats/SeatsPage.tsx:76,227`) and the check-in page (`src/ui/checkin/CheckinPage.tsx:92,196`) both render this
  same `useRoomLayout` → `RoomMapSection` → `RoomMap` → `buildDrawList` path, and `buildDrawList` paints `layout.floors`
  (`src/lib/sprites/placement.ts:297`). The server returns the floor rows a layout uses, hidden ones included
  (`src/server/layout/layout.ts:195-205`). So the plan's assumption that "room detail and check-in already paint floors"
  holds, and no change was needed.
- Hidden current floor (start: one full-room `floor.carpet.alt` zone, hidden in the catalog): the zone is listed last as
  "floor carpet alt", it is checked, its swatch is painted, and the map paints it.
- Start with no floor zones: the status is "None" and nothing is checked. Choosing a floor enables Save, and Undo returns
  to "None".

### Acceptance criteria
- [x] Labelled "Floor" control that lists the catalog's non-hidden floors with name and swatch, and shows the current floor or "Mixed" / "None". Evidence: `FloorPicker.test.tsx` (4 tests), `floor-options.test.ts` (4 tests) and the browser check above (swatches painted, including the custom image).
- [x] Choosing a floor redraws the map over the whole room, marks the layout as changed, and undo restores the previous floors. Evidence: `editor-state.test.ts` › "floor action is dirty and undoable; …", `draft.test.ts` › `setFloor` cases, and the browser check (the map's pixels change, Save is enabled, and two undos give back the exact mixed zones).
- [x] After save and reload the room shows the chosen floor in the editor, the room detail map and the check-in map. Evidence: `save-plan.test.ts` › "changed floors are part of the saved layout payload", the browser PUT and reload, and `RoomMapSection` painting carpet (it is the shared path for both pages, cited above). Ming's hosted check stays below.
- [x] A room with several floor zones shows "Mixed", and choosing a floor replaces them with one zone. Evidence: `draft.test.ts` › "setFloor replaces several zones (mixed) with one", and the browser check (mixed start).
- [x] Resizing after choosing keeps the floor over the whole room. Evidence: `draft.test.ts` › "setFloor then resizeRoom keeps one full-room zone, new size" (15 x 10).
- [x] Works by keyboard and has an accessible name. Evidence: native radios in a `fieldset` with a `legend` (`FloorPicker.tsx:86-106`), and in the browser Space selects and ArrowDown moves and selects. `FloorPicker.test.tsx` › "disables every radio while frozen".

Ming verification after merge (copy into the PR):
- On the hosted app, change a real room to carpet, save and reload. Check that the editor, the room detail map and the check-in map show carpet. Check that a floor with a custom image shows that image as its swatch and on the map.

### Scope
- Every changed file is in the plan except `src/lib/layout-editor/save-plan.test.ts`. That file is not in the plan's
  "Files to create / modify" table, but the plan names it twice: in "Tests to write" (`save-plan.test.ts` › "changed floors
  are part of the saved layout payload") and in the verification table, row 3. The change is one import and one 9-line test
  that the plan asked for, so it is within the plan and acceptable under R4. It does not need an `Out-of-plan files` entry,
  so "none" in impl-log is correct.
- No High path is touched. `work/tickets/SIM-075/ticket.md` changes only the State row.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the new imports are ui → ui/lib and lib → lib only, and `check:layers` is clean.
- R4: see Scope.
- R5: the new logic has tests.
- D36: the copy is in `src/ui/copy/roomlayout.ts`.
- R2, R3, R6 and R7 do not apply (no schema, env, query or route changes).

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/roomlayout/LayoutEditor.tsx:84` calls `useAtlas()` a second time; `EditorCanvas.tsx:71` already calls it.
  The editor therefore fetches and decodes `office.png/json` twice (the browser cache usually absorbs this). You could pass
  the atlas down or lift the one call.
- The plan's Assumptions mention a short loading/error text in the picker that reuses the `palette.loading` /
  `palette.failed` copy. It was not added: while the catalog loads, the picker shows only the current floor, or just the
  legend. The "Add items" palette above it already shows that state, so this is minor.
- Native radio arrows commit a floor change on every press. Arrowing through 3 floors creates 3 undo steps. This is
  standard radio behaviour and acceptable.
- `floor-options.ts:20` appends a hidden or missing current floor after the catalog floors instead of in catalog order.
  This is fine, but the plan's file table said "sorted like the catalog".

### Follow-ups (out of scope)
- None.
