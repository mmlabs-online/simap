## Attempt 1 — 2026-12-14

### Files touched
| File | Required because |
|---|---|
| src/lib/layout-editor/ai-dialog.ts | State `image`/`useImage`/`imageVersion`, `toggleImage`, prefill, error keys `plan_image_changed`/`image_unsupported`, reloadable, failedStep |
| src/ui/roomlayout/layout-ai-api.ts | `imageVersion` in size and generate bodies only when a number |
| src/ui/roomlayout/ai-run.ts | Send the version on size; Draw sends the size run's snapshot |
| src/ui/roomlayout/useLayoutAiRun.ts | `planImage` input, `open` carries it, `toggleImage` action |
| src/ui/roomlayout/LayoutAiDialog.tsx | Preview, checkbox, privacy line, Settings button for image_unsupported |
| src/ui/roomlayout/LayoutEditor.tsx | Pass planMeta, provider and preview URL (blob URL of 6b's decoded `planImg` source) |
| src/ui/copy/layout-ai.ts | `image` copy, two error texts, `providerName` |
| tests: ai-dialog.test.ts, ai-run.test.ts, layout-ai-api.test.ts, LayoutAiDialog.test.tsx | Plan test list |

### Tests added / changed
- ai-dialog.test.ts › "floor plan image option (SIM-119.6e)" (6 cases: open/prefill, toggle, snapshot, error mapping, image_unsupported recovery, close)
- ai-run.test.ts › "sends the image version on size and generate when checked, omits it when not, and keeps the size run's snapshot"
- layout-ai-api.test.ts › "bodies carry imageVersion only when given; a 409 plan_image_changed is read as the code"
- LayoutAiDialog.test.tsx › "floor plan image option" (4 cases); `toggleImage` added to the actions stub

### Checks (actual output summary)
- typecheck: pass
- check:layers: 2308 files, no violations
- format:check: All matched files use the correct format
- test: 9466 passed | 7 skipped
- build: exit 0

### Differences from the plan's Assumptions
- 6d contract matched (`imageVersion`, 409/422 codes already in error.ts and copy/api.ts; not re-added). ai-run omits `imageVersion` from generate when null.
- 6b: no separate preview URL is exposed; the preview uses the `src` of 6b's decoded image from `usePlanImage` (a blob URL). No new fetch.
- Dialog state holds `image: {version}` only (no width/height; not needed).
- `plan_image_changed` copy is in `layout-ai.ts` (dialog keys), as the dialog maps its own keys. `image_unsupported` text avoids quotation marks (the "every error key" test compares escaped HTML).
- Privacy line shows only while the box is checked.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Upload from inside the dialog (ticket scope bullet, not an AC): not built; the editor's Floor plan control is the upload path. Needs a callback from LayoutEditor's `uploadPlan` and a reopen/refresh of dialog `image`.
- 409 shows message plus "Reload room" button (D204), no automatic reload.

### Scope self-check
- Could the diff be smaller? No.
