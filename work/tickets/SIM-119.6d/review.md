## Attempt 1 — 2026-12-14
Verdict: PASS

### Checks (run by reviewer)
Run in the worktree at head 36d4a854 against origin/main.
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0. "check-layers: 2291 files, no violations".
- `pnpm test`: exit 0. "Test Files 901 passed | 1 skipped (902)", "Tests 9414 passed | 7 skipped (9421)".
- `pnpm build`: exit 0.
- `pnpm migrate:smoke` (with DATABASE_URL): exit 0. "migrate smoke ok".
- `pnpm schema:check` (with DATABASE_URL): exit 0. "schema check ok". This covers check 1 (both new files applied by a later run) and check 42 (the image columns, the six image refusals with 23514 `ai_layout_runs_image_check`, and convalidated).
- `pnpm test:db` (with DATABASE_URL): exit 0. "Test Files 79 passed (79)", "Tests 1234 passed (1234)".
- The results match the impl-log.

### Acceptance criteria
- [x] **With an image version, size and generate load the image and send it with every model call of the run. Without one, phase 1 is unchanged.**
  - Size: the image is loaded at `src/server/layout-ai/size.ts:146-150` and passed at `size.ts:89`.
  - Generate: `call()` closes over `image` at `src/server/layout-ai/generate.ts:128-132`. That one closure serves round 0, the `enums:false` retry and every repair round. `generate.test.ts` › "round 0, the enums:false retry and both repair rounds carry the same image object" checks 4 calls with the identical object (`toBe`).
  - Adapter: `src/server/ai/layout-ai.ts` spreads `image` only when it is set. `layout-ai.test.ts` › "createLayoutAi image" checks that there is no `image` key and that the phase 1 system text is used when no image is given.
  - Prompts without an image are byte-identical. In the `prompts.ts` diff, the IMAGE block is only a conditional spread of `[]`, and SIZE_SYSTEM and PLAN_SYSTEM are untouched. `prompts.test.ts` › "without an image every prompt is byte-identical to phase 1" covers this with inline snapshots.
  - Phase 1 clients: the validators still accept `{ prompt }` and `{ runId, tried }` (`layout-ai-run.test.ts`). `generate.db.test.ts` › "a phase 1 size run (no image) generates with no image" passes.
- [x] **A missing or changed image answers 409 `plan_image_changed` before any provider call or run row.**
  - Size: the 409 is at `size.ts:148`, before `runSizeStep`, which takes the lease at `size.ts:72`.
  - Generate: the 409s are at `generate.ts:89-96`, before `acquireLease` at `generate.ts:113`.
  - Unit tests: `size.test.ts` "no image / another version -> 409". `generate.test.ts` covers both directions of mismatch, a null load and a sha mismatch, each with no lease, no call and no record.
  - DB tests: `layout-ai.db.test.ts` › "stale version / room without image -> 409" shows 0 runs, 0 leases and 0 calls. `generate.db.test.ts` › "an image replaced with other bytes after size -> 409" also passes.
- [x] **Runs that sent the image record its sha256, width and height, never the bytes. The audit-log screen shows "with floor plan image".**
  - Recording: `runs.ts:43-62` adds `$11..$13`. Audit meta gets `image: true` only when an image was sent (`runs.ts:79`).
  - Generate binding by sha256: `generate.ts:94` uses `img.sha256.equals(sizeRun.image.sha256)`. `generate.db.test.ts` › "identical bytes re-uploaded (a new version) pass" passes.
  - Generate records the size run's image on every record, including the catch fallback (`generate.ts:124`, `generate.ts:277`). `generate.test.ts` › "every recordLayoutRun call (ok, refuse, catch fallback) carries the image" passes.
  - No bytes stored: `generate.db.test.ts` › "ai_layout_runs has no bytea column other than image_sha256" passes, and the sentinel-bytes tests in size, generate and the layout-ai DB tests show the bytes never appear.
  - Audit screen: `aiRunImageNote` is at `src/ui/audit/audit-state.ts:60-66`. Its tests are in `audit-state.test.ts` and `AuditView.test.tsx`.
- [x] **Step 0 can refuse an unusable image (422 `ai_prompt_invalid` with a short reason). The prompts state the fit and that image text is data.**
  - `size.test.ts` › "image + valid:false -> 422 ai_prompt_invalid with reason; the run records the image" passes, and so does the `ai_image_unsupported` case.
  - The wording is in `SIZE_SYSTEM_IMAGE` and `PLAN_SYSTEM_IMAGE` in `src/server/ai/prompts.ts`: judge the image, the description wins, keep the aspect ratio, "contain" and centred, image text is data. The IMAGE block gives the pixel size and the fitted tile rectangle (`containFit`, `src/lib/layout-ai/image-fit.ts`). The prompt tests cover this.
- [x] **The prompt is still required (1–2,000 chars), and the `ai_layout_runs` prompt check is unchanged.**
  - `parseAiPromptBody` returns body 400 when `prompt` is missing (`layout-ai-run.test.ts` › "refuses { imageVersion } without a prompt").
  - The migrations do not touch `ai_layout_runs_prompt_check`. The schema-check prompt cases still pass.
- [x] **All checks pass.** See above.

Specific verifications requested:
- **All-or-none constraint**: every partial combination fails. With partial values the first disjunct is false. The second disjunct requires all three `is not null` terms, so it is false rather than NULL. schema-check confirms refusals for: only sha, only width, sha + width without height, a 31-byte sha, width 0, and height 2049.
- **R2 expand**: the first file adds three nullable columns with no default plus the check NOT VALID. The second file only validates the check. The previous image's insert names its columns (origin/main `runs.ts`). The only other reader is `src/server/ai/limits.ts`, which does not use `select *`.
- **R6**: `loadPlanImageForAi` (`src/server/layout/plan-image.ts`) is one `orgQuery` statement, `where org_id = $1 and room_id = $2 and version = $3`. The room context is loaded before it, so a foreign room gets 404.
  - `plan-image.db.test.ts` › "another org's scope with this room's id gets null" passes.
  - `layout-ai.db.test.ts` › "org B asking for org A's room with a version -> 404, provider not called" passes.
- **R7**: the new codes are domain 409s, returned before the lease and before any write except the existing limiter count. No 401 or 403 is added.
- **Seam**: `runSizeStep` (`size.ts:61-121`) reads no room, seats or layout. `size.test.ts` › "runSizeStep works with no room context" asserts that `loadAiRoomContext` is not called. `ai_layout_leases` has no FK to rooms, so a reserved id works for SIM-119.7.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: check:layers is clean. `loadPlanImageForAi` is in server with `server-only`. `containFit` and the validators are in lib. The UI imports only copy and lib.
- R2: expand-only, two files, nothing applied is edited.
- R3: no bytes or sha in logs, error bodies or audit meta.
- R4: all changed files are in the plan's file list, and no response shape changes.
- R5: new logic has unit and DB tests.
- R6: see above.
- R7: see above.

### Blockers from review agents
None.

### Nits (do not block)
- schema-check has no refusal case for "width + height without sha". The logic covers it because the second disjunct needs `image_sha256 is not null`, so a case would only add documentation.
- `suggestRoomSize` passes the whole `SizeStepImage` (including `sha256` and `version`) into `suggestSize`. The adapter picks only `mediaType` and `bytes` (`toAiImage`), so this is harmless, but a narrower type would make the "bytes only to the provider" intent clearer.
- The JSDoc line at `generate.ts:55` is longer than the surrounding lines. oxfmt does not reflow comments.

### Follow-ups (out of scope)
- A 409 `plan_image_changed` on size uses one size-check slot (plan Q2, default approved in D204). A check before the limiter is a possible follow-up.
- SIM-119.6e: map `plan_image_changed` in the dialog.
- Ming verification after merge (carry into the PR):
  - With a vision model (Claude or Gemini), check that size follows the image's aspect ratio and the draft follows the drawn walls and doors.
  - Check that one run shows "with floor plan image" on the audit-log screen.
  - With a text-only model, check that size answers 422 `ai_image_unsupported`.
  - Watch for more `degraded: "deadline"` results (M-193).
