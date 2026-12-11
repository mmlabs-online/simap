Status: READY

# Plan — SIM-119.5b: Layout editor "Generate with AI" dialog UI, run hook and toolbar wiring

Gate: none (ticket field). No High path is touched (`.claude/loop.config.md` → High paths): every file below is under
`src/ui/**`. No schema, route or server change.

This is slice B of the SIM-119.5 plan (`/home/user/wt-SIM-119.5/work/tickets/SIM-119.5/plan.md`, READY, Ming approved
the defaults 2026-12-11, D191). Its `## Slice B contract (SIM-119.5b)` is the UX contract here. This plan adds only
the details: file split, hook sequencing, the per-step render rules and the tests. Implementation starts after SIM-119.5
(slice A), SIM-119.4b and SIM-119.4c are merged (A1-A3).

## Scope summary
Sources quoted:

- Ticket Scope: "The dialog component `LayoutAiDialog`. The run hook, with abort, a token guard and 'Stop waiting'. The
  AI-setting fetch. The toolbar button with its disabled reasons and the 'Open Settings → AI' link through the leave
  guard. Wiring into the editor and the page. A plain-text escaping render test." Out of scope: "The pure state logic,
  draft builder, API client and copy (SIM-119.5)."
- Ticket AC: "As in the SIM-119.5 plan `## Slice B contract`." and "A Playwright check at review with `page.route`
  stubs." Test plan: "Static render tests per step. Playwright: happy path, invalid prompt, size too small, another
  option, Stop waiting, AI off, occupied room, and a 390 px viewport."
- Spec LAY-08 (l.854-856): "In the room editor, 'Generate with AI' shows only when the org has a working AI setting and
  no seat in the room has an occupant (server: 409 `room_occupied`, D113). Only one generation runs per room at a time
  (UI lock + server check, D114)."
- Spec LAY-08 (l.860-863): "the dialog shows `w × h` tiles and a short reason. The Admin keeps or edits the size
  (within grid limits); confirming saves it to the room at once ... A size smaller than the room's saved layout bounds
  is refused (409 `layout_out_of_bounds`, with the minimum size) (D116)."
- Spec LAY-08 (l.874-): "The result loads as an unsaved draft (D110). 'Another option' generates a new plan with the
  previous summaries sent as 'already tried'; the dialog keeps the last few options in memory to switch back."
- D110: "The result is always an unsaved editor draft; the normal layout save (LAY-01/02) applies." D114: "Only one
  generation runs per room at a time (UI lock + server check)." D115: "an invalid prompt is refused (422
  `ai_prompt_invalid`, with the model's short reason) and produces no size or layout." D116: "The room size confirmed
  in AI step 1 is saved immediately to the room". D117: "A stored key that cannot be decrypted shows 'API key needs
  re-entry' and turns the feature off for that org".
- D191: "The editor's AI button is disabled while the draft has unsaved changes, and the result stays in the modal.
  Splits accepted: SIM-119.2b, 119.3b, 119.4b, 119.5b." "D116 with a separate `PUT /api/rooms/[id]/layout/ai/size`
  route. The generate deadline is 120 s".
- SIM-119.5 plan, Slice B contract (quoted in full in that file, l.257-288): files (`useLayoutAiRun.ts`,
  `LayoutAiDialog.tsx` + test, `useAiSetting.ts`, `EditorToolbar.tsx`, `LayoutEditor.tsx`, `LayoutEditorPage.tsx`);
  "One `EntityFormDialog` (`scrollable`, not `wide`) for every step, no change to the kit"; "Busy steps: Cancel reads
  'Stop waiting' and `onClose` maps to `stop`; Esc does the same. `confirming`: `dismissible={false}`. Result step:
  submit 'Another option', Cancel 'Done'"; "one always-mounted `role="status"` region; the waiting line changes at 20 s
  and 60 s; no progress bar"; result step contents; flow wiring (`planSizeSaved` → `aiResized` / nothing /
  `onReload()`; `planDraftApply` → `aiDraft{replace: replaceNext}` + `drawOk`; `select` → `aiDraft{replace:true}`;
  close → abort, then `onReload()` if `needsReloadOnClose`; "Reload room" for reloadable errors); Settings link through
  `guard.request(...)`; tests B-1..B-8 and the Playwright list.
- CLAUDE.md conventions: "UI copy: English, in `src/ui/copy/<feature>.ts` (D36)"; D2: Vitest, light unit tests, no DOM
  test library.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (AC1, B-2) The toolbar shows "Generate with AI" after Undo (`tonal`, `sm`). When disabled, the button has `disabled` and `aria-describedby="editor-ai-reason"`, and a `<p id="editor-ai-reason">` holds the one reason from `aiButtonState`. `setting_off` adds an "Open Settings → AI" button that goes through `guard.request(AI_SETTINGS_PATH)`. `reentry` shows the "API key needs to be entered again" text. `setting_error` adds a Retry button. The Save block reason keeps its own id. | `LayoutEditorViews.test.tsx` › "toolbar AI button: enabled", "one reason per disabled kind with aria-describedby", "setting_off shows the Settings link; reentry text", "setting_error shows Retry", "Save block and AI reason render together with distinct ids". Playwright P7, P8, P9. |
| 2 | (AC2, B-1) Prompt step: labelled textarea, counter `n / 2,000` (code points after NFC), "Limit reached" at the cap, submit "Check description" disabled when the trimmed prompt is empty or over the limit. An invalid prompt (422 `ai_prompt_invalid`) returns to the prompt step and shows the model's reason as plain text in the alert block. | `LayoutAiDialog.test.tsx` › "prompt step", "prompt at the limit", "prompt_invalid shows the reason in the alert block"; `ai-run.test.ts` › "submitPrompt failure → failed with aiErrorFor('size')". Playwright P2. |
| 3 | (AC3, size) Size step shows the suggested `w × h` tiles, the reason, the size reason, "Now: W × H", Width/Height inputs, the adjusted note when `adjusted`, and the "saves right away" note. Field errors disable "Confirm size". `out_of_bounds` shows the minimum and a "Use W × H" button that fills the inputs. A saved size rebases the editor in place (`aiResized`), or reloads when the local rebase fails. | `LayoutAiDialog.test.tsx` › "size step", "size field error disables submit", "out_of_bounds shows Use W × H"; `ai-run.test.ts` › "confirm: rebase dispatches aiResized before confirmOk", "confirm: same → no editor action", "confirm: reload → onReload, nothing after", "confirm sends baseVersion read at call time and no signal". Playwright P1, P3. |
| 4 | (AC3, draft) Draw shows the waiting state, then loads the draft into the editor as an unsaved change (`aiDraft`), and shows the result step. If the editor became read-only or is saving when the result arrives, nothing is applied and `layout_stale` is shown. | `ai-run.test.ts` › "draw ok: aiDraft{replace:false} then drawOk", "draw reads baseline/baseVersion after the await", "editor frozen at result → failed(layout_stale), no aiDraft", "planDraftApply failure → failed, no aiDraft". Playwright P1 (editor shows "Unsaved", Undo returns the pre-AI layout, Save sends the normal layout PUT). |
| 5 | (AC4, B-4) Result step: plain-text summary, "Option n of N" switcher (`<ul>` of real buttons, `aria-pressed` on the active one), counts (tray, deleted on save, new desks), dropped items (≤ 5 refs, "and N more"), too few desks, walls missing, degraded line, the apply/undo hint, submit "Another option", Cancel "Done". Another option sends `tried` and replaces the shown draft (`replace:true`). Selecting an earlier option applies its stored draft with no call. | `LayoutAiDialog.test.tsx` › "result step", "result step with notes", "switcher marks the active option"; `ai-run.test.ts` › "second draw uses replace:true and triedForRequest", "select → aiDraft{replace:true} + select, no API call", "select while busy or on the active index does nothing", "draw failure leaves options and the editor alone". Playwright P4. |
| 6 | (AC5, B-3) While a call runs, a second start sends no request (sync `inFlight` guard). "Stop waiting" or Esc during `sizing`/`drawing` aborts the fetch and returns to the previous step. A late response with an old token changes nothing and does not release the newer call's lock. `confirming` cannot be stopped or closed (Cancel disabled, Esc ignored). | `ai-run.test.ts` › "double start → one API call", "stop aborts the signal and bumps the token", "stale response after stop → no dispatch", "stale call's finally keeps the newer lock", "stop/close during confirming do nothing"; `LayoutAiDialog.test.tsx` › "busy footer: Stop waiting; confirming: Cancel disabled". Playwright P5, P6. |
| 7 | Waiting: one `role="status"` region is mounted in every step. Its text changes only at 0 s, 20 s and 60 s (`waitPhase` 0/1/2 from `setTimeout`, never a ticking time). "This can take up to 2 minutes." shows while drawing. The "may still finish in the background" hint shows from phase 1. In the result step the same region says "Showing option n of N". | `LayoutAiDialog.test.tsx` › "status region is mounted once in every step", "drawing lines per waitPhase; background hint from phase 1", "result announces the active option". |
| 8 | Errors: each `AiErrorKey` shows its copy in the dialog's alert block with its next action. Reloadable keys (`layout_stale`, `size_unknown`, `seats_changed`, `room_occupied`) show "Reload room" (`onReload`) and disable the submit. `key_invalid`, `not_configured`, `invalid_model` show "Open Settings → AI", which closes the dialog without a reload and then calls `guard.request`. | `LayoutAiDialog.test.tsx` › "reloadable error: Reload room, submit disabled", "settings error shows the Settings link", "every AiErrorKey renders its copy"; `ai-run.test.ts` › "close({reload:false}) skips onReload". Playwright P8 (occupied). |
| 9 | Close: Esc, Close or Done outside a call aborts any wait, bumps the token, resets the dialog (prompt kept), and calls `onReload()` after the close when `needsReloadOnClose`. Unmount aborts the in-flight fetch and clears the timers. While the dialog is open, editor shortcuts (Ctrl+Z, Delete, Ctrl+S) do not reach the draft. | `ai-run.test.ts` › "close aborts, bumps the token, dispatches close, then onReload when needed". Code review of `LayoutEditor.tsx` (`dialogOpen: guard.pending !== null \|\| ai.s.open`) and of the hook's unmount effect. Playwright P1 (Ctrl+Z inside the prompt textarea does not undo the editor). |
| 10 | (B-7) Model text (`error.reason`, `suggestion.reason`, `sizeReason`, `summary`, dropped refs) renders as escaped text, never in an attribute. No `dangerouslySetInnerHTML` in the new files. | `LayoutAiDialog.test.tsx` › "B-7 escapes model text": markup contains `&lt;img src=x onerror=alert(1)&gt;`, no `<img`, no `onerror` inside any `aria-label=`/`title=` value. Reviewer runs `rg -n dangerouslySetInnerHTML src/ui/roomlayout/LayoutAi* src/ui/roomlayout/useLayoutAiRun.ts src/ui/roomlayout/ai-run.ts src/ui/roomlayout/useAiSetting.ts` → no output. |
| 11 | The AI setting is fetched once per editor page mount. A stale response is dropped. The result maps to `{status:"loading"}` / `{status:"error"}` / `{status:"ready", view}`. | `useAiSetting.test.ts` › "aiSettingFrom maps ok/error". Playwright P7 (AI off). |
| 12 | Vietnamese diacritics in prompts, summaries and seat codes are kept as typed and shown. | `LayoutAiDialog.test.tsx` › "Vietnamese text kept" (summary `Phòng họp 12 chỗ`, dropped ref `Phòng-A-01`); `ai-run.test.ts` › "prompt passed to suggestSize unchanged" (`phòng họp 12 chỗ`). |
| 13 | Browser check (ticket AC2): the Playwright list P1-P10 below passes against `pnpm dev` with every `/api/**` call fulfilled by `page.route` stubs. | Reviewer runs the script in the reviewer scratchpad (as in SIM-093.2's review) and records results in `review.md`. No script or product code is added to the repo for it. |
| 14 | Checks green, layers respected. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

**Playwright list (reviewer, Chromium, 1280×800 unless noted).** Stubs: `/api/me` (Admin), rooms, `GET
/api/rooms/<id>/layout` (unsaved seat states, then one with an `occupied` seat), map items, seat sets, `GET
/api/org/ai-settings`, `POST`/`PUT /api/rooms/<id>/layout/ai/size`, `POST .../ai/generate` (two different layouts, one
with a `dropped_item` warning), and `PUT` layout save.
- P1 Happy path: open, type a prompt with diacritics, Check description, keep the size, Confirm (PUT body `{w,h,baseVersion}`), Draw, result shows the summary, Done. The canvas shows the draft, "Unsaved" shows, one Undo restores the old layout, then redo by drawing again and Save sends the normal layout PUT. Ctrl+Z typed in the textarea does not change the editor.
- P2 Invalid prompt: 422 `ai_prompt_invalid` with a reason; the reason shows, focus is on the textarea, no size step.
- P3 Size too small: PUT 409 `layout_out_of_bounds` with `min`; "Use W × H" fills the inputs; Confirm then passes.
- P4 Another option and switch back: second generate request body carries `tried: [<first summary>]`; switcher shows "Option 1 of 2" / "Option 2 of 2"; pressing option 1 sends no request and the canvas changes back.
- P5 Double-click on Draw: exactly one generate request.
- P6 Stop waiting: generate stub delays 30 s; after 20 s the waiting line and background hint change; "Stop waiting" returns to the ready step, no error. A Draw right after gets the stubbed 409 `ai_run_in_progress` copy.
- P7 AI off: `configured:false` → button disabled with the reason and "Open Settings → AI"; with `needs_reentry:true` the re-entry text; the link navigates to `/configurations/ai`.
- P8 Occupied room: a seat view with an occupant → button disabled "occupied". Also the server path: a stubbed 409 `room_occupied` on the size POST shows the copy and "Reload room".
- P9 Dirty draft: move an item → button disabled with the "Save or undo your changes first" reason.
- P10 390×844: the editor page shows the existing "desktop only" gate (`editorGate` → `desktop`, `MEDIA.lg` = 1024 px) and no AI button exists. The dialog itself is checked at 1024×768 (narrowest width the editor mounts at) for no horizontal scroll and a pinned footer.

## Ming verification after merge
- With a real key of each provider on production: open a room with no occupant, generate, confirm a size, draw, ask
  for another option, switch back, Done, Save. This is the same entry the SIM-119.5 plan lists. The orchestrator keeps
  one entry in `work/ming-todo.md` for SIM-119.4/4b/4c/5/5b.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/ai-run.ts` | create (~120 lines) | Plain async sequencer (no React): `runSubmitPrompt`, `runConfirm`, `runDraw`, `runSelect`, `runStop`, `runClose` over a mutable `AiRunLock { inFlight; token; abort }`. Holds the token, abort and lock logic, so it can be unit tested (frontend consult Q1). | No |
| `src/ui/roomlayout/ai-run.test.ts` | create | Sequencer tests with a fake `LayoutAiApi` (deferred promises) and recorded dispatches. | No |
| `src/ui/roomlayout/useLayoutAiRun.ts` | create (~90 lines) | Hook: `useReducer` over slice A's dialog reducer, refs (`lockRef`, `dialogRef`, `editorRef`), `waitPhase` timers, unmount abort. Wires `ai-run.ts`. Returns `{ s, waitPhase, running, actions }`. | No |
| `src/ui/roomlayout/LayoutAiDialog.tsx` | create (~230 lines) | One `EntityFormDialog` for every step. Per-step body, footer labels, Esc mapping, alert block with next actions, status region, focus effect keyed on step. Pure props. | No |
| `src/ui/roomlayout/LayoutAiResult.tsx` | create (~110 lines) | Result step body: summary, option switcher, counts, notes, hint. Kept apart so the dialog stays under ~250 lines (frontend consult). | No |
| `src/ui/roomlayout/LayoutAiDialog.test.tsx` | create | Static render tests per step, errors, status region, B-7 escaping (`renderToStaticMarkup`, pattern `EditorWarnings.test.tsx`). | No |
| `src/ui/roomlayout/useAiSetting.ts` | create (~40 lines) | One `GET /api/org/ai-settings` through `createAiSettingsApi(apiFetch).get` (`src/ui/ai-settings/ai-settings-api.ts:41`), with a request counter and a mounted ref like `src/ui/groups/useList.ts:9-36`. Exports the pure `aiSettingFrom(result)`. | No |
| `src/ui/roomlayout/useAiSetting.test.ts` | create | `aiSettingFrom` mapping. | No |
| `src/ui/roomlayout/EditorToolbar.tsx` | modify (~40 lines) | New prop `ai: { state: AiButtonState; onOpen; onSettings; onRetry }`. Button after Undo (l.26-34). Reason line `<p id="editor-ai-reason">` after the save reason (l.50-54), with the Settings link or Retry. | No |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` | modify | Toolbar helper (l.98-111) gains a default `ai` prop. New toolbar AI cases (AC1). | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | modify (~35 lines) | New props `aiApi`, `aiSetting`. `roomHasOccupant` over `view.seatViews`. `aiButtonState`. The hook. `dialogOpen` at l.238. `ai` prop on the toolbar (l.252-261). `<LayoutAiDialog>` next to `<LeaveDialog>` (l.346), inside the `onKeyDown` div. | No |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | modify (~10 lines) | `AdminEditor` (l.52-63) builds `createLayoutAiApi(apiFetch)` and `createAiSettingsApi(apiFetch)` with `useMemo`, calls `useAiSetting`, and passes both to `LayoutEditor` (l.81-92). | No |
| `src/ui/copy/layout-ai.ts` | modify (only if slice A lacks a key, ~15 lines) | Keys this slice needs that the slice A list may not hold: result apply hint, background hint, option announcement, Done hint. Each added key is recorded in impl-log. `satisfies` on `errors` stays. | No |

Read-only references: `src/ui/EntityFormDialog.tsx:15-147` (props; `dismissible` blocks Esc, scrim and Cancel together,
l.85-93, l.131; `if (!open) return null` l.78; `error` slot is text only, l.119-123), `:197-212` (`DialogTextarea`),
`:154-171` (`DialogField`); `src/ui/roomlayout/useLeaveGuard.ts:26-32` (`request` navigates at once when clean);
`src/lib/nav.ts:58` (`AI_SETTINGS_PATH`); `src/lib/sprites/map-view.ts:20-40` (`seatViews`);
`src/ui/roomlayout/editor-page.ts:26-37` (the `desktop` gate); `src/lib/breakpoints.ts:4`.

Slice A (SIM-119.5) files used, named as the 119.5 plan names them. They are not on `main` yet. The implementer
checks the exact export names after slice A merges: `src/lib/layout-editor/ai-dialog.ts` (reducer and initial state,
`AiDialogState`, `AiStep`, `AiUiError`, `AiErrorKey`, `AiOption`, events, `busy`, `needsReloadOnClose`, `replaceNext`,
`triedForRequest`, `planSizeSaved`, `planDraftApply`, `aiErrorFor`, `sizeFieldError`, `promptLength`, `reloadable`),
`src/lib/layout-editor/ai-gate.ts` (`aiButtonState`, `roomHasOccupant`, `AiButtonState`),
`src/lib/layout-editor/editor-state.ts` (actions `aiResized`, `aiDraft`), `src/ui/roomlayout/layout-ai-api.ts`
(`createLayoutAiApi`, `LayoutAiApi`), `src/ui/copy/layout-ai.ts`.

## Data model / migration
None.

## API contract
None (no endpoint change). The UI calls these routes through slice A's client:
| Method | Path | From | Used for |
|---|---|---|---|
| GET | `/api/org/ai-settings` | SIM-119.1 (merged) | button gate (`useAiSetting`) |
| POST | `/api/rooms/[id]/layout/ai/size` | SIM-119.4 (merged) | `runSubmitPrompt` |
| PUT | `/api/rooms/[id]/layout/ai/size` | SIM-119.4c (this batch) | `runConfirm` |
| POST | `/api/rooms/[id]/layout/ai/generate` | SIM-119.4b (this batch) | `runDraw` |

## Tests to write
Fixtures: a small base draft from `draftFromLayout` (8×6 room, two seats `Phòng-A-01`, `Phòng-A-02`, one fixture),
reusing slice A's `ai-draft.test.ts` fixture builder if it is exported, else built locally. A matching
`AiGenerateResponse` (same `grid`, `baseVersion`, both seats in `seats`). A fake `LayoutAiApi` whose methods return
deferred promises and record their arguments and signals. Recorded `dispatch` / `dispatchEditor` lists. Prompt
`phòng họp 12 chỗ`.

| Test (file › name) | Covers |
|---|---|
| `ai-run.test.ts` › submitPrompt: dispatches `submitPrompt{token:1}`, calls `suggestSize(roomId, prompt, signal)` with the prompt unchanged, then `sizeOk{token:1,res}` | AC2, AC12 |
| `ai-run.test.ts` › submitPrompt failure → `failed{token, error: aiErrorFor("size", f)}`; `prompt_invalid` keeps `reason` | AC2 |
| `ai-run.test.ts` › double start while `inFlight` → one API call, no second start event | AC6 |
| `ai-run.test.ts` › stop: aborts the signal, bumps `lock.token`, dispatches `stop`; the late result (ok or `aborted`) dispatches nothing | AC6 |
| `ai-run.test.ts` › stale call's `finally` keeps the newer call's `inFlight` (start A, stop, start B, A resolves → `inFlight` still true until B ends) | AC6 |
| `ai-run.test.ts` › stop and close while `confirming` → no abort, no token bump, no dispatch | AC6 |
| `ai-run.test.ts` › confirm sends `{w, h, baseVersion}` parsed from the inputs with `baseVersion` from `getEditor()` at call time, and no signal | AC3 |
| `ai-run.test.ts` › confirm rebase → `dispatchEditor(aiResized{draft, version})` before `confirmOk`; same → no editor action; reload → `onReload()` once and no `confirmOk` | AC3 |
| `ai-run.test.ts` › confirm failure `layout_out_of_bounds` with `min` → `failed` with `error.min` | AC3 |
| `ai-run.test.ts` › draw ok: `generate(roomId, {runId, tried: triedForRequest(s)}, signal)`, then `aiDraft{replace:false}` then `drawOk`; second draw → `replace:true` | AC4, AC5 |
| `ai-run.test.ts` › draw reads `baseline`/`baseVersion` after the await (fake editor changes `baseVersion` during the call → `failed(layout_stale)`, no `aiDraft`) | AC4 |
| `ai-run.test.ts` › editor `readOnly` or `save.status === "saving"` at result → `failed(layout_stale)`, no `aiDraft` | AC4 |
| `ai-run.test.ts` › `planDraftApply` failure (seat list mismatch) → `failed(seats_changed)`, no `aiDraft`; generate failure → `failed`, no editor action | AC4, AC5 |
| `ai-run.test.ts` › select(i): `aiDraft{replace:true, draft: options[i].draft}` + `select{index:i}`, no API call; ignored while busy, out of range, or when `i === active` | AC5 |
| `ai-run.test.ts` › close: aborts, bumps the token, dispatches `close`, then `onReload()` when `needsReloadOnClose`; `close({reload:false})` never calls `onReload` | AC9, AC8 |
| `LayoutAiDialog.test.tsx` › closed state renders `""` | B-1 |
| `LayoutAiDialog.test.tsx` › prompt step: title, textarea label, counter `0 / 2,000`, submit "Check description" disabled when empty, Cancel "Close" | AC2 |
| `LayoutAiDialog.test.tsx` › prompt at the limit: "Limit reached", submit disabled over the limit | AC2 |
| `LayoutAiDialog.test.tsx` › prompt_invalid: alert block holds the lead line and the quoted reason | AC2 |
| `LayoutAiDialog.test.tsx` › sizing: submit shows "Checking...", Cancel reads "Stop waiting" and is enabled | AC6 |
| `LayoutAiDialog.test.tsx` › size step: `w × h` tiles, reason, size reason, "Now: W × H", inputs with values, adjusted note only when `adjusted`, "saves to the room right away" note, "Change description" button | AC3 |
| `LayoutAiDialog.test.tsx` › size field error ("1.5", below min, above 64): error text shown, submit disabled with `aria-describedby` | AC3 |
| `LayoutAiDialog.test.tsx` › out_of_bounds: minimum text and "Use W × H" button | AC3 |
| `LayoutAiDialog.test.tsx` › confirming: "Saving size...", Cancel disabled (`disabled=""`) | AC6 |
| `LayoutAiDialog.test.tsx` › ready: "Room size saved: W × H", submit "Draw layout" | AC4 |
| `LayoutAiDialog.test.tsx` › drawing: waiting line for `waitPhase` 0, 1, 2 (three different texts); "This can take up to 2 minutes."; background hint absent at 0, present at 1 and 2 | AC7 |
| `LayoutAiDialog.test.tsx` › status region: exactly one `role="status"` in each of the seven steps | AC7 |
| `LayoutAiDialog.test.tsx` › result step: summary, submit "Another option", Cancel "Done", apply/undo hint, switcher `<ul>` with "Option 1 of 3".."Option 3 of 3", `aria-pressed="true"` only on the active one, status text "Showing option n of N" | AC5, AC7 |
| `LayoutAiDialog.test.tsx` › result with notes: tray count ("2 seats"), deleted on save, new desks, 7 dropped refs → 5 shown + "and 2 more", too few desks, walls missing, degraded `deadline` and `repair_failed` lines | AC5 |
| `LayoutAiDialog.test.tsx` › reloadable error (each of the four keys): "Reload room" button, submit disabled | AC8 |
| `LayoutAiDialog.test.tsx` › settings error (`key_invalid`, `not_configured`, `invalid_model`): "Open Settings → AI" button | AC8 |
| `LayoutAiDialog.test.tsx` › every `AiErrorKey` renders its `layoutAiCopy.errors` text in the alert block | AC8 |
| `LayoutAiDialog.test.tsx` › B-7: `<img src=x onerror=alert(1)>` as `error.reason`, `suggestion.reason`, `sizeReason`, `summary` and a dropped ref → escaped text present, no `<img`, no `onerror` in any `aria-label`/`title` value | AC10 |
| `LayoutAiDialog.test.tsx` › Vietnamese text kept (`Phòng họp 12 chỗ`, `Phòng-A-01`) | AC12 |
| `LayoutEditorViews.test.tsx` › toolbar AI button: enabled, label, after Undo, no `aria-describedby` | AC1 |
| `LayoutEditorViews.test.tsx` › one reason per disabled kind (`read_only`, `checking`, `setting_error`, `setting_off`, `occupied`, `running`, `saving`, `unsaved`): `disabled`, `aria-describedby="editor-ai-reason"`, the copy text | AC1 |
| `LayoutEditorViews.test.tsx` › setting_off shows "Open Settings → AI"; `reentry` shows the re-entry text; setting_error shows Retry | AC1 |
| `LayoutEditorViews.test.tsx` › Save block and AI reason render together with ids `editor-save-reason` and `editor-ai-reason` | AC1 |
| `useAiSetting.test.ts` › `aiSettingFrom({ok:true, value})` → `{status:"ready", view}`; `{ok:false}` → `{status:"error"}` | AC11 |

## Approach
1. **Sequencer** (`src/ui/roomlayout/ai-run.ts`, no React, imports `@/lib/*` and the `LayoutAiApi` type):
   - `type AiRunLock = { inFlight: boolean; token: number; abort: AbortController | null }`.
   - `type AiRunDeps = { roomId; api: LayoutAiApi; lock: AiRunLock; getDialog(): AiDialogState; getEditor():
     EditorState; dispatch(e: AiDialogEvent): void; dispatchEditor(a: EditorAction): void; onReload(): void }`.
   - Private `begin(d)`: return null if `d.lock.inFlight`. Else set `inFlight = true`, `token = ++lock.token`,
     `abort = new AbortController()` before any `await` (double-click guard). Private `settle(d, token)`: in `finally`,
     clear `inFlight` and `abort` only if `token === lock.token`.
   - `runSubmitPrompt(d)`: refuse if `busy(getDialog())`. `begin`, dispatch `submitPrompt{token}`, `await
     api.suggestSize(roomId, s.prompt, signal)`. Return if `token !== lock.token`. Else dispatch `sizeOk` or `failed{error:
     aiErrorFor("size", f)}`.
   - `runConfirm(d)`: `w`, `h` = `Number(s.size.w/h)`, guarded by `sizeFieldError` (no call when invalid). `baseVersion =
     getEditor().baseVersion`. Call `saveSize(roomId, {w, h, baseVersion})` with **no signal** (119.5 plan: the write is
     never aborted). After the token check: on failure `failed(aiErrorFor("confirm", f))`. On success `plan =
     planSizeSaved({res, baseline: getEditor().baseline, specs: getEditor().specs})`. `rebase` →
     `dispatchEditor({type:"aiResized", draft, version})` then `dispatch(confirmOk)` in the same tick. `same` →
     `confirmOk` only. `reload` → `onReload()` and return (the editor remounts).
   - `runDraw(d)`: `begin`, dispatch `draw{token}`, `generate(roomId, {runId: s.runId, tried: triedForRequest(s)},
     signal)`. After the token check: failure → `failed(aiErrorFor("generate", f))`. Else `e = getEditor()`. If
     `e.readOnly || e.save.status === "saving"` → `failed({key:"layout_stale"})`. Else `planDraftApply({res, baseline:
     e.baseline, baseVersion: e.baseVersion, seatSets: e.seatSets, specs: e.specs})`. ok →
     `dispatchEditor({type:"aiDraft", draft: option.draft, replace: replaceNext(getDialog())})` then
     `dispatch(drawOk{token, option})`. Else `failed`.
   - `runSelect(d, i)`: ignore if busy, out of range or `i === s.active`. Else `aiDraft{replace:true}` with
     `s.options[i].draft`, then `select{index:i}`.
   - `runStop(d)` / `runClose(d, {reload = true})`: no-op when `s.step === "confirming"`. Else `lock.abort?.abort()`,
     `lock.token++`, `lock.inFlight = false`. Stop dispatches `stop`. Close reads `needsReloadOnClose(s)` first,
     dispatches `close`, then `onReload()` if needed and `reload`.
   - Aborted calls come back as `{code:"aborted"}` and are always dropped by the token check, so no copy is needed.
2. **Hook** (`useLayoutAiRun.ts`, `"use client"`): input `{ roomId, api, editor: { state, dispatch }, onReload }`.
   `useReducer` over slice A's reducer. `lockRef`, `dialogRef.current = s` and `editorRef.current = editor.state` are
   assigned on each render. Deps are built from refs, so callbacks never read a stale closure after `await`.
   - `waitPhase`: a `useEffect` keyed on `[s.step, s.token]`. When `busy(s)` it sets two `setTimeout`s (20 s → 1, 60 s →
     2) and resets to 0 otherwise. It clears them in cleanup. No `setInterval` (ux consult).
   - Unmount: `useEffect(() => () => lockRef.current.abort?.abort(), [])`.
   - Returns `{ s, waitPhase, running: busy(s) || lockRef.current.inFlight, actions: { open, close, stop, editPrompt,
     editSize, useMin, changePrompt, submitPrompt, confirm, draw, select } }`. The sync actions dispatch directly.
3. **Dialog** (`LayoutAiDialog.tsx`, pure props `{ s, waitPhase, actions, onReload, onSettings }`):
   - One `EntityFormDialog` with `open={s.open}`, `scrollable`. Per step: `submitLabel`, `submittingLabel`,
     `submitting={busy(s)}`, `submitDisabled` (prompt empty or over the limit, size field error, reloadable error),
     `cancelLabel` ("Close" / "Stop waiting" / "Done"), `dismissible={s.step !== "confirming"}`, `onClose = busy(s) ?
     actions.stop : actions.close` (Esc and scrim follow `onClose`, ux consult Q1 default), and `onSubmit` (prevent
     default, then `submitPrompt` / `confirm` / `draw`; `result` → `draw`).
   - The kit's `error` prop is not used, because it holds text only and the errors need action buttons. The body ends
     with its own `<div role="alert">` (same classes as the kit's slot, `EntityFormDialog.tsx:120`) holding the error
     copy, the quoted `reason`, and the next action: "Use W × H" (`useMin`), "Reload room" (`onReload`) or "Open Settings
     → AI" (`onSettings`).
   - One `<p role="status" aria-live="polite">`, always mounted. Its text is the waiting line by `waitPhase` while
     busy, "Showing option n of N" in the result step, otherwise empty.
   - Focus: a `useEffect` keyed on `[s.step, s.error]` focuses the textarea in `prompt`, the width input in `size` (or
     after `out_of_bounds`), the "Draw layout" submit in `ready`, and the result heading (`tabIndex={-1}`) in `result`.
     An error without a field focuses the alert block (`tabIndex={-1}`).
   - Model text goes only into text nodes, never `aria-label`, `title` or HTML injection (AC10).
   - Result body in `LayoutAiResult.tsx`: heading "Draft summary", summary, switcher (`<ul>`, `Button` per option with
     `aria-pressed`, name "Option i of N"), counts and notes from `AiOption.notes`, degraded line, apply/undo hint and
     Done hint.
4. **Setting fetch** (`useAiSetting.ts`): `useAiSetting(api: AiSettingsApi)` → `AiSettingState & { reload }`, using
   the counter and mounted refs from `useList.ts:11-30`. The pure `aiSettingFrom(result)` is exported for the test.
5. **Toolbar** (`EditorToolbar.tsx`): `ai` prop. `Button variant="tonal" size="sm"` "Generate with AI" after Undo,
   `disabled={state.kind === "disabled"}`, `aria-describedby` when disabled. The reason line is a second `<p>` under
   the save reason. It holds `layoutAiCopy.button.reasons[reason]` (re-entry variant when `reentry`), plus a `variant="text"
   size="sm"` button "Open Settings → AI" (`onSettings`) for `setting_off`, or Retry (`onRetry`) for `setting_error`.
6. **Editor** (`LayoutEditor.tsx`): `occupied = useMemo(() => roomHasOccupant(Object.values(view.seatViews)),
   [view])`. `aiState = aiButtonState({ readOnly: state.readOnly, setting: aiSetting, occupied, running: ai.running,
   saving, dirty: flags.dirty })`. `ai = useLayoutAiRun({ roomId, api: aiApi, editor: { state, dispatch }, onReload
   })`. Change `dialogOpen` to `guard.pending !== null || ai.s.open` (l.238). Toolbar `ai={{ state: aiState, onOpen:
   ai.actions.open, onSettings: () => guard.request(AI_SETTINGS_PATH), onRetry: aiSetting.reload }}`. Render
   `<LayoutAiDialog ... onReload={onReload} onSettings={() => { ai.actions.close({ reload: false });
   guard.request(AI_SETTINGS_PATH); }} />` inside the `onKeyDown` div, before `LeaveDialog`.
7. **Page** (`LayoutEditorPage.tsx`, `AdminEditor`): `aiApi = useMemo(() => createLayoutAiApi(apiFetch))`,
   `aiSettingsApi = useMemo(() => createAiSettingsApi(apiFetch))`, `aiSetting = useAiSetting(aiSettingsApi)`. Pass
   `aiApi` and `aiSetting` to `LayoutEditor`.
8. Copy: use `layoutAiCopy` keys from slice A. Add a key only if one is missing (AC table "copy" row), record it in
   impl-log, and keep `layout-ai.test.ts` green.
9. Run all checks and record line counts in impl-log.

Rules: **R1** every new file is under `src/ui/**` and imports `@/lib/*` or sibling `src/ui` modules only. Nothing
imports `src/server/**` (`pnpm check:layers`). **R3** no env or secrets. The prompt goes only into the POST body
through slice A's client. No `console.*` in the new files. **R4** files limited to the list above. **R5** tests above.
**R2, R6, R7** not touched: no schema or route change, and the routes enforce org scope and auth codes. No retry is
added in the hook (`apiFetch` already re-sends once on 401/403; a POST that creates a run row must not be repeated).

## Specialist input used
- consult-frontend-developer:
  - Adopted: hook/dialog/setting/toolbar split and the `ai` toolbar prop. `useReducer` as the only step store. Refs for
    token, abort, `inFlight` and editor state. `inFlight` set before the first await, and `finally` that releases only
    on a matching token. No signal on the size PUT. `aiResized` and `confirmOk` in the same tick. `replaceNext` read
    before `drawOk`. Abort on stop, close and unmount. `aiApi` built in `AdminEditor` and passed as a prop. No hook
    retry. `dialogOpen` extended. Frozen-editor guard at result time → `layout_stale` (Q2). Pure sequencer `ai-run.ts`
    for testability (Q1). `useAiSetting` with no refetch on return (Q3, the page remounts). Props from `AdminEditor`
    (Q4). New `LayoutAiDialog.test.tsx` plus the toolbar test extended (Q5, with the change that
    `LayoutEditorViews.test.tsx` must change because the toolbar gains a required prop). `LayoutAiResult.tsx` split.
  - Changed: the sequencer is a set of named functions over a lock object rather than one `runAiStep(kind, deps)`,
    because each step reads different state. The Settings link from the dialog closes with `reload: false` (a
    navigation follows, so a reload would be wasted and could race the push).
- consult-ux-architect:
  - Adopted: Esc mapping per step, using the kit unchanged (Q1 default: scrim behaves like Esc). Always-mounted status
    region with text changes at 0/20/60 s from `setTimeout`. Spinner only via `submitting`. Background hint from 20 s
    (Q2). Focus map. Per-step errors and next actions. "Another option" labels and failure behaviour. Switcher as
    `<ul>` with `aria-pressed`. Silent cap drop. Apply/undo hint with no preview toggle. Done semantics. `saveBlock`
    pattern for the disabled button. Model text never in attributes.
  - Changed: reloadable errors **disable** the submit instead of hiding it (Q4). `EntityFormDialog` has no prop to
    hide the submit, and the 119.5 contract says "no change to the kit". The 390 px case is a "no button" check (Q3),
    because the editor page refuses viewports under 1024 px (`editor-page.ts:30`). The dialog layout is checked at
    1024 px instead.
  - Rejected: none.

## Assumptions
- **A1 SIM-119.5 slice A** (`/home/user/wt-SIM-119.5/work/tickets/SIM-119.5/plan.md`, READY): this plan builds on its
  helpers, editor actions, client and copy as named under "Slice A files used" and on its `## Slice B contract`. If an
  export name or event shape differs when slice A merges, the implementer follows slice A and notes it in impl-log.
  This is not a scope change.
- **A2 SIM-119.4b** (this batch; contract in the merged SIM-119.4 plan, `## Slice B contract (SIM-119.4b)`, l.397-429):
  `POST /api/rooms/[id]/layout/ai/generate {runId, tried?}` → `AiGenerateResponse { runId, baseVersion, grid,
  repairRounds, degraded, layout }`, with codes as the size POST plus 422 `ai_prompt_invalid` without `reason` for an
  expired run (→ `run_expired`), and a 120 s deadline (D191). Slice A's client and `aiErrorFor` absorb any change.
- **A3 SIM-119.4c** (this batch; contract in the merged SIM-119.4 plan, `## API contract`, l.219, and D191): `PUT
  /api/rooms/[id]/layout/ai/size {w, h, baseVersion}` → `AiSizeSaveResponse { w, h, layoutVersion, changed }`, with 409
  `layout_stale` and `layout_out_of_bounds` (+`min`). Implementation of this ticket starts only after 4b and 4c merge
  (P1 and P3 need both).
- **A4** SIM-119.1 is merged: `createAiSettingsApi(apiFetch).get` (`src/ui/ai-settings/ai-settings-api.ts:41`) and
  `AI_SETTINGS_PATH` (`src/lib/nav.ts:58`) exist on `main`.
- **A5** The editor mounts only for Admins at ≥ 1024 px (`LayoutEditorPage.tsx:51`, `editor-page.ts:30`), so there is
  no mobile dialog layout to build. The 390 px check asserts the existing gate.
- **A6** "No occupant" in the UI is computed over `view.seatViews` of the loaded layout (placed seats only). The
  server's 409 `room_occupied` stays authoritative (119.5 A6). An occupant arriving after load shows up as that 409 with
  "Reload room".
- **A7** The alert block is rendered in the dialog body instead of the kit's `error` prop, because the next-action
  buttons cannot go into a text-only slot. Same `role="alert"` semantics. Kit unchanged.
- **A8 Hotspots:** `LayoutEditor.tsx`, `EditorToolbar.tsx`, `LayoutEditorPage.tsx`, `LayoutEditorViews.test.tsx`,
  `src/ui/copy/layout-ai.ts` (created by slice A). No other open ticket (IN_PROGRESS, REVIEW or DONE: SIM-090.3,
  BUG-027) edits them. SIM-119.6 (BACKLOG) will extend the same dialog later.
- **A9** The Playwright script and screenshots live in the reviewer scratchpad only (precedent SIM-093.2 review). No
  dev fake provider is added (119.5 A12).
- **A10** Size estimate: about 680 product lines (ai-run 120, hook 90, dialog 230, result 110, setting 40, toolbar 40,
  editor 35, page 10, copy ≤ 15) and about 450 test lines. This is above the ~400-line guide. See `## Split proposal`.

## Open questions (non-blocking, each with the default this plan uses)
1. Scrim click in `result` or with a typed size: let it close like Esc (no kit change), or ignore it (kit change)?
   **Default: let it close.** The draft is already applied, so only the option list is lost.
2. Reloadable errors: disable the submit (no kit change) or hide it (needs a kit `showSubmit` prop)? **Default:
   disable**, with "Reload room" in the alert block.
3. Pure `ai-run.ts` sequencer for testability (~120 lines + test)? **Default: yes.** Without it the token and lock
   logic is covered only by Playwright.
4. Editor turns read-only or saving while a result arrives? **Default: `failed(layout_stale)` with "Reload room".**
5. 390 px Playwright case? **Default: a "no AI button, desktop gate shown" check**, plus a dialog layout check at
   1024 px.
6. Refetch the AI setting after returning from Settings → AI? **Default: no.** Navigation remounts the page, which
   fetches again.

## Blocking questions
None.

## Split proposal
None. About 680 product lines is above the ~400-line guide, but the pieces only work together. The hook, the dialog
and the toolbar wiring each have no visible value alone, and this ticket is already slice B of an accepted split
(D191). Fallback if the implementation passes ~800 product lines: move the result notes (dropped list, degraded,
too-few-desks and walls lines in `LayoutAiResult.tsx`, ~50 lines and their tests) to a follow-up, and keep the summary,
counts and switcher here. Record the move in impl-log.
