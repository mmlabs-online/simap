# Implementation log - SIM-119.6c

## Attempt 1

### Files touched
- `src/server/ai/types.ts`: `AiImage`, `AiJsonRequest.image?` (port gains optional image).
- `src/server/ai/request.ts`: image assertions, `MAX_IMAGE_BYTES` (5,000,000), `isImageRefusal`, `imageAwareClassify` (shared refusal detection).
- `src/server/ai/anthropic.ts`: image block before the text; wrapped classifier for `generateJson`.
- `src/server/ai/gemini.ts`: `inlineData` part before the text; wrapped classifier for `generateJson`.
- `src/lib/ai/failure.ts`: code `ai_image_unsupported` (422 by default), reason `image_unsupported`.
- `src/lib/api/error.ts`: `ai_image_unsupported` in `API_ERROR_CODES`.
- `src/ui/copy/api.ts`: copy line.
- Tests: `src/server/ai/anthropic.test.ts`, `gemini.test.ts`, `request.test.ts`, `src/lib/ai/failure.test.ts`.

### Tests added / changed
- anthropic/gemini: image shape (png/jpeg, rest of body unchanged), image refusal, no-image/unrelated 400 stays `bad_request`, bytes never in logs/results/console.
- request: `assertGenerateRequest image` (gif, webp, array, empty, oversize, non-Uint8Array, null), `isImageRefusal` table.
- failure: `ai_image_unsupported` is 422.

### Check results
- pnpm format:check: all files correctly formatted
- pnpm typecheck: clean
- pnpm check:layers: 2281 files, no violations
- pnpm test: 9359 passed | 7 skipped (before the final models.ts fix; ai/lib-ai subset re-run after: 196 passed)

### Out-of-plan files
- `src/server/ai/models.ts`: typecheck failed because `FallbackReason` does not include the new code; `listModelsWithFallback` maps `ai_image_unsupported` to `ai_unavailable` like `invalid_model` (list never returns it).

### Follow-ups
- Refusal text patterns are UNVERIFIED against live providers (D202): HTTP 400 and `error.message` matching "not support/unsupported/not enabled/does not accept" near "image/vision/modalit" (either order). Fallback is `ai_unavailable/bad_request`.
- Dialog mapping and hint for `ai_image_unsupported`: SIM-119.6e.

### Scope self-check
Only plan files plus `models.ts` (above). No route, DB, or dialog changes.
