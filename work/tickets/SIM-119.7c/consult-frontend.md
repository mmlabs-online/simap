# SIM-119.7c consult: frontend-developer

# SIM-119.7c consult: "New room from floor plan" dialog (frontend)

I read the ticket and the spec (LAY-08 phase 3). I read both merged servers, `api.ts`, the 6e dialog, hook and reducer, the Rooms page and `prepare.ts`. The D203/D204 grep lines in decisions.md were too long to display, so I relied on the spec text and the server comments instead.

## Findings (what already exists)
- **Image prep.** `preparePlanImage(file)` in `src/ui/plan-image/prepare.ts` returns `{ok, bytes, mime, width, height}` or `{ok:false, code: image_invalid|image_too_large}`. `planImageErrorMessage(code)` maps those two codes to copy. The caller reuses it unchanged.
- **Wire types.** `AiPlanSuggestRequest`/`Response` and `readAiPlanSuggestResponse` are in `src/lib/layout-ai/api.ts`. The response has `{runId, roomId, imageSha256, code, name, codeTaken, w, h, adjusted, reason, sizeReason}`.
- **from-plan wire shape.** The body is JSON `{runId, roomId, code, name, floor?, description?, w, h, image:{type,data}}`, base64 only, with exact keys. `w` and `h` must be integers in 3..64 for w and 4..64 for h (`AI_MIN_GRID` to `LAYOUT_LIMITS.grid`). The answer is `RoomFromPlanResponse {room: RoomDto, grid, planImage}`: 201 on create, 200 on a repeat. A repeat is safe, so retry and double-click are harmless.
- **Error codes.**
  - 422: `ai_run_invalid`, `image_invalid`, `image_too_large`, `ai_prompt_invalid` (with `reason` and `runId`), `ai_image_unsupported`.
  - 409: `plan_image_changed`, `room_code_taken`, `ai_not_configured`.
  - 429: `ai_rate_limited` (with `Retry-After`).
  - 400: `invalid_request` (with `field`).
  - Other: 503 `unavailable`, plus the auth codes.
  - Copy for most of these is already in `src/ui/copy/api.ts` (lines 16, 180–188) and `layout-ai.ts`.
- **Existing helpers.**
  - `createLayoutAiApi` in `src/ui/roomlayout/layout-ai-api.ts` has a private `call()` with timeout, abort and an error-body reader that keeps `reason`/`runId`. It is not exported.
  - `useAiSetting` plus `createAiSettingsApi` give `{status, view:{configured, needs_reentry, provider}}`. The editor uses them.
  - `aiDialogReducer` has `open`, `setImage` and `failed`. `aiErrorFor` maps codes to `AiErrorKey`. `AI_IMAGE_PROMPT` is the prefill. `AI_ERROR_KEYS` already covers `run_expired`, `plan_image_changed`, `image_unsupported`, `rate_limited` and `not_configured`.
- **Rooms page.** `RoomsView` renders the "New room" `Button` only when `canManage` (an Admin). `RoomsPage` holds `Dialog` state and builds `api` from `useApiFetch`.
- **Editor route.** `src/app/(app)/rooms/[roomCode]/edit/page.tsx` renders `LayoutEditorPage`, which is desktop and Admin only. Inside, `LayoutEditor` calls `useLayoutAiRun({planImage: planMeta, ...})`. The `open` action takes `image:{version}`. A new room's `view.planImage` will already be version 1, because the create stores it.
- **Editor-side failure notice.** There is no "Room created. The layout was not generated." copy yet.
- **R1.** Dialog code may import `@/lib/**` and `../copy/*`, never `@/server/**`. `preparePlanImage` lives in ui, so the dialog logic imports it from there. The reducer in lib must not import it.

## Recommendations

### 1. Structure (a pure reducer in lib, hooks and views in ui)
- **`src/lib/rooms/plan-dialog.ts`** (pure, no React; its test file is listed under item 5).
  - State: `{open, step: "pick"|"analysing"|"review"|"creating"|"done", prompt, file: {name, mime, width, height} | null, suggestion: {runId, roomId, imageSha256, reason, sizeReason, adjusted} | null, form: {code, name, floor, description, w, h}, taken: string | null, error: PlanUiError | null, token: number | null}`.
  - The image bytes stay out of the reducer: they are not serializable and are large, so the hook keeps them in a `useRef`.
  - Actions: `open`, `close`, `pickOk`/`pickFailed`, `editPrompt`, `analyse(token)`, `suggestOk(token,res)`, `edit(field,text)`, `create(token)`, `createOk(token,res)`, `failed(token,error)`, `backToPick`.
  - Exports:
    - `planFormErrors(form)`: code via `validateRoomCreate`, w and h via `sizeFieldError` with min 3×4. It reuses `src/lib/validate/room.ts` and `AI_MIN_GRID`, so it duplicates no rule.
    - `canCreate(state)`: form valid, `taken !== form.code.trim().toUpperCase()` (taken is remembered, so "Already used" shows only while the code is unchanged), and the step is `review`.
    - `buildFromPlanBody(state, image)`.
    - `planErrorFor(phase: "suggest"|"create", failure)`.
    - `planEntryVisible({tier, isDesktop, setting})` for the visibility rule.
  - Reuse `AiFailure`, `plainText` and `promptOk` from `ai-dialog.ts`.
- **`src/ui/rooms/plan-suggest-api.ts`.** `createPlanRoomApi(fetcher)` with `suggest(prompt, image, signal)` and `create(body)`. Both resolve to `{ok,value}|{ok:false}&AiFailure`.
  - Preferred option: export `call` and `readErrorBody` from `layout-ai-api.ts` (a small refactor) instead of copying them.
  - Wait times: reuse `AI_SIZE_WAIT_MS` (75 s) for suggest, and 30 s for create.
  - `create` gets no abort signal: a write is never aborted (6e rule), and a repeat returns 200.
- **`src/ui/rooms/usePlanRoomDialog.ts`.** Holds `useReducer`, the byte `useRef`, a token lock like `newAiRunLock`, and unmount abort. Actions: `pick(file)`, `analyse()`, `create()`, `stop()` (aborts suggest), `close()`. `pick` calls `preparePlanImage` and shows the thumbnail via an object URL, revoked on close.
- **`src/ui/rooms/PlanRoomDialog.tsx`.** Built on `EntityFormDialog`, `DialogField`, `DialogTextarea`, as `LayoutAiDialog` does.
  - Step pick: file input `accept={PLAN_IMAGE_TYPES.join(",")}`, helper text "PNG or JPEG only. For a PDF, export a page as an image." (the ticket asks for it), the prompt prefilled with `AI_IMAGE_PROMPT` and its counter, and the privacy line `layoutAiCopy.image.privacy(providerName(provider))`.
  - Step review: the model's reason as plain text via `plainText`, fields code, name, floor, description, w, h, "Already used" shown as text with `aria-describedby`, and the "Create room and generate" button.
  - Focus handling follows `LayoutAiDialog`.
- **`src/ui/copy/plan-room.ts`.** All dialog copy (D36), plus a test in the style of `layout-ai.test.ts` that every error key has copy.
- **`RoomsView` and `RoomsPage`.**
  - `RoomsView` gets an optional `onNewFromPlan?: () => void` prop and renders a tonal button beside "New room" only when it is defined.
  - `RoomsPage` computes the prop: `canManage && setting.status === "ready" && setting.view.configured && !setting.view.needs_reentry && isDesktop`.
  - `RoomsPage` fetches the setting with `useAiSetting(createAiSettingsApi(apiFetch))`, only when `canManage`. Hoist `useAiSetting` and the desktop check into shared files. Move `useIsDesktop` out of `LayoutEditorPage.tsx` (it is not exported there) and take `MEDIA.lg` from `@/lib/breakpoints`.
  - Add a `{kind:"plan"}` variant to `Dialog`.
  - A non-Admin never mounts the hook, so no AI-setting fetch is made for them. Gate the `useAiSetting` call behind a small child component or a conditional mount, since hooks cannot be conditional.

### 2. Building the base64 body
- Convert `prepared.bytes` (a `Uint8Array`, at most 2 MB) in chunks, not in one call: `String.fromCharCode.apply` over 32 KB slices, joined, then `btoa`. Alternative: `FileReader.readAsDataURL(new Blob([bytes]))` and strip the prefix, which is async and chunk-free.
- Put the helper in `src/lib/` (pure, testable): `bytesToBase64(bytes)`. Check whether one already exists (search `btoa` and base64 in `ui/chat`) before adding.
- Image field: `{type: prepared.mime, data}`. `type` must be `image/png` or `image/jpeg`, and the body has exactly these two keys.
- The same prepared bytes feed both suggest and create. Send identical bytes, because the server hashes them and compares with the run (`plan_image_changed` otherwise). Never re-prepare between the two calls.

### 3. Handover of runId and roomId to the editor
- Recommended: a one-shot URL query parameter, `/rooms/<code>/edit?ai=<runId>`, built by a pure helper such as `planEditHref(code, runId)` in `src/lib/nav.ts`. The code is already URL-safe (`A–Z 0–9 . _ -`) and `roomDetailHref` exists.
  - The run id is not a secret (spec).
  - It survives a reload.
  - It needs no router-state plumbing, and the editor already resolves the room by code.
- Editor side:
  - `LayoutEditorPage` reads it with `useSearchParams` and validates it with `isCanonicalUuid`.
  - It passes `initialAiRunId` to `LayoutEditor`, then to `useLayoutAiRun`.
  - After the first successful mount it removes the param with `history.replaceState`, so a reload or back-navigation does not reopen the dialog.
  - `useSearchParams` in a client component needs a Suspense boundary under Next 16. Check how `RoomsRedirect` and `SeatsPage` do it and copy that.
- No roomId needs to travel: the room is resolved from the code and the list. Pass only `runId`; the image version comes from `view.planImage.version` (1).
- Reducer addition in `ai-dialog.ts`: a new action `openFromRun {runId, image:{version}}`.
  - Result: `open: true`, `step: "ready"`, `runId`, `useImage: true`, `imageVersion: image.version`, `prompt: AI_IMAGE_PROMPT`, and `room` from the loaded view, or null if `draw` and `ready` do not need it.
  - Verify that `LayoutAiDialog` step "ready" renders without `s.room`. If it does not, supply `{w,h,minW,minH,layoutVersion}` from `view`.
  - `sizeSaved` stays false and `applied` stays false.
  - `runDraw` then needs no change. It sends `{runId, tried: [], imageVersion: 1}` to the existing generate route, so no second size call is made.
- In `useLayoutAiRun`, add an effect that fires once when `initialRunId` and `planImage` are both set. It dispatches `openFromRun` and then calls `runDraw` (auto-start). The ticket says the dialog "continues at step 2", so I read this as starting generation straight away; see the open question below.
- The unsaved-draft guard and read-only state apply as usual. If the editor is `readOnly` or `dirty`, do not auto-run.

### 4. Failure and retry in the editor (OQ-242)
- When generate fails with a run id from the handover, the room already exists. Show the dialog error as usual, and add the "Room created. The layout was not generated." copy in `copy/layout-ai.ts`, with "Try again".
- "Try again" calls `draw` again while the run is still accepted. On `run_expired` or `image_unsupported`, `failedStep` already returns to step "prompt", the normal phase 2 Generate dialog, with the image option on.
- This needs a flag `fromPlan: boolean` in `AiDialogState`, set by `openFromRun` and cleared by `close`/`changePrompt`, so the notice shows only for this flow.

### 5. Error mapping (`planErrorFor`)
- **`ai_prompt_invalid`** (suggest): `prompt_invalid` plus the plain-text reason. The user edits the prompt and retries.
- **`ai_image_unsupported`**: `image_unsupported`, then back to pick.
- **`image_invalid` / `image_too_large`**: via `planImageErrorMessage`. This can come from the client prepare or from a server 422. Stay on pick.
- **`ai_rate_limited`** (429): `rate_limited`. Keep state and let the user retry. Read `Retry-After` if `readErrorBody` is extended, otherwise show the plain "try again later" copy.
- **`ai_not_configured`** (409): `not_configured` (needs the Settings → AI hint). Also re-fetch the setting so the button hides.
- **`ai_key_invalid`, `invalid_model`, `ai_quota`, `ai_unavailable`, `ai_bad_output`, `ai_run_in_progress`**: reuse the existing `SIMPLE` mapping from `ai-dialog.ts` via `aiErrorFor("size", f)`.
- **`ai_run_invalid`** (create, 422): the "expired" copy, then `backToPick`, because a new analyse is needed and the file must still be in memory. Keep the form values, since the next suggest only prefills.
- **`plan_image_changed`** (409): per spec, go back to step 1 (pick).
- **`room_code_taken`** (409): stay in review, set `taken = form.code`, show "Already used", and keep Create disabled until the code changes. Do not discard the form.
- **`invalid_request`**: show the field name and highlight that field.
- **Access, network and timeout**: reuse the `aiErrorFor` mapping. A create timeout can have an unknown outcome, so retrying create is safe because of the 200-on-repeat behaviour.
- **Retry at create.** A user who clicks Create twice, or retries after a network error, is safe because of the 200-on-repeat behaviour.
- Cancel before create: `close` aborts a running suggest and clears the file ref. Nothing is created, only the recorded run remains. While `creating`, `close` is blocked and not dismissible, as with `confirming`.

### 6. Tests (Vitest, existing patterns)
- **`src/lib/rooms/plan-dialog.test.ts`:** reducer paths: suggest ok, each error key, stale token ignored, cancel, `taken` remembered and cleared on edit, `canCreate`, `buildFromPlanBody` (exact keys, optional floor/description omitted when empty), `planEntryVisible` matrix (tier × desktop × setting states: loading, error, off, needs_reentry, ready). Also the `openFromRun` reducer case in `ai-dialog.test.ts`.
- **`src/ui/rooms/plan-suggest-api.test.ts`:** modelled on `rooms-api.test.ts` and `plan-image-api.test.ts`: success parsed by `readAiPlanSuggestResponse`, an unreadable body, error body with `reason`, 429, timeout.
- **`PlanRoomDialog.test.tsx`:** the render pattern of `RoomFormDialog.test.tsx` and `LayoutAiDialog.test.tsx` (fake `preparePlanImage`, fake api). Cases:
  - Pick → analyse → review → create; "Already used" disables Create.
  - Each error shows its copy; the PDF helper text is present.
- **`RoomsView.test.tsx`:** button shown only when `onNewFromPlan` is passed. Extend the existing file.
- **`LayoutAiDialog.test.tsx` / `useLayoutAiRun`:** `initialRunId` opens at step ready and calls generate with `{runId, imageVersion:1}` and no size call.
- **Copy test** for the new copy file, as in `layout-ai.test.ts`.
- **`bytesToBase64`:** a test with a 2 MB-ish array.

### 7. Files to touch
- **New:**
  - `src/lib/rooms/plan-dialog.ts` and `plan-dialog.test.ts`.
  - `src/lib/base64.ts` (if none exists).
  - `src/ui/rooms/plan-suggest-api.ts` and its test.
  - `src/ui/rooms/usePlanRoomDialog.ts`.
  - `src/ui/rooms/PlanRoomDialog.tsx` and `PlanRoomDialog.test.tsx`.
  - `src/ui/copy/plan-room.ts` and its test.
- **Edited:**
  - `src/ui/rooms/RoomsView.tsx` and `RoomsPage.tsx`, plus `RoomsView.test.tsx`.
  - `src/ui/roomlayout/layout-ai-api.ts`: export `call`/`readErrorBody`, and `Retry-After` if wanted.
  - `src/ui/roomlayout/LayoutEditorPage.tsx`: query param, and move `useIsDesktop` to a shared file.
  - `src/ui/roomlayout/LayoutEditor.tsx` and `useLayoutAiRun.ts`: `initialRunId`.
  - `src/lib/layout-editor/ai-dialog.ts` and its test: `openFromRun`, `fromPlan`.
  - `src/ui/roomlayout/LayoutAiDialog.tsx`: the "Room created" notice and "Try again".
  - `src/ui/copy/layout-ai.ts` (and its test if keys are enumerated).
  - `src/lib/nav.ts`: `planEditHref`.
  - `src/ui/index.ts`: only if a new export is needed. The Rooms page already exports.
- **No server files.** Run `pnpm check:layers`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`. Update `docs`/`work` only as the process requires.

## Risks
- `useSearchParams` and Suspense in the editor route: a missing boundary breaks the build. Mitigation: copy the existing pattern.
- If the editor mounts before the room list or the view contains `planImage` version 1, the auto-start would send the wrong or no `imageVersion`. Gate the effect on `planMeta !== null`. If the image is missing, fall back to the normal dialog.
- A stale `?ai=` param after the draft is applied could re-run Generate on reload, which uses the 50/day quota. Clear it with `replaceState` as soon as the effect fires.
- Base64 of up to 2 MB is about 2.7 MB of JSON, sent twice (suggest and create). This is a spec choice and is fine, but there is no progress UI. Show a busy state, and the 30 s create wait should cover slow links.
- A model-suggested code or name is untrusted text: render it as plain text only, and never as HTML.
- Auto-start versus manual: auto-start spends a generate (50/day) without a second click. This is a product question below.
- There is a gap with a Manager or User: `planEntryVisible` hides the button, but the server answers 403 from the auth wrapper, which is correct.
- Hook rule: `RoomsPage` fetching the AI setting for every tier would call an Admin-only endpoint. Gate it.

## Blocking questions for Ming (each with a default)
1. After create, should the editor start generating at once, or open the Generate dialog at the "ready" step and wait for the Admin to press "Draw"? Default: open the dialog at step "ready" and wait for one click. This spends no quota without an action and matches "continuing at step 2". The button label stays "Create room and generate" per spec; the alternative is immediate auto-start.
2. Handover mechanism: URL query `?ai=<runId>` or router state. Default: one-shot query param, cleared after use.
3. Where is the AI-on gate computed: a new fetch of `/api/org/ai-settings` on the Rooms page (Admin only)? Default: yes, reuse `useAiSetting`. If the setting fetch fails, hide the button quietly.
4. Desktop check on Rooms: use `MEDIA.lg` (same as the editor)? Default: yes.
5. Refactor scope: may we export `call`/`readErrorBody` from `layout-ai-api.ts` instead of duplicating them (R4 says stay in the ticket's plan)? Default: yes, it is a small export change in the same feature area.
6. A `Retry-After` hint on 429: show the seconds or generic copy? Default: generic copy ("try again later"), no seconds.
7. Floor and description: show as optional empty fields (spec OQ-244). Default: yes. The AI suggests neither.

Relevant files (absolute): `/home/user/wt-SIM-119.7c/src/ui/plan-image/prepare.ts`, `/home/user/wt-SIM-119.7c/src/lib/layout-ai/api.ts`, `/home/user/wt-SIM-119.7c/src/lib/layout-editor/ai-dialog.ts`, `/home/user/wt-SIM-119.7c/src/ui/roomlayout/useLayoutAiRun.ts`, `/home/user/wt-SIM-119.7c/src/ui/roomlayout/ai-run.ts`, `/home/user/wt-SIM-119.7c/src/ui/roomlayout/layout-ai-api.ts`, `/home/user/wt-SIM-119.7c/src/ui/roomlayout/LayoutEditorPage.tsx`, `/home/user/wt-SIM-119.7c/src/ui/rooms/RoomsPage.tsx`, `/home/user/wt-SIM-119.7c/src/ui/rooms/RoomsView.tsx`, `/home/user/wt-SIM-119.7c/src/lib/validate/room-from-plan.ts`, `/home/user/wt-SIM-119.7c/src/lib/rooms/from-plan.ts`.
