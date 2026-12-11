## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/lib/layout-editor/ai-draft.ts (new) | `draftFromAiResult` (seat invariant, editor key/sprite rules) and `rebasedToSize` |
| src/lib/layout-editor/ai-dialog.ts (new) | dialog state machine, selectors, `aiErrorFor`, `plainText`, `planSizeSaved`, `planDraftApply` |
| src/lib/layout-editor/ai-gate.ts (new) | `aiButtonState`, `roomHasOccupant` |
| src/lib/layout-editor/editor-state.ts | `aiResized` and `aiDraft` actions, notice `ai_draft` |
| src/ui/roomlayout/layout-ai-api.ts (new) | `createLayoutAiApi` (never throws) |
| src/ui/copy/layout-ai.ts (new) | all dialog, button and error copy (D36) |
| src/ui/copy/roomlayout.ts | `editor.done.ai_draft` |
| *.test.ts: ai-draft, ai-dialog, ai-gate, editor-state (extended), layout-ai-api, copy/layout-ai | plan test list |
| work/tickets/SIM-119.5/impl-log.md | this log |

Product lines about 940 (ai-dialog 394, ai-draft 129, ai-gate 58, api 133, copy 123, editor-state +33, roomlayout +1) after oxfmt; tests about 1,150. The plan's 800-line fallback (move the API client to SIM-119.5b) was not taken: the client is done and tested.

### Tests added / changed
- ai-draft.test.ts: reused/new seat keys, sets and sprites; fixtures replaced; removed/tray refs; seat invariant; stale/invalid; dirty/planSave/immutability; `rebasedToSize`.
- ai-dialog.test.ts: flow, prompt validation (NFC count), invalid prompt, out_of_bounds + useMin + `sizeFieldError`, confirmOk changed/same, draw failures, busy table, stop and stale tokens, option cap and `triedForRequest`, select, changePrompt, close, `aiErrorFor` table, `plainText`, `planSizeSaved`, `planDraftApply`.
- ai-gate.test.ts: precedence table, reentry flag, `roomHasOccupant`.
- editor-state.test.ts › "ai actions" (6 tests).
- layout-ai-api.test.ts: paths/bodies, readers, bad_response/size_unknown, error body, abort/timeout/network/access, console privacy.
- copy/layout-ai.test.ts: route codes map to non-unknown, every key has copy, plurals.

### Checks (actual output summary)
- format / format:check: clean (oxfmt, 2374 files)
- typecheck: next typegen + tsc, no errors
- check:layers: "2259 files, no violations"
- test: "Test Files 890 passed | 1 skipped (891); Tests 9199 passed | 7 skipped (9206)"
- build: exit 0

### Deviations from the plan (merged SIM-119.4/4b/4c code wins)
- `AiFailure`, `plainText` and `AiErrorKey` live in `ai-dialog.ts` (lib); the client and copy import them (ui to lib).
- Extra error key `not_found` (404 is a route code; "every route code maps to a non-unknown key"). `ai_keyring_unavailable` maps to `key_invalid`; `aborted` maps to `network`; `bad_response` and `internal` map to `unknown`.
- `createLayoutAiApi(fetcher, waits?)` takes optional wait limits (defaults 75 s / 135 s) so tests use short real timeouts; `signal` is optional on every method.
- The size run id is reused by every Draw (the server keeps it 24 h and only reads its prompt), so `drawOk` leaves `state.runId` unchanged; `AiOption.runId` is the new layout run.
- `confirmOk` also updates `room.w/h/layoutVersion` from the PUT answer, and with `changed:true` clears `tried` with the options.
- `AI_TRIED_MAX` (5) is imported from `src/lib/validate/layout-ai-run.ts`; `min` is read as two positive safe integers.
- Gate `AiSettingState` is `{status:"loading"|"error"} | {status:"ready"; view}`; `reentry: true` is set whenever `needs_reentry`.
- Test geometry: a seat of a chair-only set needs its layout `sprite` to be the chair key (my fixtures).

### Exports SIM-119.5b relies on
`aiDialogReducer`, `initialAiDialog`, `isBusy`, `replaceNext`, `needsReloadOnClose`, `planSizeSaved`, `planDraftApply`, `triedForRequest`, `aiErrorFor`, `reloadable`, `sizeFieldError`, `sizeMinOf`, `promptOk`, `promptLength`, `plainText` (ai-dialog.ts); `aiButtonState`, `roomHasOccupant` (ai-gate.ts); `draftFromAiResult`, `rebasedToSize` (ai-draft.ts); `createLayoutAiApi`, `LayoutAiApi` (layout-ai-api.ts); `layoutAiCopy` (copy/layout-ai.ts); editor actions `aiResized`, `aiDraft`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- A PUT size timeout or network failure may still have saved the size; slice B can treat `timeout`/`network` after confirm like `size_unknown` (offer reload).

### Scope self-check
- Could the diff be smaller? No more than the plan lists; the client could move to 119.5b but is finished.
- Diff size: about +2,100 lines including tests, -1.

## Post-PASS polish

- `src/lib/layout-editor/ai-dialog.ts`: the `CONTROL` regex in `plainText` now uses `\u` escapes (`​-‏‪-‮⁠-⁩﻿`) instead of raw invisible characters; same character set, behaviour unchanged. The `grep -P` for raw invisible characters over `src/lib/layout-editor`, `src/ui/roomlayout`, `src/ui/copy/layout-ai.ts` finds none.
- `src/lib/layout-editor/editor-state.ts`: `aiResized` now clears a stale save error and keeps a conflict, as `aiDraft` does. The "aiResized is ignored while saving or read-only" test in `editor-state.test.ts` now also covers this.
- Checks: format, format:check, typecheck, check:layers, test, build all exit 0.
