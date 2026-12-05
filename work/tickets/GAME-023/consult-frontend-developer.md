# Consult — frontend-developer (GAME-023)

## GAME-023 consult (frontend, read-only)

### Findings

1. **Wrong branch in the ticket.** The ticket still says "branch from and PR into `origin/feature/change-game-ui`". Per D144 and CLAUDE.md the base is `main`. The orchestrator should fix the Track line. Spec VIS-07 text is as quoted in the GAME-022 plan.

2. **GAME-022 backend is merged and has a fixed contract.**
   - `POST /api/wardrobe-items?slot&name&recolourable&hairMode&licence=confirmed` takes a raw `image/png` body of at most 64 KB (`WARDROBE_LIMITS.sheetBytes = 65536`, already in `src/lib/wardrobe/types.ts`). It returns 201 with a `WardrobeItemDto`.
   - 422 codes: `invalid_option`, `licence_not_confirmed`, `image_not_png`, `image_too_large`, `image_bad_size`, `missing_frame` + `cells`, `background_not_transparent` + `cells`, `no_index_colours`. Other refusals are 409 `option_limit` and 502/503 (`drive_error`, `images_unavailable`).
   - `cells` is only in the response body. `apiCall` in `src/ui/mapItems/map-items-api.ts` and `CharactersResult` probably drop it. This needs checking before relying on it. The client-side pre-check normally catches these cases first, so the server `cells` are a fallback. Still, widen the result type if it is cheap, otherwise show the generic message.
   - `GET [id]/sheet` serves any uploaded item of the caller's org. Hidden items are included. It sends an ETag and `private, no-cache`, and needs the bearer token, so it cannot be used as `<img src>`. Use `apiFetch` → blob → `createImageBitmap`. Follow `useDeviceTypeImages` / `useMapItemImages` (object URL, revoke on cleanup).
   - `WardrobeItemDto` has no `image_version`. After a replace, reload the list and refetch the sheet. Cache by `id` and drop the entry after a replace.

3. **The preview is the hard part of AC 2. The existing preview cannot draw uploaded items.**
   - `canPreviewItem` returns false when `builtinKey === null`, and `lookWithItem` returns `base` unchanged for an uploaded item. The Preview button is disabled with "noPreview" copy.
   - `PreviewCanvas` and `tintedFrame` (`src/ui/roomlayout/paint.ts`) draw from `Atlas = { manifest, image: HTMLImageElement }`, keyed by frame name. Recolour goes through `remapRgba(INDEX_COLOURS → rampFor(hex))` and is cached per `atlas.image`.
   - The upload preview should therefore use a draft Atlas built from the picked sheet:
     - Build `manifest.frames` from `wardrobeTemplate(slot).cells`, with `key = item key + "." + suffix` and `x,y,w,h` from `rect`.
     - Set `image` to an HTMLImageElement made from the picked file (object URL). `tintedFrame` calls `drawImage(atlas.image, …)` and `tintCaches` is a WeakMap on that image, so an `HTMLImageElement` is required. Do not use a canvas or ImageBitmap without checking.
     - Then reuse `previewOpsOfLook` / `samplePreview` with a look whose item key points at the draft keys, so the base-body atlas and the draft atlas have to be drawn together. Check how `previewOpsOfLook` resolves frames. The `sprites/character.ts` grep for `builtin|image|sheet|wardrobe` matched nothing, so frame naming and layer composition are not in that file. The implementer must find where item frame keys are composed, for example `src/lib/character-look/` and `pixel-look-preview`. I did not read these files.
     - The base body layers come from the real office atlas and the item layers from the draft atlas. `PreviewCanvas` takes one `atlas`, so either extend `Boxed` ops with an optional source atlas or add a small `DraftPreviewCanvas`. A merged atlas is not feasible without compositing both images into one canvas.
   - This is also the same machinery GAME-025-style member rendering needs, so keep it in a pure helper (`draftItemAtlas(slot, key, image)`) and unit-test the manifest.
   - "Every direction and animation at 1× and 2×" means a grid of canvases:
     - directions s, e, n, plus w when it was supplied; for `w` frames that are missing, show how the renderer falls back (probably mirrored from `e`);
     - poses stand, walk 0–3 (animated or as a strip), sit, type;
     - scales 1× and 2×.
   - For headwear and face the rows are just the direction. Show them on the sample in each direction, with the `hairMode` selector (full/trim/hidden) affecting the draw.
   - Static strips are enough for tests and accessibility. Optionally add an animate toggle for the walk cycle, and respect `prefers-reduced-motion` by not auto-playing.
   - "In every pose" (AC 2) needs a sample character with the item on it per pose. For an outfit, tint with sample shirt and pants. For a recolourable top, use the selected sample shirt colour.

4. **Browser pre-check.**
   - `validateWardrobeSheet` is pure and takes `{slot, recolourable, width, height, data}`.
   - Steps:
     1. `file.size > 65536` → too large (reuse the `checkMapItemImage` pattern).
     2. `parsePng(bytes)` from `@/lib/validate/png` (rejects non-PNG and APNG).
     3. Check the size equals `wardrobeTemplate(slot).width/height` before decoding.
     4. Decode with `createImageBitmap(blob)` → `OffscreenCanvas` or `<canvas>` `getImageData` with `colorSpaceConversion: "none"` and `premultiplyAlpha: "none"`.
   - **Risk:** canvas decode can alter pixels. Premultiplied alpha, colour management and `willReadFrequently` can change RGB values where alpha is partial, and the exact index-colour match needs exact RGB at alpha 255. The index check only reads alpha-255 pixels, so it should be safe. If a browser mismatches, the server stays authoritative. Treat the browser check as advisory: if the browser says OK, send, and the server may still refuse.
   - Do not let `createImageBitmap` failure silently pass. Report it as `image_not_png`.
   - Add a state function `checkSheetFile(file, slot, recolourable)` returning `{ok, bytes, rgba, width, height}` or `{ok:false, code, cells?, px?}`. It is node-testable by injecting a decoder (`decode: (bytes) => Promise<{width,height,data}>`), as `photo-canvas.ts` does with its deps.
   - Show the expected size per slot (160×336 for top/outfit, 160×48 for headwear/face, from `wardrobeTemplate`) and the offending cell labels in the message.

5. **Replace dependency (GAME-022.1, not merged).** Recommendation: **ship create-only and make replace a thin follow-up inside GAME-023's structure, without blocking.**
   - Preferred: build everything (checker, preview, form) as a shared `SheetUploadForm` with a `mode: "create" | "replace"` prop. GAME-023 ships create plus the whole preview/check flow. The "Replace sheet" button is added only if 022.1 is on `main` when GAME-023 is implemented, because the contract is already fixed: `PUT /api/wardrobe-items/[id]/sheet?licence=confirmed`, raw PNG, 200 `WardrobeItemDto`, 404, 422 `not_allowed` (builtin), 409 `image_changed`.
   - Do not hardcode a call to an endpoint that returns 405 on `main`. Replace is in the ticket scope list, so if 022.1 is not merged, record "replace UI" as a follow-up (e.g. GAME-023.1) rather than shipping a button that fails. Ming's AC list is satisfied by create alone only if the orchestrator agrees to move "replace sheet" out; flag it to Ming.
   - In either case, replace must disable the Replace button for builtin rows (`builtinKey !== null`) and use the stored slot and `recolourable` (no recolour change, per D-J). The replace form should not show the slot, name or recolourable fields.
   - On `image_changed` (409), reload and show the stale-list message, as `artOutcome` does.

6. **Where it fits the existing UI.**
   - `CharactersView` already has a pure `ItemsViewProps`. `CharactersPage` holds `useLoaded(wardrobeApi.load)`, a `write` lock for items, and `itemPick`.
   - Add `createItem(query, bytes)` and, later, `replaceSheet(id, bytes)` to `createWardrobeApi`. `call()` currently sends JSON; add a raw-bytes variant with `content-type: image/png` and `URLSearchParams` (names with Vietnamese diacritics encode fine).
   - Follow the SIM-036.5 UI pattern (`map-item-image.ts`: check → `artErrorMessage` → `artOutcome`). Make a `wardrobe-upload.ts` with `checkWardrobeSheet`, `uploadErrorMessage(code, slot, cells)`, `uploadOutcome(result)`.
   - Likely a dialog (`EntityFormDialog` / `DialogField` are already used by `ItemList`) opened from a per-slot "Upload item" button in `ItemList`'s header row. The form has these parts:
     - slot (select);
     - name (max 40, `WARDROBE_LIMITS.name`);
     - recolourable checkbox (only for top and outfit);
     - hair mode select (only for headwear, required);
     - "Download template" link to `/wardrobe-templates/<slot>.png` (and the `.json`);
     - file input;
     - licence checkbox;
     - Upload button, disabled until the file passes the checks, the name is valid, and the licence is ticked;
     - the preview panel.
   - Disable Upload while a request is in flight. A retry after a network failure can duplicate an item (accepted in the GAME-022 plan), so keep Upload disabled until the response arrives. After success, reload the items and close.
   - The licence copy must say who is confirming and what they confirm: "I have the right to use this art in my organisation." The wording is a legal confirmation (D45), so keep it exact and quote it in the plan for Ming.
   - After upload, an uploaded item still shows "no preview" in `ItemList` (`canPreviewItem` false). That is a visible regression-looking gap. Either extend the list preview to use the fetched sheet (reuse the same draft-atlas helper, with the sheet fetched by GET) or add a note. It would be sensible to extend `canPreviewItem` for uploaded items in this ticket, since "Manual: upload an item and wear it" implies it. "Member picker changes" are out of scope, so "wear" here means preview. Clarify.

7. **Copy overrides (`src/ui/copy/characters.ts`).**
   - The global `image_too_large` says "limit is 100 KB" (`src/ui/copy/api.ts:68`) and `option_limit` says "limit of 100 colours" (api.ts:101). Do not change `api.ts` (R4). Override in an `uploadErrorMessage` switch before falling back to `apiErrorMessage`, as `artErrorMessage` does:
     - `image_too_large` → "The sheet is too large. The limit is 64 KB." Derive 64 from `WARDROBE_LIMITS.sheetBytes / 1024`.
     - `option_limit` → "This slot has reached the limit of 100 items. Hidden items count." Use `WARDROBE_LIMITS.perSlot`.
     - `image_bad_size` → per slot, "The sheet must be 160 × 336 pixels (top and outfit) / 160 × 48 (headwear and face). Yours is W × H." The global text (square, 100-pixel limits) is wrong for sheets.
     - `image_not_png` is fine globally, but add "APNG (animated PNG) is not accepted".
     - `missing_frame` and `background_not_transparent`: list the cell labels, e.g. "Empty required frames: walk.e.2, sit.n". Say the template's `w` frames are optional.
     - `no_index_colours`: explain that a recolourable item must use the template's three index colours.
     - `licence_not_confirmed`: global copy exists.
     - `invalid_option` has an override in `charactersCopy.errors.invalidOption` already.
   - All strings are in English in `src/ui/copy/characters.ts` (D36).

8. **Tests (Vitest node, no jsdom; `renderToStaticMarkup`).**
   - State and logic tests (preferred):
     - `checkWardrobeSheet` with an injected decoder, covering too large, not PNG, APNG, wrong size, missing_frame with cells, background_not_transparent, no_index_colours, OK;
     - `uploadErrorMessage` for the overrides;
     - `uploadOutcome`;
     - `canUpload(form)`: disabled without licence, file, a valid name, or hairMode for headwear; `recolourable` forced false for headwear and face;
     - the query builder (`URLSearchParams` with a Vietnamese name; `licence=confirmed` only when ticked);
     - `draftItemAtlas` manifest frames per slot (counts equal to `wardrobeTemplate(slot).cells`).
   - View tests with `renderToStaticMarkup`: Upload button has `disabled` when the licence is unticked; error text shown with `role="alert"`; the template link; the replace form hides slot, name and recolourable.
   - Canvas and `createImageBitmap` are not testable in node; keep them in a thin hook/component with injected deps. Manual test list: upload a valid top, see 1×/2× pose grid, wear it, replace, upload an invalid sheet for each code.
   - `wardrobe-api.test.ts`: add the create call with the right query, headers and raw body.

9. **Accessibility.**
   - File input with a visible label; error messages in `aria-live` or `role="alert"`; `aria-describedby` for the field errors.
   - Preview canvases with an `aria-label` per pose, direction and scale (as `copy.label` does). The grid is a decoration of one sheet, so label the group once, with each canvas `decorative`.
   - Licence checkbox with a real label. Keep focus management after the dialog closes, and keyboard-operable controls.
   - Reduced motion for any animation.

### Recommendations (by criterion)
- AC 1 (invalid sheets explained before upload): implement `checkWardrobeSheet` using `parsePng`, the template size check and `validateWardrobeSheet`, with cell labels and the expected sizes in the message; keep the server as the authority.
- AC 2 (preview in every pose): build the draft-atlas helper plus a pose/direction grid at 1× and 2× on the sample character; unit-test the manifest and the grid composition.
- AC 3 (disabled until licence ticked): put a `canUpload` pure function in state, and test it plus the markup.
- AC 4 (plain UI kit): use `Button`, `Card`, `DialogField`, `EntityFormDialog`, `Pill` and `FilterChips`; no new dependency; Tailwind tokens only.
- Replace: shared form with `mode`; wire the replace button only if GAME-022.1 is merged, else follow-up (see Finding 5). Note this in the plan for Ming.
- Fix the ticket's Track line to `main`.

### Risks
- **Draft preview complexity** (largest risk; the sprite composition code was not fully read): the draw pipeline expects a single atlas keyed by name, so M may become L. If so, propose a split: slice 1 = form, checks, create, licence and error copy, with a simple per-cell sheet preview; slice 2 = the full pose-by-direction worn preview.
- Canvas decoding can differ from the server decoder (alpha premultiplication, colour profiles). The browser pre-check may pass sheets the server refuses, or in rare cases refuse valid ones. The server's refusal must be shown clearly too.
- Reading the sheet in the browser for the recolour preview relies on `getImageData`; some privacy-hardened browsers add canvas noise, which would break the index check. Fall back to "server will check" rather than blocking.
- Duplicate creation on double-click or network retry (accepted server-side); disable the button while busy.
- Uploaded items cannot yet be shown in the item list preview or worn by members; set expectations in the copy (the member picker is out of scope).
- Large `cells` arrays in messages: cap the list shown (e.g. first 8 plus "and N more").

### Open questions
1. Is GAME-022.1 expected to merge before GAME-023 is implemented? If not, does Ming accept replace moving to a follow-up (AC 4 of GAME-022 moved already; GAME-023's own scope lists "replace sheet")?
2. Should uploaded items become previewable in the existing Items list after upload (extend `canPreviewItem`, fetching the sheet via GET), or only inside the upload dialog?
3. Is the sample character's body drawn from the same office atlas whose item key convention (`<key>.<suffix>`) matches the template cell `suffix`? The implementer must confirm in `src/lib/character-look/` and `pixel-look-preview` (not read in this consult), including how a missing `w` frame is mirrored.
4. Exact licence wording: Ming/legal to confirm.
5. Does `apiCall` pass the 422 `cells` array through? If not, widen `CharactersResult` or accept the generic message (low priority given the browser pre-check).

Files referenced: /home/user/simap/work/tickets/GAME-023/ticket.md, /home/user/simap/work/tickets/GAME-022/plan.md, /home/user/simap/src/lib/validate/wardrobe-sheet.ts, /home/user/simap/src/lib/sprites/wardrobe-template.ts, /home/user/simap/src/ui/characters/ItemList.tsx, /home/user/simap/src/ui/characters/CharactersView.tsx, /home/user/simap/src/ui/characters/CharactersPage.tsx, /home/user/simap/src/ui/characters/characters-state.ts (canPreviewItem line 244, lookWithItem line 248), /home/user/simap/src/ui/characters/wardrobe-api.ts, /home/user/simap/src/ui/characters/CharacterPreview.tsx, /home/user/simap/src/ui/portal/PreviewCanvas.tsx, /home/user/simap/src/ui/roomlayout/paint.ts (tintedFrame), /home/user/simap/src/ui/mapItems/map-item-image.ts (pattern), /home/user/simap/src/ui/copy/api.ts (lines 65-117), /home/user/simap/public/wardrobe-templates/.
