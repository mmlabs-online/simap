Status: READY

# Plan — SIM-119.6b: Plan image background in the layout editor

## Scope summary
`docs/spec-v1.md` LAY-08 Phase 2 (lines 890–958), D200, D202 (SIM-119.6 answers). Quoted parts this ticket implements:

- **One image per room** (l. 892–897): "The upload is reached from the layout editor's "Floor plan" control and from the
  "Generate with AI" dialog; both use the same endpoint and replace the room's current image. Upload, replace and
  remove work whether or not the room is occupied (only generation needs an empty room, D113) and need no working AI
  setting (the background is useful without AI). Only an Admin uploads, reads, replaces or removes it".
- **Formats and limits** (l. 898–904): "Static PNG or JPEG only (no WebP, GIF, HEIC, SVG, PDF or animation; APNG
  refused). Before upload the browser downscales the image so its long edge is at most 2,048 px and re-encodes it (PNG
  stays PNG if it fits, otherwise JPEG). The server checks, before any DB write: at most 2 MB, each side 1–2,048 px,
  and the declared type's header parses (422 `image_too_large` / `image_invalid`) … The control's helper text says a
  PDF plan must be exported to PNG or JPEG first."
- **API** (l. 909–914): "`PUT /api/rooms/[id]/plan-image` (raw body, `image/png` or `image/jpeg`; replaces), `GET` (the
  bytes; ETag from the sha256, `If-None-Match` answers 304, `Cache-Control: private, no-cache`; the browser shows it from
  a blob: URL through the existing image URL cache), `PATCH` (`{ opacity }`) and `DELETE`. Never a public link, never a
  token in a URL. … The editor's room read gains `planImage: { width, height, opacity, version } | null` for Admins only."
- **Background in the editor** (l. 915–922): "Shown only in the Admin layout editor (`/rooms/<code>/edit`, desktop only,
  §8); never on the check-in map, room view, exports or any member screen. It is drawn fitted to the room's grid area
  (`grid_w × 32` by `grid_h × 32` room px, "contain": aspect kept, centred), above the floor layer and below walls,
  fixtures, desks and grid lines, at the room's opacity (0–100 % in steps of 10, default 40 %). It follows zoom and pan;
  a grid size change refits it. A toolbar toggle shows or hides it (per browser, not stored; default shown). The opacity
  slider saves to the room (shared by the org's Admins, last write wins, not audited). The image takes no pointer input
  and is not part of the layout: `RoomLayout`, `checkLayoutRules`, undo, save and the layout version ignore it. If it
  cannot be loaded the editor works without it and shows "Floor plan could not be loaded"."
- **Out of this phase** (l. 954–955, OQ-239): "moving, scaling or rotating the image independently of the grid; more than
  one image per room; PDF or multi-page input; showing the plan to Managers or Users; tracing tools."
- D202 (SIM-119.6): "2 MB = 2,097,152 bytes in one shared constant; replace keeps opacity; opacity changes neither bump
  the version nor audit; PUT 200, DELETE 204 (404 when absent); `planImage` omitted for non-Admins".
- D36: UI copy in `src/ui/copy/<feature>.ts`.

Real SIM-119.6 contract (checked in code, see `## API contract`): `src/app/api/rooms/[id]/plan-image/route.ts:31-109`,
`src/server/layout/plan-image.ts:33-176`, `src/lib/validate/plan-image.ts:1-25`, `src/lib/sprites/layout.ts:67-88`,
`src/server/layout/layout.ts:258,271`.

**Gap found:** the editor's room read already returns `planImage` (server), but the browser drops it:
`toMapView` (`src/lib/sprites/map-view.ts:138-198`) does not copy it and `MapView` (l. 20-40) has no field. This ticket
adds it.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin uploads, replaces and removes the image from the editor; the browser downscales before upload and shows the 422 refusals with clear copy. | `prepare.test.ts` (fit to ≤ 2,048 px long edge, PNG kept when ≤ 2,097,152 B, JPEG ladder otherwise, wrong input type / undecodable → `image_invalid`, oversize → `image_too_large`, output re-checked by `validateStaticImage`); `plan-image-api.test.ts` (PUT raw body + content-type, 200 meta, 422 codes, DELETE 204, 404); `FloorPlanPanel.test.tsx` (empty / with-image / busy / error states; 422 codes render `planImageCopy.errors.*`; helper text names PDF export). Local run: upload a large PNG → stored ≤ 2,048 px; Replace; Remove asks for confirmation then clears. |
| 2 | The background is drawn fitted "contain" on the grid, above the floor layer and below walls, fixtures, desks and grid lines, and follows zoom, pan and grid resizes. | `geometry.test.ts › planRect` (wide, tall, square, exact-fit, grid resize, bad sizes); `paint.test.ts › paintRoom plan image` (drawn once, after the last `floor` op and before the first non-floor op; at the end when every op is floor; at the start when no floor op; `screenRect` with non-zero `bounds` origin at zoom 1.5; `globalAlpha` = opacity/100 inside save/restore; skipped at alpha 0). Local run: zoom, Space-drag pan, resize the grid in the Inspector → image refits. (The editor draws no grid lines today, so "below grid lines" holds trivially.) |
| 3 | The opacity slider saves to the room; the toggle hides or shows the background per browser. | `opacity-saver.test.ts` (fake timers: one PATCH 400 ms after the last change, flush on dispose, revert on failure, stale success ignored); `visibility.test.ts` (default shown, "0" = hidden, storage throws → shown, write swallows errors); `LayoutEditorViews.test.tsx › EditorToolbar floor plan toggle` (absent without image, `aria-pressed` reflects state). Local run: move slider, reload page → same opacity; toggle off, reload → still hidden in this browser, another browser shows it. |
| 4 | The image is not part of the layout: `RoomLayout`, `checkLayoutRules`, undo, save and the layout version ignore it, and it takes no pointer input. | Code review: plan meta lives in `LayoutEditor` `useState`, never in `editorReducer` / `Draft` / `draftToRoomLayout` / `savePayload`; it is painted on the existing `<canvas>` (no new DOM element over the click layer). `map-view.test.ts` checks `planImage` is a separate `MapView` field. Local run: upload/opacity/remove do not set "Unsaved" and add no undo step. |
| 5 | The check-in map, room view and exports never draw it. | `paint.test.ts › paintExport never draws a plan` (no plan parameter on `paintExport`); grep: only `EditorCanvas.tsx` passes the `plan` argument to `paintRoom`; `RoomMap.tsx` and `exportPng.ts` are not modified. |
| 6 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- In the deployed editor with a real floor plan (PNG and a phone JPEG): the plan lines up "contain" with the grid, the
  opacity looks right at 40 %, and the furniture stays readable above it.
- Confirm the image never appears on `/rooms/<code>` (room view), the check-in map or the PNG export.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/plan-image/geometry.ts` (new) | `planRect(gridW, gridH, imgW, imgH): Rect \| null` ("contain", centred, room px, `TILE` = 32) and `planUploadSize(w, h)` (long edge ≤ `PLAN_IMAGE_LIMITS.maxPx`, never upscaled). | Pure fit math (rule 6); shared with SIM-119.6e / 7c. | No |
| `src/lib/plan-image/geometry.test.ts` (new) | Unit tests. | R5. | No |
| `src/lib/plan-image/visibility.ts` (new) | `PLAN_SHOWN_KEY = "simap.plan-image-shown"`, `loadPlanShown(getStorage)`, `writePlanShown(getStorage, shown)` (try/catch, pattern of `src/lib/music/listen.ts:3,27-50`). | Per-browser toggle state, testable without DOM. | No |
| `src/lib/plan-image/visibility.test.ts` (new) | Unit tests. | R5. | No |
| `src/lib/chat/image-fit.ts` | Export the private `scaled` (l. 9-17) as `fitLongEdge(w, h, max)`; `fitSize`/`thumbSize` keep using it. `fitChatImage` (l. 39-52) already takes `maxBytes`: reused as is. | Reuse the chat helper instead of copying it (ticket technical notes). | No |
| `src/lib/chat/image-fit.test.ts` | One test for `fitLongEdge` with a custom max. | R5. | No |
| `src/lib/sprites/map-view.ts` | `MapView.planImage?: PlanImageMeta \| null`; `toMapView` copies it: `null` → `null`, valid `{width,height ≥1 ints, opacity 0–100 step 10, version ≥1 int}` → the meta, absent or malformed → key absent. | The editor needs the meta; today it is dropped (l. 182-197). | No |
| `src/lib/sprites/map-view.test.ts` | Tests for the three cases. | R5. | No |
| `src/ui/plan-image/plan-image-api.ts` (new) | `createPlanImageApi(fetcher: ApiFetch)` with `get(roomId) → Blob` (png/jpeg only, else `internal`), `put(roomId, bytes, mime) → PlanImageMeta`, `setOpacity(roomId, opacity) → PlanImageMeta`, `remove(roomId) → null`. Uses `apiCall` from `src/ui/mapItems/map-items-api.ts:38-59`; validates the meta shape (`readPlanImageMeta` from `map-view.ts` helper, exported). | One shared client for 6b, 6e, 7c; R1 (through `apiFetch` only). | No |
| `src/ui/plan-image/plan-image-api.test.ts` (new) | Fake fetcher tests. | R5. | No |
| `src/ui/plan-image/prepare.ts` (new) | `preparePlanImage(file, converter = chatCanvasConverter)` and `planImageErrorMessage(code)`. | Browser downscale + re-encode, reusable by 6e and 7c (caller's request). | No |
| `src/ui/plan-image/prepare.test.ts` (new) | Fake converter tests. | R5. | No |
| `src/ui/plan-image/image-loader.ts` (new) | `createPlanImageLoader({ load, create, revoke, decode, onChange })`: `sync(roomId, version \| null)`, `retry()`, `state()` → `{ status: "none"\|"loading"\|"ready"\|"error", source, width, height }`, `dispose()`; stale-response guard, revokes the old URL on version change and dispose. Same shape as `createCatalogImages`. | Testable blob-URL logic (vitest env is `node`, no DOM). | No |
| `src/ui/plan-image/image-loader.test.ts` (new) | Unit tests. | R5. | No |
| `src/ui/plan-image/usePlanImage.ts` (new) | Thin hook over the loader (`URL.createObjectURL`, `Image.decode`, `onChange` → state bump); args `(api, roomId, meta)`. | React wiring; reusable by 6e (preview). | No |
| `src/ui/plan-image/opacity-saver.ts` (new) | `createOpacitySaver({ save, delayMs = 400, onSaved, onFailed })`: `change(roomId, n)`, `flush()`, `dispose()` (flushes). Debounce, last write wins, a reply for an older value is ignored. | Debounced PATCH, testable with fake timers. | No |
| `src/ui/plan-image/opacity-saver.test.ts` (new) | Fake-timer tests. | R5. | No |
| `src/ui/copy/plan-image.ts` (new) | `planImageCopy` (keys in Approach step 8). | D36; shared by 6e/7c, so not inside `roomlayout.ts`. | No |
| `src/ui/roomlayout/paint.ts` | `paintRoom` gains a 7th optional param `plan?: { src: CanvasImageSource; rect: Rect; alpha: number }`, drawn once before the first op whose `layer !== "floor"` (or after the loop if none), inside `ctx.save()/restore()` with `globalAlpha = alpha`, smoothing on (`"high"`); skipped when `alpha <= 0`. `paintExport` (l. 155-178) unchanged. | AC 2, 5. | No |
| `src/ui/roomlayout/paint.test.ts` | New `describe("paintRoom plan image")` + `paintExport never draws a plan`. | R5. | No |
| `src/ui/roomlayout/EditorCanvas.tsx` | New optional prop `plan?: { source: CanvasImageSource; width: number; height: number; opacity: number } \| null`; memo `planRect(draft.w, draft.h, width, height)`; pass `{src, rect, alpha: opacity/100}` to `paintRoom` (l. 149); add to the effect deps (l. 152). | AC 2. | No |
| `src/ui/roomlayout/usePlanVisible.ts` (new) | Hook: `useState(() => loadPlanShown(() => localStorage))` read after mount (SSR-safe), `toggle()` writes. | AC 3 (per browser). | No |
| `src/ui/roomlayout/FloorPlanPanel.tsx` (new) | Right-column "Floor plan" section (states, file input, Replace, Remove + confirm via `EntityFormDialog`, opacity range, live region). | AC 1, 3. | No |
| `src/ui/roomlayout/FloorPlanPanel.test.tsx` (new) | `renderToStaticMarkup` state tests (pattern of `FloorPicker.test.tsx`). | R5. | No |
| `src/ui/roomlayout/EditorToolbar.tsx` | Optional `plan?: { shown: boolean; onToggle: () => void }`; when given, a tonal sm `Button` with `aria-pressed={shown}` and label `planImageCopy.show`, placed after "Generate with AI" (l. 39-47), before the spacer. | Spec: "A toolbar toggle shows or hides it". | No |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` | Toolbar toggle tests (existing `EditorToolbar` render at l. 102). | R5. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | Props `planImageApi?: PlanImageApi`; `const [planMeta, setPlanMeta] = useState(view.planImage)`; `usePlanVisible`, `usePlanImage`, `createOpacitySaver`; pass `plan` to `EditorCanvas` (l. 305-318) only when shown and ready; `plan` to `EditorToolbar` (l. 273-288) only when `planMeta`; render `FloorPlanPanel` after `FloorPicker` (l. 362-369) only when `view.planImage !== undefined && planImageApi`. | Wiring; keeps the meta out of the reducer (AC 4). | No |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | `const planImageApi = useMemo(() => createPlanImageApi(apiFetch), [apiFetch])` next to `aiApi` (l. 61) and pass it to `LayoutEditor` (l. 87-100). | Same pattern as `aiApi`. | No |

No other file. `RoomMap.tsx`, `exportPng.ts`, `editor-state.ts`, `draft.ts` and every server file stay untouched.

## Data model / migration
None. (SIM-119.6 shipped `room_plan_image`.)

## API contract
No endpoint change. The client is written against the merged SIM-119.6 route
(`src/app/api/rooms/[id]/plan-image/route.ts`), all `{ tier: "admin" }` via `withAuth`:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/{id}/plan-image` | raw body; `content-type: image/png` or `image/jpeg`; ≤ 2,097,152 B | 200 `{ width, height, opacity, version }` (`PlanImageMeta`; replace bumps `version`, keeps `opacity`), `Cache-Control: no-store` | 422 `image_too_large` / `image_invalid`; 404 `not_found` (non-UUID / unknown / other org's room); 503 `unavailable`; 401/403 from the wrapper | Admin |
| GET | same | (optional `If-None-Match`) | 200 bytes, `Content-Type` png/jpeg, `ETag: "<sha256 hex>"`, `Cache-Control: private, no-cache`; 304 on a matching ETag | 404 `not_found` (no image); 503 | Admin |
| PATCH | same | `{ "opacity": n }` exactly, n ∈ {0,10,…,100} | 200 `PlanImageMeta` (version unchanged) | 400 `invalid_request`; 404 `not_found` (no image) | Admin |
| DELETE | same | — | 204 empty | 404 `not_found` (no image) | Admin |
| GET | `/api/rooms/{id}/layout` (existing) | — | adds `planImage: PlanImageMeta \| null` for Admins; key absent for other tiers (`src/server/layout/layout.ts:258,271`) | — | any tier |

The client does not send `If-None-Match` itself: it refetches only when `planImage.version` changes, and the browser's
HTTP cache revalidates with the ETag on its own (`no-cache`), so a 304 never reaches our code as a non-OK response.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/plan-image/geometry.test.ts › planRect contains a wide image, centred vertically` | 10×6 grid (320×192 px), image 2000×500 → w 320, h 80, x 0, y 56. |
| `geometry.test.ts › planRect contains a tall image, centred horizontally` | 10×6 grid, image 500×2000 → h 192, w 48, x 136, y 0. |
| `geometry.test.ts › planRect fills an exact-aspect grid` | image 640×384 on 10×6 → {0,0,320,192}. |
| `geometry.test.ts › planRect square image on a non-square grid` | aspect kept, centred. |
| `geometry.test.ts › planRect refits when the grid changes` | same image, 10×6 vs 20×6 → different rect. |
| `geometry.test.ts › planRect returns null for zero, negative or non-finite sizes` | guards. |
| `geometry.test.ts › planUploadSize caps the long edge at 2048 and never upscales` | 4096×1024 → 2048×512; 800×600 unchanged; 1×5000 → width ≥ 1. |
| `src/lib/plan-image/visibility.test.ts › default shown; "0" hidden; "1" shown; getItem throws → shown; write stores "0"/"1" and swallows a throwing setItem` | toggle state. |
| `src/lib/chat/image-fit.test.ts › fitLongEdge uses the given max` | shared helper. |
| `src/lib/sprites/map-view.test.ts › planImage: null kept, valid meta kept, absent or malformed (opacity 45, width 0, string) leaves the key absent` | meta parse. |
| `src/ui/plan-image/prepare.test.ts › keeps PNG when it fits in 2 MB` | fake converter, size passed to `render` is `planUploadSize`. |
| `prepare.test.ts › falls back to the JPEG ladder when the PNG is over 2,097,152 bytes` | PNG kept/JPEG fallback rule. |
| `prepare.test.ts › image_too_large when every JPEG step is still too big` | ladder end. |
| `prepare.test.ts › image_invalid for a WebP/GIF/PDF file type, an undecodable file or a failed encode` | formats. |
| `prepare.test.ts › image_too_large for an input over PHOTO_INPUT_LIMITS (20 MB or 50 MP) without decoding` | input guard. |
| `prepare.test.ts › re-checks the output with validateStaticImage and closes the source` | validator, cleanup. |
| `prepare.test.ts › planImageErrorMessage maps image_too_large / image_invalid to plan copy, others to apiErrorMessage` | error copy. |
| `src/ui/plan-image/plan-image-api.test.ts › put sends PUT with raw bytes and the mime content-type; 200 → meta` | contract. |
| `plan-image-api.test.ts › put 422 image_too_large / image_invalid → codes; malformed 200 body → internal` | refusals. |
| `plan-image-api.test.ts › get 200 png/jpeg → blob; text/html → internal; 404 → not_found` | GET. |
| `plan-image-api.test.ts › setOpacity PATCHes {opacity}; remove DELETE 204 → ok, 404 → not_found; network throw → unavailable` | PATCH/DELETE. |
| `src/ui/plan-image/image-loader.test.ts › loads once per (room, version), decodes, reports ready with natural size` | fetch/decode. |
| `image-loader.test.ts › version change revokes the old URL and loads again; null version → none and revoke` | refit/replace/remove. |
| `image-loader.test.ts › a late response for an old version is revoked and ignored` | stale guard. |
| `image-loader.test.ts › load or decode failure → error; retry loads again; dispose revokes` | load failure state. |
| `src/ui/plan-image/opacity-saver.test.ts › one save 400 ms after the last change` | debounce. |
| `opacity-saver.test.ts › dispose flushes a pending value` | unmount. |
| `opacity-saver.test.ts › failure calls onFailed with the last saved value (revert); success calls onSaved with the meta` | revert / last write wins. |
| `opacity-saver.test.ts › a reply for an older value does not override a newer pending change` | ordering. |
| `src/ui/roomlayout/paint.test.ts › paintRoom plan image › drawn between the last floor op and the first wall op` | order. |
| `paint.test.ts › … drawn last when every op is floor; first when there is no floor op` | edges. |
| `paint.test.ts › … uses screenRect with the bounds origin at zoom 1.5` | follows zoom/pan offsets. |
| `paint.test.ts › … sets globalAlpha inside save/restore and smoothing on; nothing drawn at alpha 0; nothing extra without plan` | opacity, no-op default. |
| `paint.test.ts › paintExport never draws a plan` | AC 5. |
| `src/ui/roomlayout/FloorPlanPanel.test.tsx › empty state shows "No floor plan yet.", Upload, helper with the PDF line, input accept="image/png,image/jpeg"` | AC 1. |
| `FloorPlanPanel.test.tsx › with image: size line, Replace, Remove, range min 0 max 100 step 10 with aria-valuetext "40 %"` | AC 1, 3. |
| `FloorPlanPanel.test.tsx › busy state sets aria-busy and disables the controls; error code renders role=alert with plan copy` | AC 1. |
| `FloorPlanPanel.test.tsx › load error shows "Floor plan could not be loaded" (role=status) and Retry; range disabled while hidden` | load failure. |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx › EditorToolbar floor plan toggle: absent without plan; aria-pressed true/false` | AC 3. |

## Approach
1. **Lib first.** `src/lib/plan-image/geometry.ts`: `planRect` = `k = min(gw*32/iw, gh*32/ih)`, `w = iw*k`, `h = ih*k`,
   `x = (gw*32 - w)/2`, `y = (gh*32 - h)/2` (room px; `screenRect` does the whole-pixel rounding). `planUploadSize` =
   `fitLongEdge(w, h, PLAN_IMAGE_LIMITS.maxPx)`. `visibility.ts` as in the table. Export `fitLongEdge` from
   `image-fit.ts`. Lib layer imports only lib (R1).
2. **MapView.** Add `planImage` to `MapView` and `toMapView`; export a small `readPlanImageMeta(raw)` validator from
   `map-view.ts` (bounds from `PLAN_OPACITY`) so the API client reuses it.
3. **Shared browser helpers in `src/ui/plan-image/`** (a new ui feature folder, so SIM-119.6e's dialog and SIM-119.7c's
   Rooms dialog import them without depending on the editor):
   - `plan-image-api.ts` (table above).
   - `prepare.ts`: refuse `file.type` not in `PLAN_IMAGE_TYPES` → `image_invalid` (spec: PNG or JPEG only); refuse
     `file.size > PHOTO_INPUT_LIMITS.maxBytes` → `image_too_large`; `converter.decode` (EXIF orientation applied,
     metadata dropped by the fresh canvas, `chat-image-canvas.ts:52-57,75-83`); `w*h > maxPixels` → `image_too_large`;
     `render(planUploadSize(w,h))`; `fitChatImage(rendered.encode, PLAN_IMAGE_LIMITS.maxBytes)` (PNG first, then the
     JPEG ladder); `validateStaticImage(bytes, mime, PLAN_IMAGE_LIMITS)` (same check the server runs, route l. 39);
     `source.close()` in `finally`; never throws. Mirrors `prepareChatImage` (`src/ui/checkin/chat-image.ts:20-53`)
     with the plan limits; `prepareChatImage` itself is not changed.
   - `image-loader.ts` + `usePlanImage.ts` (fetch → `createObjectURL` → `Image.decode()` → revoke on version change
     / unmount; the `createCatalogImages` pattern).
   - `opacity-saver.ts`.
4. **Painter.** Add the optional `plan` param to `paintRoom`; draw it at the first op with `op.layer !== "floor"`
   (ops are sorted by `manifest.layers`, floor first, `placement.ts:943-949`, `registry.ts:18-25`). Only
   `EditorCanvas` passes it; `RoomMap` and `paintExport` keep calling without it (AC 5 by construction).
5. **EditorCanvas.** New `plan` prop; `useMemo` of the rect on `draft.w`, `draft.h`, image size; add to the paint
   effect deps. Painted on the existing canvas under the click layer, so it takes no pointer input and no new DOM
   node is added (AC 4).
6. **LayoutEditor wiring.** `planMeta` in `useState(view.planImage ?? null)` (seeded once; the page remounts the editor
   on Reload, which reseeds it). Upload: `preparePlanImage` → `api.put` → `setPlanMeta(meta)` (new version → loader
   refetches) and set shown to true. Remove: confirm dialog → `api.remove` → `setPlanMeta(null)`; a 404 also clears it
   (already gone). Opacity: local `opacity` state for live preview; `saver.change(roomId, n)`; on failure revert to the
   last saved value and show `errors.opacity`. **Never reload the room after these calls:** a new view remounts the
   editor and would drop the unsaved draft (`LayoutEditorPage.tsx:79-88`). Controls stay usable while the layout is
   dirty or saving (the image is independent of the layout); they are disabled only during their own upload/remove.
7. **Panel and toolbar (UX).** `FloorPlanPanel` in the right column after `FloorPicker`: heading "Floor plan", state line
   (`empty` / `loading` / `size(w,h)` / `loadError` + Retry, `role="status"`), a visually hidden
   `<input type="file" accept="image/png,image/jpeg">` driven by an Upload/Replace `Button`, Remove (tonal, opens an
   `EntityFormDialog` confirmation), an `<input type="range" min=0 max=100 step=10>` with a visible label, the value
   as "40 %" and `aria-valuetext`, disabled while the background is hidden, helper text, an inline `role="alert"` error
   line and one `aria-live="polite"` line for "Floor plan saved." / "Floor plan removed.". Upload busy: `aria-busy`,
   label "Uploading…". Toolbar: an `aria-pressed` toggle "Show floor plan" only when the room has an image.
8. **Copy** `src/ui/copy/plan-image.ts` → `planImageCopy`: `title`, `show`, `upload`, `replace`, `remove`,
   `uploading`, `removing`, `empty`, `loading`, `loadError: "Floor plan could not be loaded"` (spec wording), `retry`,
   `size(w, h)`, `opacity`, `opacityValue(n)`, `helper` ("PNG or JPEG. Large images are scaled down before upload.
   Export a PDF plan to PNG or JPEG first. Only Admins see it, here in the editor."), `saved`, `removed`,
   `removeConfirm: { title, body, submit, cancel }` (body: "The image is deleted for every Admin of this room. The
   layout does not change."; no AI wording, since the AI dialog wiring is SIM-119.6e), `errors: { image_too_large,
   image_invalid, opacity }`. No literals in components (`no-literals.test.ts`).
9. Run the checks.

Rules: R1 (all fetches through `apiFetch` via the api factory; lib stays pure; `src/ui/plan-image` imports only ui and
lib), R3 (no env, nothing secret), R4 (no server, migration, AI dialog or member-screen change), R5 (tests above),
R6/R7 untouched (server unchanged), D36 (copy file).

## Specialist input used
- frontend #1 painter param + pure `planRect` + EditorCanvas-only: **adopted** (lib path `src/lib/plan-image/` instead
  of `src/lib/sprites/plan-rect.ts`, to sit with the other shared plan-image code).
- frontend #2 api factory + hook with version refetch and stale guard: **adopted**, moved to `src/ui/plan-image/` so
  6e/7c reuse it; **rejected** manual `If-None-Match`/304 handling (browser HTTP cache already revalidates; refetch is
  keyed on `version`).
- frontend #2 "hidden means not fetched": **rejected**; the image is fetched whenever the room has one, so toggling is
  instant and the error state is known. At most 2 MB, Admin-only page.
- frontend #3 `preparePlanImage` with `fitSize`-style fit, `fitChatImage(maxBytes)`, validator, `PHOTO_INPUT_LIMITS`:
  **adopted** (`fitChatImage` already takes `maxBytes`; `scaled` is exported as `fitLongEdge`), placed in
  `src/ui/plan-image/prepare.ts`.
- frontend #4 vs ux #1 (**panel location**): **right column panel chosen.** Reasons: the opacity slider is used while
  looking at the canvas, and a popover/dialog panel would cover part of it and trap focus; the right column already
  holds the related "Floor" picker and needs no new popover component (the codebase has no popover primitive, only
  `EntityFormDialog`); the toolbar stays short. From ux #1 the toolbar keeps only the show/hide toggle (spec: "a
  toolbar toggle"), shown only when an image exists.
- frontend #5 / ux #5 opacity: local preview + 400 ms debounced PATCH, revert on failure, disabled while hidden:
  **adopted**.
- frontend #6 toggle `aria-pressed` + localStorage: **adopted** (key `simap.plan-image-shown`, dotted style of
  `simap.music-volume`); ux's `role="switch"` not used, to match the editor's existing `aria-pressed` buttons.
- frontend #7 vs ux copy keys (**copy location**): **new `src/ui/copy/plan-image.ts` chosen** over
  `roomlayout.editor.floorPlan`: the upload strings, limits and error copy will be reused by the Generate dialog (6e)
  and the Rooms dialog (7c), and `layout-ai.ts` is the precedent for a feature-level copy file next to `roomlayout.ts`.
  ux's key names are kept.
- ux #2–#4: inline 422 errors, Replace without confirmation, Remove with confirmation: **adopted**; confirmation text
  kept general (ux risk note).
- ux #6 loading/empty/error states with Retry: **adopted**, shown in the panel only (not duplicated next to the toolbar
  toggle).
- ux #6/#8 thumbnail, focus-trapped panel: **not needed** with the right-column choice; no thumbnail (the canvas shows
  the image; the panel shows the pixel size).

## Assumptions
- Spec says the blob URL goes "through the existing image URL cache". `createCatalogImages` is keyed by device / item
  / set ids and synced from seat devices and art entries, so it does not fit one per-room image; the new loader follows
  the same pattern (fetch, `createObjectURL`, decode, revoke) rather than reusing that object. Non-blocking.
- Catalog items whose layer is `"floor"` (rugs, floor-kind items) are drawn under the plan, because the spec puts the
  plan "above the floor layer".
- The editor draws no grid lines today, so "below grid lines" needs no work.
- The client refuses picked files whose type is not `image/png` / `image/jpeg` (spec: "Static PNG or JPEG only"), even
  though the canvas could convert a WebP. An APNG is decoded to its first frame and re-encoded as a static PNG, which
  the server accepts.
- Opacity 0 % draws nothing (skip `drawImage`).
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. SIM-119.6e (Generate dialog) and
  SIM-119.7c will later import `src/ui/plan-image/*` and edit `LayoutEditor.tsx` / `EditorToolbar.tsx`.
- Size: about 500–600 changed lines of production code plus about 450 lines of tests, above the ~400-line rough
  guide. It is kept as one ticket because the painter, the loader and the panel only make sense together. A fallback
  split is below if the orchestrator wants one.

## Blocking questions
None. Defaults taken without asking Ming (each can be overridden after merge):
1. Panel location: right-column "Floor plan" section plus a toolbar show/hide toggle (rather than a toolbar popover).
2. Copy file: `src/ui/copy/plan-image.ts` (shared with 6e/7c).
3. Remove confirmation wording does not mention AI.
4. The image is fetched even while hidden.

## Split proposal
None required. Fallback if the diff is too large in review: (a) **SIM-119.6b** = lib geometry/visibility, MapView
field, api client, loader, painter, EditorCanvas, toolbar toggle and a minimal panel with opacity only (an image
uploaded through the API shows); (b) **SIM-119.6b2** = `prepare.ts`, upload/replace/remove controls and the
confirmation dialog.
