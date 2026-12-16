Status: BLOCKED

# Plan — SIM-119.7c: "New room from floor plan" dialog on Rooms

## Scope summary
Client-only ticket. The two servers are merged (SIM-119.7 `POST /api/rooms/plan-suggest`, SIM-119.7b `POST /api/rooms/from-plan`); no server, migration, env or High-path file changes.

`docs/spec-v1.md` LAY-08 Phase 3 (lines 960–1068):
- Flow 1 (l. 974–977): "The Admin picks a static PNG or JPEG (file picker or drop). The browser downscales and re-encodes it exactly as the phase 2 upload control does (long edge ≤ 2,048 px). The prompt box is prefilled with "Lay out this room following the floor plan image." (editable, 1–2,000 chars, OQ-234). The phase 2 privacy line shows … "Analyse" sends the suggest request."
- Flow 2 (l. 979–981): "The dialog shows code, name, floor, description and size `w × h` with the model's short reason. Every field is editable. Nothing is created yet."
- Flow 3 (l. 982–985): ""Create room and generate" creates the room … Then the browser opens the new room's editor (`/rooms/<code>/edit`), and the Generate dialog (SIM-119.6e) continues from step 2 with the suggest run. No second size call is made. The result loads as an unsaved draft (D110)."
- Who and where (OQ-248, l. 988–992): "A "New room from floor plan" button beside "New room" on `/rooms`, for Admins only (D86 grant included). It shows only when the org has a working AI setting, and only on desktop … The normal "New room" form (ROO-01) and the phase 2 upload are unchanged."
- No temporary upload (OQ-240, l. 993–997): "The browser keeps the downscaled bytes in memory and sends them twice: with the suggest request and with the create request."
- Suggestions are only prefill (OQ-243, l. 1010–1013): "The dialog shows "Already used" (text, not colour alone) and keeps "Create" disabled until the code changes … The size is clamped to the grid limits (1–64 per side) and to the AI minimum grid (3 × 4). The Admin can edit within those limits."
- Floor/description (OQ-244, l. 1014–1015): "Floor and description are optional ROO-01 fields, shown empty. The AI does not suggest them."
- Create (l. 1021–1022): sha mismatch "answers 409 `plan_image_changed`, and the dialog goes back to step 1"; l. 1027–1028: "A repeat of the same request after success (double click, re-send) returns 200 with the created room and writes nothing more."
- Generate (OQ-247, l. 1029–1032): "The editor opens the SIM-119.6e Generate dialog with the run id handed over by the browser (a plan choice: router state or a one-shot query parameter; the run id is not a secret). The dialog calls the existing `POST /api/rooms/[id]/layout/ai/generate` with that run id and the image version (SIM-119.6d), with "Use the floor plan image" checked."
- Failure and cancel (OQ-242, l. 1035–1043): "Cancel, close or any failure at steps 1–2 creates nothing … A failed create … The dialog keeps the Admin's input … Once the room exists, it is kept whatever happens next … The editor says "Room created. The layout was not generated." with "Try again", which reuses the run id while it is still accepted, and otherwise the normal phase 2 Generate dialog."
- Out (OQ-250, l. 1063–1065): several rooms from one plan, PDF, crop/rotate, AI floor/description, automatic save, mobile.

`work/decisions.md`:
- D203: "… nothing is stored before the Admin confirms; `POST /api/rooms/from-plan` creates the room, grid size and plan image v1 in one transaction (run usable 60 min, same Admin, once; repeat returns the room); the editor then continues at step 2 through the SIM-119.6e dialog as an unsaved draft. Room kept on later failure or cancel … Admins only, AI setting working, desktop only."
- D204: "SIM-119.7: … base64 JSON transport … SIM-119.7b: sha mismatch 409 `plan_image_changed`; first create 201, repeat 200; repeat by another Admin 422."

Ticket scope bullets 1–5 (button, dialog, suggestion form, create + editor hand-over with "Try again", copy in `src/ui/copy/`).

### Facts from the merged code that fix the design
- Generate reads the prompt from the size run, not from the request: `src/server/layout-ai/generate.ts:76-78` (`readSizeRun` → `const { prompt } = sizeRun`), request type `AiGenerateRequest = { runId; tried?; imageVersion? }` (`src/lib/layout-ai/api.ts:8`). The suggest run is a `size` run on the reserved room id (spec l. 1002), so `readSizeRun` (`src/server/layout-ai/runs.ts:151-176`: same org, room, actor, `ok`, < 24 h) accepts it once the room exists. **No prompt hand-over and no sessionStorage are needed.**
- Generate with a missing/expired run answers 422 `ai_prompt_invalid`, which the client already maps to `run_expired` for phase `generate` (`src/lib/layout-editor/ai-dialog.ts:229-230`), and `failedStep` then drops to step `prompt` (the normal phase 2 dialog, l. 270-271). Image mismatch answers 409 `plan_image_changed` (generate.ts:89-96), which is `reloadable`.
- From-plan errors: 400 `invalid_request` + `field`; 422 `image_invalid`/`image_too_large`/`ai_run_invalid`; 409 `plan_image_changed`/`room_code_taken`; 503 `unavailable` (`src/app/api/rooms/from-plan/route.ts`, `src/server/rooms/from-plan.ts:12-17`). Body keys exactly `runId, roomId, code, name, w, h, image` + optional `floor, description`; `w` 3–64, `h` 4–64 (`src/lib/validate/room-from-plan.ts:11-53`); response `RoomFromPlanResponse` (`src/lib/rooms/from-plan.ts:5-10`), 201/200.
- Suggest: body exactly `{ prompt, image: { type, data } }`, standard padded base64 (`src/lib/validate/plan-suggest.ts:27-60`); errors 400, 422 `image_*`/`ai_prompt_invalid` (+`reason`,`runId`)/`ai_image_unsupported`, 409 `ai_not_configured`, 429 `ai_rate_limited`, 502/422 AI codes, 503 (`src/app/api/rooms/plan-suggest/route.ts`); response reader `readAiPlanSuggestResponse` (`src/lib/layout-ai/api.ts:77-88`).
- No browser base64 helper exists (grep `btoa` finds none outside server/tests).
- `roomEditorHref(code)` exists (`src/lib/nav.ts:170-172`); `AI_SETTINGS_PATH` (`src/lib/nav.ts:58`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The "New room from floor plan" button shows beside "New room" only when: tier ≥ admin, the AI setting is `ready` with `configured && !needs_reentry`, and the viewport matches `MEDIA.lg`. It is hidden (not disabled) while the setting loads, on error, when off/needs re-entry, on mobile and before hydration. A non-Admin never fetches the AI setting. | `plan-dialog.test.ts › planEntryVisible` matrix; `ai-gate.test.ts › aiSettingWorking`; `RoomsView.test.tsx › shows the plan button only with onNewFromPlan`; code read: `RoomsPage` mounts `useAiSetting` only inside the Admin branch. |
| 2 | Input screen (one screen): file input `accept="image/png,image/jpeg"` with label and helper text naming PDF export; prompt prefilled with `AI_IMAGE_PROMPT`, counter, 1–2,000 code points; privacy line with the provider name; preview once prepared. "Analyse" is enabled only with a prepared image and `promptOk`. The bytes live only in memory (ref), never in storage or a URL other than a revoked blob preview. | `plan-dialog.test.ts › canAnalyse`; `PlanRoomDialog.test.tsx › input step shows helper, privacy line, prompt prefill; Analyse disabled until image`; code read for no `localStorage`/`sessionStorage`. |
| 3 | Analyse sends exactly `{ prompt, image: { type, data } }` (base64 of the prepared bytes) to `POST /api/rooms/plan-suggest`; on success the review shows code, name, floor (empty), description (empty), w, h, the model's reason and size reason as plain text. | `plan-room-api.test.ts › suggest posts exact body`; `plan-room-run.test.ts › analyse sends the prepared bytes`; `plan-dialog.test.ts › suggestOk prefills the form`. |
| 4 | `codeTaken` or a 409 `room_code_taken` shows "Already used" as text with `aria-invalid` on the code field and Create `aria-describedby` it; Create stays disabled until the normalised code (trim + uppercase) differs. Empty suggested code/name show empty fields with a hint and keep Create disabled. w/h outside 3–64 / 4–64 or non-integer keep Create disabled with the size note. | `plan-dialog.test.ts › taken code blocks create until changed`, `› empty suggestion`, `› size bounds`; `PlanRoomDialog.test.tsx › Already used`. |
| 5 | "Create room and generate" sends `POST /api/rooms/from-plan` with the same `runId`, `roomId` and identical image data as analysed; floor/description omitted when blank; one call per click (in-flight lock); retries reuse the same ids. 201 and 200 both count as success. | `plan-dialog.test.ts › buildFromPlanBody`; `plan-room-run.test.ts › create reuses ids and bytes`, `› double create makes one call`; `plan-room-api.test.ts › create 201 and 200 ok`. |
| 6 | After success the browser goes to `/rooms/<code>/edit?ai=<runId>`. The editor reads `ai` once (canonical UUID only), removes it from the URL with `router.replace`, and opens the Generate dialog at step `ready` with that run id, `useImage` on and `imageVersion` = the room's plan image version. Nothing is sent until the Admin clicks "Draw"; Draw calls generate with `{ runId, tried: [], imageVersion }` and no size call is made. The result loads as an unsaved draft (existing 6e path). | `nav.test.ts › roomEditorAiHref / aiRunParam`; `ai-dialog.test.ts › resume opens at ready`; `ai-run.test.ts › draw after resume calls generate only`; manual local run: URL loses `?ai=` after load. |
| 7 | Errors show their copy in a focused `role="alert"` box and keep the Admin's input: client `image_invalid`/`image_too_large` and server 422 same (pick another image); `ai_prompt_invalid` with "The AI said: …"; `ai_image_unsupported` and `ai_not_configured`/key/model with "Set up AI in Settings"; 429 `ai_rate_limited` generic "try again later"; `ai_run_invalid` on create ("This analysis expired …", back to the input screen, image and prompt kept); `plan_image_changed` on create (back to input); `room_code_taken`; `invalid_request` (field message); network/timeout/unavailable ("Try again"). | `plan-dialog.test.ts › planErrorFor table` and `› transitions per error`; `PlanRoomDialog.test.tsx › error alert copy`; `plan-room.test.ts › every error key has copy`. |
| 8 | Cancel/Escape before create creates nothing (no create call; a running Analyse is aborted, late result ignored). While creating the dialog cannot be dismissed. After create the room is kept whatever happens. | `plan-room-run.test.ts › close during analysing aborts and never creates`; `plan-dialog.test.ts › close ignored while creating`, `› stale token ignored`. |
| 9 | In the editor opened by hand-over, while no draft has been generated and the dialog is closed, a notice "Room created. The layout was not generated." with "Try again" shows. "Try again" re-opens at `ready` with the same run id while it is not known to be expired; after a `run_expired` failure (or no plan image) it opens the normal Generate dialog. The notice disappears once a draft was generated. | `ai-dialog.test.ts › fromPlanAfter / showFromPlanNotice`; `FromPlanNotice.test.tsx › renders copy and calls onRetry`. |
| 10 | R1 holds: no `src/ui/**` or `src/app/**` page file imports `@/server/**`; new pure code under `src/lib/` imports only `@/lib/**`. | `pnpm check:layers`. |
| 11 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- End to end with the org's real AI provider on a desktop browser: pick a real floor plan PNG/JPEG → Analyse → edit/keep suggestions → Create → the editor opens at "Draw" → Draw → draft loads → Save. Check the audit log shows `room.create` "New room from floor plan".
- The production proxy accepts the ~2.7 MB base64 bodies (D204 note).
- Behaviour on a narrow window (button hidden) and as a Manager (button hidden).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/rooms/plan-dialog.ts` (new) | Pure reducer `planDialogReducer`, `initialPlanDialog`, `PlanErrorKey`, `planErrorFor(phase, failure)`, `canAnalyse`, `canCreate`, `planFormErrors`, `buildFromPlanBody`, `planEntryVisible` | Flow logic and visibility rule, unit-tested (ticket test plan) | No |
| `src/lib/rooms/plan-dialog.test.ts` (new) | Reducer, mapping, body, visibility tests | R5 | No |
| `src/lib/base64.ts` (new) | `bytesToBase64(bytes: Uint8Array): string` (32 KiB chunks + `btoa`, standard padded) | Base64 JSON transport (D204); none exists | No |
| `src/lib/base64.test.ts` (new) | Equality with `Buffer.toString("base64")` for 0–3 bytes and ~2 MiB | R5 | No |
| `src/lib/nav.ts` (l. 170-172 area) | Add `roomEditorAiHref(code, runId)` and `aiRunParam(raw: string \| null): string \| null` (canonical UUID or null) | One-shot `?ai=` hand-over | No |
| `src/lib/nav.test.ts` | Tests for the two helpers | R5 | No |
| `src/lib/layout-editor/ai-dialog.ts` (actions l. 125-142, reducer l. 276-297) | New action `resume { runId, imageVersion, room }` → `open: true, step: "ready"`, `image: {version}`, `useImage: true`, `imageVersion`, `runId`, `room`, `prompt: AI_IMAGE_PROMPT`; ignored when `s.open`. Add `FromPlan` type + pure `fromPlanAfter(prev, s)` and `showFromPlanNotice(fp, s)` | Editor continues at step 2; "Try again" notice | No |
| `src/lib/layout-editor/ai-dialog.test.ts` | `resume`, draw from resumed state, changePrompt from resumed state, notice helpers | R5 | No |
| `src/lib/layout-editor/ai-gate.ts` | Export `aiSettingWorking(setting: AiSettingState): boolean` (`ready && configured && !needs_reentry`); `aiButtonState` unchanged | One "working AI setting" rule shared by Rooms | No |
| `src/lib/layout-editor/ai-gate.test.ts` | `aiSettingWorking` cases | R5 | No |
| `src/ui/roomlayout/layout-ai-api.ts` (l. 19-85) | Hoist `call` to a module-level exported `aiCall(fetcher, …)`; export `readErrorBody`; `createLayoutAiApi` uses them (behaviour unchanged) | Reuse in the plan API (Ming default) | No |
| `src/ui/roomlayout/useLayoutAiRun.ts` (l. 83-103) | Add `actions.resume(runId)`: dispatches `resume` with `imageVersion` from `planImage` and `room` from the editor (`baseline.w/h`, `baseVersion`, `minW/minH = AI_MIN_GRID`) | Hand-over entry into the 6e dialog | No |
| `src/ui/roomlayout/ai-run.test.ts` | Draw after `resume` calls `generate` once with `{ runId, tried: [], imageVersion: 1 }`, never `suggestSize` | AC 6 | No |
| `src/ui/roomlayout/LayoutEditorPage.tsx` (l. 27-44, 56-117, 120-134) | Move `useIsDesktop` to `src/ui/useIsDesktop.ts`; read `ai` with `useSearchParams` inside `<Suspense>`, pass `aiRunId` and `onAiHandoverUsed` (`router.replace(roomEditorHref(code), { scroll: false })`) to `LayoutEditor` | Hand-over read and cleared | No |
| `src/ui/useIsDesktop.ts` (new) | Shared `useIsDesktop()` (`MEDIA.lg`, `useSyncExternalStore`, null before hydration), moved verbatim | Same breakpoint for Rooms and editor | No |
| `src/ui/roomlayout/LayoutEditor.tsx` (props l. 63-98, ai hook l. 262-268, banners l. 394-403) | Props `aiRunId?: string \| null`, `onAiHandoverUsed?`; one-shot effect (ref guard): if `aiRunId` and `planMeta` and not `readOnly` → `ai.actions.resume(aiRunId)` and set `fromPlan = { runId, drafted: false }`, else `fromPlan = { runId: null, drafted: false }`; always call `onAiHandoverUsed`. Keep `fromPlan` updated with `fromPlanAfter`; render `FromPlanNotice` when `showFromPlanNotice` | AC 6, AC 9 | No |
| `src/ui/roomlayout/FromPlanNotice.tsx` (new) + `.test.tsx` | `role="status"` notice text + tonal "Try again" button | AC 9 | No |
| `src/ui/copy/layout-ai.ts` | `fromPlan: { notice: "Room created. The layout was not generated.", retry: "Try again" }` | D36 | No |
| `src/ui/rooms/plan-room-api.ts` (new) | `createPlanRoomApi(fetcher)`: `suggest(prompt, image, signal)` (wait `AI_SIZE_WAIT_MS`, reader `readAiPlanSuggestResponse`), `create(body)` (no abort signal, wait 30 s, reader for `RoomFromPlanResponse`) via `aiCall` | Two calls through `apiFetch` | No |
| `src/ui/rooms/plan-room-api.test.ts` (new) | Paths, exact bodies, readers, error bodies, 429, timeout, 201/200 | R5 | No |
| `src/ui/rooms/plan-room-run.ts` (new) | Effects like `ai-run.ts`: lock/token, `runPick(file)` (calls `preparePlanImage`, stores bytes in a ref holder), `runAnalyse`, `runCreate`, `runStop`, `runClose`; injected deps | Testable effects without React | No |
| `src/ui/rooms/plan-room-run.test.ts` (new) | Effect tests with fake api/prepare | R5 | No |
| `src/ui/rooms/usePlanRoomDialog.ts` (new) | `useReducer` + refs (bytes, lock, preview blob URL revoked on replace/close/unmount) + actions | Glue | No |
| `src/ui/rooms/PlanRoomDialog.tsx` (new) | View on `EntityFormDialog` (`scrollable`), the 6e patterns (focus per step, `role=alert` box, `role=status` line, `NOTE` style, 2-column size grid); calls `onCreated(room, runId)` | The dialog | No |
| `src/ui/rooms/PlanRoomDialog.test.tsx` (new) | Render tests (style of `RoomFormDialog.test.tsx`/`LayoutAiDialog.test.tsx`) | R5 | No |
| `src/ui/copy/plan-room.ts` (new) + `plan-room.test.ts` | All dialog copy; `planRoomErrorMessage(key)` reusing `layoutAiCopy.errors` and `planImageErrorMessage` | D36 | No |
| `src/ui/rooms/RoomsView.tsx` (l. 10-53) | Optional prop `onNewFromPlan?: () => void`; header actions in `flex gap-2`; tonal button with icon when defined | Entry button | No |
| `src/ui/rooms/RoomsView.test.tsx` | Button shown only with the prop | R5 | No |
| `src/ui/rooms/RoomsPage.tsx` | Admin branch component mounting `useAiSetting(createAiSettingsApi(apiFetch))` + `useIsDesktop`; `Dialog` gets `{ kind: "plan" }`; renders `PlanRoomDialog`; `onCreated` → `router.push(roomEditorAiHref(room.code, runId))`; settings link → `router.push(AI_SETTINGS_PATH)` | Wiring | No |

No other file. `src/ui/index.ts` unchanged (`RoomsPage`, `LayoutEditorPage` already exported).

## Data model / migration
None.

## API contract
None (no endpoint change). Client uses, unchanged:
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/plan-suggest` | `{ prompt, image: { type, data } }` | `AiPlanSuggestResponse` | 200, 400, 422, 409, 429, 502, 503 | Admin |
| POST | `/api/rooms/from-plan` | `{ runId, roomId, code, name, floor?, description?, w, h, image }` | `RoomFromPlanResponse` | 201, 200, 400, 422, 409, 503 | Admin |
| POST | `/api/rooms/[id]/layout/ai/generate` | `{ runId, tried, imageVersion }` | `AiGenerateResponse` | existing | Admin |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/rooms/plan-dialog.test.ts › initial state: step input, prompt = AI_IMAGE_PROMPT, no image` | AC 2 |
| `… › image prepare: preparing → ready; failed sets image_invalid / image_too_large; stale prepare token ignored` | AC 2, 7 |
| `… › canAnalyse needs a ready image and promptOk (empty, whitespace, 2,001 code points refused)` | AC 2 |
| `… › suggestOk prefills code/name/w/h, floor and description empty, reasons via plainText; codeTaken sets taken` | AC 3, 4 |
| `… › suggestOk with empty code or name keeps Create disabled` | AC 4 |
| `… › taken code blocks create until the trimmed uppercased code differs ("a1 " vs "A1")` | AC 4 |
| `… › size bounds: w "2"/h "3" below min, "65" above, "3.5"/"abc" not integer; 3×4 and 64×64 ok` | AC 4 |
| `… › planErrorFor table: suggest and create codes → keys (incl. access codes, aborted, timeout, unknown)` | AC 7 |
| `… › transitions: ai_prompt_invalid+reason, ai_image_unsupported, server image_invalid (image cleared), ai_rate_limited (input kept), ai_run_invalid (back to input, image/prompt/floor/description kept, suggestion cleared), plan_image_changed (back to input), room_code_taken (review, taken), invalid_request field (review), network on create (review, retry allowed)` | AC 7 |
| `… › stop while analysing returns to input; late suggestOk ignored` | AC 8 |
| `… › close resets from every step except creating; close ignored while creating` | AC 8 |
| `… › buildFromPlanBody: exact keys, validated code/name, floor/description omitted when blank, numeric w/h, image {type,data}` | AC 5 |
| `… › planEntryVisible: tier user/manager/admin × isDesktop null/false/true × setting loading/error/off/needs_reentry/ready` | AC 1 |
| `src/lib/base64.test.ts › matches Buffer for 0,1,2,3 bytes and a ~2 MiB array` | AC 3, 5 |
| `src/lib/nav.test.ts › roomEditorAiHref encodes code and appends ?ai=; aiRunParam accepts only canonical UUIDs` | AC 6 |
| `src/lib/layout-editor/ai-dialog.test.ts › resume opens at ready with runId, image, useImage, imageVersion, room, default prompt; ignored when open` | AC 6 |
| `… › draw is allowed from a resumed state; changePrompt from it goes to prompt with the image checked` | AC 6, 9 |
| `… › fromPlanAfter: drafted once options exist; runId cleared on run_expired; showFromPlanNotice only when not drafted and dialog closed` | AC 9 |
| `src/lib/layout-editor/ai-gate.test.ts › aiSettingWorking` | AC 1 |
| `src/ui/roomlayout/ai-run.test.ts › draw after resume calls generate once with {runId, tried: [], imageVersion: 1}; suggestSize never called` | AC 6 |
| `src/ui/roomlayout/layout-ai-api.test.ts` (existing, unchanged) | Hoist keeps behaviour |
| `src/ui/rooms/plan-room-api.test.ts › suggest posts /api/rooms/plan-suggest with exact body; parses ok; unreadable → bad_response; error body keeps reason; 429 → ai_rate_limited; timeout` | AC 3, 7 |
| `… › create posts /api/rooms/from-plan; 201 and 200 both ok; 409 room_code_taken; 422 ai_run_invalid` | AC 5, 7 |
| `src/ui/rooms/plan-room-run.test.ts › analyse sends base64 of the prepared bytes and the prompt` | AC 3 |
| `… › create sends the same runId, roomId and image data; a retry after network failure reuses them` | AC 5 |
| `… › double create makes one call (lock)` | AC 5 |
| `… › close during analysing aborts the signal and never calls create` | AC 8 |
| `src/ui/rooms/PlanRoomDialog.test.tsx › input step: helper mentions PDF, privacy line names the provider, prompt prefilled, Analyse disabled without image` | AC 2 |
| `… › review: fields, reasons as text, "Already used" with aria-invalid and Create disabled` | AC 3, 4 |
| `… › error alert shows copy for prompt_invalid (+reason), rate_limited, analysis_expired, code_taken; settings button for not_configured` | AC 7 |
| `… › creating: not dismissible, "Creating…"` | AC 8 |
| `src/ui/rooms/RoomsView.test.tsx › plan button only when onNewFromPlan is passed; click calls it` | AC 1 |
| `src/ui/roomlayout/FromPlanNotice.test.tsx › renders the notice and Try again calls onRetry` | AC 9 |
| `src/ui/copy/plan-room.test.ts › every PlanErrorKey has non-empty copy` | AC 7 |

## Approach
1. **Lib, pure (R1: lib → lib only).**
   - `ai-gate.ts`: add `aiSettingWorking`.
   - `nav.ts`: `roomEditorAiHref(code, runId) = roomEditorHref(code) + "?ai=" + encodeURIComponent(runId)`; `aiRunParam(raw)` → `isCanonicalUuid(raw) ? raw : null`.
   - `base64.ts`: chunked `String.fromCharCode` over 0x8000-byte slices, joined, `btoa`.
   - `ai-dialog.ts`: `resume` action and `FromPlan` helpers (see file table). `resume` needs no prompt: generate takes the size run's prompt (generate.ts:76-78). Prompt is set to `AI_IMAGE_PROMPT` only so "Change prompt" shows the usual prefill.
   - `plan-dialog.ts`. State: `{ open, step: "input" | "analysing" | "review" | "creating" | "done", prompt, image: null | { status: "preparing" } | { status: "ready", mime, width, height }, suggestion: { runId, roomId, reason, sizeReason, adjusted } | null, form: { code, name, floor, description, w, h } (strings), taken: string | null, error: { key: PlanErrorKey, reason?, field? } | null, token: number | null, created: { code, runId } | null }`. Bytes are not in the reducer. `PlanErrorKey = AiErrorKey | "image_invalid" | "image_too_large" | "analysis_expired" | "image_changed" | "code_taken" | "invalid_field"`. `planErrorFor("suggest", f)` handles `image_*` itself, else `aiErrorFor("size", f)` (keeps `prompt_invalid` + reason). `planErrorFor("create", f)` maps `ai_run_invalid` → `analysis_expired`, `plan_image_changed` → `image_changed`, `room_code_taken` → `code_taken`, `invalid_request` → `invalid_field` + field, `image_*` as is, else `aiErrorFor("size", f)`. On a re-analyse (after Back or an expired/changed run) `suggestOk` replaces code, name and size and keeps floor and description. Size validation reuses `sizeFieldError(text, AI_MIN_GRID.w|h)` (max `LAYOUT_LIMITS.grid`); field validation reuses `validateRoomCreate`. `planEntryVisible({ canManage, isDesktop, setting }) = canManage && isDesktop === true && aiSettingWorking(setting)`.
2. **UI API.** Hoist `call` → exported `aiCall(fetcher, path, method, body, waitMs, signal, read, unreadable)` and export `readErrorBody` in `layout-ai-api.ts`. `createLayoutAiApi` delegates (no behaviour change; existing tests stay green). `plan-room-api.ts` uses them. The create reader checks `room.code`, `room.id` (string) and `grid` ints, and is minimal. It is a local reader in the UI file, or `readRoomFromPlanResponse` in `src/lib/rooms/from-plan.ts` if the implementer prefers (add it to the file list in impl-log if so). Retry-After is not read (generic copy).
3. **Effects** `plan-room-run.ts`, modelled on `ai-run.ts` `begin`/`settle`/`retire`. `runPick` uses its own prepare token. `runAnalyse` aborts on stop/close. `runCreate` has no abort signal (a write is never aborted, as in 6e) and holds the lock. It builds the body from the reducer state plus `bytesToBase64(bytesRef)` computed once per picked image (cached), so suggest and create send identical data.
4. **View** `PlanRoomDialog.tsx`:
   - One screen for pick + prompt (default Q1): native `<input type=file>` with visible label and `aria-describedby` helper, preview `<img>` (`max-h-40 object-contain`, alt), "Choose another image" via the same input, prompt `DialogTextarea` + counter, privacy line `layoutAiCopy.image.privacy(providerName(provider))`.
   - Review: `DialogField`s using `roomsCopy.fields.*` and `codeInput`; w/h grid with `layoutAiCopy.size.width/height/range`; reason + "Why this size"; "Back" text button.
   - Submit labels "Analyse"/"Analysing…", "Create room and generate"/"Creating…". `dismissible={step !== "creating"}`. Cancel while analysing = "Stop waiting".
   - Errors in one `role=alert tabIndex=-1` box that takes focus. Settings button for `SETTINGS_ERRORS` keys. Model text as text only.
   - No drag and drop (Q5 default).
5. **Rooms page.**
   - `RoomsView` adds the optional button.
   - `RoomsPage` splits into an Admin branch (mounts `useAiSetting` and `useIsDesktop`) and a plain branch, so non-Admins make no AI-setting call.
   - `onCreated(room, runId)` closes the dialog and `router.push(roomEditorAiHref(room.code, runId))`.
6. **Editor.**
   - Move `useIsDesktop` to `src/ui/useIsDesktop.ts`.
   - In `LayoutEditorPage`, read `aiRunParam(useSearchParams().get("ai"))` inside a `<Suspense>` (pattern of `MissionsPage.tsx:68-75`). Pass it to `AdminEditor` → `LayoutEditor`.
   - `LayoutEditor` runs the one-shot effect described in the file table once the editor has mounted (view loaded), then calls `onAiHandoverUsed` (router.replace without the query). The dialog waits at `ready` for "Draw" (Q2 default: no auto-spend).
   - Track `fromPlan` with `fromPlanAfter` in an effect on `ai.s`. Render `FromPlanNotice` above `EditorStatusLine` (near l. 394-403).
   - "Try again" → `fp.runId ? ai.actions.resume(fp.runId) : ai.actions.open()`.
7. Run checks: `pnpm format`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (layers as above; `check:layers`), R3 (no env/secrets; image bytes never logged), R4 (file list above; no server change), R5 (tests listed), R7 unaffected (client; auth codes stay in `apiFetch`, mapped to `access`), D36 (copy in `src/ui/copy/plan-room.ts`, `layout-ai.ts`).

## Specialist input used
- consult-ux §1 states: adopted, merged into `input` (pick + prompt one screen, Q1 default), `analysing`, `review`, `creating`, `done`. The separate `preparing` step became `image.status = "preparing"`.
- consult-ux §1 hand-over `?aiRun=&aiImage=1`: changed to `?ai=<runId>` (frontend + caller default). The image version comes from the loaded room's `planImage`, so no `aiImage`.
- consult-ux Q2 / frontend §3 prompt hand-over: **rejected as unnecessary**. Generate reads the prompt from the size run (generate.ts:76-78), so there is no sessionStorage.
- consult-ux §2 error table and frontend §5 mapping: adopted as `planErrorFor`. Retry-After seconds rejected (caller default: generic copy).
- consult-ux §2 "keep edits on re-analyse": partly adopted. Floor and description are kept; code, name and size come from the new suggestion (simpler, predictable; non-blocking assumption).
- consult-ux §3 / frontend §4 editor notice: adopted (in ticket scope). `fromPlan` is tracked outside `AiDialogState` (pure helpers in `ai-dialog.ts`), because `close` resets the dialog state.
- consult-ux §4 hoist `useIsDesktop`: adopted. The idea to hoist `useAiSetting`: rejected, because `src/ui/rooms` can import `../roomlayout/useAiSetting` (ui → ui).
- consult-ux §4 visibility reuse of `ai-gate`: adopted via a new `aiSettingWorking`.
- frontend §1 reducer in lib, bytes in a ref, `bytesToBase64` in lib: adopted. The `create` call has no abort: adopted. `call`/`readErrorBody` exported (caller default).
- frontend §3 auto-start after `openFromRun`: **rejected** (caller default: wait for one click). The action is named `resume`.
- frontend §1 conditional mount for the AI-setting fetch: adopted (Admin branch component).
- Drag and drop (ux Q5): not in this ticket (caller default).

## Assumptions
- The suggest run (step `size`, reserved room id) passes `readSizeRun` for generate once the room exists. The spec says so (l. 1002–1005, 1029–1031), and the query in `runs.ts:164-166` filters only by org, id, room, actor, step, outcome and 24 h.
- The new room's `view.planImage.version` is 1 and its sha equals the run's (from-plan stores the same stripped bytes). If `planMeta` is null at hand-over (e.g. the image was removed), the editor does not resume. It shows the notice, and "Try again" opens the normal dialog.
- `room` for the resumed `ready` step is built from the editor: `baseline.w/h`, `baseVersion`, `minW/minH = AI_MIN_GRID`. Only `ready` and `draw` use it, and `sizeMinOf` clamps to the AI minimum anyway.
- The ready step's existing line "Room size saved: w × h" is adequate context. No new ready-step copy.
- "Back" from review (returns to input with image and prompt kept) is part of the dialog's minimal navigation. It is not new scope, because the same transition is needed for expired runs.
- `useSearchParams` in `LayoutEditorPage` is wrapped in `<Suspense>` as in the other pages. `RoomsRedirect` already reads search params on this route.
- Hotspots: no ticket is `IN_PROGRESS`/`REVIEW`/`DONE` on the board (`work/backlog.md`). `LayoutEditor.tsx`, `ai-dialog.ts` and `layout-ai-api.ts` are shared with the 6e code, so expect a rebase if another layout-AI ticket starts.
- An unreadable 2xx on create is shown as `unknown` with Create still enabled. A retry returns 200 (D204), so it is safe.

## Blocking questions
Each has a proposed default. The plan above is written with every default applied.
1. **Pick and prompt on one screen or two?** Default: one screen (file input, preview, prompt, privacy line; "Analyse" enabled when an image is prepared and the prompt is valid).
2. **After create, auto-start Draw or wait?** Default: the editor opens the Generate dialog at "ready" and waits for one "Draw" click, so no generate quota is spent without an action. The button label stays "Create room and generate" (spec).
3. **Hand-over mechanism and prompt.** Default: a one-shot `?ai=<runId>` query param, removed with `router.replace` after use. No prompt hand-over: the server's generate uses the size run's stored prompt (`src/server/layout-ai/generate.ts:76-78`), so sessionStorage is not used.
4. **Editor notice "Room created. The layout was not generated." with "Try again" in 7c?** Default: yes (the ticket scope says so). It is a minimal notice in the editor.
5. **Entry when AI is not set up: hidden or disabled with a hint?** Default: hidden (spec: "shows only when the org has a working AI setting"), for Admin + desktop only.
6. **Drag and drop on the image step?** The spec says "file picker or drop". Default: file picker only. The picker satisfies the "or", and drop adds a second path to test and make accessible. Drop can be a follow-up.
7. **May 7c export `call`/`readErrorBody` from `src/ui/roomlayout/layout-ai-api.ts`** (a small refactor) instead of copying them? Default: yes.
8. **429 copy: show `Retry-After` seconds or generic text?** Default: generic "try again later" copy (existing `layoutAiCopy.errors.rate_limited`).
9. **Floor and description.** Default: optional, empty fields. The AI does not suggest them, and there is no building field (spec OQ-244).
10. **Show the model's `reason` as well as `sizeReason` on review?** Default: yes, both, as plain text (as in 6e).
11. **Ticket size.** See Split proposal. Default: keep it as one ticket.

## Split proposal
Estimate: ~800 changed product lines plus ~700 test lines, above the ~400-line guide. A possible split:
- **7c-1, editor side:** `resume` action, `aiRunParam`/`roomEditorAiHref`, `useIsDesktop` move, `LayoutEditorPage`/`LayoutEditor` hand-over, `FromPlanNotice` and its copy (~250 product lines).
- **7c-2, Rooms side:** `plan-dialog.ts`, `base64.ts`, `aiCall` export, `plan-room-api/run`, `usePlanRoomDialog`, `PlanRoomDialog`, copy, `RoomsView`/`RoomsPage` (~550 product lines).

Recommendation (Blocking question 11 default): **keep one ticket**. Neither half can be tried end to end alone, and 7c-1 would be dead code until 7c-2 lands. Most of the size is pure, well-tested code. If Ming prefers the split, this plan's 7c-1 rows are the first slice.
