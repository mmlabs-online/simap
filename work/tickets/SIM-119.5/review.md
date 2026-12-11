## Attempt 1 — 2026-12-11
Verdict: PASS

Reviewed head 1e71548b against origin/main (diff: 13 product/test files plus ticket work files, +2,908 / -3).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2374 files)
- `pnpm typecheck` — exit 0 (next typegen "Types generated successfully", tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 2259 files, no violations"
- `pnpm test` — exit 0, "Test Files 890 passed | 1 skipped (891); Tests 9199 passed | 7 skipped (9206)"
- `pnpm build` — exit 0
- Matches impl-log.md Attempt 1 exactly.

### Acceptance criteria
Plan verification table (slice A; rows marked (B) belong to SIM-119.5b).
- [x] 1 (AC1) gate: enabled only with `configured && !needs_reentry`, no occupant, clean/writable/idle editor; one reason in a fixed order — evidence: `src/lib/layout-editor/ai-gate.ts:38-58`; `ai-gate.test.ts` › "precedence table: one reason per row, first match wins", "needs_reentry gives setting_off with the reentry flag, even when configured is true", "roomHasOccupant › true for occupied, mine and a cannot seat with an occupant id; false otherwise" (pass).
- [x] 2 (AC2) invalid prompt → step `prompt`, reason, no size/room/runId — evidence: `ai-dialog.ts:241-245`; `ai-dialog.test.ts` › "an invalid prompt ends in step prompt with the reason and no size, room or runId"; `layout-ai-api.test.ts` › "reads code, reason (cleaned, at most 200 code points), runId and min" (pass).
- [x] 3 (AC3 size) rebase in place / same / reload — evidence: `ai-dialog.ts:347-356`, `editor-state.ts:325-335`; `ai-dialog.test.ts` › "planSizeSaved › rebase / same / reload"; `editor-state.test.ts` › "ai actions › aiResized: baseline = present = given draft, baseVersion set, history fresh, selection and tool cleared", "aiResized is ignored while saving or read-only" (pass).
- [x] 4 (AC3 draft) unsaved draft with seat invariant, key/sprite rules, fixtures replaced, removed/tray resolved, one Undo — evidence: `ai-draft.ts:22-119` (invariant at :50, drift guard at :106-107), `editor-state.ts:336-350`; all 8 `ai-draft.test.ts` cases; `editor-state.test.ts` › "aiDraft replace:false commits one step; undo returns to the pre-AI draft", "aiDraft replace:true swaps the present; one undo still returns to the pre-AI draft", "after aiDraft the editor is dirty; Save is allowed without a tray and refused 'unplaced' with one" (pass).
- [x] 5 (AC4) options cap 5, tried kept, select without a call, close clears — evidence: `ai-dialog.ts:227-239`; `ai-dialog.test.ts` › "keeps 5 options (oldest dropped), active = newest, tried keeps every summary", "triedForRequest: last 5 distinct non-empty, each at most 200 code points", "select sets active without a call; out of range is ignored", "close resets everything but the prompt; needsReloadOnClose = sizeSaved && !applied" (pass).
- [x] 6 (AC5) busy blocks starts; stale tokens ignored; confirming cannot be stopped/closed — evidence: `ai-dialog.ts:271-340`; `ai-dialog.test.ts` › "busy blocks every start event, select, edits and changePrompt", "stop: sizing → prompt, drawing → result or ready; a late response is ignored; confirming ignores stop and close", "a response with an old token after close and reopen changes nothing" (pass).
- [x] 7 error mapping — evidence: `ai-dialog.ts:183-216`; `ai-dialog.test.ts` › "aiErrorFor" (3 cases); `copy/layout-ai.test.ts` › "every route code maps to a key other than unknown", "every error key has non-empty copy"; `errors … satisfies Record<AiErrorKey, string>` at `src/ui/copy/layout-ai.ts:119`. I cross-checked the code list against the merged server: size route (`src/app/api/rooms/[id]/layout/ai/size/route.ts`), generate route, `src/server/layout-ai/{size,generate}.ts` refusal unions, `src/server/layout/resize.ts:13-15`, `src/lib/ai/failure.ts:4-10` and the `withAuth` codes (`unavailable`, `internal`, 401/403 access codes). Every code a route can return maps to a non-`unknown` key except `internal` (500), which maps to `unknown` by design.
- [x] 8 API client: paths, bodies, signal, never throws, abort/timeout/network told apart, no logging — evidence: `src/ui/roomlayout/layout-ai-api.ts:47-133`; all 11 `layout-ai-api.test.ts` cases incl. "the prompt and model text never reach console.*" (pass).
- [x] 9 model text cleaned and cut at 200 — evidence: `ai-dialog.ts:126-132`; `ai-dialog.test.ts` › "plainText › strips C0/C1 controls, collapses whitespace, keeps markup text and diacritics, cuts at 200 code points" (pass).
- [x] 10 checks green, layers respected — see Checks.
- (B) visible UI — SIM-119.5b.

Ming verification after merge: none for slice A (plan: "Slice A alone has no visible UI"); the production run with a real key is carried by SIM-119.5b / SIM-119.4's ming-todo entry.

### Deviations from the plan (judged against merged SIM-119.4/4b/4c code)
1. `AiFailure`, `plainText`, `AiErrorKey` in `src/lib/layout-editor/ai-dialog.ts` — accepted. R1 requires it: `aiErrorFor` (lib) types its input with `AiFailure`, and ui may import lib but not the reverse.
2. Extra key `not_found`; `ai_keyring_unavailable` → `key_invalid`; `aborted` → `network`; `bad_response`/`internal` → `unknown` — accepted. Both routes return 404 `not_found` (`size/route.ts:28,51`, `generate/route.ts:25`). `ai_keyring_unavailable` is not returned by these routes (`size.ts:45`/`generate.ts:67` turn every credential failure into `ai_not_configured`), so that mapping is only defensive. `aborted` is never shown, because Stop moves the token on.
3. `createLayoutAiApi(fetcher, waits?)`, optional `signal` — accepted. Defaults 75 s / 135 s match D191/Q4 and `T_TOTAL_MS = 120_000` (`src/server/layout-ai/generate.ts:23`). An optional signal lets slice B send the size PUT without one, as planned.
4. The size run id is reused by every Draw, and `drawOk` leaves `state.runId` alone — accepted, and needed. `readSizeRunPrompt` (`src/server/layout-ai/runs.ts:135-137`) accepts only `step = 'size' and outcome = 'ok'` runs younger than 24 h. If the layout run id were sent, the next Draw would get 422 `ai_prompt_invalid` (→ `run_expired`).
5. `confirmOk` copies `w/h/layoutVersion` from the PUT answer; with `changed:true` it also clears `tried` — accepted. The earlier summaries described another room size. `readAiSizeSaveResponse` (`src/lib/layout-ai/api.ts:55-62`) is the merged 119.4c shape `{w,h,layoutVersion,changed}`.
6. `AI_TRIED_MAX` imported from `src/lib/validate/layout-ai-run.ts` — accepted. That file holds the server's own cap (`parseAiGenerateBody` refuses more than 5).
7. Gate `AiSettingState` / `reentry` — this matches the plan (Approach 3), so it is not a deviation.
8. Not taken: the plan's step 7 fallback ("if product lines pass ~800, move `layout-ai-api.ts` to SIM-119.5b"). Product code is about 940 lines. Accepted (nit 1): every file is on the plan's list, nothing is outside scope, and the SIM-119.5b plan (`/home/user/wt-SIM-119.5b/work/tickets/SIM-119.5b/plan.md` l.112-118) already expects the client in slice A.

### Issues
#### Issue 1 — 🟡 should-fix — hidden Unicode in source
- **Where**: `src/lib/layout-editor/ai-dialog.ts:126`
- **Expected**: the regex character class written with `\u` escapes, like the server's copy at `src/lib/validate/layout-ai.ts:30` (`​-‏‪-‮⁠-⁩﻿`). Better still, reuse `cleanAiText`, which has the same logic and the same 200 cap (`PLAN_LIMITS.textMax`).
- **Actual**: the class holds the raw characters U+200B–U+200F, U+202A–U+202E (bidi overrides), U+2060–U+2069 and U+FEFF (`od -c` shows bytes `342 200 213 … 357 273 277`). The behaviour is correct and tested, but the characters are invisible in review, and GitHub flags them as hidden or bidirectional Unicode.
- **Fix instruction**: replace the literal characters with `\u` escapes (or make `plainText(s, max)` call a shared cleaner). This does not block PASS. Fix it in SIM-119.5b or a `/solo`.

### Rules (CLAUDE.md)
No violations found.
- R1: the new lib files import only `@/lib/*` and `./` siblings. The client and copy under `src/ui/` import only lib. `check:layers` is clean.
- R3: no env vars, no `console.*` in the new product files (tested).
- R4: every product file is on the plan's file list. `ticket.md`, `plan.md`, the consult files and `impl-log.md` are workflow files.
- R5: new logic has tests.
- R2, R6, R7: no server or schema change.

### Blockers from review agents
None.

### Nits (do not block)
- 1. Product code is about 940 lines, above the plan's ~800 fallback threshold (see deviation 8).
- 2. `aiResized` (`editor-state.ts:325-335`) does not reset a stale non-conflict save error, while `aiDraft` does. This is harmless because the button needs an idle editor, but the two actions are not symmetric.
- 3. A generate-phase `layout_out_of_bounds` (room below `AI_MIN_GRID`, `generate.ts:80-82`; only reachable if another Admin shrinks the room between confirm and Draw) shows "The room cannot be smaller than the items in it.", which does not fit that cause well. `run_expired`/Change description is the only way back from `ready`. This is an edge case.

### Slice B contract check (plan.md `## Slice B contract (SIM-119.5b)`, against merged code and D194)
Still accurate:
- File references: `createAiSettingsApi(...).get` (`src/ui/ai-settings/ai-settings-api.ts:26,54`), `AI_SETTINGS_PATH` (`src/lib/nav.ts:58`), `inFlight` (`LayoutEditor.tsx:186-216`), `dialogOpen` (`LayoutEditor.tsx:238`), the `saveBlock` reason (`EditorToolbar.tsx:44-50`).
- Flow wiring: `planSizeSaved` → `aiResized`; `planDraftApply` → `aiDraft{replace: replaceNext}`.

Mismatches or gaps:
- (a) D194 adds four items to SIM-119.5b that the contract does not list:
  - a pure `ai-run.ts` sequencer (a new file, missing from the contract's file list);
  - a click outside the dialog closes it like Esc (the contract names Esc only);
  - reloadable errors disable the submit (the contract only says "shows a Reload room button");
  - the 390 px check asserts there is no AI button.

  The SIM-119.5b plan (READY) already includes all four, so D194 and that plan take precedence over the contract text.
- (b) Export names: the SIM-119.5b plan (l.114) says `busy`. Slice A exports `isBusy` (`ai-dialog.ts:142`) and also `sizeMinOf`, `promptOk`, `plainText`, `AI_ERROR_KEYS`, `AiFailure`. The SIM-119.5b plan tells its implementer to follow slice A's names (A1), so nothing breaks, but the name differs.
- (c) Draw must send the size run id (`state.runId`), not `AiOption.runId` (deviation 4). The SIM-119.5b plan's `runDraw` already uses `s.runId`, which is correct. The contract does not state this.
- (d) The size PUT still carries the client's internal 75 s timeout even without a caller signal. A `timeout`/`network` after Confirm may already have saved the size (impl-log follow-up), and it maps to non-reloadable keys. A retry then gets 409 `layout_stale` (reloadable), so it recovers, but SIM-119.5b could treat `timeout`/`network` in the confirm phase like `size_unknown`.

### Follow-ups (out of scope)
- Issue 1 (escape or share the text cleaner) in SIM-119.5b or a `/solo`.
- Gap (d) above, for SIM-119.5b.

## Addendum (orchestrator, 2026-12-11): post-PASS polish
- 🟡 fixed: the `plainText` regex in `ai-dialog.ts` uses `\u` escapes. One test string in `ai-dialog.test.ts` was escaped too. No raw invisible characters are left in the ticket's files (checked with a script).
- Nit: `aiResized` clears a stale save error and keeps a conflict, like `aiDraft` (test extended).
- Slice B notes (export names, Draw sends the size run id, PUT timeout treated like `size_unknown`) are copied into the SIM-119.5b ticket.
- Checks: format:check, typecheck, check:layers, test (9199 passed) and build are green. The verdict stays PASS.
