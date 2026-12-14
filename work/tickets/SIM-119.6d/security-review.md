# Security review — SIM-119.6d

## Security review: SIM-119.6d (worktree /home/user/wt-SIM-119.6d, branch ticket/SIM-119.6d)

Verdict: **no 🔴 or 🟡 findings.** This was a read-only review. I ran nothing and did not open any .env* file. I read: both migrations, `src/server/layout/plan-image.ts`, `src/server/layout-ai/{size,generate,runs}.ts`, `src/server/ai/{layout-ai,prompts}.ts`, both route files, `src/lib/validate/layout-ai-run.ts`, the log and catch paths in `src/server/ai/request.ts` and `src/server/http/with-auth.ts`, and the `loadPlanImageForAi` tests. I only grepped the test files; I did not read them all.

### Findings

**Cross-org image loading (R6): passes**
- 🟢 `src/server/layout/plan-image.ts:141-143`: `loadPlanImageForAi` is one `orgQuery` filtered on `org_id = $1 and room_id = $2 and version = $3`. A missing image, a different version and another org's room all return `null`, which gives the same 409 `plan_image_changed`, so the response doesn't reveal which case it was. The cross-org case is tested at `src/server/layout/plan-image.db.test.ts:266`.
- 🟢 `src/server/layout-ai/runs.ts:151-154`: `readSizeRun` is scoped by org, run id, room, actor, `step='size'`, `outcome='ok'` and the 24 h window, so a foreign run id gives the same `null` as a missing one.
- 🟢 `src/server/layout-ai/generate.ts:89-98`: the generate step uses the image only if its sha256 matches the size run's (`img.sha256.equals(sizeRun.image.sha256)`). A swapped image therefore can't be sent under an earlier run's approval, and re-uploading identical bytes still works.

**Image bytes or keys leaking: none found**
- 🟢 `src/server/layout-ai/size.ts:83` and `generate.ts:124,277`: the run record copies only `{sha256, width, height}` (generate uses `sizeRun.image`, which comes from the DB with no bytes). `size.ts:149` passes the whole `PlanImageForAi` (including `bytes` and `version`) into `runSizeStep`, but only explicit fields are picked from it.
- 🟢 `src/server/layout-ai/runs.ts:60-62` puts only the sha, width and height in `$11..$13`. `runs.ts:79` puts only `image: true` in audit meta.
- 🟢 `src/server/ai/layout-ai.ts:46`: `toAiImage` cuts what goes to the provider down to `{mediaType, bytes}`. The prompt text gets only the pixel size and fit numbers (`prompts.ts:43,93-94`).
- 🟢 The response bodies (`size.ts:166-183`, `generate.ts:248-257`) and the error bodies carry only codes. `request.ts:112-114` logs only the provider, op, code, status and reason. The validation errors at `request.ts:133-142` contain no bytes. `with-auth.ts:115-118` logs only `err.code`, never the message or stack.

**Prompt injection through text in the image: risk is contained**
- 🟢 `src/server/ai/prompts.ts:16-17,25,69`: both image system prompts say image text is data and must not be followed. The user-controlled `prompt` and `briefText` stay inside the neutralised blocks (`prompts.ts:29,39,46,83`). The IMAGE block holds only numbers the server computes, so text in the image can't close a delimiter. These are JSON-schema calls with no tools or function calling, so there's no excessive-agency path. The output goes through `parseSizeSuggestion` or `repairStep`/compile before use, and nothing is written to the layout.
- 🟢 Remaining risk: text in the image can steer the model's free-text fields, namely the size `reason` (returned in the 422 body at `size/route.ts:47-48` and stored), `sizeReason`, and the layout `summary`. These pass through the existing cleaning and the 200-character cut (`runs.ts:31-35`), are shown only to the Admin who uploaded the image, and are rendered as text. It's the same exposure the text prompt already has, so nothing to change. Confidence is medium (this is a judgement, not something I tested); a manual check is enough.

**R7 (401/403 only from the auth wrapper, before side effects): passes**
- 🟢 Both routes use `withAuth(..., { tier: "admin" })` (`size/route.ts:52`, `generate/route.ts:48`). The new image refusal is 409 `plan_image_changed` and happens before the lease and any write (`size.ts:146-150`, `generate.ts:89-98`). After the lease the only possible codes are 409, 422 and 502. Unhandled throws become 500 (`with-auth.ts:118`).
- 🟢 Order note, not an R7 problem: `size/route.ts:36` takes the AI rate-limit slot before the 409 image check. This is already logged as a follow-up in impl-log.

**Migration safety: passes**
- 🟢 `db/migrations/20261214090000_ai_layout_runs_image.sql:12-23`: expand only. It adds three nullable columns with no default (no table rewrite) and one all-or-none check added `NOT VALID`, with `set local lock_timeout = '5s'`. The explicit `is not null` terms close the gap where a CHECK would pass on NULL. The 1..2048 size bounds and `octet_length = 32` match the `room_plan_image` constraints (`20261213150000_room_plan_image.sql:30,32`), so a stored image can't produce a run insert the check rejects.
- 🟢 `db/migrations/20261214090100_ai_layout_runs_image_validate.sql:5-8`: a separate `VALIDATE CONSTRAINT` with a lock timeout. It takes a SHARE UPDATE EXCLUSIVE lock, so run inserts continue during the scan. The previous image's insert names its columns, so it is unaffected.

**Input validation: passes**
- 🟢 `src/lib/validate/layout-ai-run.ts:30-33`: `imageVersion` must be an integer from 1 to 2^31-1. An explicit `null` or any non-integer gives 400 `field: imageVersion`. The allowed keys are a strict whitelist (`:40`, `:66-67`).

### Follow-ups (out of scope)
- 💭 The provider adapters (the parts of `src/server/ai/*` this ticket didn't change) were not re-read. A short future check that no adapter ever includes the outgoing request body in an error object or log would complete the "bytes never leak" guarantee across the whole path.
- 💭 There is already a follow-up for the pre-limiter `plan_image_changed` check (`src/app/api/rooms/[id]/layout/ai/size/route.ts:36`).
