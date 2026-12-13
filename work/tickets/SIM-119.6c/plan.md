Status: READY

# Plan — SIM-119.6c: Image input in the AI provider adapters

## Scope summary
Quotes (docs/spec-v1.md, LAY-08 Phase 2 "Providers" bullet, lines 936-941):
> Through the existing REST adapters (D112: no SDK, no new host, no new env): a Claude Messages image content block (base64 source with media type) and a Gemini `inlineData` part. The provider port's JSON request gains an optional image (media type + bytes). The model picker is unchanged. When the provider refuses the image (for example a text-only model), the run answers 422 `ai_image_unsupported` (a new AI failure code, reason `image_unsupported` from the fixed allowlist, recorded as `provider_error`) and the dialog suggests another model or unchecking the image. Image bytes never reach logs (fixed codes only, §8).

OQ-236 (spec line 3940, answered by D200 at its default): "the model picker is unchanged; a provider refusal of the image becomes 422 `ai_image_unsupported` (new AI failure code, reason `image_unsupported`) with a hint to pick another model or uncheck the image."

Ticket scope: `AiJsonRequest` gains an optional image (`image/png` / `image/jpeg` + bytes, at most one); Claude image block before the text; Gemini `inlineData` part before the text; new 422 `ai_image_unsupported` / reason `image_unsupported`, copy in `src/ui/copy/`; bytes never in logs.
Out of scope (ticket): loading the room image and using it in steps 0-2 (SIM-119.6d); model picker changes. The dialog hint ("suggests another model or unchecking the image") belongs to the dialog ticket SIM-119.6e, not here.

Already true, no change needed: `generate.ts:138` records any `res.code` as `provider_error`, so the new code is recorded as `provider_error` automatically.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Request with an image produces the Claude and Gemini shapes (image first, then text); without one, requests are unchanged | `anthropic.test.ts › sends an image block before the text`, `gemini.test.ts › sends an inlineData part before the text`; the existing "sends the verified request shape" tests (unchanged expectations) cover the no-image case |
| 2 | Provider refusal of the image maps to 422 `ai_image_unsupported`, reason `image_unsupported` | `anthropic.test.ts › image refusal`, `gemini.test.ts › image refusal` (fetch mocked 400 with refusal text) → `{ok:false, code:"ai_image_unsupported", reason:"image_unsupported"}`; `failure.test.ts` asserts `aiFailureStatus("ai_image_unsupported") === 422` and the code is in `API_ERROR_CODES` |
| 3 | Request assertions refuse more than one image or another media type | `request.test.ts › assertGenerateRequest image` (throws for array of images, `image/gif`/`image/webp`, empty or non-`Uint8Array` bytes, oversize) |
| 4 | No image bytes or base64 appear in logs or error messages | tests with a sentinel byte pattern: failing calls (400 refusal that echoes the base64, network error, assertion error) assert `JSON.stringify(logs)`, the result and `console.*` spies contain neither the base64 string nor the raw bytes |
| 5 | All checks pass | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` |

## Ming verification after merge
None. (No UI change; a real image call against Claude/Gemini happens with SIM-119.6d/6e. The refusal wording match below is unverified against live providers; Ming may try a text-only model once SIM-119.6e lands.)

## Files to create / modify
No file matches a High path in `.github/risk-tiers.yml` (tests are Low; the rest default to Medium).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/ai/types.ts` | Add self-contained `AiImage = { mediaType: "image/png" \| "image/jpeg"; bytes: Uint8Array }`; `AiJsonRequest.image?: AiImage` | port gains optional image | no |
| `src/server/ai/request.ts` | `assertGenerateRequest`: reject non-single/array image, other media type, non-`Uint8Array` or empty bytes, bytes over `MAX_IMAGE_BYTES` (5,000,000, backstop; Claude's own per-image limit is 5 MB). Add `isImageRefusal(status, body)` and `imageAwareClassify(req, classify)` helper; error messages are fixed strings (no bytes) | assertions + refusal detection shared by both adapters | no |
| `src/server/ai/anthropic.ts` | `message()` takes optional image; content becomes `[ {type:"image", source:{type:"base64", media_type, data}}, {type:"text", text:user} ]` only when an image is given, else unchanged string; wrap `classify` for `generate` with an image | Claude shape | no |
| `src/server/ai/gemini.ts` | `body()` takes optional image; parts become `[ {inlineData:{mimeType, data}}, {text:user} ]` only with an image; wrap `classify` likewise | Gemini shape | no |
| `src/lib/ai/failure.ts` | Add `"ai_image_unsupported"` to `AI_FAILURE_CODES` (maps to 422 via the existing `aiFailureStatus` default) and `"image_unsupported"` to `AI_FAILURE_REASONS` | new code and reason | no |
| `src/lib/api/error.ts` | Add `"ai_image_unsupported"` to `API_ERROR_CODES` (compile-time check in failure.ts requires it) | code must be an API error code | no |
| `src/ui/copy/api.ts` | Add `ai_image_unsupported` entry (the table `satisfies Record<ApiErrorCode, string>` forces it), e.g. "This AI model cannot read images. Choose another model or leave the floor plan image out." | copy | no |
| `src/server/ai/anthropic.test.ts`, `gemini.test.ts`, `request.test.ts`, `src/lib/ai/failure.test.ts` | New tests (below) | R5 | no (Low) |

Not touched on purpose: `src/lib/layout-editor/ai-dialog.ts`, `src/ui/copy/layout-ai.ts` and their tests (dialog mapping/hint = SIM-119.6e; an unmapped code falls to `unknown` there, and `ai-dialog.test.ts` expects unknown codes to map to `unknown`, so nothing breaks).

## Data model / migration
None.

## API contract
None. (`ai_image_unsupported` is a new 422 code a later route can return; no endpoint changes in this ticket.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `anthropic.test.ts › sends an image block before the text` | body `messages[0].content` equals `[{type:"image",source:{type:"base64",media_type:"image/png",data:<b64>}},{type:"text",text:"usr"}]`; jpeg variant; rest of body identical to the no-image shape |
| `anthropic.test.ts › no image: content stays a plain string` | unchanged request (existing test stays as is) |
| `anthropic.test.ts › image refusal maps to ai_image_unsupported` | 400 `invalid_request_error` with a "does not support image input" message and an image in the request → code `ai_image_unsupported`, reason `image_unsupported`, log entry has only fixed fields; same 400 text without an image in the request stays `ai_unavailable/bad_request`; unrelated 400 with an image (e.g. "invalid image data", "max_tokens too large") stays `ai_unavailable/bad_request` |
| `gemini.test.ts › sends an inlineData part before the text` | `contents[0].parts` equals `[{inlineData:{mimeType,data}},{text:"usr"}]` |
| `gemini.test.ts › image refusal maps to ai_image_unsupported` | 400 `INVALID_ARGUMENT` "Image input modality is not enabled for models/…" → new code; unrelated 400 stays `bad_request`; no image → unchanged |
| `request.test.ts › assertGenerateRequest image` | accepts png and jpeg; throws for `image/gif`, `image/webp`, an array of two images, empty bytes, bytes over the cap, bytes that are not a `Uint8Array`; thrown message contains no base64 or bytes |
| `request.test.ts › isImageRefusal` | table of refusal texts (Claude, Gemini) vs non-refusal 400 texts, non-object bodies |
| `anthropic.test.ts` / `gemini.test.ts › image bytes never reach logs, results or console` | sentinel bytes; error body echoing the base64; network failure; assertion throw; checks logs, result, `console` spies |
| `failure.test.ts › ai_image_unsupported is 422` | extend the table; existing "every code maps to 422/502 and is an API code" loop covers the registration |

## Approach
1. `types.ts`: add `AiImage`, `AiJsonRequest.image`. Keep it independent of SIM-119.6's storage validator (media type + bytes only).
2. `failure.ts` + `error.ts` + `copy/api.ts`: register the code and reason (R7: 422, not an auth code).
3. `request.ts`: image assertions (programmer error → throw with fixed message), `MAX_IMAGE_BYTES`, and `isImageRefusal`: true only for HTTP 400 with `error.message` (Claude) / `error.message` (Gemini, `status: INVALID_ARGUMENT`) matching a narrow pattern of "not support / not enabled / unsupported" near "image / vision / modality". The text is used only for matching and is never returned or logged. `imageAwareClassify(req, classify)` returns the refusal classification only when `req.image` is set, else defers to the provider classifier. `classifyAnthropic` / `classifyGemini` keep their signatures.
4. Adapters: build the content/parts with `Buffer.from(bytes).toString("base64")` inside the body builder only (no variable that is logged); pass the wrapped classifier to `callProvider` in `generateJson` only. `testConnection` and `listModels` untouched.
5. Tests as above; run `pnpm format`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`.
Rules: D112 (no SDK/host/env, so no `.env.example`), R1 (all in `src/server/ai` + `lib`), R3 (no secrets/bytes in logs), R4 (no dialog/route changes), R5 (tests).

## Specialist input used
None (fast lane, no consult). The ticket's architect note (base64 about +33 % on the wire; Claude downscales above about 1,568 px / 1.15 MP) is not acted on here: downscaling and size limits belong to storage (SIM-119.6); this ticket only adds the 5 MB backstop in the technical notes' "consider a guard". The existing `MAX_BYTES.generate` (1 MB) is a response cap and is unaffected.

## Assumptions
- Provider refusal wording is unverified (like the Gemini "G" assumptions already in `gemini.ts`). Detection is heuristic: HTTP 400 plus message text. If providers word it differently, the run falls back to `ai_unavailable/bad_request` (safe, not a leak). Record the exact patterns in `impl-log.md` as UNVERIFIED.
- `MAX_IMAGE_BYTES = 5_000_000` is a guard value chosen from Claude's per-image limit; SIM-119.6's validator may set a stricter limit and this backstop does not conflict with it.
- Overlap with SIM-205 (per-org limits, `ai_rate_limited`) is likely in `src/lib/ai/failure.ts` (codes list, `aiFailureStatus` where 429 would be added), `src/lib/api/error.ts` (`API_ERROR_CODES`), `src/ui/copy/api.ts` and `src/lib/ai/failure.test.ts`. Both add one array entry each and one copy line; expect a trivial rebase conflict in whichever merges second, and keep my additions as a single separate line to minimize it. No overlap expected with SIM-119.6 (storage, `src/lib/validate/`, DB); `AiImage` is defined locally in `src/server/ai/types.ts`.
- The dialog does not yet map `ai_image_unsupported` (shown as `unknown`); acceptable because no caller sends an image until SIM-119.6d/6e.

## Blocking questions
None.

## Split proposal
None. Estimated about 250 changed lines including tests.
