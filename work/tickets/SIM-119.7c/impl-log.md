## Attempt 1 — 2026-12-16

Plan: `plan.md`, every default approved (D205). Client only: no server, migration, env or High-path change.

### Files touched
| File | Required because |
|---|---|
| `src/lib/rooms/plan-dialog.ts` (new) | Pure reducer, errors, validation, body builder, `planEntryVisible` |
| `src/lib/base64.ts` (new) | Base64 transport (D204); none existed |
| `src/lib/nav.ts` | `roomEditorAiHref`, `aiRunParam` (one-shot `?ai=` hand-over) |
| `src/lib/layout-editor/ai-dialog.ts` | `resume` action, `FromPlan`, `fromPlanAfter`, `showFromPlanNotice`; optional `field` on `AiFailure` (a 400 names its field) |
| `src/lib/layout-editor/ai-gate.ts` | `aiSettingWorking` |
| `src/ui/roomlayout/layout-ai-api.ts` | Hoisted `call` to exported `aiCall`; exported `readErrorBody`; reads `field` from an error body |
| `src/ui/roomlayout/useLayoutAiRun.ts` | `actions.resume(runId)` |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | Reads `?ai=` inside `<Suspense>`, clears it with `router.replace`; `useIsDesktop` moved out |
| `src/ui/roomlayout/LayoutEditor.tsx` | One-shot resume, `fromPlan` tracking, notice |
| `src/ui/roomlayout/FromPlanNotice.tsx` (new) | "Room created. The layout was not generated." with "Try again" |
| `src/ui/useIsDesktop.ts` (new) | Shared hook, moved verbatim |
| `src/ui/copy/layout-ai.ts` | `fromPlan` copy (D36) |
| `src/ui/copy/plan-room.ts` (new) | All dialog copy (D36) and `planRoomErrorMessage` |
| `src/ui/rooms/plan-room-api.ts` (new) | `suggest` and `create` through `aiCall`; local `readPlanRoomCreated` reader |
| `src/ui/rooms/plan-room-run.ts` (new) | Effects: pick, analyse, stop, create, close with lock and tokens |
| `src/ui/rooms/usePlanRoomDialog.ts` (new) | Reducer, refs (bytes, lock), preview blob URL |
| `src/ui/rooms/PlanRoomDialog.tsx` (new) | Dialog view (`PlanRoomDialogView`) and host (`PlanRoomDialog`) |
| `src/ui/rooms/RoomsView.tsx` | Optional `onNewFromPlan` button beside "New room" |
| `src/ui/rooms/RoomsPage.tsx` | Admin-only branch mounts `useAiSetting` + `useIsDesktop`; dialog; navigate to the editor |
| Tests: `plan-dialog.test.ts`, `base64.test.ts`, `nav.test.ts`, `ai-dialog.test.ts`, `ai-gate.test.ts`, `ai-run.test.ts`, `plan-room-api.test.ts`, `plan-room-run.test.ts`, `PlanRoomDialog.test.tsx`, `plan-room.test.ts`, `FromPlanNotice.test.tsx`, `RoomsView.test.tsx` | R5 |

### Tests added / changed
- `src/lib/rooms/plan-dialog.test.ts`: initial state; prepare/stale token; canAnalyse; suggestOk prefill and reason cleaning; empty code/name; taken code until changed; size bounds; floor/description limits; stop and late result; stale tokens; close (not while creating); back; `planErrorFor` table; failure transitions (suggest, ai_run_invalid, plan_image_changed, room_code_taken, invalid_request field, network, image_too_large); `buildFromPlanBody`; `planEntryVisible` matrix.
- `src/lib/base64.test.ts`: equals `Buffer` for 0-3 bytes and ~2 MiB.
- `src/lib/nav.test.ts`: `roomEditorAiHref`, `aiRunParam`.
- `src/lib/layout-editor/ai-dialog.test.ts`: resume, ignored when open, draw and changePrompt from resumed, `fromPlanAfter`, `showFromPlanNotice`.
- `src/lib/layout-editor/ai-gate.test.ts`: `aiSettingWorking`.
- `src/ui/roomlayout/ai-run.test.ts`: draw after resume calls generate once with `{ runId, tried: [], imageVersion: 1 }`, no size call.
- `src/ui/rooms/plan-room-api.test.ts`: paths, exact bodies, readers, error bodies, 429, abort, access error, 201 and 200, 409, 422, 400 field.
- `src/ui/rooms/plan-room-run.test.ts`: analyse bytes, create reuses ids and bytes (retry), double create one call, close aborts, stop, close refused while creating, stale pick.
- `src/ui/rooms/PlanRoomDialog.test.tsx`: input step, review, "Already used", empty hint, creating, error alerts, model text escaped.
- `src/ui/copy/plan-room.test.ts`: every error key has copy.
- `src/ui/roomlayout/FromPlanNotice.test.tsx`, `src/ui/rooms/RoomsView.test.tsx` (plan button only with the prop).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: next typegen + tsc, exit 0.
- check:layers: 2339 files, no violations.
- test: Test Files 921 passed | 1 skipped (922); Tests 9594 passed | 7 skipped (9601).
- build: exit 0.

### Out-of-plan files
- `src/ui/roomlayout/LayoutAiDialog.test.tsx`: added `resume: noop` to its fake actions (the `LayoutAiActions` type gained `resume`; typecheck failed otherwise).

### Deviations from the plan
- `AiFailure` got an optional `field` (read by `readErrorBody`) so the create 400 can name its field; plan only said "field message".
- Single `token` in the plan reducer serves both prepare and analyse (no separate prepare token); the effects bump one lock token.
- The create reader is local to `plan-room-api.ts` (`readPlanRoomCreated`, room id/code + grid ints), not in `src/lib/rooms/from-plan.ts`.
- `PlanRoomDialog.tsx` exports a pure `PlanRoomDialogView` (tests) and the `PlanRoomDialog` host. The dialog is mounted only while open (page `Dialog` kind `plan`), so state resets each time.
- Button icon is `auto_awesome` (no `image` icon in `ICON_NAMES`).
- `fromPlanAfter` returns the same object when nothing changed (avoids extra renders).
- Timeout case in `plan-room-api.test.ts` not added (the 75 s/30 s waits are constants; the timeout path is the shared `aiCall` covered by `layout-ai-api.test.ts`).
- No manual browser run (no browser in this environment): the end-to-end flow and the URL losing `?ai=` are for Ming's verification.

### Follow-ups (noticed, not done)
- Drag and drop on the image step (spec says "file picker or drop"; plan default: picker only).
- `LayoutEditor` remount after a Reload loses the "not generated" notice (hand-over is one-shot).
- Retry-After seconds on 429 (generic copy used).

### Scope self-check
- Could the diff be smaller? No: each file is in the plan's list; the split proposal was declined (one ticket).
- Diff size: see `git diff --shortstat` at commit.
