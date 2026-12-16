# SIM-119.7c consult: ux-architect

# SIM-119.7c consult (ArchitectUX): "New room from floor plan" dialog

I read the ticket, spec LAY-08 phase 3, `LayoutAiDialog.tsx`, `useLayoutAiRun.ts`, `ai-dialog.ts`, `RoomsPage.tsx`, `RoomsView.tsx`, `RoomFormDialog.tsx`, `prepare.ts`, `useAiSetting.ts` and the plan-image and layout-ai copy. I did not find D203/D204 in `work/decisions.md`. The Grep only returned omitted long lines, so I relied on the spec text. I did not read the two server routes. The wire types (`plan-suggest` response, `from-plan` request) must be taken from `src/lib/validate/plan-suggest.ts`, `room-from-plan.ts` and `src/lib/rooms/from-plan.ts`.

## Findings (what exists and can be reused)

- **Rooms page.** `RoomsPage.tsx` holds `Dialog = none | form | delete | disable`. `RoomsView` is pure and gets `canManage` plus handlers. The "New room" button is `<Button icon="add">`.
- **Form fields.** `RoomFormDialog` already has the ROO-01 fields (`DialogField`, `codeInput`, `roomsCopy.fields.*`, `toCreateBody` in `room-form.ts`). Reuse these for the review step. Do not re-implement the code or name cleaning.
- **Dialog shell.** `EntityFormDialog` (`../EntityFormDialog`) exports `DialogField`, `DialogTextarea` and `DialogCheckbox`. It supports `submitting`, `submitDisabled`, `submitDescribedBy`, `error`, `dismissible`, `scrollable`, `cancelLabel` and `submittingLabel`. `LayoutAiDialog` is one `EntityFormDialog` for all steps. It has these patterns:
  - focus per step
  - `role=alert` + `tabIndex=-1` error box that takes focus
  - `role=status aria-live=polite` line
  - 2-column size grid
  - `NOTE` text style
- **Image prep.** `preparePlanImage(file)` in `src/ui/plan-image/prepare.ts` does the whole downscale and re-encode and returns bytes, mime, width and height, or `image_invalid` / `image_too_large`. `planImageErrorMessage(code)` gives the matching copy. Use both as they are.
- **Image copy.** `layoutAiCopy.image.privacy(providerName(provider))` and `planImageCopy.helper` exist. The helper's "Only Admins see it, here in the editor." is wrong in this dialog. Write a dialog-specific helper line, for example "PNG or JPEG. Large images are scaled down. Export a PDF plan to PNG or JPEG first."
- **Prompt.** `AI_PROMPT_MAX`, `promptLength`, `promptOk` and `layoutAiCopy.prompt.*` (counter, limit) exist. The spec prefill is "Lay out this room following the floor plan image."
- **AI-setting gate and desktop check.** `useAiSetting(api)` plus `ai-gate` give "working AI setting". `LayoutEditorPage.tsx` has a private `useIsDesktop` (`matchMedia(DESKTOP)`, line ~32). Hoist it into a shared hook and reuse it, so the Rooms entry and the editor use the same breakpoint. Do not copy the constant.
- **Error copy.** `layoutAiCopy.errors` already has `prompt_invalid`, `rate_limited`, `image_unsupported`, `not_configured`, `key_invalid`, `invalid_model`, `quota`, `unavailable`, `bad_output`, `plan_image_changed` and `run_expired`. `AiErrorKey` and the failure-to-key mapping live in `ai-dialog.ts` and `layout-ai-api`. Check whether the mapping can be reused for plan-suggest codes. If not, add a small mapper for plan-suggest and from-plan. Do not duplicate the strings.
- **Resuming Generate.** The 6e dialog states are `prompt → sizing → size → confirming → ready → drawing → result`. The room is already sized after create, so "step 2" in the spec means the dialog opens at `ready` (the "Draw" step), not at `size`. That step shows `copy.ready.saved(room.w, room.h)`. It needs `runId`, `imageVersion: 1`, `useImage: true`, `prompt`, and `room {w, h, minW, minH, layoutVersion}` from the editor's loaded room. The reducer needs one new action, for example `{type: "resume", runId, prompt, imageVersion}`, that opens at `ready`. The `open` action only starts at `prompt`. `draw` then runs unchanged with no second size call.

## Recommendations

### 1. Flow and states

The dialog is a Rooms-page component, `src/ui/rooms/PlanRoomDialog.tsx`. State is a pure reducer in `src/lib/` or `src/ui/rooms/plan-room-flow.ts`, which the unit test in the test plan covers.

States:
1. `pick`
   - No image yet.
   - Shows the file input (`accept=PLAN_IMAGE_TYPES`) and the helper line.
   - There is no preview until an image is accepted.
2. `preparing`
   - `preparePlanImage` is running.
   - Shows `role=status` "Preparing the image…".
   - File input is disabled.
3. `prompt`
   - Image is ready, with a preview (as in `LayoutAiDialog`: `max-h-40`, `object-contain`, alt text).
   - Shows the prompt textarea, counter and privacy line.
   - Has a "Choose another image" text button.
   - Submit "Analyse" is disabled unless `promptOk`.
   - Steps 1 and 3 can be one visible screen. See question Q1.
4. `suggesting`
   - Submit shows "Analysing…".
   - Inputs are read-only.
   - Dismiss means "Stop waiting". It aborts the call, and the server run is not cancelled (as in `runStop`). Use a token to ignore a late result.
5. `review`
   - Fields: code (`codeInput`), name, floor, description, and `w × h` in a 2-column grid.
   - Shows the model's `reason` and `sizeReason` (text only, as in 6e), and "Why this size".
   - If the code is empty, show a note: "Enter a code."
   - If `codeTaken`, show "Already used" as text beside or under the code field, with `aria-invalid` and `submitDescribedBy`. "Create" stays disabled until the code changes.
   - A "Back" text button returns to `prompt` and keeps the image.
   - Size limits: 1–64 per side and the 3 × 4 AI minimum. Show a range note like `copy.size.range`, and reuse `sizeFieldError` with min `{w: 3, h: 4}`.
6. `creating`
   - Submit shows "Creating…".
   - Everything is disabled.
   - `dismissible=false`, as for `confirming`.
   - After 200 or 201 the flow goes to `navigating`.
7. `navigating`
   - Calls `router.push('/rooms/<code>/edit')` with the run id.
   - The dialog stays closed or inert, with a status line "Opening the editor…".

Hand-over to the editor: use a one-shot query param, `?aiRun=<runId>&aiImage=1`. The editor reads it and calls `actions.resume`, then removes it with `router.replace`. Reasons:
- It survives a reload and a hard navigation.
- The run id is not a secret.
- Router state is lost on refresh.

Alternative: a small `sessionStorage` key. That is more fragile, so I recommend the query param. The prompt needs to travel too, because Draw sends it. Either put it in `sessionStorage` under a key with the run id, or let the editor use the default prefill if it is missing. See question Q2.

Because "Create" is not retried automatically, the `from-plan` request must use the same `roomId` and `runId` on every attempt. A double-click or resend then returns 200 and the dialog treats it as success. Guard with an in-flight lock as `ai-run.ts` does.

### 2. Error and empty states

| Source | Where it shows | Action |
|---|---|---|
| `image_invalid` / `image_too_large` (client prepare, or 422 from the server) | `pick`/`prompt`, under the file input, `role=alert` | Pick another image |
| 422 `ai_prompt_invalid` (+ reason) | `prompt` | Edit the prompt; shows "The AI said: …" |
| 422 `ai_image_unsupported` | `prompt` | Choose another image, or go to Settings (existing `settingsLink`) |
| 409 `ai_not_configured`, key/model errors | `prompt` | "Set up AI in Settings" button |
| 429 `ai_rate_limited` | `prompt` / `review` | Retry later. Show the `Retry-After` value if present. Keep all input |
| 502/503, `unavailable`, `quota`, `bad_output` | `prompt` | "Try again" |
| 422 `ai_run_invalid` (run missing, too old, other actor) | `review` | Message "This analysis expired", with a button that goes back to `prompt` and re-runs Analyse. Keep the image and prompt. Typed fields are lost only if the new suggestion replaces them, so keep the Admin's edits and only update the run id and room id |
| 409 `plan_image_changed` | `review` | Go back to `prompt` (spec: step 1). Say "The image no longer matches the analysis. Analyse it again." |
| 409 `room_code_taken` (on create) | `review` | Mark the code "Already used" and keep other input |
| 400 `invalid_request` | `review` | Field-level text from the room-form validators |
| Network or timeout | Current step | "Try again", inputs kept |

All error text uses `role=alert`, `tabIndex=-1` and focus moves to it (the 6e pattern). Auth codes (401/403) go through `apiFetch` as everywhere else.

Keep the one inline-error pattern from `LayoutAiDialog`. Do not use toasts.

Empty and edge states:
- AI setting loading: hide the button, with no layout jump. Reserve nothing.
- AI setting error or not working: hide the button. Do not add a disabled button with a tooltip (a decision for Ming, see Q4).
- Rooms still loading: the button can show. It does not depend on the room list.
- Suggestion with empty code or name: show the field empty and focused with a note "The AI could not suggest a code. Type one." Create stays disabled until both are valid.

### 3. After create

- Success (201 or 200): close the dialog, run `reload()` for the Rooms list (`done` already does this), then navigate. Do this in one `onDone(room, runId)` handler.
- Any later generate failure is handled in the editor by 6e. The room is kept. The spec wants the editor to say "Room created. The layout was not generated." with "Try again". Add this as a banner in the editor, shown while the editor was opened with the run param and no layout is saved. "Try again" calls `resume` again if the run is still accepted, otherwise it opens the normal Generate dialog. This is editor work in `LayoutEditor.tsx`, so decide whether it is in 7c scope (it is in the ticket: "On later failure the room stays and the editor offers Try again"). The implementation needs to confirm that draw errors use `run_expired` to switch to the normal dialog.

### 4. Layout

- One `EntityFormDialog` with `scrollable`, the same as `LayoutAiDialog`. Use a single column. For the size, `grid grid-cols-2 gap-3`.
- Title "New room from floor plan". Subtitle "Add a floor plan. The AI suggests the room and its size, and you check them before anything is created."
- Entry button: beside "New room" in the header row of `RoomsView`. Use `variant="tonal"` with an icon, for example `icon="image"` (check the icon set in `Button`), so "New room" stays the primary action. Put both in a `flex gap-2` container. `RoomsView` gets two props, `canPlan` (the visibility result) and `onNewFromPlan`. The visibility rule is a pure function in `src/lib/` so it can be unit tested: `tier ≥ admin && aiSetting.status === "ready" && working && isDesktop`.
- The "working" check should reuse whatever `ai-gate.ts` already defines for the editor's Generate button. Do not write a second rule.
- No new tokens. Use `text-label`, `text-body`, `text-text-secondary`, `text-danger`, `border-border`, `rounded-md` as `LayoutAiDialog` does.

### 5. Keyboard and accessibility

- Focus on open: the file input. After `prompt`: the textarea. After `review`: the code field, or the name field if the code is valid. On an error: the alert box.
- Enter submits the current step (form `onSubmit`, as in the 6e dialog). In the textarea Enter inserts a newline, as today.
- Escape closes the dialog while it is not `creating`. While `suggesting`, it means "Stop waiting".
- File input: use a native `<input type=file>` with a visible `<label>`. A drop target is optional (the spec says "file picker or drop"). If added, it must have the same keyboard path (the input), and an `aria-describedby` linking to the helper text. See Q5.
- "Already used" is text, not colour only. `aria-invalid` on the code field, and Create `aria-describedby` the message.
- The status line `role=status aria-live=polite` announces "Analysing…" and "Creating…". Errors use `role=alert`.
- The preview `<img>` needs alt text. Use `copy.image.alt`-style wording: "Floor plan image to analyse".
- Model text (reason, name, code) is rendered as text only. Never `dangerouslySetInnerHTML`.
- Do not trap focus in a non-modal way. `EntityFormDialog` already handles focus trapping and restore. Check that it returns focus to the entry button on cancel.

### 6. Copy (English, `src/ui/copy/rooms-from-plan.ts`, D36)

Proposed strings, adjust as needed:
- button: "New room from floor plan"
- title: "New room from floor plan"
- subtitle: "Add a floor plan. The AI suggests a room and its size. Nothing is created until you confirm."
- image: label "Floor plan image", helper "PNG or JPEG. Large images are scaled down. Export a PDF plan to PNG or JPEG first.", preparing "Preparing the image…", change "Choose another image", alt "Floor plan image to analyse"
- privacy: reuse `layoutAiCopy.image.privacy(providerName(provider))`
- prompt: label "What should the AI know about the room?", reuse the counter, default "Lay out this room following the floor plan image."
- analyse: "Analyse", analysing "Analysing…"
- review heading: "Check the suggestion", why "Why this size", fields reuse `roomsCopy.fields.*`
- codeTaken: "Already used. Choose another code."
- codeEmpty: "The AI could not suggest a code. Type one."
- nameEmpty: "The AI could not suggest a name. Type one."
- size range: reuse `layoutAiCopy.size.range`
- back: "Back"
- create: "Create room and generate", creating "Creating…"
- opening: "Opening the editor…"
- errors: `run_invalid` "This analysis expired. Analyse the plan again.", `image_changed` "The image no longer matches the analysis. Analyse it again.", `code_taken` "That code is already used. Choose another.", plus reuse `layoutAiCopy.errors.*` for the rest
- editor banner: "Room created. The layout was not generated." with "Try again"

Do not mention "tiles" without the existing size copy. Keep the "Width (tiles)" / "Height (tiles)" labels from `layoutAiCopy.size`.

### 7. Components and files

- `src/ui/rooms/PlanRoomDialog.tsx` (view) and `plan-room-flow.ts` (reducer plus effects, token and lock pattern from `ai-run.ts`) plus `plan-room-api.ts` (two calls via `apiFetch`, base64 JSON or raw body as the merged routes expect).
- Mind R1: UI never imports `src/server/**`. The routes are the only entry. Put pure validation and mapping in `src/lib/`.
- `RoomsView` gets `canPlan` and `onNewFromPlan`. `RoomsPage` gets a `plan` dialog kind and `useAiSetting(createAiSettingsApi(apiFetch))` and the shared desktop hook.
- Editor: add the `resume` action to `ai-dialog.ts` and `useLayoutAiRun`, read the one-shot param in `LayoutEditorPage`, and show the banner.
- Tests: reducer (success, each error, cancel, run expiry back-step, double submit), the visibility rule, `RoomsView` button render, and one `PlanRoomDialog` render test in the style of `RoomFormDialog.test.tsx`. Add an editor test for `resume` reaching `ready` with no size call.

## Risks

- **Image kept in memory only.** The bytes must live in the reducer or a ref, not in `localStorage` or a URL. A blob URL for the preview must be revoked on close, back and success.
- **Late results.** The suggest call can finish after Close. Use the token pattern (`token: number | null`) so a late result is ignored. Nothing was created, so this only wastes the run.
- **Repeat create.** Reusing the same `roomId` and `runId` makes the retry safe (200 on a repeat). Do not regenerate ids on retry.
- **Query param left in the URL.** Remove it with `router.replace` after reading it. Otherwise a reload re-opens Generate and burns another generate call.
- **Resume needs the room loaded.** `room {w, h, layoutVersion}` comes from the editor's load. Open the dialog only after the room has loaded, and handle a failed load with the existing editor error path.
- **Prompt hand-over.** If the prompt is not carried over, Draw may use a different prompt than the size run. Check what `runDraw` sends and whether the server checks the prompt against the run.
- **Desktop-only.** If the viewport shrinks while the dialog is open, keep the dialog open. Only the entry button follows the media query.
- **Rate limit.** The suggest call counts as a size check (30 per hour per org, 2 at once). A 429 here has no "wait" UI beyond the message, so keep the text clear.

## Blocking questions for Ming (each with a default)

1. **Pick and prompt on one screen or two?** Default: one screen. The file input, preview and prompt show together, and "Analyse" is enabled once an image is prepared and the prompt is valid. Fewer steps, matches the spec's "Image and prompt" step.
2. **Does the Draw step in the editor need the original prompt?** Default: carry the prompt in `sessionStorage` under a key with the run id and fall back to the prefilled default if it is missing. The dialog in the editor opens at "ready" with the prompt read-only context line. Confirm that the server accepts a Draw prompt that differs from the size run's prompt.
3. **Does the editor "Room created. The layout was not generated." banner belong to 7c?** Default: yes, a minimal banner with "Try again" (the ticket's scope bullet says so). If it is too large, split it into a follow-up and 7c only opens Generate.
4. **Hidden or disabled entry when AI is not set up?** Default: hidden for everyone, as the spec says "shows only when the org has a working AI setting". An Admin then has no hint where to set it up. Option: show it disabled with a "Set up AI in Settings" hint.
5. **Drag and drop in the pick step?** Default: file picker only for 7c (drop adds a second path to test and make accessible). Add drop later if wanted.
6. **Hand-over mechanism.** Default: one-shot query params (`aiRun`, `aiImage`) removed after reading. Alternative: router state, which does not survive a reload.
7. **Should the dialog show the model's `reason` as well as `sizeReason`?** Default: yes, both, like 6e, as text only.
8. **Floor field.** Default: a plain optional text field as in ROO-01, empty, with no building field (§9).

## Files referenced

- /home/user/wt-SIM-119.7c/work/tickets/SIM-119.7c/ticket.md
- /home/user/wt-SIM-119.7c/docs/spec-v1.md (lines 960–1068)
- /home/user/wt-SIM-119.7c/src/ui/roomlayout/LayoutAiDialog.tsx
- /home/user/wt-SIM-119.7c/src/ui/roomlayout/useLayoutAiRun.ts
- /home/user/wt-SIM-119.7c/src/ui/roomlayout/useAiSetting.ts
- /home/user/wt-SIM-119.7c/src/ui/roomlayout/LayoutEditorPage.tsx (private `useIsDesktop`, line ~32)
- /home/user/wt-SIM-119.7c/src/lib/layout-editor/ai-dialog.ts
- /home/user/wt-SIM-119.7c/src/ui/rooms/RoomsPage.tsx, RoomsView.tsx, RoomFormDialog.tsx, room-form.ts
- /home/user/wt-SIM-119.7c/src/ui/plan-image/prepare.ts
- /home/user/wt-SIM-119.7c/src/ui/copy/layout-ai.ts, plan-image.ts, rooms.ts
- /home/user/wt-SIM-119.7c/src/lib/rooms/from-plan.ts, src/lib/validate/plan-suggest.ts, room-from-plan.ts
