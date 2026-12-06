# Consult — frontend-developer (GAME-023.1)

## GAME-023.1 consult: worn preview (read-only)

### Findings

The design holds up against the code. Nothing in it is a blocker, but there are several gaps. The first three below will break or mislead if built as written.

**1. Cell positions across poses (needs a decision).**
- `boxOf` in `src/ui/portal/pixel-look-preview.ts` shifts every box to a minimum offset of 0, so each pose gets its own tight box.
- Sit and type frames have anchor `[0,-8]` (stand and walk `[0,0]`), so the character's vertical position differs by pose and cell.
- The existing portal `LookGrid` accepts this: it centres each cell in a flex box.
- For a worn-item check, jitter between cells makes it hard to compare poses.
- Suggestion: export a variant that takes an explicit origin, for example `boxOps(ops, origin?)`. Compute one shared `minX`/`minY` over all 32 grid cells, then box every cell with it.
- `PreviewCanvas` needs no change for this; it only draws the box it is given.

**2. A top shows the base shirt while the sheet is not ready.**
- `resolveCharacter` falls back from `avatar.top.<id>.*` to `avatar.shirt.*`. A top or outfit whose overlay has not loaded therefore renders as a plain shirt with no error.
- Headwear has no fallback, so it lands in `missing` and `posePreview` returns null.
- For the Items list, show a busy or placeholder state until the overlay atlas exists. Do not draw the base look.
- Also decide what to do when a fetch fails. Only builtin rows should be drawn without an overlay.

**3. The `PreviewCanvas` overlay has an ordering hazard.**
- The draft manifest merges office frames plus item frames (the plan writes `{...office, frames: sheetFrames(...)}`, which must be a merge, not a replacement).
- If `box` is built from the merged manifest but the overlay image has not loaded, `tintedFrame(atlas, itemKey, ...)` would crop the item's sheet coordinates out of the office image.
- Build the merged manifest and the overlay together, only after the `HTMLImageElement` has finished loading. Never expose one without the other.
- In `PreviewCanvas`, choose the source with `Object.hasOwn(overlay.manifest.frames, op.key)`.
- Add `overlay` to the effect deps.

**4. Tint caches are fine.**
- `tintedFrame` in `src/ui/roomlayout/paint.ts` caches in a WeakMap keyed by `atlas.image`, with ids `key|hex`.
- A new Image element per draft or per replaced sheet gets a fresh cache, with no stale reuse.
- The 512-entry cap is not at risk: 32 cells with at most 4 tints.
- `getImageData` on a blob-URL image is same-origin and not tainted.
- CSP already allows `img-src blob:` (`src/lib/security/headers.ts`).
- The `Content-Security-Policy: sandbox` header on `GET /api/wardrobe-items/[id]/sheet` does not affect blob images.

**5. `sheetFrames` geometry is correct.**
- Cell rects come from `wardrobeTemplate(slot).cells` (the `suffix` and `rect` fields).
- Top and outfit: copy the anchor from `avatar.body.<suffix>`. All suffixes exist in office.json: `stand`, `walk.0-3`, `sit`, `type.<d>.1`, `w` included. Fall back to `[0,0]` if the base frame is missing.
- Head group (headwear and face): `resolveCharacter` ignores `frame.anchor` for these. It places them at `body.anchor + body.head`, and head origin is `[8,1]` in stand. The crop `(32-8)×(31)` from `(8,1)` matches how the builtin art is cut. Bundled `peaked-cap.e` is 19×18 at anchor `[8,1]`.
- The 24-wide crop is what makes mirroring work: a flipped layer is placed at `tile - headAt.x - frame.w`, which lands at 0 for `w = 24`. Keep the crop at full width, not 16.
- Omitting empty optional `w` cells makes `candidateKeys` use `perDir` with `e` mirrored.
- The template has no `trans` cells, and `trans` is not previewed. `itemKeys` lists `trans` for builtins only.
- Walk: `resolveCharacter` does not call `walkKeyFrame`. The pose needs `frame` 0-3 directly. Office has four-frame art, so pass `walkKeyFrame(manifest, dir, i)` for safety.
- Type: the pose is `{anim:"type", frame:1}`. Frame 0 resolves to sit.
- The existing `PREVIEW_POSES` and `PREVIEW_DIRS` have one walk frame and no `w`, so the new grid needs its own constants.

**6. Pants for outfits.**
- `lookWithItem` also sets `pants.item = key`.
- The atlas has no pants frames, so `posePreview` retries without pants, which works already.
- The item's own `avatar.top.<key>` frame carries the full outfit. Nothing extra is needed.

**7. The draft item needs more than `builtinKey`.**
- `lookWithItem` takes a `WardrobeItemDto`. The draft must come from the form: `slot`, `recolourable` (top and outfit only, as `formVerdict` does), and `hairMode`.
- `hairMode` is null in the create form until the user picks one. `lookWithItem` then returns the base look and the cap does not appear. Preview with a default of `"full"` or show a hint until chosen.
- The dialog already has `form.file.url` (a blob URL) for its `<img>`. Reuse it to build the Image rather than creating a second object URL.
- Only build the draft when `pixels` is non-null and the verdict is ok.

**8. `canPreviewItem` is a pure sync function in two places.**
- Callers: `ItemList.tsx:57` (the "no preview" caption) and `sampleLook` at `characters-state.ts:214`.
- `lookWithItem` returns `base` when `builtinKey === null`.
- Do not make `canPreviewItem` depend on fetch state.
- Instead derive a preview key: `item.builtinKey ?? uploadedItemKey(item.id)`. Use it in `lookWithItem` and in `canPreviewItem` (true when the headwear rule holds). Track "sheet loaded" separately in the page, via the overlay map.
- The existing test at `characters-state.test.ts:354` (null `builtinKey` is false) must change. Builtin cases and the parity test stay as they are.
- `sampleLook` only previews the selected item, so fetch the sheet on selection, not for every row. A slot can hold up to 100 uploads, so a fetch-per-row load is wasteful.

**9. The sheet fetch.**
- It needs bearer auth, so use `apiFetch` and a blob, not `<img src>`.
- The route sends `private, no-cache` with an ETag, so revalidation works.
- Cache by id plus ETag (or by id and drop on replace as planned). That also covers a replace by another admin.
- Revoke the object URL on drop and on unmount.
- Fetch failure and 404 (item deleted) need an error state.

### Recommendations (helper boundaries for GAME-023.1 and GAME-024)

- **Lib, pure.**
  - `wardrobe-sheet-frames.ts` exports `sheetFrames(slot, keyPrefix, baseManifest, present)`, returning `Record<string, SpriteFrame>` with sheet-pixel x and y.
  - Add `uploadedItemKey(id)` here, or in `wardrobe.ts` next to `itemKeyPrefix`. The key is a stable, dot-free slug such as `u-<uuid>`. This replaces the fixed `"upload-preview"` for list rows and gives GAME-024 the same key.
  - Add `presentCells(slot, pixels)` (alpha scan of optional cells) as pure lib code. Slice 1's `validateWardrobeSheet` may already compute this, so reuse it.
  - Key in `keyPrefix` terms only, with no UI types, so both tickets can call it.
- **UI shared module** (outside `ui/characters`, for example `src/ui/roomlayout/`). The draft atlas builder is `sheetAtlas(base: Atlas, item, image): Atlas`.
  - It returns `{ manifest: {...base.manifest, frames: {...base.manifest.frames, ...sheetFrames(...)}}, image }`.
  - Add `loadSheetImage(url): Promise<HTMLImageElement>`.
  - Add a small per-id cache with `get`, `drop` and ETag, which GAME-024 can share.
  - Keep `useItemSheet(id)` or the page hook separate from these functions.
- **`PreviewCanvas`.** Add `overlay?: Atlas | null`. Pick the source with `Object.hasOwn`. GAME-024's picker previews can use this same single overlay.
- **Room maps (GAME-024).** The painters draw every op from one `atlas.image`. Maps will need many items at once, so a per-key source lookup is likely the right abstraction there.
  - Suggest extracting `frameSource(atlas, overlays, key)` in `src/ui/roomlayout/` so `PreviewCanvas` and the painters share it. `overlay?: Atlas` is then the single-item case of `overlays: readonly Atlas[]`.
  - Do not build the map side now (out of scope). Do avoid baking "single overlay" into the helper names or signatures.
- **Grid.** Put the pose and direction list (s/e/n/w × stand, walk 0-3, sit, type) and `boxOps` with a shared origin in `pixel-look-preview.ts`, with unit tests. GAME-024's picker thumbnails can use `posePreview` directly.

### Risks
- Showing a base shirt as the "worn" preview while loading or after a failure (finding 2). It looks like a pass but is wrong.
- Cell jitter makes direction and pose checks unreliable if the shared origin is skipped.
- A leaked or early-revoked object URL. Revoking after the Image has loaded is safe for `drawImage`.
- Replace race: two sheet fetches for the same id, with the older one finishing last. Guard by id and generation.
- `sampleLook` and the existing tests assume `builtinKey !== null` means previewable. AC 3 ("builtin unchanged") needs those tests kept and extended.
- The 32-cell grid at 1× and 2× is 64 canvases. This is fine for performance, but add `aria-label` or decorative handling per the existing `LookGrid` pattern.

### Open questions
1. Is the shared-origin box (finding 1) in scope for this ticket, or do you accept per-cell tight boxes like `LookGrid`?
2. What should the draft headwear preview use before `hairMode` is chosen: default `"full"`, or no cap until chosen?
3. Is a stable `uploadedItemKey` of the form `u-<uuid>` acceptable? If GAME-024's server-side resolver already stores a key for uploaded items, align with it.
4. Should the Items list show an inline error caption when the sheet fetch fails, or fall back to the existing "no preview" text (`copy.items.noPreview`)?

Files read: `/home/user/simap/src/lib/sprites/character.ts`, `/home/user/simap/src/lib/sprites/wardrobe.ts`, `/home/user/simap/src/lib/sprites/wardrobe-template.ts`, `/home/user/simap/src/ui/portal/PreviewCanvas.tsx`, `/home/user/simap/src/ui/portal/pixel-look-preview.ts`, `/home/user/simap/src/ui/portal/LookGrid.tsx`, `/home/user/simap/src/ui/roomlayout/paint.ts`, `/home/user/simap/src/ui/characters/characters-state.ts`, `/home/user/simap/src/ui/characters/wardrobe-upload.ts`, `/home/user/simap/src/ui/characters/ItemList.tsx`, `/home/user/simap/src/app/api/wardrobe-items/[id]/sheet/route.ts`, `/home/user/simap/public/sprites/office.json`.
