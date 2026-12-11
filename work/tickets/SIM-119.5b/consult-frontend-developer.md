# Consult: frontend-developer (SIM-119.5b)

**SIM-119.5b consult (frontend-developer)**

Read: the 119.5 plan with both consults, `LayoutEditor.tsx` (l.50-320), `LayoutEditorPage.tsx` (grep), and `src/lib/layout-ai/api.ts` (only `AiSizeResponse`, `readAiSizeResponse` and `AI_PROMPT_MAX` are in this worktree). Slice A files (`ai-dialog.ts`, `ai-gate.ts`, `ai-draft.ts`, `layout-ai-api.ts`, copy) are not in this worktree yet. D191's text sits in a long line I could not extract, so I rely on the plan's Q1 and Q2. The Slice B contract in the plan settles most of the UX. I add only the points below.

## Findings
1. `LayoutEditor` already has the pattern the hook should copy: `inFlight` ref plus `dispatch` in `save()` (l.186-218). `dialogOpen` is currently `guard.pending !== null` (l.238). `onReload` is a prop, and the page remounts the editor when it is called.
2. The editor reducer state is read inside async code. A closure over `state` goes stale after an `await`, which is why the plan calls for a `stateRef`.
3. `LayoutEditorPage` builds its API clients in `AdminEditor` with `useApiFetch()` and `useMemo(create…Api(apiFetch))`. The AI API client and the setting fetch fit there.
4. The server snapshot is the saved state, and slice A makes the button require a clean editor. Because the editor is frozen while the dialog is open, `baseline` and `baseVersion` can be read at the moment of each result.

## Recommendations
**Component split** (about 540 product lines; tests are the static-render ones from the plan):
- `useLayoutAiRun.ts` is the only stateful and effectful piece. Its input is `{ roomId, api, editor: { state, dispatch }, onReload }`. It returns `{ state: AiDialogState, actions, running }`. The dialog view gets plain props and callbacks.
- `LayoutAiDialog.tsx` takes `{ s: AiDialogState, actions, error copy, reloadable, onReload }`. Put one `StepBody` per step in the same file, selected by `s.step`. Move the result step and its option switcher to `LayoutAiResult.tsx` if the file passes about 250 lines. All of these are pure, so `renderToStaticMarkup` with a fixed state covers each step (B-1).
- Put the setting fetch in `useAiSetting.ts`, returning the `{status, view}` union that `aiButtonState` expects. Drop a stale response by comparing a request counter, like `useList`.
- The toolbar gets `ai: { state: AiButtonState; onOpen; onSettings }` as one prop. It must not know about the hook.

**Hook state machine.** `useReducer(aiDialogReducer)` holds the state, and the hook never keeps the step anywhere else.
- Refs: `tokenRef` (counter), `abortRef`, `inFlight`, `editorRef`. `editorRef.current = state` is assigned on each render.
- One private `start(kind)` function does the shared work: refuse if `inFlight.current`, then `inFlight = true`, `token = ++tokenRef`, `abort = new AbortController()`. It dispatches the start event with the token, awaits the API call, and returns early if `token !== tokenRef.current`. It dispatches the result event only after that check. `finally` clears `inFlight` only when the token still matches. Otherwise a stale call that finishes late would clear the lock of the newer call.
- Flow: `submitPrompt` calls `suggestSize` and sends `sizeOk` or `failed`. `confirm` calls `saveSize({w, h, baseVersion: editorRef.current.baseVersion})` with **no signal** (the plan says the write is never aborted). It then calls `planSizeSaved` and dispatches `aiResized` (rebase), nothing (same), or `onReload` (reload), followed by `confirmOk`. `draw` calls `generate`, then `planDraftApply` against `editorRef.current.baseline` and `baseVersion`. On success it dispatches `aiDraft{replace: replaceNext(s)}` and then `drawOk`. On failure it dispatches `failed`. `select(i)` dispatches `aiDraft{replace:true}` with `options[i].draft` and then `select`. This is synchronous and needs no call or token.
- For `confirm`, dispatch `aiResized` before `confirmOk`, in the same tick, so React batches them. `replaceNext` must be read from `s` as it was before `drawOk`.
- Compute `running` from `busy(s) || inFlight.current`. Use it for the toolbar reason `running`. Use `useReducer` state for the disabled UI, and keep `inFlight` only as the guard against a double click between renders.

**Abort on close.**
- `stop` and `close` call `abortRef.current?.abort()` and `tokenRef.current++` first. Then they dispatch `stop` or `close`.
- While `confirming`, both are no-ops, as the plan says. Check `busy` and `step === "confirming"` inside the hook as well, so the abort does not run before the reducer ignores the event.
- Add `useEffect(() => () => abortRef.current?.abort(), [])` for unmount. This also covers the case where `onReload` remounts the editor.
- After close, call `onReload()` if `needsReloadOnClose(s)` is true. Compute that from the state before dispatching close.
- Aborted calls return `{code:"aborted"}`. The token check already drops them, so `aborted` needs no copy.

**apiFetch.** Build `createLayoutAiApi(apiFetch)` once in `AdminEditor` with `useMemo`, and pass it to `LayoutEditor` as a prop, like `seatsApi`. This lets tests inject a fake. `ApiAccessError` is turned into a code inside the client (slice A), so the hook only branches on `ok`. Do not add retry logic. `apiFetch` already re-sends once on 401/403, and a POST that creates a run row must not be retried by the hook.

**Applying a draft.** Dispatch `aiDraft` from the hook only, never from the reducer's async path. Read `baseline` and `baseVersion` from `editorRef` at the moment of the result, not from the closure.
- If `state.readOnly` or `saving` is true when the result arrives, the reducer ignores the action, but the dialog would still show `result`. Check `editorRef.current.readOnly || saving` in the hook before `planDraftApply`, and fail with `draft_invalid` or `layout_stale` instead. Default: `layout_stale`.
- Extend `dialogOpen` to `guard.pending !== null || ai.open`. Put the dialog inside the `onKeyDown` div. Key events bubble from the portal-less `<dialog>`, so `dialogOpen` must be true or Ctrl+Z hits the draft behind the dialog.

**Settings link.** The toolbar receives `onSettings: () => guard.request(AI_SETTINGS_PATH)`. The editor is clean when the button is enabled, so the link only needs the guard when the draft is dirty. Use the guard in any case.

**Testability.**
- The hook has no DOM test library (D2). Keep the hook thin by moving the call-sequencing logic into a pure async function, `runAiStep(kind, deps)`. Its `deps` are the API, `getEditor()`, `nextToken()` and a `dispatch`-like callback. It can then be tested with a fake API and a recorded dispatch list: happy path, stale token, abort, and double start. The hook then only wires refs and `useReducer`. Default: do this, in a small `ai-run.ts` under `src/ui/roomlayout/`. Without it, the hook has no unit test and its token logic relies on Playwright alone.
- The static render tests use fixed `AiDialogState` objects per step. B-7: escape `<img src=x onerror=alert(1)>` in `reason`, `summary` and the dropped refs.
- The grep check for `dangerouslySetInnerHTML` covers the new files.

## Risks
- A stale `state` closure after `await` makes the wrong `baseVersion` go into the PUT, or applies a draft to the wrong baseline. `editorRef` fixes this.
- `finally { inFlight = false }` without a token check lets an old call release the lock of a new one.
- `aiResized` plus `confirmOk` in separate ticks can show a frame with the old step and a rebased editor. Dispatch them together.
- Unmount during `confirming` (for example the page remounts through `onReload` from a save elsewhere) leaves the PUT running. The result is dropped, which is fine because the reload resyncs.
- The slice A files do not exist in this worktree. The hook's exact import names (`aiDialogReducer`, `planSizeSaved`, `planDraftApply`, `replaceNext`, `needsReloadOnClose`, `aiButtonState`) come from the plan only. The implementer must check them after slice A merges.
- `EntityFormDialog` is a single form. Per-step `onSubmit` works, but a step change remounts the children, so focus has to be moved in an effect keyed on `step`, as the UX consult says.

## Open questions (each with a default)
1. Add the pure `ai-run.ts` sequencer for hook testability? Default: yes (about 80 lines plus its test).
2. If the editor turns read-only or saving while a result is arriving, what should the dialog do? Default: `failed(layout_stale)` with the Reload button.
3. Should `useAiSetting` refetch when the Admin returns from Settings → AI? Default: no. The page remounts after navigation, so the fetch runs again on mount.
4. Should `LayoutEditor` receive the `aiApi` and the setting as props, or build them inside? Default: props from `AdminEditor`, so tests can inject them.
5. Must `LayoutEditorViews.test.tsx` change? Default: no, only add a new `LayoutAiDialog.test.tsx` and extend the toolbar render test with the button and its reasons.

Files: /home/user/wt-SIM-119.5b/src/ui/roomlayout/LayoutEditor.tsx, /home/user/wt-SIM-119.5b/src/ui/roomlayout/LayoutEditorPage.tsx, /home/user/wt-SIM-119.5b/src/lib/layout-ai/api.ts, /home/user/wt-SIM-119.5/work/tickets/SIM-119.5/plan.md
