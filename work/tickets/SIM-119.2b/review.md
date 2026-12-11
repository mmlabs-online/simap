## Attempt 1 — 2026-12-11
Verdict: PASS (re-review after rework 1; first pass was REWORK, see below)

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-119.2b` at head 4309cb6f.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers`: exit 0, "check-layers: 2242 files, no violations".
- `pnpm test`: exit 0, "Test Files 883 passed | 1 skipped (884); Tests 9057 passed | 7 skipped (9064)".
- `pnpm build`: exit 0.
These match the impl-log claims.

### Acceptance criteria
- [x] AC1 Admin only, D86 allowed: `models/route.test.ts:90` and `:101`, `test/route.test.ts:92` and `:103`. Both handlers are wrapped in `withAuth(..., { tier: "admin" })` (`models/route.ts:15,37`, `test/route.ts:15,36`).
- [x] AC2 No handler returns 401/403 itself, and every `ai_*` maps to 422/502: `test/route.test.ts:122` (it.each over `AI_FAILURE_CODES`, asserts the status is not 401/403) and `models/route.test.ts:120` (it.each, 200 curated + reason). Code: the only `apiError` calls are 400/422/503 and `aiFailureStatus` (`test/route.ts:18-33`, `models/route.ts:18-28`).
- [x] AC3 Models are always 200, provider list or curated with `reason`: `models/route.test.ts:107,120,133,142`. `curatedModels` is at `src/server/ai/models.ts:31`.
- [x] AC4 Test: 200 `{ok:true}`, failure codes, 422 `invalid_api_key` for a missing, needs_reentry or other-provider key, `invalid_model` checked before the DB: `test/route.test.ts:109,135,159`, and the validator at `src/lib/validate/ai-settings.ts:83-89`.
- [x] AC5 The typed key wins and the DB is not read; the stored key is used only for the same provider: `key-source.test.ts:15,27,34,41,50`; `src/server/ai/key-source.ts:28-37`.
- [x] AC6 Validators (exact keys; `""` and `null` are invalid): `src/lib/validate/ai-settings.test.ts` (new describes); `models/route.test.ts:167`, `test/route.test.ts:168`.
- [x] AC7 `no-store` on every response: asserted in the route tests at 200/422/502/503; `apiError` sets it.
- [x] AC8 The key is in no URL, body or log: `models/route.test.ts:199`, `test/route.test.ts:191`, `ai-settings-api.test.ts:66,89`. The routes do not log, and the credential's `apiKey` is non-enumerable (`key-source.ts:12-16`).
- [x] AC9 Picker, labels, source note, never empty: `AiSettingsView.test.tsx:83,101`; `ai-settings-state.test.ts:138,157`; `readAiModelList` rejects empty lists (`src/lib/ai-settings.ts:68`).
- [x] AC10 Test button and result line with status/alert roles: `AiSettingsView.test.tsx:109`; `ai-settings-state.test.ts:173`.
- [x] AC11 Enabled only with a usable key; everything disabled while busy: `ai-settings-state.test.ts:94`; `AiSettingsView.test.tsx:118,128`.
- [ ] AC12 The typed key stays until Save or Remove: covered by `ai-settings-state.test.ts:120,63,194`. However, the blur trigger breaks Save and Test right after typing a key. FAILED, see Issue 1.
- [x] AC13 Late results are dropped: `ai-settings-state.test.ts:181`.
- Ming verification after merge (not verified here, the PR must carry it): with a real key of each provider (Claude and Gemini), check that "Load models" shows the provider list and "Test connection" reports success, and that a wrong key shows "The AI provider rejected this API key." Also check production egress to `api.anthropic.com` and `generativelanguage.googleapis.com`.

### Issues
#### Issue 1 — 🔴 blocker — correctness (regression of the SIM-119.1 Save flow)
- **Where**: `src/ui/ai-settings/AiSettingsPage.tsx:123-125` (onKeyBlur), `:98-100` (runCall sets `busy.current = true` synchronously), `:86` (the `run` gate for Save/Remove); `src/ui/ai-settings/AiSettingsView.tsx:183` (`onBlur={props.onKeyBlur}`).
- **Expected**: An Admin types a key and clicks **Save** (or **Test connection**). The click does what it says, as Save did before this ticket.
- **Actual**: Pressing the mouse on the button first blurs the key field. `onKeyBlur` then sees `models.dirty && apiKey !== ""` and calls `loadModels()`, and `runCall` sets `busy.current = true` before its first `await`. When the `click` event arrives, `run(...)` for Save returns at `if (busy.current) return;` (line 86), and the re-render has already disabled the Save and Test buttons (`isBusy`). So the first click on Save or Test after typing a key is silently replaced by a model load. The user sees "Loading models…" and then "Loaded from the provider.", but no save happens and nothing says so. An Admin can leave the page believing the key was saved. Test connection loses its first click the same way. Load models is not affected (the blur already loads).
- **Fix instruction**: Keep D194's "load when the key field loses focus", but skip it when focus is moving to one of the form's action buttons, because that button will act on its own:
  1. In `AiSettingsView.tsx:183`, call `props.onKeyBlur(e.relatedTarget instanceof HTMLButtonElement)`. Change the prop type to `onKeyBlur: (toButton: boolean) => void`; the `idle` noop still fits.
  2. Add a pure helper `shouldLoadOnBlur(f: AiForm, toButton: boolean): boolean` in `ai-settings-state.ts`: `!toButton && f.models.dirty && f.apiKey !== "" && !isBusy(f)`. Use it in `AiSettingsPage.tsx:123`.
  3. Tests: in `ai-settings-state.test.ts`, a truth table for `shouldLoadOnBlur`, including toButton=true giving false. In `AiSettingsView.test.tsx`, a blur of the key field with `relatedTarget` set to the Save button calls `onKeyBlur(true)`, and a plain blur calls `onKeyBlur(false)`.
  Do not change the routes or other state. Another approach is acceptable only if it keeps blur-to-elsewhere loading and lets the first Save or Test click run, with a test that shows it.

### Rules (CLAUDE.md)
No violations found.
- R1: the routes import only `@/server/**` and `@/lib/**`. `key-source.ts:1` starts with `import "server-only"`. The UI imports only lib (check:layers is clean).
- R3: there is no logging in the routes, the key is only in POST bodies, and there is no new env.
- R4: every changed file is in the plan's file list. The two deviations in impl-log are justified.
- R5: new logic has tests.
- R6: `readAiCredential(db, ctx.scope)` is scoped by the token org.
- R7: 401/403 come only from `withAuth`; the code that runs before any side effect is read-only.
- No High path is changed.

### Blockers from review agents
None.

### Nits (do not block)
- `AiSettingsView.tsx:197-201`: while a test runs, "Testing…" shows twice, in the button label and in the status line. One is enough; keep the status line for screen readers.
- `ai-settings-state.ts:15`: `AiModelOption` is a copy of `@/lib/ai/models`'s type. ui may import lib (R1), so the copy could be replaced with `import type { AiModelOption } from "@/lib/ai/models"`.
- `ai-settings-api.ts:74,87`: `input.apiKey ? … : {}` relies on `""` meaning "no key". That is correct for the form, but it is worth a short comment.

### Follow-ups (out of scope)
- F1, from the plan: a per-org rate limiter for `/models` and `/test`. It needs Ming's decision against D114 (D194).

## Re-review (rework 1) — 2026-12-11
Verdict: PASS

### Checks (run by reviewer, head a5d47486)
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers` ("2242 files, no violations"), `pnpm build`: exit 0.
- `pnpm test`: exit 0, "Test Files 883 passed | 1 skipped (884); Tests 9062 passed | 7 skipped (9069)". Matches impl-log Rework 1.

### Issue 1 (blocker, blur toward Save/Test): fixed
- `AiSettingsView.tsx:187` calls `props.onKeyBlur(isButton(e.relatedTarget))`; prop type `(toButton: boolean) => void` at `:31`.
- `ai-settings-state.ts:123-124` `shouldLoadOnBlur = !toButton && models.dirty && apiKey !== "" && !isBusy`; used at `AiSettingsPage.tsx:123-125`. Blur to elsewhere still loads (D194).
- Tests: truth table `ai-settings-state.test.ts:213-221` (toButton=true gives false; clean, empty key and busy give false). `isButton` at `AiSettingsView.test.tsx:139-144`.
- DOM judgment: acceptable. Vitest has no DOM here, so a rendered blur event cannot be tested. The wiring is one line, the decision logic is pure and covered, and the `isButton` helper is covered. Residual risk: browsers that do not focus a button on click (Safari, Firefox on macOS) give `relatedTarget == null`, so the blur load can still pre-empt the first Save/Test click there. Logged as a Ming-verification item and follow-up, not a blocker (the fix is what Issue 1 prescribed).

### Security 🟡2 (typed key to wrong provider): fixed
- `selectProvider` clears `apiKey` (`ai-settings-state.ts:80`), test at `ai-settings-state.test.ts:208-211`.
- `validate/ai-settings.ts:49-62` deny-list (`gemini` rejects `sk-ant-`, `anthropic` rejects `AIza`) used by models (`:77`) and test (`:100`) validators, so field `api_key` gives 422 `invalid_api_key`. Tests `validate/ai-settings.test.ts:130-155` (both routes, both directions, matching provider accepted).
- Security 🟡1 rate limiter: approved follow-up (D194), not a blocker.

### Nits: fixed
"Testing…" only in the status line (`AiSettingsView.tsx:199`), `AiModelOption` imported from `@/lib/ai/models` (`ai-settings-state.ts:7`), comments at `ai-settings-api.ts:74,88`.

### Regressions / scope
None found. Changed files are all within the original plan list; no High path touched; R1/R7 unaffected (no route changes).

### Nits (do not block)
- `AiSettingsView.tsx:40-42`: the `/** The AI settings page body... */` doc comment now sits above `isButton` instead of `AiSettingsView`; move `isButton` above it.

### Ming verification after merge
As in attempt 1, plus: in Safari/Firefox on macOS, type a key and click Save once; it should save (not just load models).

### Follow-ups
- F1 per-org rate limiter (D194). If the Safari case shows the lost click, track focus via `onMouseDown` on the action buttons instead of `relatedTarget`.

## Addendum (orchestrator, 2026-12-11): post-PASS fix a9034adc
- Fixes the re-review's non-blocking note. On Safari/Firefox (macOS) `relatedTarget` is null, so the blur-triggered model load could still pre-empt the first Save click. A new `keepFocus` handler is set as `onMouseDown` on Load models, Test connection and Save (`AiSettingsView.tsx`), so a mouse press never blurs the key field. Keyboard focus still goes through `isButton`/`shouldLoadOnBlur`. A test checks `preventDefault` is called.
- Checks re-run by the implementer: format:check, typecheck, check:layers (2242 files), test (9063 passed) and build are all green. The verdict stays PASS.
