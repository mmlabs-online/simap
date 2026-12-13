## Attempt 1 — 2026-12-13
Verdict: PASS

Reviewed head a09a8e7c against origin/main.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, 2397 files formatted correctly.
- `pnpm typecheck`: exit 0 (route types generated, tsc clean).
- `pnpm check:layers`: exit 0, "2281 files, no violations".
- `pnpm test`: exit 0, Test Files 897 passed | 1 skipped (898); Tests 9359 passed | 7 skipped (9366). This matches impl-log.md.

### Acceptance criteria
- [x] A request with an image produces the Claude and Gemini shapes (image first, then text); without an image the requests are unchanged. Evidence: `src/server/ai/anthropic.ts:55-80` (content is the plain string when there is no image, otherwise `[image base64 block, text]`) and `src/server/ai/gemini.ts:40-65` (`[inlineData, text]` only when an image is given). Tests: `anthropic.test.ts › anthropic image input › sends an image block before the text` and `gemini.test.ts › gemini image input › sends an inlineData part before the text`. Both cover png and jpeg and assert that the rest of the body equals the no-image body. The existing request-shape tests pass with unchanged expectations.
- [x] A provider refusal of the image maps to 422 `ai_image_unsupported` with reason `image_unsupported`. Evidence: `src/server/ai/request.ts` `isImageRefusal` / `imageAwareClassify` (HTTP 400 plus `error.message` text, D202); the adapters use the wrapped classifier only in `generateJson` (`anthropic.ts:102`, `gemini.ts:94`). The status is 422 through `aiFailureStatus` (`src/lib/ai/failure.ts`, default branch); code and reason are registered in `src/lib/ai/failure.ts:10,35` and `src/lib/api/error.ts:171`. Tests: `image refusal maps to ai_image_unsupported` (both adapters, including the fixed-field log entry), `the same 400 without an image, or an unrelated 400, stays bad_request`, the `request.test.ts › isImageRefusal` table, and `failure.test.ts` (422). It is recorded as `provider_error` through the existing `generate.ts` path, as the plan says.
- [x] Request assertions refuse more than one image or another media type. Evidence: `src/server/ai/request.ts:130-144`, called from `anthropic.ts:87` and `gemini.ts:79` before any fetch. Test: `request.test.ts › assertGenerateRequest image` covers gif, webp, an array of two, empty bytes, oversize bytes (MAX_IMAGE_BYTES + 1), bytes that are not a Uint8Array, and null. Each case asserts that the message has no bytes in it.
- [x] No image bytes or base64 appear in logs or error messages. Evidence: `failure()` logs only fixed fields (`request.ts:104-116`); the refusal text is matched and then dropped; the assertion messages are fixed strings. Tests: `image bytes never reach logs, results or console` in both adapter suites (a 400 body that echoes the base64, a network error that throws the base64, an assertion throw, with console spies).
- [x] All checks pass (see above).

### Issues
None.

### Deviation: `src/server/ai/models.ts`
`listModelsWithFallback` (models.ts:24) now maps `ai_image_unsupported` to `ai_unavailable`, the same way it maps `invalid_model`. This change is needed: `FallbackReason` is a closed union and the ternary falls through to `r.code`, so adding a new `AiFailureCode` breaks typecheck without it. The change is minimal (one condition). It cannot change behaviour, because `listModels` never sends an image and so never returns this code. It is justified under "Out-of-plan files" in impl-log.md. Accepted.

### Rules (CLAUDE.md)
No violations found. R1: all changes are in `src/server/ai` and `src/lib`, and check:layers is green. R2: no schema change. R3: no env, no secrets; bytes are kept out of logs. R4: the dialog mapping is left for SIM-119.6e as planned, and the only out-of-plan file is the justified models.ts change. R5: new logic is tested. R6: no org data touched. R7: the new code is a 422 domain refusal, not an auth code.

### Blockers from review agents
None.

### Nits (do not block)
- `REFUSAL_B` (`request.ts`) would also match a 400 such as "image format not supported". The client-side media type assertion makes this unlikely, and a misclassification still gives a 422 with a reasonable hint, so it is harmless.
- `MAX_IMAGE_BYTES` (5,000,000) is decimal, while Claude's documented 5 MB limit applies to the base64 payload. This backstop is loose; SIM-119.6 storage limits are expected to be stricter.

### Follow-ups (out of scope)
- The refusal wording has not been checked against live Claude or Gemini (D202, impl-log). Check it when SIM-119.6d/6e make a real image call with a text-only model.
- Dialog mapping and the "pick another model / uncheck the image" hint for `ai_image_unsupported`: SIM-119.6e.

### Ming verification after merge
None (no UI change).
