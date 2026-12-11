## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/ai-settings.ts` | `validateAiModelsRequest`, `validateAiTestRequest` (plan step 1) |
| `src/lib/ai-settings.ts` | `AiModelList`, `readAiModelList` client parser (step 2) |
| `src/server/ai/key-source.ts` (new) | `resolveAiKey`: typed key, else stored key for the same provider (step 3) |
| `src/server/ai/models.ts` | export `curatedModels` and `FallbackReason` (step 3) |
| `src/app/api/org/ai-settings/models/route.ts` (new) | POST handler (step 4) |
| `src/app/api/org/ai-settings/test/route.ts` (new) | POST handler (step 4) |
| `src/ui/ai-settings/ai-settings-api.ts` | generalized `call`, `listModels`, `testConnection` (step 5) |
| `src/ui/ai-settings/ai-settings-state.ts` | models/test sub-states, can*/isBusy, run*/apply*, setKey/setModel, `AiCall` type (step 6) |
| `src/ui/ai-settings/AiSettingsPage.tsx` | wiring, key blur, stale-safe apply (step 7) |
| `src/ui/ai-settings/AiSettingsView.tsx` | Load models, source note, Test connection, result line, busy (step 8) |
| `src/ui/copy/ai-settings.ts` | new copy keys (step 9) |
| test files for all of the above | plan "Tests to write" |

### Tests added / changed
- `validate/ai-settings.test.ts`: both new validators (accepts, body shape, bad provider/model/key).
- `lib/ai-settings.test.ts`: `readAiModelList` (valid, invalid, 50 cap).
- `server/ai/key-source.test.ts`: typed key, no db, not_configured / needs_reentry, other provider, stored ok non-enumerable.
- `server/ai/models.test.ts`: `curatedModels`.
- `models/route.test.ts`, `test/route.test.ts`: 403 for user/manager, D86, success, every failure code, stored-key rules, 400/422/503, signal, no key in bodies or console.
- `ai-settings-api.test.ts`, `ai-settings-state.test.ts`, `AiSettingsView.test.tsx`: new calls, state truth table, apply/stale guard, resets, view states.

### Checks (actual output summary)
- typecheck: exit 0; check:layers: "2242 files, no violations"
- format:check: "All matched files use the correct format."
- test: "Test Files 883 passed | 1 skipped (884); Tests 9057 passed | 7 skipped (9064)"
- build: exit 0

### Out-of-plan files
None.

### Deviations
- The load/test apply type `AiCall` lives in `ai-settings-state.ts`, and `runCall` is non-generic: `src/ui/copy/no-literals.test.ts` (regex) flags `=> Promise<` in a `.tsx` file as a literal.
- Copy key `noUsableKey` (plan said `testNoKey`); `AiModelOption` is re-declared in the state file for UI use (R1: ui may import lib only; same shape as `@/lib/ai/models`).

### Follow-ups (noticed, not done)
- F1 per-org rate limiter, as in the plan.

### Scope self-check
- Could the diff be smaller? No.

## Rework 1 — 2026-12-11

### Fixed
- Reviewer Issue 1: the key view calls `onKeyBlur(isButton(e.relatedTarget))`; pure `shouldLoadOnBlur(f, toButton)` in `ai-settings-state.ts` is used by the page, so a blur toward Save/Test no longer starts a load.
- Security 🟡2: `selectProvider` clears `apiKey`; `validateAiModelsRequest`/`validateAiTestRequest` reject gemini + `sk-ant-` and anthropic + `AIza` keys (`api_key` -> 422 `invalid_api_key`).
- Nits: "Testing…" only in the status line; `AiModelOption` imported from `@/lib/ai/models`; comment on `input.apiKey ? … : {}`.

### Tests added
- `ai-settings-state.test.ts`: `shouldLoadOnBlur` truth table, `selectProvider` clears the key.
- `AiSettingsView.test.tsx`: `isButton` (no DOM in Vitest, so the blur-target helper is tested instead of a rendered event).
- `validate/ai-settings.test.ts`: other-provider prefix rejections and matching-provider accepts.

### Checks
- format:check, typecheck, check:layers (2242 files, no violations), build: exit 0
- test: "Test Files 883 passed | 1 skipped (884); Tests 9062 passed | 7 skipped (9069)"

### Follow-ups
- F1 rate limiter stays open (D194). The earlier deviation about re-declaring `AiModelOption` no longer applies.

## Post-PASS fix
- Re-review note: Safari/Firefox on macOS do not focus buttons on click, so `relatedTarget` is null and the blur load could swallow the first Save/Test click.
- `AiSettingsView.tsx`: exported `keepFocus` (calls `preventDefault`) set as `onMouseDown` on Load models, Test connection and Save (`Button` forwards rest props). `isButton`/`shouldLoadOnBlur` stay for keyboard focus. `isButton` moved above the view doc comment.
- Test: `keepFocus` in `AiSettingsView.test.tsx`.
