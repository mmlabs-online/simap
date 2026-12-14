# Consult — frontend-developer — SIM-119.6b

**SIM-119.6b consult: frontend recommendations**

**Findings**
- Ops are emitted floor-first (`src/lib/sprites/placement.ts` ~437-490, `layer: "floor"`). `paintRoom` (`src/ui/roomlayout/paint.ts:91`) loops `list.ops` and ignores the other layers. `EditorCanvas.tsx:149` is its only editor call. The check-in map (`RoomMap`) and `paintExport` use the same function.
- `src/lib/sprites/layout.ts` already has `PlanImageMeta` and `LayoutResponse.planImage?`.
- `chat-image-canvas.ts` (`ChatImageConverter`, `render(w,h)`, `encode(png|jpeg)`) is the closest re-encode helper. `photo-canvas.ts` is square-crop only. `prepareChatImage` in `src/ui/checkin/chat-image.ts` is hard-wired to the chat limits: a 1,600 px fit, a 1 MB budget, `validateChatImage`. `fitChatImage` and `fitSize` in `@/lib/chat/image-fit` are the pieces to reuse.
- `useCatalogImages` / `createCatalogImages` is the blob-URL cache pattern: fetch, `createObjectURL`, `decode`, then revoke on dispose. Its ids are device and item ids, so it does not fit a plan image.

**Recommendations**
1. **Painter.** Add an optional 7th param to `paintRoom`: `plan?: { src: CanvasImageSource; rect: Rect; alpha: number }`. Draw it, using `screenRect` and `bounds`, with `globalAlpha` and smoothing on, just before the first op whose layer is not `"floor"`. Only `EditorCanvas` passes it. `RoomMap` and `exportPng` leave it undefined, which covers AC5 for free. Split out a pure `planRect(gridW, gridH, imgW, imgH)` in `src/lib/sprites/` for the "contain", centred fit (`grid*32`). Pass `layout.w/h` from the draft; it refits on resize because the canvas repaints when the draft changes. Add `plan` to the paint effect deps. It is not in `draftToRoomLayout`, the draft, undo or the version.
2. **Fetching.** New `src/ui/roomlayout/plan-image-api.ts` (a factory taking `apiFetch`, like `layout-ai-api.ts`) with `get(roomId, etag?)`, `put(roomId, bytes, mime)`, `patchOpacity`, `remove`. New `usePlanImage(roomId, meta)` hook. It refetches when `meta.version` changes, keeps `{url, etag}`, sends `If-None-Match`, treats 304 as keep, and decodes with `Image.decode()`. It revokes the URL on version change and unmount, and guards stale responses with a token. It exposes `{source, status: "none"|"loading"|"ready"|"error", ...}` and a `version` counter to retrigger paint. The `useApiFetch` import is allowed from `src/ui` (the `useCatalogImages` precedent).
3. **Upload and downscale.** New `src/ui/roomlayout/plan-image-prepare.ts`:
   - `preparePlanImage(file, converter = chatCanvasConverter)`.
   - Fit the long edge to ≤2,048 with `fitSize`. Try PNG; if it is over 2 MB, encode JPEG (quality ladder), still ≤2 MB.
   - Re-check with the shared plan-image validator in `src/lib/validate/plan-image` (tests exist).
   - Return codes `image_invalid` / `image_too_large`.
   - Do not reuse `prepareChatImage`; its constants differ. Check whether `fitChatImage` can take a max-bytes argument. The input pixel guard is `PHOTO_INPUT_LIMITS`.
4. **Floor plan panel.** New `FloorPlanPanel.tsx` in the editor's right column, next to `FloorPicker`. It has a file input (`accept="image/png,image/jpeg"`), a helper line about PDFs, Replace and Remove buttons, an opacity `<input type=range min=0 max=100 step=10>`, a busy state and inline errors. The 422 codes map to copy. Disable it while saving. Show it only when `planImage !== undefined` (Admin). Uploads work without a layout save. After upload, remove or PATCH, update the local `planImage` meta from the response, or reload the room. The upload and delete responses need checking against the SIM-119.6 route.
5. **Opacity.** Keep local state for immediate repaint. Debounce the PATCH by about 400 ms and flush on unmount. On error, revert and show a message. Last write wins.
6. **Toggle.** Add a toolbar button in `EditorToolbar` (`aria-pressed`) backed by `localStorage` (a key such as `simap.planImage.shown`, default true, wrapped in try/catch). Put it in a `usePlanVisible` hook. Hidden means `plan` is not passed to the painter and the image is not fetched.
7. **Error state.** If fetch or decode fails, show "Floor plan could not be loaded" in the panel (role=status) and keep the editor working. Put all copy in `src/ui/copy/planImage.ts` (D36).
8. **No pointer input.** The image is painted on the canvas, so there is no extra element to block pointer events.

**Files to touch:** `paint.ts`, `EditorCanvas.tsx`, `LayoutEditor.tsx`, `EditorToolbar.tsx`, `src/lib/sprites/` (new `plan-rect.ts`), and the new files above plus the copy file. Check `index.ts` exports and `layout.ts` types only if needed.

**Tests:** `planRect`, with wide, tall and square images and grid changes. `paintRoom` order (plan between the last floor op and the first non-floor op, and skipped when undefined), checked with a mock ctx as `paint.test.ts` does. `preparePlanImage` with a fake converter. The API factory (304, errors). The opacity debounce with fake timers. `usePlanVisible`. A panel render test.

**Risks:** one more optional parameter on a shared function (keep the default no-op). A large 2,048 px decode on every repaint is cheap, since `drawImage` is scaled. `globalAlpha` must be restored with `save`/`restore`.

**Open questions:** the exact PUT, PATCH and DELETE response bodies from SIM-119.6. Whether `fitChatImage` can be parameterised or needs a copy.
