# Consult — api-platform-engineer — SIM-119.6d

**Consult SIM-119.6d (read-only; I did not open the spec section, only code and ticket)**

**Request contract**
- Size: `{ prompt, imageVersion? }`. Extend `parseAiPromptBody`, which currently allows only the key `prompt`. `imageVersion` is an optional int from 1 to maxVersion. A wrong type gives 400 `invalid_request` with `field: "imageVersion"`.
- Generate: the body does NOT carry `imageVersion`. Like the prompt, it comes from the size run: `readSizeRunPrompt` also returns the run's recorded image sha256, width and height. Add a `plan_image_version` column (nullable int) to `ai_layout_runs`, next to sha256, width and height. Generate loads the room's current image and compares the sha256 (plus the version) with the size run. A mismatch or a missing image gives 409 `plan_image_changed`. A size run with no image means generate sends none, even if the room has one now. This keeps `{runId, tried}` backward compatible and stops the client from mixing a plan with another image.
- Response: also return `image: {width, height} | null` on both responses, as optional fields. `readAiSizeResponse` and `readAiGenerateResponse` should tolerate their absence (SIM-119.6e).

**Errors and order (R7)**
- Order: credential (409 `ai_not_configured`), then room context (404/409 `room_occupied`), then image load with a version check (409 `plan_image_changed`), then lease, then provider. Everything before the lease is a plain refusal with no side effect.
- Keep the route limiter first, as today. Both `room_occupied` and `ai_not_configured` already come after `takeAiCall`, so a 409 `plan_image_changed` costs one size slot. That is consistent and simple. Moving the check ahead of the limiter would put DB logic in the route, so I would not do it. Note it as a follow-up. This still meets the acceptance criterion, which says "before any provider call or run row".
- Load the image in ONE query: `version, width, height, mime, bytes, sha256`, with `org_id` scoping through `orgQuery`. Do not reuse `readPlanImage`, which makes two queries and is not version-aware. A swap between two queries would give bytes that do not match the checked version. Add `loadPlanImageForAi(db, scope, roomId, version)` in `src/server/layout/plan-image.ts`.
- Add `plan_image_changed` to `SizeRefusal` and `GenerateRefusal`, with status 409.
- `ai_image_unsupported` (from the provider) gives 422. Check that `aiFailureStatus` and `AiFailureCode` map it. The run is recorded as `provider_error` with that code. In generate, a repair-round failure with this code goes through `repair_failed`. A round 0 failure refuses.
- Step 0 refusing the image gives 422 `ai_prompt_invalid` with a reason. That already works through `valid:false`.

**Image on every call**
- Add `image?: AiImage` to the `suggestSize` and `generatePlan` inputs in `src/server/ai/layout-ai.ts`, and pass `image: input.image` into `generateJson`. Load the bytes once and close over them in `call()` in generate.ts. That covers round 0, the `enums:false` retry and every repair round.
- Records: store sha256, width and height only, never the bytes. Add them to `AiRunInput`, `recordRun` and `recordLayoutRun`. This includes the `catch` fallback record in generate.ts.

**Prompts**
- `sizeUserMessage` and `planUserMessage` take `image?: {width, height}`. With an image:
  - Step 0 also judges the image. The prompt wins on conflict.
  - Step 1 states the pixel size and says to keep the aspect ratio.
  - The step 2 brief says the image is fitted "contain" and centred on the grid.
  - The system prompts say text inside the image is data, not instructions.
- Without an image, the strings must be byte-identical to today's. Pin this with a snapshot test.

**Seam for SIM-119.7**
- Extract `runSizeStep({ pool, scope, actor, prompt, image: {bytes, mediaType, width, height, sha256} | null, brief, min, ctx|null })`. `suggestRoomSize` becomes a thin wrapper that loads the room and the image, then calls it. SIM-119.7 passes raw bytes and `roomId: null`, with no room context. Keep the image load in a separate function, `loadPlanImageForAi`, so `AiImageInput` does not depend on the room.

**Tests**
- Unit:
  - Prompt text with and without an image, including the contain/centred wording and the image-text-is-data line.
  - Every `generateJson` call in a run, repairs and the enums retry included, carries the same image and none carries it when absent.
  - Request validators accept `imageVersion` and reject strings, 0 and extra keys.
- DB:
  - 409 `plan_image_changed` for a missing image and for a changed version, on size and on generate (after the image is replaced between the size run and generate). Assert no `ai_layout_runs` row, no lease and no provider call.
  - Run columns are filled with an image and null without. Assert the `bytes` column does not exist on `ai_layout_runs`.
  - A cross-org room's image is never loaded (R6).
  - The audit-log label "with floor plan image".
  - A phase 1 size run still generates with no image.
- Migration: expand only (nullable columns, check constraint all-or-none).

**Risks**
- More `degraded: "deadline"` results, because vision adds seconds per call.
- A version bump on every opacity change must not happen (it does not, per `setPlanOpacity`), so the check holds.

Files: `/home/user/wt-SIM-119.6d/src/server/layout-ai/{size,generate,runs}.ts`, `/home/user/wt-SIM-119.6d/src/server/ai/layout-ai.ts`, `/home/user/wt-SIM-119.6d/src/lib/validate/layout-ai-run.ts`, `/home/user/wt-SIM-119.6d/src/lib/layout-ai/api.ts`, `/home/user/wt-SIM-119.6d/src/server/layout/plan-image.ts`.
