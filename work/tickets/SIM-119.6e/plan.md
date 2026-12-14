Status: READY

# Plan — SIM-119.6e: Plan image option in the Generate with AI dialog

Fast lane (S, Gate none, no consult). UI plus pure dialog state only; no server, schema or API-route change.

## Scope summary
- Ticket Goal: "When the room has a floor-plan image, the Generate with AI dialog shows a preview, a 'Use the floor plan image' checkbox (on by default) with a privacy line, and prefills the prompt (LAY-08 phase 2, D200)."
- `docs/spec-v1.md` LAY-08 Phase 2, "AI input: request" (lines 923-929): "When the room has an image the dialog shows a small preview and 'Use the floor plan image' (checked by default). With it checked, the size and generate requests carry the image version, not the bytes; ... answers 409 `plan_image_changed` when the image is gone or has another version (the dialog reloads the room). A prompt is still required (1-2,000 chars); when the box is empty and an image is attached it is prefilled with 'Lay out this room following the floor plan image.', which the Admin may edit."
- Same section, "Providers" (lines 940-945): "the run answers 422 `ai_image_unsupported` ... and the dialog suggests another model or unchecking the image."
- Same section, "Privacy" (lines 946-948): "a line under the checkbox says 'The image is sent to <Claude / Gemini> with your prompt.'"
- Same section, first bullet (lines 892-897): upload "is reached from the layout editor's 'Floor plan' control and from the 'Generate with AI' dialog; both use the same endpoint".
- D200 (OQ-228 to OQ-239 at defaults). Rules: R1 (UI never imports server), R6/R7 untouched (no server change).
- Out of scope (ticket): server behaviour (SIM-119.6d), editor background (SIM-119.6b).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With an image the dialog shows the preview and the checked checkbox with the provider-specific privacy line; without one neither appears. | `LayoutAiDialog.test.tsx` › "image option": render prompt step with `image` set -> markup has the preview `<img>` (alt from copy), a checked checkbox labelled `copy.image.use`, and `copy.image.privacy("Claude")` / `("Gemini")` per provider; with `image: null` none of the three appear. |
| 2 | Checked -> size and generate requests carry the image version; unchecked -> they do not. | `ai-run.test.ts` › "sends imageVersion on size and generate when checked" and "omits it when unchecked" (fake `api`, assert call args). `layout-ai-api.test.ts` › "suggestSize/generate body has imageVersion only when given" (assert JSON body of the fetcher). |
| 3 | The prompt is prefilled when empty and an image is attached, and stays editable. | `ai-dialog.test.ts` (reducer) › "open prefills only an empty prompt when an image exists", "toggle on prefills an empty prompt", "never overwrites typed text", "prefilled prompt is editable (editPrompt works) and unchecking keeps it". |
| 4 | 409 `plan_image_changed` reloads the room; 422 `ai_image_unsupported` shows the suggestion copy. | `ai-dialog.test.ts` › `aiErrorFor` maps `plan_image_changed` -> key `plan_image_changed` (all phases) and `ai_image_unsupported` -> `image_unsupported`; `reloadable("plan_image_changed")` true. `LayoutAiDialog.test.tsx` › error renders `copy.errors.plan_image_changed` + "Reload room" button, and `copy.errors.image_unsupported` + settings button. Existing "every AiErrorKey has copy" loop in that test file covers the new keys. |
| 5 | All checks pass. | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` (see `.claude/loop.config.md` Checks). |

## Ming verification after merge
Real-provider run: with a room that has a floor plan, generate with the box checked on Claude and on Gemini (a layout follows the image), then pick a text-only model and confirm the "another model or uncheck" message. Visual look of the preview in the dialog.

## Files to create / modify
None of these match a High path (UI and `src/lib` only; no `src/server`, `src/app/api`, `db/`, auth).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/ai-dialog.ts` | State: add `image: {version:number;width:number;height:number} \| null` (set by `open`), `useImage: boolean` (default true on open), `imageVersion: number \| null` (snapshot taken in `submitPrompt`, what the run was sized with). Actions: `open` carries `image`; new `toggleImage`. Prefill const `AI_IMAGE_PROMPT` ("Lay out this room following the floor plan image."), applied on `open` and on `toggleImage` to true when `prompt.trim()===""`. `editPrompt`/`toggleImage` only in step `prompt`. New error keys `plan_image_changed`, `image_unsupported` in `AI_ERROR_KEYS`; `SIMPLE` maps `plan_image_changed` and `ai_image_unsupported`; `reloadable()` adds `plan_image_changed`. `failedStep`: `image_unsupported` returns to step `prompt` (clears runId/suggestion/room like `run_expired`) so the checkbox is editable again. `close` keeps `prompt` (as today), resets image fields. | Pure dialog state and error mapping (rule 6: logic first, unit tested). | No |
| `src/ui/roomlayout/layout-ai-api.ts` | `suggestSize(roomId, prompt, signal?, imageVersion?)` and `generate(roomId, {runId, tried, imageVersion?}, signal?)`: add `imageVersion` to the JSON body only when it is a number. Prefer an options object for `suggestSize` (`{ signal?, imageVersion? }`) if the call sites are only `ai-run.ts` and tests. | Requests carry the version (AC 2). | No |
| `src/ui/roomlayout/ai-run.ts` | `runSubmitPrompt`: pass `useImage && image ? image.version : undefined` and dispatch it into `submitPrompt` (reducer stores `imageVersion`). `runDraw`: send `s.imageVersion` (the size run's snapshot, not the live checkbox). | AC 2; generate must match the size run. | No |
| `src/ui/roomlayout/useLayoutAiRun.ts` | Accept `planImage: PlanImageMeta \| null` input (kept in `propsRef`); `actions.open()` dispatches `{type:"open", image}`; add `actions.toggleImage`. | Feeds the room's image into the dialog. | No |
| `src/ui/roomlayout/LayoutAiDialog.tsx` | New props `provider: AiProvider \| null`, `imagePreviewUrl: string \| null`, upload props (below). In steps `prompt`/`sizing`: when `s.image`, render preview (`<img>` of the blob URL, fixed max height, alt from copy), checkbox (disabled while `sizing`) and the privacy line under it; when no image and upload is available, a small "Add a floor plan image" file control. Preview must not show after the prompt step. Error block: `SETTINGS_ERRORS` gains `image_unsupported` (Settings button). | AC 1, 3, 4. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` (lines ~166, ~373-382) | Pass `planImage` (from `view`), `aiSetting.view?.provider` and the preview URL to `useLayoutAiRun` / `LayoutAiDialog`. Hotspot with 6b (see Assumptions). | Wiring. | No |
| `src/ui/copy/layout-ai.ts` | Add `image: { use: "Use the floor plan image", alt: "Floor plan image of this room", privacy: (p: "Claude"\|"Gemini") => \`The image is sent to ${p} with your prompt.\`, prefill: "Lay out this room following the floor plan image.", add: "Add a floor plan image", replace, uploading, uploadFailed }`, and `errors.plan_image_changed: "The floor plan image changed. Reload the room and try again."`, `errors.image_unsupported: "This AI model could not use the floor plan image. Choose another model in Settings, or uncheck \"Use the floor plan image\" and try again."`. English, no diacritics (file header). Provider labels via a small `providerName(AiProvider)` helper in this file (anthropic -> Claude, gemini -> Gemini); `null` provider -> line omitted (cannot happen when the button is enabled). | UI copy rule (D36). | No |
| `src/lib/api/error.ts` (line ~171) | Add `"plan_image_changed"` to `API_ERROR_CODES` ONLY IF SIM-119.6d has not already added it when this is built; do not duplicate. | The client code list used by tests/typing. | No |
| `src/ui/roomlayout/layout-ai-api.test.ts`, `ai-run.test.ts`, `LayoutAiDialog.test.tsx`, `src/lib/layout-editor/ai-dialog.test.ts` (check exact name with Glob; the reducer test file exists beside `ai-dialog.ts`) | New cases (below); update `state()` helper / `actions` stub in the dialog test with `toggleImage`. | Tests. | No |

Upload from the dialog: reuse, do not rebuild, the SIM-119.6b upload control/helper (file pick -> downscale -> `PUT /api/rooms/[id]/plan-image`). Only the thin trigger button and its error line live in the dialog. After a successful upload the editor/page reloads the room (6b's behaviour), which remounts the editor with the new `planImage`; the dialog reopens from closed state, prompt kept by `close` is irrelevant because the remount resets state. If 6b offers no such callback, call `onReload` after the PUT.

## Data model / migration
None.

## API contract
None changed by this ticket (client side only). Assumed contract from SIM-119.6d, consumed here:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/layout/ai/size` | `{ prompt, imageVersion?: number }` | unchanged | adds 409 `plan_image_changed`, 422 `ai_image_unsupported` | Admin (unchanged) |
| POST | `/api/rooms/[id]/layout/ai/generate` | `{ runId, tried, imageVersion?: number }` | unchanged | adds 409 `plan_image_changed`, 422 `ai_image_unsupported` | Admin (unchanged) |

`imageVersion` is `planImage.version` (`PlanImageMeta`, `src/lib/sprites/layout.ts:68`). Absent = no image.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ai-dialog.test.ts` › "open stores image and checks the box by default" | AC 1 state |
| `ai-dialog.test.ts` › "open prefills an empty prompt only when an image exists" | AC 3 |
| `ai-dialog.test.ts` › "toggleImage on prefills an empty prompt, never overwrites typed text; off keeps text" | AC 3 |
| `ai-dialog.test.ts` › "toggleImage and editPrompt are ignored outside the prompt step" | state safety |
| `ai-dialog.test.ts` › "submitPrompt snapshots imageVersion (checked) or null (unchecked / no image)" | AC 2 |
| `ai-dialog.test.ts` › "aiErrorFor maps plan_image_changed and ai_image_unsupported in size/confirm/generate phases" | AC 4 |
| `ai-dialog.test.ts` › "reloadable includes plan_image_changed, not image_unsupported" | AC 4 |
| `ai-dialog.test.ts` › "image_unsupported during generate returns to the prompt step with the checkbox state kept" | recovery path |
| `ai-dialog.test.ts` › "close resets image fields; prompt kept" | regression of existing behaviour |
| `ai-run.test.ts` › "suggestSize and generate get imageVersion when checked", "...omit it when unchecked", "generate uses the size run's snapshot even if the box was toggled later" | AC 2 |
| `layout-ai-api.test.ts` › "bodies carry imageVersion only when provided"; "409 plan_image_changed body is read as code" | AC 2, 4 |
| `LayoutAiDialog.test.tsx` › "image option shown with preview, checked box and provider line (Claude, Gemini)"; "hidden without an image"; "hidden after the prompt step"; "box disabled while sizing"; "prefilled prompt is rendered in the textarea"; "plan_image_changed shows Reload room button"; "image_unsupported shows copy and Settings button"; "no image + upload available shows the add control" | AC 1, 3, 4 |
| `copy/layout-ai.test.ts` (existing) › passes with new keys; privacy line contains each provider name | copy |

## Approach
1. Pure state first (`ai-dialog.ts` + its tests): fields, actions, prefill, error keys, `failedStep`.
2. API client body (`layout-ai-api.ts`) and `ai-run.ts` (send the snapshot version), with tests.
3. Copy (`layout-ai.ts`).
4. Hook (`useLayoutAiRun.ts`) and `LayoutAiDialog.tsx`: preview, checkbox (native `<input type="checkbox">` with a label, matching the checkbox style used in `src/ui/rooms/RoomFormDialog.tsx` or `ReportDialog.tsx`), privacy line, upload trigger; model text stays text-only (existing rule).
5. Wire `LayoutEditor.tsx`.
6. Rules: R1 (all code in `src/ui`/`src/lib`, imports via `@/`), R3 (no env), R4 (stay in this list). Run the checks listed in AC 5.

Decision on 409: use the existing "reloadable" pattern (message plus "Reload room" button, same as `layout_stale`) rather than an automatic reload, because a reload remounts the editor and would erase the message and the dialog. This satisfies "the dialog reloads the room" through one click.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Builds on SIM-119.6b (not merged; planned in this batch). Assumed from it: (a) the room's `planImage: PlanImageMeta | null` reaches `LayoutEditor` (as `view.planImage` or a prop; adapt to what 6b ships), (b) a way to get a blob URL of the image for display (6b's editor background hook over the image URL cache `src/ui/deviceTypes/image-url-cache.ts` and `GET /api/rooms/[id]/plan-image`); if none is exposed, the implementer adds a thin reuse of that cache here, (c) a reusable upload helper (downscale + PUT) and a reload after upload. Server endpoints already exist in the tree (`src/app/api/rooms/[id]/plan-image/route.ts`).
- Builds on SIM-119.6d (not merged): optional field `imageVersion` (integer, equals `PlanImageMeta.version`) on the size and generate request bodies; 409 `plan_image_changed` and 422 `ai_image_unsupported` come back as `{ error: { code } }`, which `readErrorBody` in `layout-ai-api.ts` already passes through as `code`. `ai_image_unsupported` already exists in `src/lib/ai/failure.ts` and `src/lib/api/error.ts:171` (SIM-119.6c) and has copy in `src/ui/copy/api.ts:184`; today the dialog maps it to `unknown` because `SIMPLE` in `ai-dialog.ts:188` lacks it. If 6d names the field differently, only `layout-ai-api.ts` changes.
- Hotspots: `LayoutEditor.tsx` (6b adds the background and Floor plan control), `src/lib/api/error.ts` (6d adds `plan_image_changed`), `src/ui/copy/layout-ai.ts` is only ours. Expect a rebase after 6b/6d merge.
- The provider name comes from the org AI setting already loaded for the button gate (`aiSetting.view.provider`, `src/lib/ai-settings.ts:15`); no new fetch.
- The checkbox is editable only in the prompt step (the size run is fixed once it starts). The image is a snapshot per run: Draw/Another option reuse the size run's `imageVersion`.
- Prefill happens on open and on re-checking the box, only when the prompt is blank; it is never re-applied over edited text.
- PATCH opacity does not bump the version (6 consult), so changing opacity does not trigger 409.

## Blocking questions
None. Non-blocking, with defaults taken: (1) 409 shows message plus Reload button instead of auto-reload (default above; alternative is auto-reload then a one-line notice, needs state surviving the remount). (2) Upload inside the dialog is a minimal trigger reusing 6b; if 6b's helper is not reusable without a refactor, ship the dialog without the upload trigger and add it as a follow-up (the AC list does not require it).

## Split proposal
None. Estimated 250-350 changed lines including tests.
