# Consult: frontend-developer (SIM-119.2b)

**Findings**

The UI is split into four layers under `/home/user/wt-SIM-119.2b/src/ui/ai-settings/`:
- **State:** `ai-settings-state.ts` holds pure functions and the `AiForm` type. `runSave` and `runRemove` take injected API functions and return a new form.
- **API client:** `ai-settings-api.ts` is `createAiSettingsApi(fetcher)`. Its `call()` is hard-wired to `PATH` and `readAiSettingView`, and it never throws (it returns `{ok, code}`).
- **Container:** `AiSettingsPage.tsx` uses `useState<AiForm>`, a `busy` ref and a `run(start, job)` helper that blocks overlapping jobs. It also guards against setting state after unmount.
- **View:** `AiSettingsView.tsx` is pure, and props are passed down to `ReadyForm`.
- Copy is in `src/ui/copy/ai-settings.ts` (D36). Errors go through `apiErrorMessage` from `copy/api`.
- Tests already exist for the view (`AiSettingsView.test.tsx`), state and API.

Current gaps:
- The model `<select>` uses `modelOptions(form)`, which returns `CURATED_MODELS[provider]` plus the stored model if it isn't listed. Options are plain strings with no labels.
- `models.ts` gives `AiModelOption {id,label}`, so the picker needs a label-aware option type.
- `AiForm.status` is one shared field (`idle|saving|removing|saved|removed|error`) with a single `errorCode`. The footer shows one `role=alert` or `role=status` line.
- `canSave` requires a typed key, and `runSave` clears the key on failure. The ticket says to keep the typed key until Save or Remove. `runSave` does clear it on error today, so that needs a deliberate change (or a decision to keep it).
- `ai_not_configured` is already in `src/lib/api/error.ts` (line 165). Its message copy may be missing.
- `src/lib/ai/failure.ts` maps `ai_*` codes to 422 (key/quota) or 502 (`ai_unavailable`, `ai_bad_output`).

**Recommendations**

1. **API client.** Generalize `call` to take `(path, init, parse)`. Add `listModels({provider, apiKey?})` and `testConnection({provider, model, apiKey?})`.
   - Send the key only in the POST body (R3). Never put it in a URL.
   - `listModels` returns `{models: AiModelOption[], source: "live"|"curated"}`. Parse it defensively with a lib validator, not an `as` cast.
   - `testConnection` returns `{ok:true}` or a code.
   - Add the same `ApiAccessError` mapping, and test it in `ai-settings-api.test.ts` with a fake fetcher.

2. **State.** Don't overload `status`. Add independent sub-states to `AiForm`:
   - `models: {options: AiModelOption[]; source: "curated"|"live"; status: "idle"|"loading"|"error"; errorCode}`.
   - `test: {status: "idle"|"testing"|"ok"|"error"; code}`.
   - Add pure helpers: `modelOptions(form)` (options plus the stored model, with label = id), `runLoadModels`, `runTest`, and `canTest` / `canLoadModels`.
   - `canTest` is true when a model is set and either a key is typed or `saved.configured && !needs_reentry` with the same provider.
   - `selectProvider` resets models to curated and clears test and model results. Typing a key or choosing a model clears the test result, because a stale "Works" is misleading.
   - Keep `apiKey` on failure and success of models/test. Save and Remove still clear it (as `initialForm` does). Update the "Only ever in component state; cleared after every response" comment. Add a test that `runLoadModels` and `runTest` preserve `apiKey`.

3. **Container.** Reuse the `busy`/`run` gate so test, load, save and remove can't overlap. Guard against stale responses: if provider or key changed during the call, drop the result. Do this with a request counter or by comparing the request provider to the current one. Provider is the minimum.
   - Disable the picker, Save and Test while any job runs.

4. **View.**
   - Add a "Load models" button next to the model select. Label it "Refresh" if there is no typed or stored key.
   - Add a "Test connection" button with `aria-busy` and the label "Testing…".
   - Add a result line with its own `role="status"` for success and `role="alert"` for failure, separate from the Save footer. Use `aria-live=polite` and keep the element mounted even when empty, so announcements fire reliably.
   - Show a source hint, "Showing the built-in list", when `source === "curated"`. Show an inline note if the live list failed. The curated fallback is not an error.
   - The empty state is the stored model only. Keep the select non-empty.
   - Disable controls with the real `disabled` attribute and keep focus on the pressed button afterwards. Don't use color alone for ok/fail (add text).
   - Add no new focus traps.

5. **Copy** (`ai-settings.ts`): `loadModels`, `loadingModels`, `modelsLive`, `modelsCurated`, `modelsFallback`, `test`, `testing`, `testOk`, `testNoKey` (hint when nothing can be tested), and error messages for `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_not_configured`. Check that `apiErrorMessage` covers the `ai_*` codes. If it doesn't, add them in `copy/api`.

6. **Tests (light Vitest).**
   - State tests: `canTest` truth table, provider-change reset, key preserved, `runTest` ok/err, `runLoadModels` fallback and source.
   - View tests: render each state with props and check the roles and disabled flags.
   - API tests: body shape with no key in the URL, error-code mapping.
   - Skip full container tests, matching the existing pattern.

**Risks**
- The ticket's key-retention exception raises the chance of the key leaking through React DevTools or a re-render. It is acceptable, but make sure the key is never logged or placed in a URL.
- A late 401/403 would trigger the `apiFetch` re-send (R7). That is server-side: `withAuth` only, before any provider call. The test route is not a write, so a repeat is only a cost issue.
- The Test button can drive provider usage because there is no rate limiter. The ticket says to propose one as a follow-up only.
- Gemini model facts are unverified. The source label and the curated fallback must make a wrong live list non-fatal.
- A stale async result could overwrite a newer provider's options. Guard against it (see Recommendation 3).

**Open questions (default)**
1. Should Test connection use the typed key first, then the stored key? Default: yes. Disable it with a hint when neither exists, or when the stored key is for a different provider.
2. Does Save still require a typed key after a successful test? Default: yes, there is no change to `canSave`, because the key is write-only.
3. Should models auto-load when the provider changes or the page opens? Default: no. Load only on button press, and show the curated list at first (fewer provider calls).
4. Should the model options show labels? Default: show `label (id)` only when the label differs from the id. Keep the value as the id.
5. Should a failed live list show an error or a quiet note? Default: a quiet note, because the route returns 200 with `source: "curated"`.
6. Does the test result need to persist across Save? Default: no. Clear it on any change, and after Save show only "Saved."
