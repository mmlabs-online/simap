## Attempt 1 — 2026-12-14
Verdict: PASS

### Checks (run by reviewer)
Run on the worktree at f81a77ea.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 2315 files, no violations".
- `pnpm test`: exit 0, "Test Files 911 passed | 1 skipped (912); Tests 9490 passed | 7 skipped (9497)".
- `pnpm build`: exit 0.
- `pnpm schema:check` (local DB): exit 0, "schema check ok".
- `pnpm test:db src/server/layout-ai`: exit 0, "Test Files 4 passed (4); Tests 34 passed (34)". `plan-suggest.db.test.ts` on its own: 9 passed.
- These results match the impl-log's Checks section.

### Acceptance criteria
- [x] **A valid request returns a run id, a reserved room id, the sha256 and cleaned suggestions. Only the run, audit and limiter rows are written.**
  - Code: `src/server/layout-ai/plan-suggest.ts:148-163` builds the response. `roomId` comes from `randomUUID` at `:54` (server-side, after the limiter, before the lease).
  - DB evidence: `plan-suggest.db.test.ts:71` "ok: one run row, one audit row, one size limiter row; nothing else written". It finds no lease, no `rooms` row and no `room_plan_image` row.
  - Route evidence: `plan-suggest-route.test.ts:158` (200 with `no-store`).
- [x] **An invalid image answers 422 before any provider call or run row. Image bytes never appear in the DB, logs or response.**
  - Order in `route.ts`:
    - `readJsonBody` caps the body at `:28-33`. The declared cap is at `read-json.ts:17` and the streamed cap at `read-json.ts:27-29`; both answer 422 `image_too_large`.
    - `parsePlanSuggestBody` handles the 400s, then the image 422s (`:34-39`). It checks the base64 length before the regex and before decoding (`lib/validate/plan-suggest.ts:34-35`).
    - `validateStaticImage` strips metadata (`:40-41`).
    - Only after all of these come `getPool` (`:42`) and `suggestNewRoom` (`:45`).
  - The sha256 is computed over the stripped bytes (`route.ts:44,56`).
  - Route evidence: `plan-suggest-route.test.ts:101` covers a declared oversize, a streamed oversize, a gif, bad base64, a truncated PNG and a 2049 px PNG; `getPool` and `suggestNewRoom` are not called. `:140` shows the EXIF is gone and the sha256 equals sha256(stripped).
  - DB evidence: `plan-suggest.db.test.ts:134` (only `image_sha256` is bytea; no image data in the response) and `:103` (no sha256, base64 or prompt in the audit).
  - Logging: no `console.` was added anywhere in the diff. `plan-suggest.test.ts:160` spies on the console.
- [x] **Suggested code and name pass ROO-01 or come back empty. A used code sets `codeTaken`.**
  - Code: `room.ts` adds `cleanRoomCode` / `cleanRoomName` wrapping the existing validators. `parseNewRoomSuggestion` (`lib/validate/layout-ai.ts`) never returns `bad_output` because of the code or name.
  - The `codeTaken` query uses `orgQuery` (`plan-suggest.ts:70-77`) and is skipped for an empty code.
  - DB evidence: `plan-suggest.db.test.ts:179`. A code used in the same org gives true; the same code in another org gives false; an invalid code gives `""` and false.
- [x] **A step 0 refusal answers 422 `ai_prompt_invalid`. A provider image refusal answers 422 `ai_image_unsupported`.**
  - Unit evidence: `plan-suggest.test.ts:142` (`{reason, runId}`, no roomId) and `:153` (`aiFailureStatus`).
  - Route evidence: `route.ts:63-66`.
  - DB evidence: `plan-suggest.db.test.ts:144` (refused audit rows carry `newRoom` and `roomId` but no `suggest`).
- [x] **Over the size-check limit answers 429 `ai_rate_limited` with `Retry-After`. Another org never sees the run (R6).**
  - Code: `plan-suggest.ts:46-49` calls `takeAiCall(..., "size")`, the shared bucket.
  - DB evidence: `plan-suggest.db.test.ts:191` (the 31st call is refused, with no run row and no provider call) and `:236` (org B's `readSizeRun` returns null and org B has no audit row).
  - Route evidence: `plan-suggest-route.test.ts:158` sets `Retry-After`.
  - The lease counts toward "2 at once": `plan-suggest.db.test.ts:218`.
- [x] **All checks pass.** See Checks above.

Plan-specific items:
- **Admin only through `withAuth`.** `route.ts:26,68` uses `{ tier: "admin" }`. `plan-suggest-route.test.ts:74`: a Manager gets 403 and nothing runs.
- **The AI-setting check comes before the limiter (D204).** `plan-suggest.ts:42-43` comes before `:46`. Evidence: `plan-suggest.test.ts:87` and `plan-suggest.db.test.ts:204` (no `ai_call_log` row).
- **Run row and audit meta match D204.**
  - `runs.ts:79` leaves out `room` when the code is null. `runs.ts:86-91` adds `newRoom`, `roomId` and `suggest`. The entity stays `ai_layout_run` with the run id.
  - `plan-suggest.db.test.ts:103` asserts the exact meta, including the 2×2 size fitted to 3×4.
- **The spec amendment matches D204.** It changes `docs/spec-v1.md` lines 1050-1052 (LAY-08 phase 3) and 1249-1251 (SYS-03). No other spec line still says "entity id is the reserved room id".
- **`runSizeStep` is unchanged for existing rooms.**
  - `size.ts:103,106` spread `newRoom` only when it is set. `size.ts:114-115,132` use `parseSizeSuggestion` and the old record path when `newRoom` is absent.
  - `layout-ai.ts:56-65` picks the new system prompt and schema only for `newRoom` with an image.
  - Evidence: `size.test.ts:464`, `server/ai/layout-ai.test.ts`, and all existing size and generate tests are still green.

Scope: every changed file is in the plan's file table. No High path is touched; `src/server/request/**` and `src/server/layout-ai/**` are not High.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- **R1:** check:layers is clean. The new server file starts with `import "server-only"`.
- **R2:** no schema change.
- **R3:** no logging was added, and the image, prompt and sha256 are kept out of the audit meta.
- **R6:** every new query goes through `orgQuery` or scoped helpers: `codeTaken`, `loadAiCatalogContext`, lease, run, audit and limiter.
- **R7:** 401/403 come only from `withAuth`. Every later refusal is 400/409/422/429/502/503.
- **R4:** stays within the plan.
- **R5:** green checks, and the new logic has unit, route and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/layout-ai/plan-suggest.ts:68` uses the non-null assertion `r.newRoom!`. The `SizeStepResult` type could tie `newRoom` to the new-room input, but this is safe as written.
- `src/lib/validate/plan-suggest.ts:37` uses Node's `Buffer` in lib code. The plan sanctions this (`src/lib/audit/cursor.ts` already does it), but it makes `parseImageField` Node-only if 7c ever wants it in the browser.
- Spec line 1005 says the response returns "the reason". The response has both `reason` and `sizeReason`. This is consistent, but a little loose.

### Follow-ups (out of scope)
- Align the credential-before-limiter order of the existing size route with suggest (already listed in impl-log).
- Production proxy body limit of at least 3 MB (already in the plan's Ming verification).

## Addendum: attempt 2 (security 🟡 fix), orchestrator check
- Diff a3b6df31 vs f81a77ea: `src/lib/validate/layout-ai.ts:39,78` (the name goes through `cleanAiText`), and a test at `layout-ai.test.ts:430`; plus a spec wording fix (reason + sizeReason). No other code changes.
- `vitest src/lib/validate/layout-ai.test.ts` 26/26; the implementer reports format/typecheck/layers/test green. Verdict stays **PASS**; the security 🟡 is closed.
