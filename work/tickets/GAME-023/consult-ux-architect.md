# Consult — ux-architect (GAME-023)

## Findings

Read-only consult for GAME-023. I read the ticket, VIS-07, `src/ui/characters/*`, the validator, the template geometry, the POST route and GAME-022.1. I did not read the style guide or `src/ui/copy/characters.ts`.

**Branch conflict (flag first).** `work/tickets/GAME-023/ticket.md` line 17 says branch from and PR into `feature/change-game-ui`. CLAUDE.md (D144) says GAME tickets branch from and PR into `main`. GAME-022.1 already says `main`. Per CLAUDE.md the ticket line is stale, so use `main` and fix the line at plan time. Ming's context for this consult also says `main`.

**What exists:**
- The shared validator `validateWardrobeSheet({slot, recolourable, width, height, data})` is pure, takes decoded RGBA, and returns:
  - `ok: true`, or
  - `ok: false` with a code of `wrong_size`, `missing_frame`, `background_not_transparent` or `no_index_colours`.
  - `cells` is set only for `missing_frame` and `background_not_transparent`. It holds labels like `walk.e.2`, `s`, `stand.n`.
- `wardrobeTemplate(slot)` gives width, height and cells (`rect`, `label`, `required`). Cell labels are the same text the template PNG shows. Headwear and face have 1 row (s, e, n, w). Top and outfit have 7 rows. The `w` column is optional.
- Static templates are at `public/wardrobe-templates/{top,outfit,headwear,face}.png` (plus `.json`). The download can be a plain `<a href download>`. It needs no fetch and no bearer.
- `WARDROBE_LIMITS`: `sheetBytes` 65536, `perSlot` is `CHARACTER_OPTION_LIMITS.perList`, `name` 40.
- Server create is `POST /api/wardrobe-items?slot&name&recolourable&hairMode&licence=confirmed`. The body is raw `image/png` and the tier is admin.
  - 422 codes: `image_too_large`, `image_not_png`, `invalid_option`, `licence_not_confirmed`, `wrong_size`, `missing_frame` (with `error.cells`), `background_not_transparent` (with `cells`), `no_index_colours`.
  - The per-slot cap code is not visible in the route. I have not read `createWardrobeItem` in `src/server/wardrobe/sheet`.
- Replace is `PUT /api/wardrobe-items/[id]/sheet` (GAME-022.1, still PLANNING). It takes raw PNG plus `licence=confirmed`. The slot and `recolourable` come from the stored item and cannot change.
  - Its refusals are 404, 422 `not_allowed` (builtin) and 409 `image_changed`.
  - UI work on replace is blocked on, or has to stub, that route. The client code needs the final response shape and query name from GAME-022.1.
- `wardrobe-api.ts` has `load`, `patchItem` and `reorderItems`, all through `apiCall` and a result type that never throws. It has no create or replace yet. Both need a raw-body variant, because the existing `send` helper always sets JSON headers and `JSON.stringify`s the body.
  - `apiCall` is imported from `../mapItems/map-items-api`. Check how it reads error bodies. `cells` must survive in the failure result, or the server-side cell names are lost.
- `ItemList` rows (rename, hide, move, preview) disable preview via `canPreviewItem`. That returns false for an uploaded item (`builtinKey === null`), and the row shows `copy.items.noPreview`.
- `CharacterPreview` and `PreviewCanvas` draw from the shared sprite atlas (`Atlas = {manifest, image}`), keyed by frame keys. `lookWithItem` returns the base look unchanged for `builtinKey === null`. So the current preview pipeline cannot show a local file.
- The frame key scheme is in `itemKeys`/`itemKeyPrefix` in `src/lib/sprites/wardrobe.ts`: `avatar.top.<id>.stand.s`, `.walk.<d>.<i>`, `.sit.<d>`, `.type.<d>.1`, `.trans.<d>`. Headwear has s, e, n only, and `w` is the mirrored `e`.
- The template has one `type` frame (`type.<d>.1`) and no `trans` cell. The preview must define its fallback for those.

## Recommendations

1. **Architecture and layers (R1).**
   - Add `src/ui/characters/ItemUpload.tsx` (the view, plus a Dialog or Card section).
   - Add `item-upload-state.ts` (a reducer or pure state machine).
   - Add `sheet-decode.ts` for the browser decode.
   - Add `LocalSheetPreview.tsx`.
   - Extend `wardrobe-api.ts` with `create` and `replaceSheet`.
   - Put all strings in `src/ui/copy/characters.ts` (D36).
   - Import the validator and template only via `@/lib/...`. UI → lib is allowed. Do not import `src/server/**`.
2. **Pre-check pipeline.** Run these in order and stop at the first failure.
   - Size check: `file.size > WARDROBE_LIMITS.sheetBytes` gives "That file is X KB. The limit is 64 KB." Use the constant, not a literal.
   - Type/header check: read the first 8 bytes for the PNG signature. If `acTL` appears before `IDAT`, refuse it as an APNG, which the server also refuses. Reuse an existing lib PNG parser if `parsePng` is exported from `lib`. It is mentioned in GAME-022.1, so grep for it. Otherwise keep the check minimal.
   - Decode: `createImageBitmap(file)` (fallback: Image + object URL). Then draw to a canvas and `getImageData`. Use `colorSpaceConversion:'none'` and `premultiplyAlpha:'none'` so the pixels match the server's. Without them a recolour index colour can drift and falsely fail `no_index_colours`.
   - Validate: `validateWardrobeSheet`.
   - A decode failure shows "This is not a readable PNG".
   - Re-run the pre-check whenever slot or recolourable changes after a file is chosen. Both change validity. Keep the decoded RGBA in state so the file is not re-read.
   - Keep the file bytes (the `File`) and send them as they are. Never re-encode the canvas.
3. **Error text naming cells.** Map codes to copy. `missing_frame` becomes "Missing frames: walk.e.2, sit.n. Draw something in every required cell." Cap the displayed list (for example 6, then "and N more") but keep the full list for screen readers. `background_not_transparent` says that cells filled edge to edge look like an opaque background. Optionally add a template-grid overlay that highlights the offending cells (rects come from `wardrobeTemplate`). It is not required. The text is the baseline. Reuse the same copy for server 422 `cells`, so client and server messages are identical.
4. **Preview from the local file (the main design gap).**
   - Do not extend the global atlas. Build a throwaway `Atlas`-like source from the decoded sheet: slice each template cell into a frame under keys from `itemKeys({id:"preview", slot})`. Compose it with the sample character and the existing base atlas.
   - A cleaner option is to make `PreviewCanvas` accept a frame-source function. Prefer the minimum change that keeps the existing tests green. Decide this at plan time and keep the `lookWithItem` path untouched for built-ins.
   - Poses to show: every direction (s, e, n, w) times stand, walk 0–3 (animated or a strip), sit and type, each at 1× and 2×. Mirror `w` from `e` for headwear. For an empty optional cell (`w` and so on), fall back to the base layer or the mirrored frame, as VIS-01 says.
   - `trans.<d>` has no template cell. Say how the preview gets it (probably it is not drawn in the preview).
   - Show a recolourable item with the sample's shirt and pants hexes (OQ-98). Add a small "Shown with sample colours" caption.
   - Animation: walk loops should respect `prefers-reduced-motion`. Under reduced motion show a static strip of frames, not a loop. Provide a Pause control if you animate.
   - Revoke object URLs and close the `ImageBitmap` on replace or unmount.
   - The preview can only run after a successful pre-check. Offer a preview anyway for a `no_index_colours` failure? No. Keep it simple: preview only on valid sheets.
5. **Form.**
   - Slot: radio group or segmented control (reuse `FilterChips` or the existing field kit). Changing the slot clears `hairMode` and, for headwear/face, clears `recolourable`, and re-validates.
   - Recolourable: a checkbox shown only for top/outfit.
   - Hair mode: a required select or radio (`full | trim | hidden`) shown only for headwear. Add one-line help for each mode.
   - Name: `DialogField`, `maxLength=WARDROBE_LIMITS.name`, trimmed, required. Reuse the rename rules from `renamePlan`.
   - Licence: a required checkbox with text like "I have the right to use this art in my organisation's wardrobe." Add a link or note if there is a licence document (D45). The Save button is `disabled` until: slot, valid sheet, name, hair mode if headwear, and licence are all set, and no request is in flight. The server also refuses it (`licence_not_confirmed`), so both layers hold.
   - Use "Add item", not "Upload", on the button, or keep ticket wording ("Upload") consistently. Pick one.
6. **Replace flow.** Put a "Replace sheet" button on uploaded rows only (`builtinKey === null`). It opens the same dialog in replace mode:
   - The slot and recolourable are fixed (read-only, explained as "Replace keeps the slot and colour type").
   - No name and no hair mode.
   - The licence checkbox is required again (the API requires `licence=confirmed`, and the audit stores it).
   - After success, reload the list and tell the Admin "Open maps show the new sheet at the next layout load".
   - Handle 409 `image_changed` with "Another Admin replaced this sheet. Reload and try again", then reload the list.
   - Handle 404 by removing the row and reloading.
7. **Per-slot cap.** Before opening the form, count `itemsOf(dto, slot).length` (hidden items included, matching the server cap) against `WARDROBE_LIMITS.perSlot`. If the count is at the cap, disable "Add item" for that slot and show "This slot has N items, the limit. Hide or reuse an item; items are never deleted." Also map the server's cap code in `itemErrorMessage`. Find the exact code in `src/server/wardrobe/sheet.ts`; I did not read it. Also handle the race where another Admin fills the slot: show the cap message after the 422/409 and reload.
8. **States.**
   - Idle: the file input shows "No file chosen".
   - Checking: `aria-busy`, with the name of the file.
   - Invalid: an error list.
   - Valid: preview plus "Ready to save".
   - Saving: the button shows a busy label and every field is disabled.
   - Saved: close the dialog, reload the list, focus the new row, announce "Added X".
   - Failure: a message that keeps the form data. Do not clear the file on a network error, so retry works.
   - Atlas load failure: reuse `copy.preview.unavailable` for the base character, and still allow the upload with a warning (the pre-check does not need the atlas).
   - Admin-only: show the controls only when `canManageCharacters`. The page is already tier-gated, and the POST is admin-tier.
9. **Accessibility.**
   - Native `<input type=file>` with a visible `<label>`. Do not hide it behind a custom div. If styled, use the kit's Button that calls `input.click()` while keeping the native input focusable.
   - Use a real `<form>` so Enter submits. Esc closes a dialog and returns focus to the opener. Reuse the `EntityFormDialog` pattern (a focus trap and focus return are already built, so check it).
   - Announce validation results in a single polite or alert live region, containing a summary ("3 problems") followed by the list. The `role="alert"` pattern is already used in `ItemList`, so follow it. After a failed Save, move focus to the error summary or the first invalid field. Use `aria-invalid` and `aria-describedby` on the file input and fields.
   - Each preview canvas needs a descriptive `aria-label` ("Walk, facing east, 2×"). Make the preview a labelled `<section>` or `<figure>` with a text caption. Decorative duplicates (such as the 1× copy of the same pose) can use `decorative`.
   - Do not use colour alone for errors (an icon or the word "Error"). Visible focus rings come from the kit. Target size is at least 24px for the kit buttons.
   - Respect `prefers-reduced-motion` (see above).
10. **Styling.** Use the clean UI kit and tokens only (`Button`, `Card`, `Pill`, `DialogField`, `FilterChips`). No pixel-art chrome (D133/D52). The preview stage reuses the dotted stage from `CharacterPreview`. Use no new colours or raw hexes.
11. **Tests (R5, Vitest, light).**
    - Pure state: valid and invalid transitions, a slot change clearing hair mode, and the Save-enabled predicate (licence, name, hair mode).
    - Copy/mapping tests for each code.
    - A pre-check test on synthetic RGBA (build a buffer from the template rects: a valid sheet, a missing cell, a filled background, no index colours). The validator test files give fixtures. jsdom has no real PNG decode, so inject the decoder (a `decode: (file) => Promise<{width,height,data}>` dependency, as `LoadDeps` does in `loadAtlas`).
    - API: `create` and `replaceSheet` build the right query, send the raw body with `content-type: image/png`, and surface `cells`.
    - View: a render test for the disabled Save and the licence toggle.

## Risks

- Preview pipeline: the existing atlas-based pipeline cannot show a local sheet. This is the largest part of the M-size estimate, and the plan should size it first.
- Browser and server pixel mismatch: canvas colour management or premultiplied alpha can alter semi-transparent pixels and index colours, so the browser says OK and the server refuses (or the reverse). Mitigate with the decode options above, and show server `cells` errors with the same copy anyway.
- GAME-022.1 is not merged. Replace code cannot be verified end to end until it lands. The ticket says "same batch", so order the work after it or stub the client behind the final contract.
- Cap handling: `perSlot` counts hidden items. Counting visible items only would give a false "room available".
- No PNG decode in jsdom, so view tests need an injected decoder.
- The ticket's branch line contradicts D144 (see Findings).
- The ticket's AC says "Preview … in every pose". Template has no `trans` and one `type` frame, so "every pose" has to be defined as "every template cell".
- Memory and cleanup (ImageBitmap and object URLs), and a stale-request race if the file changes during decoding. Track a request counter and ignore stale results.

## Open questions

1. Branch: confirm `main` (D144) and fix line 17 of the ticket.
2. Does the preview animate walk and type, or show a static strip? The AC says "every pose". My suggestion: a static grid of every cell at 1× and 2×, plus an optional animated walk with reduced-motion handling.
3. What is the exact per-slot cap error code and the replace response shape in GAME-022.1?
4. Is a licence document or link available for the confirmation text (D45)? Otherwise use plain wording.
5. Does the shared `PreviewCanvas` get a frame-source extension, or do we write a separate local-sheet canvas? The second leaves the existing tests untouched.
6. Should an uploaded item be wearable-previewable from the list afterwards (the `canPreviewItem` false case)? That needs fetching the sheet behind the bearer, so it is probably a follow-up, not GAME-023 (R4). The ticket's manual test, "upload an item and wear it", only needs the member picker, which is explicitly out of scope (the picker is out of scope, but the item does appear there only if the picker already reads uploaded items).

Relevant files:
- `/home/user/simap/work/tickets/GAME-023/ticket.md`
- `/home/user/simap/work/tickets/GAME-022.1/ticket.md`
- `/home/user/simap/src/lib/validate/wardrobe-sheet.ts`
- `/home/user/simap/src/lib/sprites/wardrobe-template.ts`
- `/home/user/simap/src/lib/sprites/wardrobe.ts`
- `/home/user/simap/src/lib/wardrobe/types.ts`
- `/home/user/simap/src/lib/validate/wardrobe-upload.ts`
- `/home/user/simap/src/app/api/wardrobe-items/route.ts`
- `/home/user/simap/src/ui/characters/wardrobe-api.ts`
- `/home/user/simap/src/ui/characters/ItemList.tsx`
- `/home/user/simap/src/ui/characters/CharacterPreview.tsx`
- `/home/user/simap/src/ui/characters/characters-state.ts`
- `/home/user/simap/src/ui/portal/PreviewCanvas.tsx`
- `/home/user/simap/public/wardrobe-templates/`
