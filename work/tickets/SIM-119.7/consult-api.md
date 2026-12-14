# Consult — api-platform-engineer — SIM-119.7

**Consult SIM-119.7 (POST /api/rooms/plan-suggest)**

Findings
- Existing size route (`src/app/api/rooms/[id]/layout/ai/size/route.ts`) is JSON-only (`readJson`, cap 2,000×4+256). Its order is: id check, body parse (400), pool (503), `takeAiCall(...,"size")` (429), then `suggestRoomSize`.
- `PUT plan-image` uses `readBytes(req, PLAN_IMAGE_LIMITS.maxBytes, PLAN_IMAGE_TYPES)`. It maps `too_large` to 422 `image_too_large` and everything else to 422 `image_invalid`. It then runs `validateStaticImage` and only after that touches the pool. There is no 400 on that path.

Contract (recommended): raw image body plus the prompt in a header
- `POST /api/rooms/plan-suggest`, `Content-Type: image/png|image/jpeg`, body is the raw bytes (at most 2 MB, as in `PUT plan-image`). This reuses `readBytes` and the `Content-Length` pre-check, so oversize bodies are refused without being read.
- The prompt goes in `X-Prompt` as `encodeURIComponent(prompt)`, so non-ASCII text survives. The server decodes it, then runs the same prompt validator as `parseAiPromptBody` (1–2,000 code points). 2,000 code points can reach about 6 KB percent-encoded, and header limits (Node defaults to 16 KB total) are tight. If you reject this, the only other option is multipart.
- Do not use base64 JSON. It adds about 33% to the size, needs a bigger `readJson` cap (about 2.8 MB), and holds a second copy in memory.
- Do not use multipart. The repo has no multipart parser, so it would add a new dependency and a new attack surface.
- Reject a prompt header over a cap of about 8 KB before decoding. A bad percent-encoding or a prompt outside 1–2,000 gives 400 `invalid_request` with `field: "prompt"`.

Order (R7: auth comes only from `withAuth` with `tier: "admin"`)
1. `readBytes`: 422 `image_too_large` or `image_invalid`.
2. `validateStaticImage` plus the metadata strip: 422 (`v.code`).
3. Prompt parse: 400 `invalid_request`. Because the header is cheap to check, you could also do this before reading the body. That would be fine, but the image 422s must still come before the pool, limiter and provider.
4. Pool check: 503 `unavailable`.
5. `takeAiCall(...,"size")` and the lease: 429 `ai_rate_limited` with `Retry-After`.
6. Reserve a room id (`randomUUID`), then call the shared step 0–1 core with the bytes. The run row is written only here.
7. Failures: step 0 refusal gives 422 `ai_prompt_invalid` (`reason`, `runId`, same shape as the size route). A provider image refusal gives 422 `ai_image_unsupported`. Other failures use `apiError(r.status, r.code)`.
8. Success: 200 with `Cache-Control: no-store`.

Response
`{ runId, roomId, imageSha256, code, name, codeTaken, w, h, adjusted?, summary, degraded? }`. Code and name are `""` when they are invalid. Add `readAiPlanSuggestResponse` in `src/lib/layout-ai/api.ts`, in the same style as `readAiSizeResponse`.

Idempotency
The call is not idempotent. Each call reserves a new room id, writes a run row and counts toward the limit. Do not add an Idempotency-Key. The limiter lease already caps concurrency. Document that clients must not auto-retry. A retry on a late 401/403 is not a problem because auth is checked before any side effect.

Tests
- Unit: prompt header decode (empty, 2,001 code points, bad percent-encoding, multibyte), suggestion cleaning (invalid, taken, valid), step 1 schema with code and name.
- Route: wrong content type, empty body, oversize (declared and streamed) and a corrupt image each give 422 with no pool call, no limiter call and no provider call. A non-admin gets 403.
- DB:
  - A run row against the reserved id, audit `newRoom: true`, and a limiter row.
  - The 31st call in an hour gives 429 with `Retry-After`.
  - A third concurrent call gives 429.
  - Another org cannot read the run.
  - No image bytes appear in any table or log, and the sha256 matches.
  - Step 0 refusal and image refusal give the right 422 codes.
  - `codeTaken` is true for a code already used in the org.

Risks and open questions
- Header size limits on the prompt. Confirm Next's and the proxy's limit, or fall back to multipart.
- `readBytes` returns `type` for a bad content type, which `PUT` maps to `image_invalid`. Keep that mapping.
- Does the metadata strip change the sha256? Hash the stripped bytes, consistently with `PUT plan-image`.
