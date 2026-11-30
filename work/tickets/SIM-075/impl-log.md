# Impl log — SIM-075

## Attempt 1
Files touched:
- `src/lib/layout-editor/draft.ts`: `setFloor`, `currentFloor`. Required: pure logic (plan). Unknown/non-floor sprites are refused by the existing `checked` rules (`layout_unknown_sprite`), so no extra check.
- `src/lib/layout-editor/floor-options.ts` (new): `floorOptions`. Required: hidden-current rule, separate from `palette.ts`.
- `src/lib/layout-editor/editor-state.ts`: `floor` action, `"floored"` notice. Required: undo, dirty flag, status line (`EditorStatusLine` reads `copy.done[what]`, no change needed).
- `src/ui/roomlayout/FloorPicker.tsx` (new): fieldset/legend, native radios, swatch (custom image on canvas, else atlas frame via `FramePreview`).
- `src/ui/roomlayout/LayoutEditor.tsx`: memo lines, `useAtlas()`, picker block right after `<EditorInspector>`; floor options with custom images are added to the entries passed to `onArtEntries` so unplaced floors' images load (plan approach 6).
- `src/ui/copy/roomlayout.ts`: `editor.floor` block, `done.floored`.
- Tests: `draft.test.ts`, `floor-options.test.ts` (new), `editor-state.test.ts`, `save-plan.test.ts`, `FloorPicker.test.tsx` (new). A "Sàn gỗ" name is used.

Checks: format:check OK; typecheck OK; check:layers "1041 files, no violations"; build OK; test "Test Files 403 passed | 1 skipped; Tests 4036 passed | 7 skipped".
Not done: no browser run (Vite harness not used); swatch drawing and radio keyboard behaviour are untested beyond static markup. Plan assumption "room detail/check-in maps already paint floors" was not re-run locally.

Out-of-plan files: none.
Follow-ups: none.
Scope self-check: only plan files changed; no refactors; Palette.tsx/palette.ts untouched.
