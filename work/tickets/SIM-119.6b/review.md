## Attempt 1 — 2026-12-14
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: "All matched files use the correct format." (exit 0)
- `pnpm typecheck`: next typegen + tsc clean (exit 0)
- `pnpm check:layers`: "check-layers: 2306 files, no violations" (exit 0)
- `pnpm test`: Test Files 907 passed | 1 skipped (908); Tests 9419 passed | 7 skipped (9426) (exit 0). Matches impl-log.
- `pnpm build`: "Compiled successfully", exit 0 (impl-log said "not run"; the reviewer ran it for plan criterion 6).

### Acceptance criteria
- [x] 1. Upload, replace and remove from the editor; browser downscale; 422 copy. Evidence: `src/ui/plan-image/prepare.ts:24-60`
  (type gate PNG/JPEG, 20 MB / 50 MP input guard, `planUploadSize` = long edge at most 2,048 px via
  `src/lib/plan-image/geometry.ts:19`, `fitChatImage(..., PLAN_IMAGE_LIMITS.maxBytes)` = PNG first then the JPEG ladder,
  re-checked by `validateStaticImage`, `source.close()` in `finally`); `plan-image-api.ts:26-36` (raw Blob body with the
  mime content-type, as `route.ts:31-52` expects); wiring `LayoutEditor.tsx:169-213` (upload, replace, remove with 404
  treated as gone); panel `FloorPlanPanel.tsx` (accept png/jpeg l. 69, Replace/Remove, confirm dialog, `role="alert"`
  error); copy `src/ui/copy/plan-image.ts` (helper names PDF export, `errors.image_too_large/image_invalid`). Tests:
  `prepare.test.ts` (7), `plan-image-api.test.ts` (4), `FloorPlanPanel.test.tsx` (4), all pass.
- [x] 2. "Contain" fit, centred on `grid_w*32` x `grid_h*32`, above floor and below walls/fixtures/desks, follows zoom,
  pan and grid resize. Evidence: `geometry.ts:8-16`; `EditorCanvas.tsx:120-124` (memo on `draft.w`, `draft.h` = refit on
  grid change) and `:158` (passed to `paintRoom`); `paint.ts:113-168` (drawn once before the first non-`floor` op, ops
  sorted by `LAYERS` floor first, `registry.ts:18-25`, `placement.ts:943-949`; `screenRect` with `bounds` and `zoom`;
  `globalAlpha` inside save/restore; skipped at alpha 0). Editor draws no grid lines. Tests: `geometry.test.ts` (7),
  `paint.test.ts › paintRoom plan image` (order, edges, zoom 1.5 with bounds offset, alpha).
- [x] 3. Opacity slider saves to the room; per-browser toggle. Evidence: range 0/100/10 from `PLAN_OPACITY`
  (`FloorPlanPanel.tsx:103-112`); debounced PATCH with revert on failure (`opacity-saver.ts`, `LayoutEditor.tsx:147-168`);
  toggle `EditorToolbar.tsx:51-55` (`aria-pressed`, only when an image exists, `LayoutEditor.tsx:378`), state in
  localStorage `simap.plan-image-shown` (`visibility.ts`, `usePlanVisible.ts`, read after mount, default shown). Tests:
  `opacity-saver.test.ts` (4), `visibility.test.ts` (2), `LayoutEditorViews.test.tsx` toolbar toggle.
- [x] 4. Not part of the layout; no pointer input. Evidence: plan state is `useState` in `LayoutEditor.tsx:137-145`,
  never dispatched to `editorReducer`, not in `Draft`/`draftToRoomLayout`/save payload (`editor-state.ts`, `draft.ts`
  untouched in the diff); painted on the existing `<canvas>` under the pointer layer, no new DOM node over it;
  `MapView.planImage` is a separate optional field (`map-view.ts:43,218-226`, test `toMapView planImage`).
  Upload/remove never reload the room, so the unsaved draft survives (no `reload`/remount call in `uploadPlan`/`removePlan`).
- [x] 5. Check-in map, room view and exports never draw it. Evidence: only `EditorCanvas.tsx:158` passes the 7th
  argument; `RoomMap.tsx:447` and `paintExport` (`paint.ts:181`) call without it; `RoomMap.tsx`, `exportPng.ts`
  unchanged. Test `paint.test.ts › paintExport never draws a plan`.
- [x] 6. All checks pass: see Checks above (all five green, run by the reviewer).
- Load failure: `image-loader.ts` sets `error` on fetch/decode failure; the canvas gets no plan unless `ready`
  (`LayoutEditor.tsx:214-221`); panel shows `planImageCopy.loadError` ("Floor plan could not be loaded", spec l. 922)
  with Retry (`FloorPlanPanel.tsx:40,54-63`). Blob URLs: revoked on version change, on null version, on a stale reply
  and on dispose/unmount (`image-loader.ts`, `usePlanImage.ts`); covered by `image-loader.test.ts` (4).

### Deviations judged
- Opacity saver `seed()`: needed so a failed PATCH reverts to the server-confirmed value (the room's initial opacity
  or the last success) rather than null; small, tested (`opacity-saver.test.ts:44`). Accepted.
- Upload/remove logic in `LayoutEditor.tsx`: the plan already put the wiring there (Approach step 6); the reusable
  parts (`prepare`, api, loader, saver) are in `src/ui/plan-image/`. Accepted.
- Drawing from meta `width`/`height` instead of the decoded natural size: the server stores the parsed header size of
  the same bytes, so both agree; using the meta lets the rect be computed from room data. Accepted.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/plan-image/*` imports only ui and lib, `src/lib/plan-image/*` only lib, all fetches
through `apiFetch` (`LayoutEditorPage.tsx:63`); `check:layers` clean. R3: no env, no secrets. R4: every changed file
is in the plan's file list; no server, migration or member-screen change. R5: new logic tested (40 new tests).
R2/R6/R7: no server or schema change. D36: all strings in `src/ui/copy/plan-image.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- The plan's API note says the browser HTTP cache revalidates the GET with the ETag, but `apiFetch` sends
  `cache: "no-store"` (`src/lib/api/fetch.ts:52`), so each version change downloads the full bytes. Harmless (one
  fetch per version, at most 2 MB, Admin only); worth correcting when SIM-119.6e reuses the loader.
- Removing the plan within 400 ms of an opacity change: the debounced PATCH reaches the server after the DELETE, gets
  404 and shows "The opacity could not be saved." under "Floor plan removed." (`LayoutEditor.tsx:157-160`,
  `removePlan`). Could flush or drop the saver's pending value before DELETE.
- `usePlanImage.ts` carries an `eslint-disable-next-line` comment although the project has no ESLint (D2).

### Follow-ups (out of scope)
- None.
