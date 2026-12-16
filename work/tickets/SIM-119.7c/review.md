# Review — SIM-119.7c

## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed head `5c747458` on `ticket/SIM-119.7c` against `origin/main`. Client only: no server, migration, env or High-path file in the diff (checked against `.github/risk-tiers.yml`).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc).
- `pnpm check:layers` — exit 0, "check-layers: 2339 files, no violations".
- `pnpm test` — exit 0, "Test Files 921 passed | 1 skipped (922); Tests 9594 passed | 7 skipped (9601)". These counts match impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run: there is no server or DB change.

### Acceptance criteria
- [x] AC1. Entry only for Admins with a working AI setting on desktop. A non-Admin never fetches the setting. Evidence: `src/ui/rooms/RoomsPage.tsx` `RoomsPage` renders `AdminRooms` (which mounts `useAiSetting` and `useIsDesktop`) only when `canManage`, else `RoomsContent plan={null}`. `planEntryVisible` is at `src/lib/rooms/plan-dialog.ts:286-292` (`isDesktop === true`, so the button is hidden before hydration). `aiSettingWorking` is at `src/lib/layout-editor/ai-gate.ts:21-23`. Tests: `plan-dialog.test.ts › planEntryVisible` matrix, `ai-gate.test.ts › aiSettingWorking`, `RoomsView.test.tsx › shows the floor plan button beside New room only with onNewFromPlan`.
- [x] AC2. Image and prompt on one screen; the image is prepared with `preparePlanImage` and kept in memory only. Evidence: `src/ui/rooms/PlanRoomDialog.tsx:124-185` (file input `accept=PLAN_IMAGE_TYPES`, helper naming PDF, preview, prompt, counter, privacy line); `src/ui/rooms/usePlanRoomDialog.ts:174` (`prepare: preparePlanImage`); `plan-room-run.ts:43-53` (bytes in a ref holder). No `localStorage`, `sessionStorage` or `console` use in the new files (grep). Tests: `PlanRoomDialog.test.tsx › input step`, `plan-dialog.test.ts › canAnalyse`.
- [x] AC3. Analyse sends exactly `{ prompt, image: { type, data } }`; the review shows the fields and the reasons as plain text. Evidence: `plan-room-api.ts:223-233`; `plan-dialog.ts:183-201` (`plainText` on reason and sizeReason; floor and description kept from the form, empty at first). Tests: `plan-room-api.test.ts › posts /api/rooms/plan-suggest with the exact body`, `plan-room-run.test.ts › analyse sends the base64 of the prepared bytes`.
- [x] AC3/5. The same bytes go to plan-suggest and to from-plan. Evidence: `plan-room-run.ts:35-40` (`imageOf` caches base64 once per picked image) is used by both `runAnalyse` (l. 58) and `runCreate` (l. 87). Tests: `plan-room-run.test.ts` l. 110-146 (`data: B64` in both calls). `base64.test.ts` checks the result equals `Buffer` for 0–3 bytes and about 2 MiB.
- [x] AC4. "Already used" and the form checks. Evidence: `plan-dialog.ts:108-127` (`taken` compared on the trimmed, uppercased code), `:197`, `:221-222`; `PlanRoomDialog.tsx:72-79, 90-95, 207-214` (text, `aria-invalid`, `aria-describedby` on the field and the submit). Tests: `plan-dialog.test.ts › taken code…`, `› size bounds`, `› empty code/name`; `PlanRoomDialog.test.tsx › shows Already used with aria-invalid and Create disabled`.
- [x] AC5. Create reuses runId/roomId, has a double-click lock, is never aborted by the user, and treats 201 and 200 as success. Evidence: `plan-room-run.ts:85-101` (`lock.inFlight`, body from `suggestion.runId/roomId`); `plan-room-api.ts:235-245` (`signal` undefined); `runClose` refused while creating (`:104-105`), `dismissible` off while creating or done (`PlanRoomDialog.tsx:120`). Tests: `plan-room-run.test.ts › create sends the same runId…; a retry… reuses them`, `› a double create makes one call`, `› close is refused while creating`; `plan-room-api.test.ts › 201 and 200 are both ok`.
- [x] AC7. Every server code maps to an error with a next step. Evidence: `plan-dialog.ts:139-153, 156-224`. `ai_run_invalid` gives `analysis_expired` and goes back to input with the image and prompt kept. `plan_image_changed` gives `image_changed` and goes back to input. `room_code_taken` gives `code_taken`: the review stays and the code is marked taken. `invalid_request` gives `invalid_field`, and `planRoomErrorMessage` names the field from `roomsCopy.fieldErrors` (`copy/plan-room.ts:64-70`). 429 gives `rate_limited`. `ai_not_configured`, key and model errors, and `ai_image_unsupported` show the Settings button (`PlanRoomDialog.tsx:28-33, 307-313`). `ai_prompt_invalid` adds "The AI said: …". Server `image_*` errors clear the image. Network and 503 errors stay on review so Create can be retried. Tests: `plan-dialog.test.ts › planErrorFor table`, `› failure transitions`; `PlanRoomDialog.test.tsx › error alert`; `plan-room.test.ts › every error key has copy`.
- [x] AC6. Hand-over through `?ai=<runId>`. Evidence: `src/lib/nav.ts` `roomEditorAiHref` / `aiRunParam` (`isCanonicalUuid`). `LayoutEditorPage.tsx` `AdminEditorWithHandover` reads `useSearchParams` inside `<Suspense>` and clears the query with `router.replace(roomEditorHref(code), { scroll: false })`. `LayoutEditor.tsx:277-287`: a one-shot ref guard calls `resume` only with a plan image and when not read-only, then always calls `onAiHandoverUsed`. `ai-dialog.ts` `resume` (l. 293-306) opens at `ready` with `useImage: true`, `imageVersion`, `runId` and `room`, and does nothing while the dialog is open. No size call is made. Draw sends `{ runId, tried: [], imageVersion: 1 }`. Tests: `nav.test.ts`; `ai-dialog.test.ts › resume…`; `ai-run.test.ts › draw after resume calls generate once … and never suggestSize`.
- [x] AC8. Cancel before create creates nothing; after create the room is kept. Evidence: `runClose` and `runStop` abort the suggest call and bump the token (`plan-room-run.ts:77-82, 104-111`). The unmount cleanup (`usePlanRoomDialog.ts:162-169`) does the same. Tests: `plan-room-run.test.ts › close during analysing aborts the signal and never calls create`, `› stop while analysing…`, `› a stale pick result is dropped after close`.
- [x] AC9. The "Room created. The layout was not generated." notice with "Try again". Evidence: `FromPlanNotice.tsx` (`role="status"`), copy in `copy/layout-ai.ts` `fromPlan`; `LayoutEditor.tsx:425-431` reuses the run while `fromPlan.runId` is set and otherwise opens the normal dialog; `fromPlanAfter` and `showFromPlanNotice` are in `ai-dialog.ts:465-478`. Tests: `ai-dialog.test.ts › fromPlanAfter…`, `› showFromPlanNotice…`; `FromPlanNotice.test.tsx`.
- [x] Blob URLs are revoked. Evidence: `usePlanRoomDialog.ts:149-160` (revoked on replace, on clear and on unmount).
- [x] Model text is plain text only. Evidence: `plainText` in the reducer and in `aiErrorFor`; rendered as JSX text; no `dangerouslySetInnerHTML` (grep). Test: `PlanRoomDialog.test.tsx` (model text escaped).
- [x] Copy is in `src/ui/copy` (D36): `src/ui/copy/plan-room.ts`, `src/ui/copy/layout-ai.ts` `fromPlan`.
- [x] Accessibility. The error box is `role="alert"` with `tabIndex=-1` and takes focus. Focus moves per step: file input on input, code field on review (`PlanRoomDialog.tsx:62-66`). Waiting and creating lines are `role="status"` with `aria-live="polite"`. The notice is `role="status"`.
- [x] R1. `pnpm check:layers` reports no violations. New lib code imports only `@/lib/**`; the UI code imports ui, lib and copy only.
- [x] The 6e refactor keeps its behaviour. The `aiCall` body in `layout-ai-api.ts` is the old `call` moved verbatim. `createLayoutAiApi` delegates to it. The only addition is an optional `field` read in `readErrorBody`, which existing 6e callers ignore. `layout-ai-api.test.ts` is unchanged and passes. The `ai-dialog.ts` changes add only a new `resume` action, an optional `AiFailure.field` and new pure helpers; the existing reducer branches are unchanged. All existing `ai-dialog.test.ts`, `ai-run.test.ts` and `LayoutAiDialog.test.tsx` tests pass.
- [x] All checks pass (see above).

### Scope
Every changed file is in the plan's file list. The one out-of-plan file, `src/ui/roomlayout/LayoutAiDialog.test.tsx` (a `resume: noop` in its fake actions), is justified in impl-log: the `LayoutAiActions` type gained `resume`. The impl-log deviations (`AiFailure.field`, one token, a local create reader, the exported View, the icon, the timeout test left to the shared `aiCall`) are small and within the plan's intent.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: check:layers is clean. R3: no env, no secrets, image bytes never logged. R4: the scope is above. R5: checks are green and the new logic has tests. R6 and R7: no server change; auth codes map to the `access` copy on the client.

### Blockers from review agents
None.

### Nits (do not block)
- `PlanRoomDialog.tsx:253-270`: the width and height fields set `aria-invalid` but no `aria-describedby="plan-room-size-error"`. The size error is linked only through the submit button.
- `plan-room-api.ts:235-245`: create has no user abort, but `aiCall` still applies `AbortSignal.timeout(30 s)`, so a slow create shows `timeout`. That is safe because a retry returns 200 (D204), but it should be checked in Ming's end-to-end run with a large image.
- `copy/plan-room.ts:64-70`: a 400 on `w`, `h`, `image`, `runId` or `roomId` falls back to the generic `fieldErrors.body`, which does not name the field.
- `PlanRoomDialog.tsx:154`: an `eslint-disable-next-line` comment, though the project has no ESLint (D2). Other files have it too, so this is harmless.
- `AdminRooms` fetches the AI setting for Admins on mobile as well. This is allowed: the rule only covers non-Admins.

### Ming verification after merge (from plan.md)
- End to end with the real AI provider on desktop: pick a plan → Analyse → Create → the editor opens at "Draw" → Draw → the draft loads → Save; the audit log shows `room.create` with "New room from floor plan".
- The production proxy accepts the ~2.7 MB base64 bodies.
- The button is hidden on a narrow window and for a Manager; the URL loses `?ai=` after the editor loads.

### Follow-ups (out of scope)
- Drag and drop on the image step (spec "file picker or drop").
- Retry-After seconds on 429.
- The "not generated" notice is lost after the editor remounts (the hand-over is one-shot).
