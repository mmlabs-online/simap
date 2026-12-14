## Attempt 1 — 2026-12-14

### Files touched
| File | Required because |
|---|---|
| src/lib/plan-image/geometry.ts (+test) | `planRect` "contain" fit and `planUploadSize` (pure, shared) |
| src/lib/plan-image/visibility.ts (+test) | per-browser show/hide key |
| src/lib/chat/image-fit.ts (+test) | export `fitLongEdge` for reuse |
| src/lib/sprites/map-view.ts (+test) | `MapView.planImage`, exported `readPlanImageMeta` |
| src/ui/plan-image/plan-image-api.ts (+test) | shared api client |
| src/ui/plan-image/prepare.ts (+test) | browser downscale/re-encode, error copy |
| src/ui/plan-image/image-loader.ts (+test), usePlanImage.ts | blob-URL loader and hook |
| src/ui/plan-image/opacity-saver.ts (+test) | debounced PATCH (adds a small `seed()` for the revert value) |
| src/ui/copy/plan-image.ts | D36 copy |
| src/ui/roomlayout/paint.ts (+test) | optional 7th `plan` param |
| src/ui/roomlayout/EditorCanvas.tsx | `plan` prop passed to `paintRoom` |
| src/ui/roomlayout/usePlanVisible.ts | per-browser toggle hook |
| src/ui/roomlayout/FloorPlanPanel.tsx (+test) | right-column panel |
| src/ui/roomlayout/EditorToolbar.tsx, LayoutEditorViews.test.tsx | toggle button and test |
| src/ui/roomlayout/LayoutEditor.tsx, LayoutEditorPage.tsx | wiring (plan state outside the reducer) |

### Tests added / changed
- geometry (7), visibility (2), image-fit (1), map-view (1), prepare (7), plan-image-api (4), image-loader (4), opacity-saver (4), paint plan image (5), FloorPlanPanel (4), EditorToolbar toggle (1): 40 new tests, as listed in plan.md.

### Checks (actual output summary)
- typecheck: clean (next typegen + tsc)
- check:layers: 2306 files, no violations
- format:check: All matched files use the correct format.
- test: Test Files 907 passed | 1 skipped (908); Tests 9419 passed | 7 skipped (9426)
- build: not run

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
