# Consult — ux-architect — SIM-119.6b

**Findings**
- `EditorToolbar.tsx` is a single flex row: Back, Undo, "Generate with AI" (tonal sm Button), spacer, "Unsaved", Save. Helper or reason text goes in a `<p id=... className="text-label text-text-secondary">` below, wired with aria-describedby.
- Copy lives in `src/ui/copy/roomlayout.ts` (`editor` block). The AI copy is separate in `layout-ai.ts`.
- `src/ui/copy/api.ts` already maps `image_too_large` and `image_invalid`. Reuse them, but the 2 MB and 2,048 px limits need floor-plan wording.
- Dialog pattern: `src/ui/rooms/DisableRoomDialog.tsx`.

**Recommendations**
1. **Placement.** Add a "Floor plan" tonal sm button after "Generate with AI", before the spacer. Put Save alone at the far right. It opens a small popover or dialog panel (DisableRoomDialog style).
   - Put the file input, thumbnail or status, Replace, Remove, opacity and helper text in that panel.
   - Put only the **Show floor plan** toggle (a `role="switch"` button, `aria-checked`) directly in the toolbar. It appears only when an image exists. It is per browser, so use component state or `localStorage` (try/catch). Default is shown.
2. **Upload.**
   - With no image, the panel shows "Upload image". The input uses `accept="image/png,image/jpeg"`.
   - Downscale in the browser with the existing canvas helpers. Show "Uploading…" with `aria-busy`.
   - On success, refresh `planImage` and the blob URL, and keep the toggle on.
   - Map 422 `image_too_large`, `image_invalid` and a decode failure to inline `role="alert"` text in the panel. Nothing in the layout changes.
3. **Replace.** Same input, no confirmation. It is non-destructive to the layout and the Admin has just chosen a file.
4. **Remove.** Needs confirmation: "Remove the floor plan? The AI dialog will no longer be able to use it." Buttons are Remove and Cancel. The confirmation is a small dialog.
5. **Opacity.** `<input type="range" min=0 max=100 step=10>` with a visible label and "%" value (`aria-valuetext`). Update locally while dragging and send PATCH on release (debounced). On PATCH failure, revert and show an inline error. Disabled while the toggle is off.
6. **States.**
   - Empty: "No floor plan yet."
   - Loading: "Loading floor plan…" in the panel. It never blocks editing.
   - Error: "Floor plan could not be loaded" as a `role="status"` line in the panel and, when the toggle is on, next to the toolbar button. Include a Retry button.
7. **Helper text.** "PNG or JPEG, up to 2 MB. Export a PDF plan to PNG or JPEG first. The image is a reference for Admins only."
8. **Accessibility.**
   - The toggle and the buttons are keyboard operable with visible focus.
   - The panel traps focus and Esc closes it.
   - The canvas image is decorative, so it has no alt text and takes no pointer input.
   - Announce upload and remove results through one live region.

**Copy keys** (`roomlayout.editor.floorPlan`)
- `button`, `title`, `show`
- `upload`, `replace`, `remove`, `uploading`
- `removeConfirmTitle`, `removeConfirmBody`
- `opacity`
- `empty`, `loading`, `loadError`, `retry`, `helper`
- `errors.{image_too_large, image_invalid, decode, network}`

**Risks**
- The Retry button and the load error depend on how `apiFetch` surfaces a failed GET.
- The Remove confirmation wording mentions AI, but the AI dialog wiring (SIM-119.6e) is out of scope. Keep the sentence general if that is a problem.

**Open questions**
- Does the Admin want a live preview of opacity while dragging? Recommended: yes, locally.
