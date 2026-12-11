## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/ui/roomlayout/ai-run.ts (new) | Pure sequencer: lock, token, abort, size/confirm/draw/select/stop/close |
| src/ui/roomlayout/useLayoutAiRun.ts (new) | Hook: reducer, refs, wait-phase timers, unmount abort, actions |
| src/ui/roomlayout/LayoutAiDialog.tsx (new) | One EntityFormDialog for every step, alert block with next actions, status region, focus |
| src/ui/roomlayout/LayoutAiResult.tsx (new) | Result step body |
| src/ui/roomlayout/useAiSetting.ts (new) | One GET of the AI setting per mount, `aiSettingFrom` |
| src/ui/roomlayout/EditorToolbar.tsx | `ai` prop, button after Undo, `editor-ai-reason` line with Settings link / Retry |
| src/ui/roomlayout/LayoutEditor.tsx | Props `aiApi`, `aiSetting`; gate, hook, dialog, `dialogOpen` extended |
| src/ui/roomlayout/LayoutEditorPage.tsx | Builds `createLayoutAiApi` / `createAiSettingsApi`, calls `useAiSetting` |
| src/ui/copy/layout-ai.ts | Added keys: `size.minimum`, `ready.background`, `result.showing` |
| tests: ai-run.test.ts, LayoutAiDialog.test.tsx, useAiSetting.test.ts (new); LayoutEditorViews.test.tsx (toolbar default `ai` prop + 4 AI cases) | Plan test list |

### Tests added / changed
- ai-run.test.ts: 15 sequencer cases (submit, failure, double start, stop, stale finally, confirming no-op, confirm payload, invalid size, rebase/same/reload, confirm failures incl. timeout/network, draw + second draw, post-await reads, frozen editor, seats_changed/generate failure, select, close).
- LayoutAiDialog.test.tsx: 18 static render cases (every step, errors, status region, B-7, Vietnamese).
- useAiSetting.test.ts: aiSettingFrom mapping.
- LayoutEditorViews.test.tsx: toolbar AI enabled / reasons / Settings, re-entry, Retry / distinct ids.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2267 files, no violations
- test: Test Files 893 passed | 1 skipped; Tests 9240 passed | 7 skipped
- build: exit 0
- `rg dangerouslySetInnerHTML` over the new files: no output.

### Deviations from the plan
- Slice A names used: `isBusy`, `planSizeSaved({res, baseline, specs})`, `planDraftApply({res, baseline, baseVersion, seatSets, specs})`, `createLayoutAiApi(fetcher, waits?)`, `AiSettingState {status, view}`.
- Draw sends `state.runId` (size run id), never `AiOption.runId` (tested).
- `timeout`/`network` on the size PUT map to `size_unknown` (Reload offered) in `runConfirm`.
- `ready` step focus goes to the "Room size saved" line (the kit gives no ref to the submit button).
- Sizing status line is always "Checking..." (waiting phases apply to drawing only).
- Reload for `planSizeSaved` kind `reload` calls `onReload()` and leaves the dialog state as is (editor remounts).
- Copy keys added: `size.minimum`, `ready.background`, `result.showing`. No "Done hint" key (the undo hint covers it).
- Switcher shows only when there is more than one option.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No; product files ~626 lines new + ~140 modified, under the 800 fallback.
- Diff size: modified files +143 / -2; new files about 1000 lines including tests.
