# Security review — SIM-119.6c

## Security review: SIM-119.6c (image input for the AI provider adapters)

I only read the code. I ran nothing and did not open any .env* file.

**Verdict: no blockers.** No image bytes, base64 text, API keys or provider error text reach logs, results, thrown errors or client bundles. The changes keep to R7: the new code returns 422 and never 401/403.

### Findings

🟡 **The image size limit is measured on raw bytes, but Claude's 5 MB limit probably applies to the base64 text.** At `/home/user/wt-SIM-119.6c/src/server/ai/request.ts:19-20`, `MAX_IMAGE_BYTES = 5_000_000` is checked against `img.bytes.byteLength` (`request.ts:141`). Base64 makes data about 4/3 larger, so a raw image between about 3.75 MB and 5 MB passes our check and is sent. The encoding happens at `/home/user/wt-SIM-119.6c/src/server/ai/anthropic.ts:73`.
- **Risk:** Anthropic would refuse it with a 400 like "image exceeds 5 MB maximum". That text does not match the refusal patterns, so `classifyAnthropic` (`anthropic.ts:33`) reports `ai_unavailable/bad_request` (502). The user is told the provider is down when the real problem is the image size. This hurts reliability and the user message; it is not a data leak.
- **Caveat:** I have not checked against Anthropic's docs whether the limit counts base64 or raw bytes. This is the same kind of unchecked wording as D202.
- **Fix:** set the limit on raw bytes so the encoded size stays under 5 MB, e.g. `MAX_IMAGE_BYTES = 3_750_000`, or check `Math.ceil(n / 3) * 4 <= 5_000_000`. Update the comment and the oversize test at `request.test.ts:155` to match. Gemini's limit for inline data is roughly 20 MB per request, so either value works there.

🟢 **The image type is taken from what the caller declares; the bytes are not checked.** `request.ts:135-139` checks only the `mediaType` string and that the bytes are a non-empty `Uint8Array`. It does not check the PNG or JPEG file signature. A mismatch only causes a provider 400, which becomes `bad_request`; nothing leaks. This is fine as a backstop, as long as the future route that takes uploads checks the file signature first. The `image_invalid` / `image_not_supported` codes suggest the existing upload code already does this. Put that in the plan of the ticket that wires the image into a route.

🟢 **The refusal patterns are broad and can mislabel other image errors.** At `request.ts:155-157`, `REFUSAL_B` also matches messages like "image format not supported", and `REFUSAL_A` matches Gemini's "Unsupported MIME type: image/…". Those become `ai_image_unsupported`, with copy telling the user the model cannot read images (`/home/user/wt-SIM-119.6c/src/ui/copy/api.ts:184-185`). That message is misleading but harmless.
- This only applies to requests that carry an image (`imageAwareClassify`, `request.ts:174`), and only to HTTP 400 (`request.ts:164`).
- The provider text is only matched against the patterns. It is never returned or logged, and the result and log `reason` stay inside the fixed list (`/home/user/wt-SIM-119.6c/src/lib/ai/failure.ts:19-37`).
- The patterns cannot cause runaway matching: the gaps are capped at 80 characters, there is no nested repetition, and error bodies are capped at 16 KB (`request.ts:17`).

🟢 **Keys and error text: confirmed not to leak.**
- Keys travel only in headers (`anthropic.ts:43-47`, `gemini.ts:38`), never in the URL.
- `requestJson` returns only the status code and parsed JSON. It turns every exception into a fixed reason and never passes on an error message (`request.ts:92-99`).
- The log entry contains only provider, op, code, status and a reason from the fixed list (`request.ts:112-115`, `types.ts:40-47`).
- Every error thrown by `assertGenerateRequest` is a fixed string. The only value in any of them is a constant, never the bytes (`request.ts:132-143`).
- The tests check that no image bytes, base64 text or key sentinel appear in results, logs, console output or URLs (`anthropic.test.ts:229-246, 345-366`; `gemini.test.ts:170-186, 267-288`).

🟢 **R7: confirmed.**
- `ai_image_unsupported` maps to 422 through `aiFailureStatus` (`failure.ts:39-41`).
- A provider 401/403 still maps to `ai_key_invalid` (422), not an auth code (`anthropic.ts:24`, `gemini.ts:25`).
- In `listModelsWithFallback`, the new code is turned into `ai_unavailable`, so the `FallbackReason` type stays closed (`/home/user/wt-SIM-119.6c/src/server/ai/models.ts:24`).

🟢 **Client bundles and layers: confirmed.** The new client-side pieces are only code strings and UI copy (`failure.ts`, `/home/user/wt-SIM-119.6c/src/lib/api/error.ts:171`, `copy/api.ts:184`). All the adapter files start with `import "server-only"`.

🟢 **Prompt injection through the image: low risk today.** Text inside an image is untrusted content, but here the image goes into a user-role message (`anthropic.ts:62-77`, `gemini.ts:50-63`). The calls attach no tools, and the port says its `unknown` output must be checked with a lib validator (`types.ts:32`). For the follow-up route, keep it that way: no tools, and check the model output against a schema before writing anything to the DB.

### Follow-ups (outside this ticket)
- The ticket that wires the image into a route should check the PNG/JPEG file signature and apply a stricter size limit for storage before calling the port. It should also make sure the port's `AiFailureReason` is never put into `ApiErrorBody.error.reason` (`error.ts:188-189`). That field is meant for the model's short reason on `ai_prompt_invalid`.
- D202: check the real refusal wording from Claude and Gemini, and Claude's per-image size limit (base64 or raw), against the live APIs.
