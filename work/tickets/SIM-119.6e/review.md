## Attempt 1 — 2026-12-14
Verdict: REWORK

Reviewed head d086b6c7 against origin/main.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "2308 files, no violations"
- `pnpm test` — exit 0, "Tests 9466 passed | 7 skipped (9473)" (matches impl-log)
- `pnpm build` — exit 0

### Acceptance criteria
- [x] With an image the dialog shows the preview and the checked checkbox with the provider-specific privacy line; without one neither appears — evidence: `src/lib/layout-editor/ai-dialog.ts:278-282` (open sets `useImage: image !== null`), `src/ui/roomlayout/LayoutAiDialog.tsx:160-180`, copy `src/ui/copy/layout-ai.ts:5,136-139`; wiring `src/ui/roomlayout/LayoutEditor.tsx:262-270,503-504`; tests `LayoutAiDialog.test.tsx:291` "shows the preview, a checked box and the provider line" (Claude and Gemini), "is hidden without an image, and after the prompt step" — pass.
- [x] Checked → size and generate requests carry the image version; unchecked → they do not — evidence: snapshot at `ai-dialog.ts:296-297`, size sends it `ai-run.ts:61-66`, Draw sends the size run's snapshot `ai-run.ts:142` (not the live checkbox), body only when a number `layout-ai-api.ts:100,132`; tests `ai-run.test.ts:163` (incl. "keeps the size run's snapshot") and `layout-ai-api.test.ts:74` — pass.
- [x] The prompt is prefilled when empty and an image is attached, and stays editable — evidence: `AI_IMAGE_PROMPT` `ai-dialog.ts:16` = "Lay out this room following the floor plan image."; open `:281`, re-check `:287`, never over typed text; `editPrompt` unchanged; tests `ai-dialog.test.ts:588` block (open/toggle cases), `LayoutAiDialog.test.tsx` "renders the prefilled prompt" — pass.
- [x] 409 `plan_image_changed` reloads the room; 422 `ai_image_unsupported` shows the suggestion copy — evidence: `ai-dialog.ts:215-216,243,269`; per D204 the 409 shows the message plus "Reload room" (`LayoutAiDialog.tsx:283`, copy `layout-ai.ts:118`); 422 copy `layout-ai.ts:119-120` suggests another model in Settings or unchecking, with the Settings button (`LayoutAiDialog.tsx:25-30,290`) and a return to the prompt step so the box is editable; tests `ai-dialog.test.ts` "maps plan_image_changed and ai_image_unsupported in every phase", "image_unsupported during generate returns to the prompt step", `LayoutAiDialog.test.tsx` "plan_image_changed shows the message and Reload room; ..." — pass.
- [x] All checks pass — see Checks.
- [ ] Ticket Scope bullet "Upload from the dialog uses the same endpoint as the editor control." — NOT BUILT, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — ticket scope item not delivered
- **Where**: `src/ui/roomlayout/LayoutAiDialog.tsx` (prompt step, ~line 160), `src/ui/roomlayout/LayoutEditor.tsx:169-190` (`uploadPlan`), `:500-510` (dialog props).
- **Expected**: The ticket's `## Scope` lists "Upload from the dialog uses the same endpoint as the editor control." and spec LAY-08 Phase 2 "One image per room" (docs/spec-v1.md:894-895) says the upload "is reached from the layout editor's 'Floor plan' control and from the 'Generate with AI' dialog; both use the same endpoint". The approved plan (Files table, LayoutAiDialog row; "Upload from the dialog" paragraph) commits to a thin trigger reusing 6b's upload path, with the skip-to-follow-up fallback allowed ONLY "if 6b's helper is not reusable without a refactor".
- **Actual**: No upload control in the dialog. The fallback condition does not hold: 6b ships `uploadPlan(file: File)` in `LayoutEditor.tsx:169` (prepare/downscale + `planImageApi.put`, sets `planMeta`), already passed as a plain callback to `FloorPlanPanel` (`LayoutEditor.tsx:486`). Reusing it needs a prop, not a refactor. impl-log records it as a follow-up citing "not an AC", but the item is in the ticket's own Scope and the plan; R4 means stay inside the plan, which includes it.
- **Fix instruction**:
  1. `LayoutAiDialog`: add optional props `onUploadPlan?: (file: File) => void`, `uploadBusy?: boolean`, `uploadError?: string | null`. In the prompt step, when `!s.image` and `onUploadPlan` is set, render a small file control (`accept="image/png,image/jpeg"`, label from copy, e.g. `copy.image.add` = "Add a floor plan image"), disabled while `uploadBusy`, and show `uploadError` under it. Optionally also a "Replace image" trigger when `s.image` is set (same callback).
  2. `LayoutEditor`: pass `onUploadPlan={(f) => void uploadPlan(f)}` (only when `view.planImage !== undefined && planImageApi`, same guard as the panel), `uploadBusy={planBusy === "upload"}`, `uploadError={planError}`. Same endpoint as the editor control by construction.
  3. After a successful upload the open dialog must pick up the new image: add a reducer action (e.g. `{ type: "setImage", image: { version } | null }`, ignored outside step `prompt`) that sets `image`, sets `useImage: true` when an image appears, and applies the same empty-prompt prefill; dispatch it from `useLayoutAiRun` when `planImage?.version` changes while the dialog is open (effect on `i.planImage?.version`). The preview then comes from the existing `planPreviewUrl`.
  4. Copy in `src/ui/copy/layout-ai.ts` (D36). Tests: reducer `setImage` cases (prefill, ignored outside prompt, no overwrite of typed text); `LayoutAiDialog.test.tsx` "no image + upload available shows the add control" and "hidden without onUploadPlan".

### Rules (CLAUDE.md)
- R1: all changes in `src/ui`/`src/lib`, `@/` imports; check:layers clean. No violations.
- R2/R3/R6/R7: no schema, env, server or route change. No violations.
- R4: no out-of-plan files; but a planned item is missing (Issue 1).
- R5: new logic has tests (4 test files). OK.
- D36: all new strings in `src/ui/copy/layout-ai.ts`. OK.

### Blockers from review agents
None.

### Nits (do not block)
- `LayoutEditor.tsx:269-270` reads the preview URL by duck-typing `planImg.source.src` (an `HTMLImageElement` from `usePlanImage`'s `decodeImage`). Works today; consider exposing the blob URL from `usePlanImage`/the loader instead so a change of decoder (e.g. to `ImageBitmap`) does not silently drop the preview.
- Privacy line is shown only while the box is checked and the provider is known (`LayoutAiDialog.tsx:176`); acceptable reading of the spec, noted for Ming's after-merge check.
- `LayoutAiDialog.tsx:163` keeps an `eslint-disable` comment although the repo has no ESLint (D2); harmless.

### Follow-ups (out of scope)
- None beyond Issue 1 (which is in scope).

### Ming verification after merge (from plan)
- Real-provider run with a floor plan on Claude and on Gemini; text-only model shows the "another model or uncheck" message; look of the preview in the dialog.
