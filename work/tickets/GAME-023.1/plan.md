Status: READY

# Plan — GAME-023.1: Wardrobe upload: worn preview (slice 1 of 2: shared sheet layer + worn preview in the dialog)

The whole ticket is more than one implement/review cycle: about 640 source lines plus about 450 test lines (see
*Split proposal*). Two things push it over. GAME-024 needs the shared layers built properly (key helper, `frameSource`,
sheet store; software-architect consult for GAME-024, R-1 to R-3). And the Items-list preview needs a fetch store with
version and race handling.

**This plan covers slice 1:**
- the pure helpers (`uploadedItemKey`, `sheetFrames`, `presentCells`);
- the multi-source atlas (`Atlas.sources`, `frameSource`, `withSheets`, `paint.ts`);
- the shared-origin pose grid;
- the worn preview of the picked file in the upload dialog (ticket AC 1 and AC 3, U-H).

**Slice 2 (GAME-023.2, proposed)** covers the Items-list preview of uploaded items (ticket AC 2, U-G): the shared
`getSheet` API, the React-free sheet store `src/ui/roomlayout/wardrobe-sheets.ts`, and the page wiring. Approving this
plan accepts the split and every default under *Decisions for Ming*.

## Scope summary
- Spec VIS-07 (docs/spec-v1.md:1476-1493), quoted in the GAME-023 plan: "**Preview before save.** The item is shown on a
  sample character in every direction and animation at 1× and 2×, from the local file, before it is uploaded."
- Approved design (work/tickets/GAME-023/plan.md:47, U-H): "**Static grid, no animation:** rows `s`, `e`, `n`, `w` (a
  missing `w` cell shows the mirrored `e`, as the renderer does), columns stand, walk 0–3, sit, type, for every slot
  (headwear and face move with the head), at 1× and 2×."
- Approved design (work/tickets/GAME-023/plan.md:329-336): `sheetFrames(slot, keyPrefix, baseManifest, present)`. For
  top/outfit, the full 32 × 32 cell with the anchor copied from the base `avatar.body.<suffix>` frame. For
  headwear/face, the cell cropped from the base `avatar.head.<d>` anchor to `(32 - ox) × (32 - oy)`. Empty optional
  cells are omitted, so `w` falls back to the mirrored `e`.
- U-G (work/tickets/GAME-023/plan.md:46): "Slice 2 extends `canPreviewItem` with the fetched sheet." This moves to
  GAME-023.2 (see *Split proposal*).
- D137 (work/decisions.md:144): "Admins upload wardrobe items (template sheet per slot, validation, preview, licence
  confirmation [...])." D139: management screens stay on the clean UI kit. D36: UI copy in English in copy files. D144:
  GAME tickets branch from and PR into `main`.
- CLAUDE.md rules:
  - R1: lib is pure; ui imports only lib (ui → ui is allowed); no server import.
  - R3, R4, R5.
  - No new dependency, no hex literals, Vitest node environment.

## Decisions for Ming (each has a default; approving the plan accepts the defaults)
| # | Question | Default | Why |
|---|---|---|---|
| W-A | Split | **Two slices.** Slice 1 (this plan): helpers, multi-source atlas, pose grid, dialog worn preview. Slice 2 (GAME-023.2): Items-list preview of uploaded rows (AC 2, U-G). GAME-024 then depends on GAME-023.2. | About 640 source lines in one PR. Slice 1 is about 380 and slice 2 about 260. |
| W-B | Cell positions in the grid (frontend consult Q1) | **One shared origin for all 32 cells** of a grid, so the character does not jitter between poses. | A worn-item check compares poses. Sit and type sit 8 px higher by design, and that difference stays visible. |
| W-C | Headwear before a hair mode is chosen (frontend consult Q2) | **Preview with `"full"`** and show the hint "Shown with full hair until you choose how the hair is drawn." | The cap is visible at once. Replace mode always uses the stored hair mode. |
| W-D | Item key (frontend consult Q3, GAME-024 architect R-1) | **`uploadedItemKey(id, version)` → `u-<uuid>-<version>`**, plus `parseUploadedItemKey`, in `src/lib/sprites/wardrobe.ts`. The local draft uses the nil UUID and version 0. | One helper shared with GAME-024. The key passes the wire `ITEM_KEY` pattern (resolve.ts:122), so old clients just miss the frame. |
| W-E | `PreviewCanvas` overlay | **No new prop.** The overlay travels in the atlas itself (`Atlas.sources`, resolved by `frameSource`). `PreviewCanvas` keeps its code and gets the merged atlas. | The coordinator and architect R-3 asked for one mechanism and no single-overlay prop. The ticket line "`PreviewCanvas` gains an optional `overlay` atlas" is met by the atlas it already takes. |
| W-F | Uploaded outfit tint | The uploaded outfit sheet is one `avatar.top.<key>` layer tinted with the shirt colour; there are no pants frames. | Same as consult finding 6. Whether an uploaded outfit's pants part takes the pants colour is GAME-024 open question 3. |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The dialog shows the item on the sample character in every template pose and direction at 1× and 2×. | `pixel-look-preview.test.ts › wornGrid: 4 × 7 cells, one shared box, walk frames 0–3, type frame 1`; `wardrobe-sheet-frames.test.ts` (geometry and resolve integration cases); `WornGrid.test.tsx › two tables (1x, 2x), 4 rows × 7 columns, headers, decorative canvases`; `ItemUploadDialog.test.tsx › a ready, checked file shows the worn grid; unchecked pixels show the note; headwear without hair mode shows the hint`; `wardrobe-upload.test.ts › draftPreview …`. Locally (`pnpm dev`): Characters → Upload item for a top and for a headwear with the bundled template drawn on. The grid shows the item in every cell, `w` mirrors `e` when the w column is empty, and nothing jitters between cells. |
| 2 | Uploaded items preview from the Items list. | **Slice 2 (GAME-023.2).** Not verified in this PR. The "No preview for this item yet." caption stays on uploaded rows. |
| 3 | Builtin preview behaviour is unchanged. | Existing `characters-state.test.ts` (`canPreviewItem` builtin cases, `lookWithItem` recolour, parity test, `sampleLook … uploaded ignored`), `pixel-look-preview.test.ts`, `paint.test.ts`, `PreviewCanvas`/`CharacterPreview`/`LookGrid` tests stay green with no edits. New `paint.test.ts › atlas without sources draws from atlas.image and caches per image as before`. |

## Ming verification after merge
- Upload a real top and a real headwear sheet on the deployed app and look at every cell at 1× and 2× (the ticket's
  manual test plan). The reviewer can do this locally with a hand-drawn sheet. Ming's check confirms it with real art.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wardrobe.ts` | Add `DRAFT_SHEET_ID`, `uploadedItemKey(id, version)` and `parseUploadedItemKey(key)` next to `itemKeyPrefix` (line 59). | W-D, shared with GAME-024. | no |
| `src/lib/sprites/wardrobe.test.ts` | Key tests. | R5. | no |
| `src/lib/sprites/wardrobe-sheet-frames.ts` (new) | `presentCells(slot, pixels)` and `sheetFrames(slot, keyPrefix, base, present)`. | Ticket scope item 1. | no |
| `src/lib/sprites/wardrobe-sheet-frames.test.ts` (new) | Geometry per slot, omitted cells, resolve integration. | R5. | no |
| `src/ui/roomlayout/loadAtlas.ts` | `Atlas` gains `sources?: ReadonlyMap<string, CanvasImageSource>`. Export the existing private `loadImage` (line 26) as `loadImage(deps: Pick<LoadDeps, "createImage" \| "signal">, url)`, unchanged in behaviour. | Multi-source atlas (W-E), and image loading for the draft (reused by slice 2). | no |
| `src/ui/roomlayout/frame-source.ts` (new) | `frameSource(atlas, key)`, `withSheets(base, layers)`, `sheetLayer(base, item, present, image)`. | W-E, architect R-3. Built after the image has loaded (atomic). | no |
| `src/ui/roomlayout/frame-source.test.ts` (new) | Source selection, merge, identity, no mutation. | R5. | no |
| `src/ui/roomlayout/paint.ts` | `tintedFrame` (25-71) and `drawFrameOp` (154-186) resolve frame and image through `frameSource`. The tint WeakMap is keyed by the resolved image (`WeakMap<object, …>`). | An overlay key must be cropped from its sheet, not from `office.png`. | no |
| `src/ui/roomlayout/paint.test.ts` | Overlay-source cases. | R5, AC 3. | no |
| `src/ui/portal/pixel-look-preview.ts` | Export `boxOps(ops, frame?)` (`boxOf` at 28-47 becomes `boxOps(ops)`), `WORN_DIRS`, `WORN_POSES`, `wornGrid(manifest, look)`. | U-H grid, W-B shared origin. | no |
| `src/ui/portal/pixel-look-preview.test.ts` | `boxOps` and `wornGrid` cases. | R5. | no |
| `src/ui/characters/characters-state.ts` | Add `previewItemKey(item, version = 0)`. `lookWithItem(base, item, version = 0)` uses it instead of returning `base` for `builtinKey === null` (248-250). `canPreviewItem` is unchanged. | The draft look needs the uploaded key. Builtins are unchanged because `previewItemKey` returns `builtinKey` when it is set. | no |
| `src/ui/characters/characters-state.test.ts` | Add `previewItemKey` and the uploaded `lookWithItem` case. Existing cases unchanged. | R5, AC 3. | no |
| `src/ui/characters/wardrobe-upload.ts` | Add `draftPreview(form)`. | Builds the draft item from the form (consult finding 7). | no |
| `src/ui/characters/wardrobe-upload.test.ts` | `draftPreview` cases. | R5. | no |
| `src/ui/characters/useWornPreview.ts` (new) | Client hook: loads the draft image from `form.file.url`, then returns the merged atlas, the grid and a state. | Dialog wiring. | no |
| `src/ui/characters/WornGrid.tsx` (new) | Pure view: two tables (1×, 2×) of `PreviewCanvas` cells, plus loading, failed and unavailable states. | U-H grid. | no |
| `src/ui/characters/WornGrid.test.tsx` (new) | Static-markup tests. | R5. | no |
| `src/ui/characters/ItemUploadDialog.tsx` | Optional `worn` prop. Renders `WornGrid` below the sheet figure (after line 141), and the hair hint. | AC 1. | no |
| `src/ui/characters/ItemUploadDialog.test.tsx` | Worn cases. | R5. | no |
| `src/ui/characters/CharactersPage.tsx` | `baseSample = sampleLook(data, selection, null)?.look` (memo). Call `useWornPreview(atlas, baseSample, upload.form)` and pass `worn` to `ItemUploadDialog` (454-463). | Wiring. | no |
| `src/ui/copy/characters.ts` | `upload.worn.*` copy. Change `upload.previewCaption` (76-77) to drop "comes in a later update". | D36. | no |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None. No endpoint change. The `GET /api/wardrobe-items/[id]/sheet` client moves to slice 2.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wardrobe.test.ts › uploadedItemKey/parseUploadedItemKey round-trip (version 0 and 123456789)` | W-D |
| `wardrobe.test.ts › parseUploadedItemKey rejects: uppercase uuid, non-uuid, missing version, negative, leading zero, extra segment, builtin ids` | edge cases |
| `wardrobe.test.ts › no BUNDLED_ITEMS id and no SEED_WARDROBE_ITEMS builtinKey parses as an uploaded key; keys match /^[a-z0-9][a-z0-9_-]{0,63}$/ (copy of resolve.ts:122)` | no collision, wire-safe |
| `wardrobe-sheet-frames.test.ts › presentCells: one opaque pixel marks its cell; a fully transparent cell and pixels in the gutters do not count` | presence |
| `wardrobe-sheet-frames.test.ts › top: every present cell gives avatar.top.<k>.<suffix> at the template rect, 32×32, anchor copied from realAtlas avatar.body.<suffix> (stand.s [0,0], sit.s [0,-8], type.s.1)` | geometry |
| `wardrobe-sheet-frames.test.ts › outfit uses the same rects under avatar.top.<k>; a missing base body frame gives anchor [0,0]` | fallback |
| `wardrobe-sheet-frames.test.ts › headwear: s/e/n present, w empty → 3 frames, x = rx + 8, y = ry + 1, w 24, h 31, anchor [8,1] (from avatar.head.<d>); face with w present → 4 frames` | head crop, omitted `w` |
| `wardrobe-sheet-frames.test.ts › resolve integration: realAtlas manifest merged with sheetFrames; stand w headwear resolves to the e key flipped at dx 0; walk.e.2 top resolves to avatar.top.<k>.walk.e.2; type frame 1 resolves to the type key` | renderer agreement |
| `frame-source.test.ts › frameSource: no sources → atlas.image; key in sources → the mapped image; missing and inherited ("toString") keys → null` | W-E |
| `frame-source.test.ts › withSheets: frames merged over base, base frames kept, sources only for sheet keys, [] returns the same atlas, inputs not mutated` | atomic merge |
| `frame-source.test.ts › sheetLayer: keys use itemKeyPrefix({ id: key, slot })` | prefix |
| `paint.test.ts › tintedFrame draws an overlay key from its source image; tint caches are per resolved image` | overlay draw selection |
| `paint.test.ts › atlas without sources draws from atlas.image and caches per image as before` | AC 3 |
| `paint.test.ts › paintRoom draws a frame op with an overlay key from the source image` | `drawFrameOp` |
| `pixel-look-preview.test.ts › boxOps without a frame equals the old tight box; with a frame, offsets use the given min and size` | W-B |
| `pixel-look-preview.test.ts › wornGrid: 4 × 7 cells in WORN_DIRS × WORN_POSES order, one shared box, walk frames 0–3, type frame 1` | U-H |
| `pixel-look-preview.test.ts › wornGrid: a cell with a missing frame is null and the others are boxed; all null → null; pants retried without pants` | edge cases |
| `characters-state.test.ts › previewItemKey: builtinKey wins; null builtinKey → u-<id>-<version>` | key use |
| `characters-state.test.ts › lookWithItem with an uploaded row uses the uploaded key (top, headwear with hairMode)` | draft look |
| `wardrobe-upload.test.ts › draftPreview: null without a ready file, with null pixels, or with a failing verdict; slot, recolourable (top and outfit only) and present cells come from the form; DRAFT_SHEET_ID` | consult finding 7 |
| `wardrobe-upload.test.ts › draftPreview: headwear with hairMode null → "full" and hairDefaulted true; replace mode keeps the stored hairMode` | W-C |
| `WornGrid.test.tsx › two tables (1x, 2x), 4 rows × 7 columns, row and column headers, decorative canvases` | a11y, U-H |
| `WornGrid.test.tsx › loading shows aria-busy placeholders; failed and unavailable show their text` | states |
| `ItemUploadDialog.test.tsx › a ready, checked file shows the worn grid; unchecked pixels show the note; headwear without hair mode shows the hint` | AC 1 |

## Approach
0. **Branch and preconditions.**
   - Branch `ticket/GAME-023.1` from `origin/main` (D144).
   - Check that GAME-023 is merged: `src/ui/characters/ItemUploadDialog.tsx` and `useItemUpload.ts` exist (they do).

1. **Keys (lib, `src/lib/sprites/wardrobe.ts`).**
   - `export const DRAFT_SHEET_ID = "00000000-0000-0000-0000-000000000000"`.
   - `uploadedItemKey(id: string, version: number): string` returns `` `u-${id}-${version}` ``.
     - Precondition, stated in its doc: a canonical lowercase UUID and an integer 0 ≤ version ≤ 999 999 999.
   - `parseUploadedItemKey(key: string): { id: string; version: number } | null`.
     - Regex `^u-(.{36})-(0|[1-9][0-9]{0,8})$`.
     - The id must pass `isCanonicalUuid` (`src/lib/validate/uuid.ts:4`; lib → lib).
   - The keys are dot-free and at most 48 characters.

2. **`src/lib/sprites/wardrobe-sheet-frames.ts` (pure).**
   - `presentCells(slot, pixels: { width; height; data })`.
     - Returns `Set<string>` of the template `suffix` values that have at least one pixel with alpha > 0 inside `rect`.
     - Uses `wardrobeTemplate(slot).cells` (src/lib/sprites/wardrobe-template.ts:42).
     - The validator is not changed. It is shared with the server and does not export its per-cell stats.
   - `sheetFrames(slot, keyPrefix, base: SpriteManifest, present: ReadonlySet<string>): Record<string, SpriteFrame>`.
     - Skips cells that are not present.
     - Top and outfit:
       - `{ x: rx, y: ry, w: 32, h: 32, anchor, tiles: [1, 1], blocks: false }`.
       - The anchor is a copy of `base.frames["avatar.body." + suffix]?.anchor`, or `[0, 0]`.
       - Use `Object.hasOwn` for lookups.
     - Headwear and face:
       - `[ox, oy]` is `base.frames["avatar.head." + suffix]?.anchor`, or `[8, 1]`.
       - The frame is `{ x: rx + ox, y: ry + oy, w: 32 - ox, h: 32 - oy, anchor: [ox, oy], … }`.
       - Keep the full 24-wide crop. Mirroring depends on it (consult finding 5, character.ts:244).
     - Keys are `` `${keyPrefix}.${suffix}` ``.

3. **Multi-source atlas (`src/ui/roomlayout/`).**
   - `loadAtlas.ts`: add `sources?` to `Atlas`, and export `loadImage` with the narrowed deps type.
     - `loadAtlas` keeps calling it unchanged.
   - `frame-source.ts`:
     - `frameSource(atlas, key): { frame: SpriteFrame; image: CanvasImageSource } | null`.
       - The frame is an own key of `atlas.manifest.frames`.
       - The image is `atlas.sources?.get(key) ?? atlas.image`.
     - `type SheetLayer = { frames: Record<string, SpriteFrame>; image: CanvasImageSource }`.
     - `withSheets(base: Atlas, layers: readonly SheetLayer[]): Atlas`.
       - With no layers it returns `base`.
       - Otherwise it returns a new manifest with the merged frames, and a new `sources` Map: the base entries, plus each layer key mapped to its image.
     - `sheetLayer(base: SpriteManifest, item: { slot: WardrobeSlot; key: string }, present, image): SheetLayer` uses `sheetFrames(item.slot, itemKeyPrefix({ id: item.key, slot: item.slot }), base, present)`.
     - **Atomicity:** callers only call `sheetLayer` and `withSheets` with an image that has finished loading. The frames and the source exist in one object or not at all (consult finding 3).
   - `paint.ts`:
     - `tintedFrame` uses `frameSource`, a `WeakMap<object, Map<…>>` keyed by `src.image`, and `drawImage(src.image, …)`.
     - `drawFrameOp` uses `frameSource` for the frame and the image, in all three branches.
     - An atlas without `sources` resolves to `atlas.image` and an own-key frame, so behaviour is the same.
     - `PixelHead.tsx` and `PreviewCanvas.tsx` call `tintedFrame` and need no change.
     - `FramePreview.tsx:33` draws map-item frames, not avatar frames, and is left alone.

4. **Pose grid (`src/ui/portal/pixel-look-preview.ts`).**
   - `boxOps(ops, frame?: { minX; minY; width; height }): Boxed | null`.
     - Without `frame` it is today's `boxOf`, which then delegates to it.
     - With `frame`, offsets are `dx - minX` and `dy - minY`, and the size is the given one.
   - `WORN_DIRS = ["s", "e", "n", "w"]`.
   - `WORN_POSES`: stand 0, walk 0, walk 1, walk 2, walk 3, sit 0, type 1. Each entry has an `id` for headers.
   - `wornGrid(manifest, look): { width; height; cells: { dir; pose: number; box: Boxed | null }[] } | null`.
     - For each cell, resolve the ops with `resolveCharacter`.
     - Walk uses `walkKeyFrame(manifest, dir, i)`.
     - If anything is missing and the look has pants, retry without pants (as `posePreview` does).
     - A cell that still has missing frames gets `box: null`.
     - The shared extent is taken over all resolved cells. Every cell is boxed with it (W-B).
     - Returns null when no cell resolved.

5. **Draft item (`src/ui/characters/`).**
   - `characters-state.ts`:
     - `previewItemKey = (item, version = 0) => item.builtinKey ?? uploadedItemKey(item.id, version)`.
     - `lookWithItem(base, item, version = 0)` uses `const key = previewItemKey(item, version)`. The `key === null` early return goes away.
     - `canPreviewItem` and `sampleLook` stay as they are, so the Items list is unchanged until slice 2.
   - `wardrobe-upload.ts`: `draftPreview(form): { item: WardrobeItemDto; present: ReadonlySet<string>; url: string; hairDefaulted: boolean } | null`.
     - Returns null unless all of these hold:
       - `file.kind === "ready"`;
       - `file.pixels !== null`;
       - `formVerdict(form)?.ok`.
     - The item is:
       - `id`: `DRAFT_SHEET_ID`;
       - `slot`: from the form;
       - `builtinKey`: null;
       - `name`: from the form;
       - `recolourable`: `form.recolourable && (slot is top or outfit)`;
       - `hairMode`: for headwear, `form.hairMode ?? "full"`, otherwise null;
       - `hidden`: false.
     - `present` is `presentCells(slot, pixels)`. `hairDefaulted` is true for headwear when `form.hairMode` is null.
   - `useWornPreview.ts` (client), `useWornPreview(atlas: Atlas | null, sample: CharacterLook | null, form: UploadForm | null)`.
     - `draft = useMemo(draftPreview(form))`.
     - An effect keyed on `draft?.url` calls `loadImage({ createImage: () => new Image(), signal }, url)` with an AbortController.
       - It stores `{ url, image }`, or `{ url, failed: true }`.
       - It aborts on change or unmount.
       - It never revokes the URL; `useItemUpload` owns it (useItemUpload.ts:44-48).
     - The image is used only when `loaded.url === draft.url`. Then:
       - `merged = withSheets(atlas, [sheetLayer(atlas.manifest, { slot, key: uploadedItemKey(DRAFT_SHEET_ID, 0) }, present, image)])`;
       - `grid = wornGrid(merged.manifest, lookWithItem(sample, draft.item))`.
     - Returns `{ state, atlas: merged | null, grid, hairDefaulted }`. The state is one of:
       - `"none"`: no file;
       - `"unchecked"`: ready file with null pixels;
       - `"loading"`;
       - `"failed"`: image error, or `wornGrid` returned null;
       - `"unavailable"`: the office atlas failed, or the sample is null;
       - `"ready"`.
   - **No base-shirt fallback:** the grid is built only from the merged atlas, so a top never renders as the plain shirt while it loads (consult finding 2).

6. **View.**
   - `WornGrid.tsx` (pure), props `{ state; atlas; grid }`.
     - When ready, it renders `<figure>` with two `<table>`s, at 1× and 2×.
       - Each table has `<caption>` `worn.caption(scale)`, column headers from `worn.poses`, and row headers from `worn.dirs`.
       - Each cell is `<PreviewCanvas atlas box scale decorative label="" />`. A null box shows the existing grey placeholder.
       - The tables sit in an `overflow-x-auto` wrapper.
     - Loading shows the 1× table with null boxes and `aria-busy`.
     - The `failed`, `unavailable` and `unchecked` states show one caption each (`text-caption text-text-secondary`).
     - It uses theme classes only, no hex.
   - `ItemUploadDialog.tsx`:
     - New optional prop `worn?: { state; atlas; grid; hairDefaulted }`.
     - When `file.kind === "ready"` and `worn` is set, render a heading `worn.heading` and `<WornGrid …/>` after the sheet figure.
     - Add the `worn.hairHint` caption when `hairDefaulted` is true.
     - Existing markup is unchanged otherwise, so the existing dialog tests stay green.
   - `CharactersPage.tsx`:
     - `const baseSample = useMemo(() => (data ? sampleLook(data, selection, null)?.look ?? null : null), [data, selection])`.
     - `const worn = useWornPreview(atlas, baseSample, upload.form)`, then `worn={worn}`.
   - Copy (`src/ui/copy/characters.ts`, `upload.worn`):
     - `heading`: "On the sample character".
     - `caption(scale)`: `` `Every pose, ${scale}x` ``.
     - `poses`: Stand, Walk 1, Walk 2, Walk 3, Walk 4, Sit, Type.
     - `dirs`: Facing down, Facing right, Facing up, Facing left.
     - `loading`: "Drawing the preview…".
     - `failed`: "The item could not be drawn on the sample character."
     - `unchecked`: "This browser could not read the pixels, so the item cannot be shown on the sample character."
     - `hairHint`: "Shown with full hair until you choose how the hair is drawn."
     - `previewCaption` becomes "Your sheet as uploaded."

7. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

**How each rule is met:**
- R1: lib files import lib only. The new ui files import lib, `../roomlayout` and `../portal`; there is no server import. `check:layers` verifies this.
- R3: no config.
- R4: the list preview and the map side are out of this slice.
- R5: the tests above.
- No new dependency. No hex literals.
- All tests run in the node environment: fake image objects and canvases, as `paint.test.ts` and `loadAtlas.test.ts` already do, and `renderToStaticMarkup` for views.

## Specialist input used
- **consult-frontend-developer.md:**
  - Adopted:
    - shared-origin box (1, W-B);
    - no base-shirt fallback, by building the grid only from the merged atlas (2);
    - the ordering hazard, handled by building frames and source together after the image loads (3);
    - `sheetFrames` geometry, full 24-wide head crop, omitted `w`, `walkKeyFrame`, type frame 1 (5);
    - nothing extra for outfit pants (6);
    - draft from the form, `hairMode` default, reuse of `form.file.url`, build only with pixels and an ok verdict (7);
    - `previewItemKey` instead of fetch-dependent `canPreviewItem` (8, in the part this slice needs);
    - helper boundaries kept in keyPrefix terms with no UI types; `presentCells` in lib.
  - Changed:
    - **The consult's `sheetAtlas` returns `{ manifest: base ∪ item frames, image: sheet }`, and the check is `Object.hasOwn(overlay.manifest.frames, key)`.** That would send every office key to the sheet image, because the merged manifest owns them all. This plan keeps the merged manifest for resolution and maps only the sheet keys in `sources`.
    - The `overlay` prop on `PreviewCanvas` is replaced by `Atlas.sources` (coordinator and architect R-3).
  - Deferred to slice 2 (GAME-023.2):
    - fetch on selection only (8);
    - the sheet fetch, cache, ETag and error state (9);
    - the `canPreviewItem` change and its test at line 354;
    - Q4, the list error caption. Proposed default for slice 2: an inline caption in the preview panel, with the list's "no preview" text dropped for uploaded rows.
- **consult-software-architect-024.md (coordinator, OQ 4 → yes):**
  - Adopted:
    - R-1 key helper `uploadedItemKey(id, version)` and `parseUploadedItemKey`, with a no-collision test;
    - R-3 `frameSource` and `Atlas.sources`, with the tint cache keyed by the resolved image, used by `tintedFrame` and `drawFrameOp`.
  - Planned for slice 2, at the requested location: R-2, the store `src/ui/roomlayout/wardrobe-sheets.ts` (React-free, catalog-images pattern, `{id, version}`, atomic publish) and the shared `getSheet(id)` API module.
  - Not in 023.x (GAME-024 scope):
    - R-4 `withLoadedItems`. The admin preview must show a busy state, not the base look.
    - the server `imageVersion` and the `fromRefs` change.

## Assumptions
- GAME-023 is merged on `main`. Checked: the dialog, `useItemUpload`, `sheet-decode.ts` and the copy exist.
- `public/sprites/office.json` has `avatar.body.<suffix>` for every body template suffix, including `w`, and `avatar.head.<d>` for s/e/n/w with anchor `[8, 1]`. Checked at office.json:72-89, 148-165, 2142-2155 and the sources list at 5967-6098. The code falls back when a frame is missing.
- Revoking is out of scope here: the draft image comes from the URL `useItemUpload` already owns and revokes on close or re-pick. Drawing a loaded image after its URL is revoked is safe (consult finding 4).
- The 32-cell grid at two scales is 56 canvases, plus 8 placeholders while loading. The tint cache stays far below `TINT_CACHE_CAP` (512).
- Hotspots:
  - `src/ui/roomlayout/paint.ts`, `loadAtlas.ts` and `frame-source.ts` are the base GAME-024 builds on. The change is additive.
  - GAME-024 is PLANNING, not open. No other open ticket (IN_PROGRESS, REVIEW or DONE) edits these files or `src/ui/characters/**`. SIM-132 (DONE) is the chat emoji picker.
- `lookWithItem` now differs from `resolve.ts` for uploaded rows: it gives the uploaded key, where `resolve.ts` gives the base look. That is intended for previews. GAME-024 R-1 aligns `fromRefs` with the same helper. The parity test covers seed items only and stays green.

## Blocking questions
None.

## Split proposal
- **Slice 1, this plan (GAME-023.1):** AC 1 and AC 3. About 380 source lines and 300 test lines:
  - keys, `sheetFrames` and `presentCells`;
  - `Atlas.sources`, `frameSource`, `withSheets`, `sheetLayer` and `paint.ts`;
  - `wornGrid`;
  - the draft hook, `WornGrid` and the dialog wiring.
- **Slice 2, GAME-023.2 "Wardrobe upload: preview uploaded items in the Items list" (Size S/M, Areas ui), depends on
  GAME-023.1.** AC 2 and U-G. About 260 source lines and 200 test lines:
  - `src/ui/roomlayout/wardrobe-sheet-api.ts`: `createWardrobeSheetApi(fetcher).getSheet(id)`, which returns a Blob through `apiCall` (map-items-api.ts:38). It is shared and not admin-scoped (architect R-2).
  - `src/ui/roomlayout/wardrobe-sheets.ts`: a React-free store on the `catalog-images.ts` pattern.
    - Keyed by `{id, version}`, one request per key, at most 4 in flight, batched `onChange`.
    - Injected `load`, `decode`, `create`, `revoke` and `loadImage`. A size mismatch with `wardrobeTemplate(slot)` counts as a failure.
    - It publishes `{ image, present }` atomically. A failed key stays failed until it is dropped or its version changes.
  - Page hook `useItemSheet`:
    - It syncs only the selected uploaded item (fetch on selection, consult finding 8).
    - `version` is a client generation, 0 at first and bumped by a new `onReplaced(id)` callback from `useItemUpload`. This drops the entry on replace, as approved; there is no server change, because `WardrobeItemDto` has no `imageVersion` (GAME-024 adds it).
  - `canPreviewItem` drops the `builtinKey !== null` condition, and the test at line 354 changes. `sampleLook` passes the generation to `lookWithItem`.
  - `CharacterPreview` gets a `sheet: "loading" | "failed" | null` prop: busy placeholders while loading, a caption on failure, and never the base look.
  - The page draws with `withSheets(atlas, [sheetLayer(…)])` once the sheet is ready.
- **Default:** split as above. The orchestrator adds GAME-023.2 to the board and to this batch, between GAME-023.1 and
  GAME-024, and sets GAME-024 to depend on GAME-023.2. If Ming prefers one PR, slice 2 is specified well enough to
  append, at about 640 source lines in total.
