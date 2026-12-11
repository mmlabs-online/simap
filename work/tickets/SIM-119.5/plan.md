Status: READY (Ming approved defaults 2026-12-11, D191)

# Plan — SIM-119.5: Layout editor: "Generate with AI" two-step dialog with draft and "Another option" (slice A: pure state, draft builder, API client, copy, editor actions)

Gate: none (ticket field). No High path is touched (`.claude/loop.config.md` → High paths; every file below is under
`src/lib/**` or `src/ui/**`, no `src/server/http/**`, no migration).

The whole ticket is about 1,250 product lines plus about 1,100 test lines, well above M (see `## Split proposal`). This
plan covers **slice A** (still SIM-119.5): every pure helper (dialog reducer, draft builder, button gate, error
mapping), the two new editor reducer actions, the never-throwing API client and all copy. **Slice B** (new ticket
SIM-119.5b) is the dialog component, the run hook and the wiring into the editor. The UX contract for slice B is
fixed below under `## Slice B contract (SIM-119.5b)`, so the questions that change the UX are settled now.

Status is BLOCKED only on the numbered questions under `## Blocking questions`, each with a default. If Ming accepts
every default, nothing in this plan changes and the status line flips to READY. Implementation starts only after
SIM-119.4b is merged (Depends on, A9).

**Scope notes for Ming (R4):**
1. One more disabled reason than the ticket lists: the button is disabled while the editor has unsaved changes (Q1).
2. Copy for codes the ticket's error list omits but SIM-119.4/4b return (`ai_not_configured`, `ai_run_in_progress`,
   `ai_bad_output`, `invalid_model`, `layout_stale`, network/timeout). Without them those cases would show a generic
   error.

## Scope summary
Sources quoted:

- Spec LAY-08 (l.849-851): "In the room editor, 'Generate with AI' shows only when the org has a working AI setting and
  no seat in the room has an occupant (server: 409 `room_occupied`, D113). Only one generation runs per room at a time
  (UI lock + server check, D114)."
- Spec LAY-08 (l.852-854): "Step 0 ... Invalid → 422 `ai_prompt_invalid` with a short reason; recorded as a refused run;
  nothing else happens (D115)."
- Spec LAY-08 (l.855-858): "Step 1: for a valid prompt (≤ 2,000 chars) the model suggests a room size; the dialog shows
  `w × h` tiles and a short reason. The Admin keeps or edits the size (within grid limits); confirming saves it to the
  room at once (`grid_w`, `grid_h`) ... A size smaller than the room's saved layout bounds is refused (409
  `layout_out_of_bounds`, with the minimum size) (D116)."
- Spec LAY-08 (l.866-868): "New desks take the room's existing seats in sequence order; extra desks create seats; surplus
  seats are deleted only if they hold no device and no pending request ... Existing fixtures are replaced in the draft."
- Spec LAY-08 (l.869-871): "The result loads as an unsaved draft (D110). 'Another option' generates a new plan with the
  previous summaries sent as 'already tried'; the dialog keeps the last few options in memory to switch back. Save uses
  the normal path (LAY-01/02)."
- D110: "The result is always an unsaved editor draft; the normal layout save (LAY-01/02) applies."
- D113: "'Empty room' for AI generation = no seat in the room has an occupant. Existing seats are reused ... Existing
  fixtures are replaced in the draft."
- D114: "Only one generation runs per room at a time (UI lock + server check)."
- D115: "an invalid prompt is refused (422 `ai_prompt_invalid`, with the model's short reason) and produces no size or
  layout."
- D116: "The room size confirmed in AI step 1 is saved immediately to the room ... A size smaller than the room's saved
  layout bounds is refused (409 `layout_out_of_bounds`, with the minimum size)."
- D117: "A stored key that cannot be decrypted shows 'API key needs re-entry' and turns the feature off for that org".
- D190: D110-D117 confirmed. D36: "all user-facing text lives in copy files". D2: Vitest, light unit tests, no extras
  (no DOM test library).
- Ticket Scope: button "shown only when the org has a usable AI setting and no seat has an occupant (otherwise disabled
  with the reason / link to Settings → AI)"; "Step 1: prompt (≤ 2,000 chars) → suggested `w × h` with reason, editable,
  'Confirm size' (saved at once)"; "Step 2: 'Draw' → loading state → draft loaded into the editor as unsaved; warnings
  shown for dropped items"; "'Another option': new draft with previous summaries; the last few options kept in memory
  to switch back"; errors "in plain English; button locked while a run is in progress"; "Copy in
  `src/ui/copy/layout-ai.ts`". Technical notes: "No DOM test library (D2): logic in pure helpers with tests".

## Acceptance criteria → verification
Slice A delivers the logic behind every ticket AC; the visible half of each (rendering, clicks) is slice B. Rows marked
(B) are verified when SIM-119.5b is reviewed, not here.

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (AC1) The button state is "enabled" only with a usable AI setting (`configured && !needs_reentry`), no known occupant, a clean, writable, idle editor; every other case gives one disabled reason in a fixed order. | `src/lib/layout-editor/ai-gate.test.ts` › "precedence table" (each row of Approach step 3), "occupant via avatarSeed on a `cannot` seat", "`pending` is not an occupant", "needs_reentry → setting_off with reentry flag". |
| 2 | (AC2) An invalid prompt ends in step `prompt` with the model's reason as the error and no size or layout. | `src/lib/layout-editor/ai-dialog.test.ts` › "sizing + failed(prompt_invalid) → step prompt, error.reason set, suggestion/room null, runId null"; `src/ui/roomlayout/layout-ai-api.test.ts` › "422 ai_prompt_invalid → {code, reason, runId}; reason cleaned and cut to 200 code points". |
| 3 | (AC3, size) A saved size rebases the editor in place: baseline and present get the new size, `baseVersion` the new version, the draft stays clean; `changed:false` changes nothing; a local resize that fails asks for a reload. | `ai-dialog.test.ts` › "planSizeSaved: rebase / same / reload"; `src/lib/layout-editor/editor-state.test.ts` › "aiResized: baseline = present = resized draft, baseVersion set, history fresh, not dirty, selection and tool cleared". |
| 4 | (AC3, draft) A generated result becomes an unsaved draft: reused seats keep id, code and set; new desks follow the editor's key and sprite rules; fixtures are replaced; `removed`/`tray` are resolved; every base seat is accounted for exactly once; the draft is dirty and `savePayload` is OK iff the tray is empty; one Undo returns to the pre-AI draft. | `src/lib/layout-editor/ai-draft.test.ts` (all rows under Tests); `editor-state.test.ts` › "aiDraft replace:false commits one step; undo → pre-AI draft", "aiDraft replace:true swaps present; one undo still → pre-AI draft", "after aiDraft: dirty, savePayload ok without tray, refused 'unplaced' with tray". |
| 5 | (AC4) "Another option" sends the last 5 distinct summaries as `tried`, appends the option (cap 5, oldest dropped, its summary kept in `tried`), makes it active; selecting an earlier option needs no call; closing clears options and `tried`. | `ai-dialog.test.ts` › "option cap 5 keeps tried", "triedForRequest last 5 distinct, ≤ 200 code points", "select index → active, no busy", "close clears options and tried, keeps prompt". |
| 6 | (AC5) While a call runs, every start event is ignored, and a response tagged with an old token (after Stop, close or a newer call) changes nothing. | `ai-dialog.test.ts` › "busy blocks submitPrompt/confirm/draw/select/editSize", "stale token ignored after stop", "stale token ignored after close + reopen", "confirming cannot be stopped or closed". |
| 7 | Errors map to plain-English copy: every code the SIM-119.4/4b routes can return has its own key; unknown codes map to `unknown`; the generate-time `ai_prompt_invalid` (no reason) maps to `run_expired`. | `ai-dialog.test.ts` › "aiErrorFor table (phase × code)"; `src/ui/copy/layout-ai.test.ts` › "every route code maps to a key other than unknown", "every AiErrorKey has copy" (also a type error via `satisfies`). |
| 8 | API client: right paths, methods and bodies; `signal` passed; never throws; abort, timeout and network failures are told apart; prompt and model text never logged. | `layout-ai-api.test.ts` (rows under Tests). |
| 9 | Model text is cleaned (control characters → space) and cut to 200 code points before it reaches state. | `ai-dialog.test.ts` › "plainText strips C0/C1, keeps Vietnamese diacritics, cuts at 200 code points". The render-escaping test is slice B (B-7). |
| 10 | Checks green, layers respected. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |
| B | (B) Button, dialog, waiting state, option switcher, Settings link, full flow. | SIM-119.5b review (static render tests + Playwright, see Slice B contract). |

## Ming verification after merge
- After SIM-119.5b merges, with a real key of each provider on production: open a room with no occupant, generate,
  confirm a size, draw, ask for another option, switch back, Save. Same check SIM-119.4 lists; the orchestrator keeps
  one entry in `work/ming-todo.md` for both.
- Slice A alone has no visible UI: nothing to check on production for it.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/ai-draft.ts` | create (~140 lines) | `draftFromAiResult` (D110/D113 draft builder with the seat invariant) and `rebasedToSize` (local size rebase). Pure. | No |
| `src/lib/layout-editor/ai-draft.test.ts` | create | Draft builder tests. | No |
| `src/lib/layout-editor/ai-dialog.ts` | create (~240 lines) | Dialog state machine, selectors, `aiErrorFor`, `sizeFieldError`, `triedForRequest`, `plainText`, `planSizeSaved`, `planDraftApply`. Pure. | No |
| `src/lib/layout-editor/ai-dialog.test.ts` | create | Reducer and helper tests. | No |
| `src/lib/layout-editor/ai-gate.ts` | create (~60 lines) | `aiButtonState` (AC1, AC5) and `roomHasOccupant`. Pure. | No |
| `src/lib/layout-editor/ai-gate.test.ts` | create | Gate tests. | No |
| `src/lib/layout-editor/editor-state.ts` | modify (~35 lines) | `EditorAction` gains `aiResized` and `aiDraft` (l.69-88); two `reduce` cases before `saveStart` (l.320); `EditorNotice.done.what` gains `"ai_draft"` (l.33-42). | No |
| `src/lib/layout-editor/editor-state.test.ts` | modify | Reducer tests for the two actions (new `describe("ai actions")` after l.580). | No |
| `src/ui/roomlayout/layout-ai-api.ts` | create (~140 lines) | `createLayoutAiApi(apiFetch)`: `suggestSize`, `saveSize`, `generate`; never throws; mirrors `src/ui/theme/theme-api.ts:1-70`. | No |
| `src/ui/roomlayout/layout-ai-api.test.ts` | create | Client tests with a fake `ApiFetch`. | No |
| `src/ui/copy/layout-ai.ts` | create (~110 lines) | All dialog, button and error copy (D36, ticket). `errors` is `satisfies Record<AiErrorKey, string>`. | No |
| `src/ui/copy/layout-ai.test.ts` | create | Copy coverage tests. | No |
| `src/ui/copy/roomlayout.ts` | modify (1 line) | `editor.done.ai_draft` (l.127-137), needed by the `EditorNotice` change; `EditorStatusLine` (`EditorViews.tsx:145-153`) reads it unchanged. | No |

Read-only references for the implementer: `src/lib/layout-editor/draft.ts:14-53` (`draftFromLayout`, `nextKey` =
fixture count), `:75-83` (`rulesInput`), `:86-95` (`withoutDeskFixtures`), `:106-128` (`placeSeat`: `n:${k}`, sprite
`anchorKey(set)`, Standard without `set`), `:131-154` (`placeItem`: `f:${k}`, shared `nextKey`), `:296-308`
(`resizeRoom`); `src/lib/layout-editor/seat-sets.ts:12-20` (`STANDARD_REF`, `seatSetOf`, `toShapeRef`);
`src/lib/layout-editor/save-plan.ts:23-38` (`isDirty`, `planSave`); `src/lib/layout-editor/history.ts:10-18`
(`commit`, `replacePresent`); `src/lib/layout-editor/editor-state.ts:143-180` (`savePayload`, `editorFlags`),
`:182-197` (`applyEdit` stale-error reset); `src/lib/sprites/seat-view.ts:10-16` (state precedence);
`src/lib/sprites/map-view.ts:20-40`; `src/lib/api/fetch.ts:38-77`; `src/ui/theme/theme-api.ts`;
`src/lib/layout-editor/editor.golden-harness.ts` (fixtures for tests).

## Data model / migration
None.

## API contract
None (no endpoint change). The client consumes the SIM-119.4/4b and SIM-119.1 routes as listed under A1, A2 and A4.

## Tests to write
Fixtures: drafts from `editor.golden-harness.ts` and `draftFromLayout`; seat sets with a default set
(`isDefault: true`), a non-default visible set and a hidden set; seat codes with Vietnamese diacritics
(`Phòng-A-01`); a sentinel prompt `PROMPT-SENTINEL phòng họp 12 chỗ`.

| Test (file › name) | Covers |
|---|---|
| `ai-draft.test.ts` › reused seat: key `s:<id>`, id and code from the base, base `set` object kept as-is (Standard stays without `set`, hidden set kept), sprite `anchorKey(seatSetOf(set))` | D113, editor rules |
| `ai-draft.test.ts` › new seat with `setId: null` → no `set`, Standard sprite; with the default set's id → `set: toShapeRef(dto)`; unknown or hidden-and-invalid set id → `{ok:false, reason:"invalid"}` | new desks |
| `ai-draft.test.ts` › fixtures replace every base fixture; keys `f:0..F-1`, new seats `n:F..`; `nextKey` = F + new seats | D113, keys |
| `ai-draft.test.ts` › `removedSeatIds` → `removed` and `unplacedSeatIds` → `tray` as `SeatRef` from the base (items or tray), sets kept; a base tray seat the result places is placed | D113 |
| `ai-draft.test.ts` › invariant: base seat missing from all three lists → `seats_changed`; id in two lists → `seats_changed`; unknown seat id → `seats_changed`; duplicate seat in `seats` → `seats_changed` | seat invariant |
| `ai-draft.test.ts` › result `w/h` ≠ base `w/h` → `stale`; a result that fails `checkLayoutRulesSpec` or puts a fixture on a desk → `invalid` | drift guard |
| `ai-draft.test.ts` › built draft is dirty against the base; `planSave` refused "unplaced" iff `tray` non-empty; inputs not mutated (frozen); counts `{reused, newSeats, removed, unplaced}` | AC3 |
| `ai-draft.test.ts` › `rebasedToSize`: grow and shrink keep items, full floor stretched (same result as `resizeRoom`); a size that cuts an item → null | size rebase |
| `ai-dialog.test.ts` › flow: open → editPrompt → submitPrompt(token) → sizeOk → size inputs prefilled with the suggestion → confirm → confirmOk → ready → draw → drawOk → result | steps |
| `ai-dialog.test.ts` › submitPrompt refused when the trimmed prompt is empty or over 2,000 code points (counted after NFC: 2,000 decomposed Vietnamese letters accepted) | validation, diacritics |
| `ai-dialog.test.ts` › sizing + failed(prompt_invalid) → prompt, reason shown, no suggestion, no runId | AC2 |
| `ai-dialog.test.ts` › confirming + failed(out_of_bounds, min) → size with `error.min`; `useMin` sets the inputs to the min; `sizeFieldError` for "", "1.5", below min (max of `room.minW/H` and `AI_MIN_GRID`), above 64 | D116 |
| `ai-dialog.test.ts` › confirmOk changed:true → `sizeSaved`, options cleared, `applied` false; changed:false → options kept | size rebase |
| `ai-dialog.test.ts` › drawing + failed(run_expired) → prompt, runId null, options kept; failed(layout_stale / seats_changed / draft_invalid) → result if options else ready, `reloadable` true | errors |
| `ai-dialog.test.ts` › busy blocks submitPrompt, confirm, draw, select, editSize, editPrompt, changePrompt | AC5 |
| `ai-dialog.test.ts` › stop: sizing → prompt, drawing → result or ready, token cleared; a late response with the old token → state unchanged; confirming ignores stop and close | AC5, abort |
| `ai-dialog.test.ts` › option cap 5 (sixth drops the oldest), active = newest, tried keeps all summaries; `triedForRequest` = last 5 distinct non-empty, each ≤ 200 code points | AC4 |
| `ai-dialog.test.ts` › select(i) sets active, out-of-range ignored; changePrompt clears runId, options and tried, keeps `applied`; close resets everything but the prompt; `needsReloadOnClose` = sizeSaved && !applied | AC4, close |
| `ai-dialog.test.ts` › `aiErrorFor(phase, failure)` table: each code of A1/A2 per phase, network/timeout/aborted, access codes, unknown string, `ai_prompt_invalid` with and without reason in each phase | error mapping |
| `ai-dialog.test.ts` › `planDraftApply`: baseVersion ≠ editor's → `layout_stale`; grid ≠ baseline → `layout_stale`; builder failure → `seats_changed` / `draft_invalid`; ok → option with notes (no_door / unreachable_seat left out, dropped count + up to 5 refs, too_few_desks, walls_missing, degraded) | AC3 |
| `ai-dialog.test.ts` › `plainText`: C0/C1 controls → space, collapses whitespace, keeps `<script>` as literal text, Vietnamese diacritics kept, 200 code-point cut | plain text |
| `ai-gate.test.ts` › precedence table (read_only > setting loading > setting error > setting_off > occupied > running > saving > unsaved > enabled), one case per row; `roomHasOccupant` true for `occupied`, `mine`, and a `cannot` seat with `avatarSeed`; false for `pending`/`empty` without seed | AC1, AC5 |
| `editor-state.test.ts` › aiResized: baseline = present = given draft, baseVersion = version, past empty, selection/tool cleared, notice resized; ignored while saving or read-only | AC3 |
| `editor-state.test.ts` › aiDraft replace:false commits; replace:true swaps present; undo after (false, true, true) returns to the pre-AI draft in one step; notice `ai_draft`; non-conflict save error reset; ignored while saving or read-only | AC3, AC4 |
| `layout-ai-api.test.ts` › paths `/api/rooms/<id>/layout/ai/size` (POST, PUT) and `/ai/generate` (POST), JSON bodies exactly `{prompt}`, `{w,h,baseVersion}`, `{runId,tried}`; `tried` capped at 5 | contract |
| `layout-ai-api.test.ts` › 2xx bodies parsed with the SIM-119.4 readers; unreadable 2xx on POSTs → `bad_response`; unreadable 2xx on PUT → `size_unknown` | readers |
| `layout-ai-api.test.ts` › error body: `code`, `reason` (cleaned, ≤ 200), `runId`, `min` (integers only, else dropped); non-JSON error body → `internal` | errors |
| `layout-ai-api.test.ts` › user abort → `aborted`; client timeout (fake timer signal) → `timeout`; thrown `TypeError` → `network`; `ApiAccessError` → its code; the passed `signal` reaches `fetch` | abort, network |
| `layout-ai-api.test.ts` › the sentinel prompt and a sentinel model reason never appear in any `console.*` call | R3, privacy |
| `layout-ai.test.ts` › every code from A1/A2 maps to a non-`unknown` key; every `AiErrorKey` has non-empty copy; counters and plurals ("1 seat", "2 seats") | copy |

## Approach
1. **Draft builder** (`src/lib/layout-editor/ai-draft.ts`, pure, imports `@/lib/*` only):
   - `draftFromAiResult(result: AiLayoutResult, base: Draft, seatSets: readonly SeatSetDto[], specs: ItemSpecLookup):
     { ok: true; draft: Draft; counts: { reused: number; newSeats: number; removed: number; unplaced: number } } |
     { ok: false; reason: "stale" | "seats_changed" | "invalid" }`.
   - `base` is the editor **baseline** (equal to the present, because the button needs a clean draft, Q1). The server
     snapshot is the saved state, so the baseline is the right base even after a draft has been applied.
   - Order: `result.w/h` ≠ `base.w/h` → `stale`. Index the base seats: `items` with `seatId` plus `tray`, as
     `Map<id, SeatRef & { set? }>`. Walk `result.seats`, `removedSeatIds`, `unplacedSeatIds`, counting each id; any
     unknown id, any count ≠ 1 or any base id with count 0 → `seats_changed`.
   - Items: fixtures first (`key: f:${n}`, `seatId: null`, `code: null`), then seats in result order. Reused seat:
     `key: s:${id}`, `seatId`, `code` from the base, the base's `set` object copied as-is (so `isDirty` compares equal
     values, see `editor-state.ts:257-259`), `sprite: anchorKey(seatSetOf(base))`. New seat: `key: n:${k}` from the
     shared counter, `setId: null` → no `set`; else `toShapeRef(seatSets.find(id))` (hidden included, as
     `state.seatSets` holds them), null → `invalid`. `nextKey` = fixtures + new seats.
   - `removed` and `tray` from the base refs. `floors` copied.
   - Final guard: `checkLayoutRulesSpec(rulesInput(draft), specs).ok` and `withoutDeskFixtures(draft, specs).dropped
     === 0`, else `invalid` (client/server drift; never load a broken draft).
   - `rebasedToSize(baseline: Draft, w, h, specs): Draft | null` = `resizeRoom(...)` result or null. SIM-119.4 makes
     `resizeRoom` call the same `resizeFloors` the server uses, so the editor mirrors the server's floor rule.
2. **Editor actions** (`editor-state.ts`, kept small, hotspot):
   - `{ type: "aiResized"; draft: Draft; version: number }`: if `frozen` return state; else `baseline = draft`,
     `history = startHistory(draft)`, `baseVersion = version`, `selection: []`, `tool: null`, notice `done resized`.
     The reducer cannot fail; the caller builds `draft` with `rebasedToSize`.
   - `{ type: "aiDraft"; draft: Draft; replace: boolean }`: if `frozen` return state; `history = replace ?
     replacePresent(h, draft) : commit(h, draft)`; `selection: []`, `tool: null`, notice `done ai_draft`, stale
     non-conflict save error reset as in `applyEdit` (l.189). `baseline` and `baseVersion` untouched, so the editor is
     dirty and Save uses the normal path (D110, AC3).
3. **Gate** (`ai-gate.ts`):
   - `roomHasOccupant(seatViews)`: any view with `avatarSeed !== null` or state `occupied`/`mine`. Correction of the
     consult: `seatViewOf` reports `cannot` before `occupied` (`seat-view.ts:10-16`), so the state alone misses an
     occupant on a "cannot seat" seat; `avatarSeed` is the occupant id. Unplaced seats are not in `seatViews`; the
     server's 409 `room_occupied` stays the real guard.
   - `aiButtonState({ readOnly, setting, occupied, running, saving, dirty })` with `setting: { status: "loading" } |
     { status: "error" } | { status: "ready"; view: AiSettingView }` returns `{ kind: "enabled" } | { kind:
     "disabled"; reason: "read_only" | "checking" | "setting_error" | "setting_off" | "occupied" | "running" |
     "saving" | "unsaved"; reentry?: true }`. Precedence in that order. Never hidden: the editor is Admin-only
     (`LayoutEditorPage.tsx:51-52`), and the ticket says "otherwise disabled with the reason".
4. **Dialog state** (`ai-dialog.ts`):
   - Types: `AiStep = "prompt" | "sizing" | "size" | "confirming" | "ready" | "drawing" | "result"`; `AiErrorKey`
     (below); `AiUiError = { key; reason?: string; min?: { w; h } }`; `AiOption = { runId; summary; draft: Draft;
     notes: AiResultNotes; repairRounds; degraded }`; `AiDialogState = { open, step, prompt, runId, suggestion: {
     reason, sizeReason, adjusted } | null, room: { w, h, minW, minH, layoutVersion } | null, size: { w: string; h:
     string }, sizeSaved, applied, options: AiOption[], active, tried: string[], error, token: number | null }`.
   - Events: `open`, `close`, `editPrompt`, `submitPrompt{token}`, `sizeOk{token,res}`, `editSize{field,text}`,
     `useMin`, `confirm{token}`, `confirmOk{token,res}`, `draw{token}`, `drawOk{token,option}`, `failed{token,error}`,
     `select{index}`, `stop`, `changePrompt`. The hook owns the token counter and passes it in start events; result
     events whose token ≠ `state.token` return the same state.
   - `busy(s) = step ∈ {sizing, confirming, drawing}`. Start events, `select`, `editSize`, `editPrompt` and
     `changePrompt` are no-ops while busy (AC5). `stop` and `close` are no-ops while `confirming` (a write must finish).
   - `stop`: sizing → prompt; drawing → `result` if options else `ready`; token → null.
   - `close`: back to the initial state with `prompt` kept (Q5). `needsReloadOnClose(s) = s.sizeSaved && !s.applied`
     (the slice B hook calls `onReload` then, which resyncs a never-saved room's floors; the draft is clean then).
   - `confirmOk`: `changed:true` → `sizeSaved = true`, `options = []`, `applied = false` (the editor history is reset
     by `aiResized`); `changed:false` → nothing else. Then `ready`.
   - `drawOk`: push option (cap `AI_OPTION_CAP = 5`, drop oldest), `active` = newest, append summary to `tried`,
     `applied = true`, step `result`. `replaceNext(s) = s.applied` tells the hook which `aiDraft` mode to use.
   - `changePrompt` (from size, ready, result): step `prompt`, `runId`, `suggestion`, `options`, `tried` cleared;
     `applied` kept (Q5).
   - `failed`: step from `failureStep(phase, key, state)`: sizing → prompt; confirming → size; drawing →
     `run_expired` → prompt (runId cleared), else `result` if options else `ready`.
   - Helpers: `sizeFieldError(text, min, max = LAYOUT_LIMITS.grid)` → `"not_integer" | "below_min" | "above_max" |
     null` with `min = max(room.minW, AI_MIN_GRID.w)` (same for h); `promptLength(s) = [...s.normalize("NFC")].length`;
     `triedForRequest(s)`; `plainText(s, 200)`; `resultNotes(result, counts)`; `reloadable(key)` (true for
     `layout_stale`, `size_unknown`, `seats_changed`, `room_occupied`).
   - `aiErrorFor(phase: "size" | "confirm" | "generate", f: AiFailure): AiUiError`. `AiErrorKey` = `prompt_invalid`,
     `run_expired`, `not_configured`, `key_invalid`, `invalid_model`, `quota`, `unavailable`, `bad_output`,
     `room_occupied`, `run_in_progress`, `out_of_bounds`, `layout_stale`, `size_unknown`, `seats_changed`,
     `draft_invalid`, `invalid_request`, `network`, `timeout`, `server_unavailable`, `access`, `unknown`. `reason` is
     kept only for `prompt_invalid` (size phase).
   - `planSizeSaved({ res, baseline, specs }) → { kind: "rebase"; draft; version } | { kind: "same" } | { kind:
     "reload" }` (`changed:false` → same; `rebasedToSize` null → reload).
   - `planDraftApply({ res, baseline, baseVersion, seatSets, specs }) → { ok: true; option } | { ok: false; error }`:
     `res.baseVersion !== baseVersion` or `res.grid` ≠ baseline size → `layout_stale`; then `draftFromAiResult`
     (`stale` → `layout_stale`, `seats_changed`, `invalid` → `draft_invalid`).
5. **API client** (`src/ui/roomlayout/layout-ai-api.ts`): `createLayoutAiApi(fetcher: ApiFetch)` →
   `suggestSize(roomId, prompt, signal)`, `saveSize(roomId, { w, h, baseVersion }, signal?)`, `generate(roomId, {
   runId, tried }, signal)`, each `Promise<{ ok: true; value } | { ok: false } & AiFailure>` with `AiFailure = { code:
   string; reason?: string; runId?: string; min?: { w; h } }`. `roomId` through `encodeURIComponent`. Each call
   combines the caller's signal with `AbortSignal.timeout(AI_SIZE_WAIT_MS = 75_000 / AI_GENERATE_WAIT_MS = 135_000)`
   via `AbortSignal.any` (Q4). Catch: `ApiAccessError` → its code; caller signal aborted → `aborted`; timeout signal
   → `timeout`; anything else → `network`. Non-2xx → `readAiErrorBody(json)` (safe defaults, `reason` through
   `plainText`). 2xx → SIM-119.4/4b readers; null → `bad_response` (POST) or `size_unknown` (PUT: the write may have
   happened). No `console.*` calls.
6. **Copy** (`src/ui/copy/layout-ai.ts`, English, no diacritics, wording from the consults): `button` (label
   "Generate with AI", one line per disabled reason, "Open Settings → AI", retry), `dialog` (title "Generate a layout
   with AI", subtitle, Close, "Stop waiting", Done), `prompt` (label, counter `n / 2,000`, "Limit reached", "Check
   description", "Checking..."), `size` ("Suggested size", "Why this size", "Now: W × H", "Width (tiles)", "Height
   (tiles)", range hint, preview, adjusted note, "Confirming saves the new size to the room right away.", shrink note,
   "Confirm size", "Saving size...", field errors, "Change description"), `ready` ("Room size saved: W × H", "Draw
   layout", "Drawing...", three waiting lines, "This can take up to 2 minutes.", stop hint), `result` ("Draft summary",
   "Option n of N", "Another option", degraded lines, dropped/too few desks/walls missing, "N seats are in the tray...",
   "N unused seats will be deleted when you save.", "N new desks", undo hint), `errors: { ... } satisfies
   Record<AiErrorKey, string>` (texts from consult-ux-architect R5, each with its next action), `invalidLead`,
   `reload`, `useMin(w, h)`. `roomlayout.ts` `done.ai_draft`: "AI draft loaded. Undo restores your previous layout."
7. Run all checks; record line counts in impl-log. If product lines pass ~800, move `layout-ai-api.ts` and its test to
   SIM-119.5b and record it.

Rules: **R1** `src/lib/layout-editor/ai-*.ts` import only `@/lib/*` (no React, no `fetch`, no `Date`); the client
under `src/ui/` imports lib only; nothing imports `src/server/**` (`pnpm check:layers`). **R3** no env, no secrets; the
prompt is sent only in the POST body and never logged. **R5** tests above. **R4** scope notes at the top. R2, R6, R7:
no server or schema change (the routes enforce org scope and auth codes).

## Slice B contract (SIM-119.5b)
Fixed here so the UX is decided once; SIM-119.5b plans the details.

- **Files:** `src/ui/roomlayout/useLayoutAiRun.ts` (hook: `useReducer` over `ai-dialog.ts`, token counter ref,
  `AbortController` ref, `inFlight` ref like `LayoutEditor.tsx:186-218`, a `stateRef` for the editor state read after
  `await`), `src/ui/roomlayout/LayoutAiDialog.tsx` (+ `.test.tsx` with `renderToStaticMarkup`, pattern
  `EditorWarnings.test.tsx`), `src/ui/roomlayout/useAiSetting.ts` (one `GET /api/org/ai-settings` through SIM-119.1's
  `createAiSettingsApi(apiFetch).get`, stale-drop like `useList.ts`), `EditorToolbar.tsx` (button after Undo, `tonal`,
  disabled reason in a `<p id>` with `aria-describedby`, like `saveBlock` l.39-54), `LayoutEditor.tsx` (hook + dialog
  inside the editor, `dialogOpen: guard.pending !== null || ai.open` at l.238), `LayoutEditorPage.tsx` (`AdminEditor`
  fetches the setting, passes it as a prop).
- **Result in the modal (Q2 default).** One `EntityFormDialog` (`scrollable`, not `wide`) for every step, no change to
  the kit: per step `submitLabel`/`submittingLabel`/`cancelLabel`. Busy steps: Cancel reads "Stop waiting" and
  `onClose` maps to `stop`; Esc does the same. `confirming`: `dismissible={false}`. Result step: submit "Another
  option", Cancel "Done" (closes, keeps the shown draft). Prompt in `DialogTextarea` (`EntityFormDialog.tsx:197`).
- **Waiting:** one always-mounted `role="status"` region; the waiting line changes at 20 s and 60 s; no progress bar;
  "This can take up to 2 minutes." Errors use the dialog's `role="alert"` slot.
- **Result step:** summary (plain text), "Option n of N" switcher as real buttons with `aria-pressed`, counts (tray,
  deleted on save, new desks), dropped items (≤ 5 refs, "and N more"), too few desks, walls missing, degraded line,
  the undo hint. `no_door`/`unreachable_seat` are left to the editor's own `EditorWarnings`.
- **Flow wiring:** `confirmOk` → `planSizeSaved` → `aiResized` (rebase) / nothing (same) / `onReload()` (reload,
  dialog unmounts; the draft was clean). `drawOk` → `planDraftApply` → `aiDraft{replace: replaceNext}` + `drawOk`, or
  `failed`. `select` → `aiDraft{replace:true}` with the stored draft. Close → abort, then `onReload()` if
  `needsReloadOnClose`. A reloadable error shows a "Reload room" button calling `onReload`.
- **Settings link** (Q6): when the reason is `setting_off`, the reason line holds a link button to `AI_SETTINGS_PATH`
  through `guard.request(...)`.
- **Tests (B-1..B-8):** static renders of each step; disabled reasons; the busy footer; the result switcher;
  **B-7 escaping**: a reason and a summary `<img src=x onerror=alert(1)>` render as escaped text and the markup has no
  `<img`; no `dangerouslySetInnerHTML` in the new files (grep). Playwright at review: happy path, invalid prompt, size
  too small (min, "Use W × H"), another option and switch back, double-click on Draw (one request), Stop waiting,
  occupied room, AI off with the Settings link, dirty draft. The provider is faked with Playwright `page.route` on the
  three routes unless SIM-119.2/119.4 ships a dev fake (A12); no product code is added for it.

## Specialist input used
- consult-frontend-developer:
  - Adopted: pure `draftFromAiResult` with the seat invariant and the editor key/sprite rules (B); `aiDraft` with
    commit-then-replacePresent (B); `aiResized` in place instead of a remount, with a reload fallback (C); clean draft
    required (D); option cap 5 plus a separate `tried` list (E); token guard and abort, no abort of the size PUT (F);
    `aiErrorFor` with `run_expired` for the generate-time `ai_prompt_invalid` (G); plain text with a 200 cut (G);
    warnings filter (H); test list (I); reuse of the SIM-119.4 readers (J); API client shape like `theme-api.ts` (A).
  - Changed: `base` is the editor baseline, not "the draft captured at open" (same value with a clean draft, but
    correct after a draft is applied); occupancy also uses `avatarSeed` (a `cannot` seat hides its occupant in
    `state`); options store the built `Draft` instead of the raw result (no base to keep around); the gate moves to
    `src/lib` (pure); the size PUT is always sent (the server answers `changed:false`), so a stale version shows up
    before Draw; `aiResized` carries a prebuilt draft so the reducer cannot fail.
  - Rejected: a client-side `validateLayoutSaveSpec` run inside the builder (`editorFlags` already runs it and shows
    the Save block).
- consult-ux-architect:
  - Adopted: toolbar placement and the `saveBlock`-style reason line (R1); the step machine and texts (R2); "Stop
    waiting", rotating waiting lines, client timeout above `T_TOTAL` (R3); counts for tray and deleted seats and the
    dropped-item list (R4); the error copy table (R5); a11y rules (R6); pure helpers with tests (R8).
  - Changed: "Generate" while dirty is disabled (its own recommended fallback for v1); the AI-off case is a disabled
    button with a Settings link rather than a plain link in its place (ticket: "disabled with the reason / link").
  - Rejected for v1: the sidebar result panel (Q2: the modal is cheaper; reasons there); a client cooldown after Stop
    waiting (the server's 409 `ai_run_in_progress` covers it, Q3).

## Assumptions
- **A1 SIM-119.4 slice A** (`/home/user/wt-SIM-119.4/work/tickets/SIM-119.4/plan.md`, BLOCKED on its defaults):
  `POST /api/rooms/[id]/layout/ai/size {prompt}` → `AiSizeResponse { runId, w, h, adjusted, reason, sizeReason, room:
  { w, h, saved, minW, minH, layoutVersion } }`; `PUT .../ai/size {w, h, baseVersion}` → `AiSizeSaveResponse { w, h,
  layoutVersion, changed }`; `readAiSizeResponse`, `readAiSizeSaveResponse`, `AI_PROMPT_MAX = 2000` in
  `src/lib/layout-ai/api.ts`; `AI_MIN_GRID = {w:3,h:4}` in `src/lib/layout-ai/size-fit.ts`; error bodies `{error:
  {code, reason, runId}}` for `ai_prompt_invalid` and `{error: {code, min}}` for `layout_out_of_bounds` (`min` may be
  absent); `ApiErrorBody.error` gains `reason?`, `runId?`, `min?` in `src/lib/api/error.ts`. Codes: 400
  `invalid_request`; 404 `not_found`; 409 `ai_not_configured`, `room_occupied`, `ai_run_in_progress`, `layout_stale`,
  `layout_out_of_bounds`; 422 `ai_prompt_invalid`, `ai_key_invalid`, `ai_quota`, `invalid_model`; 502
  `ai_unavailable`, `ai_bad_output`; 503 `unavailable`. `minimumGridSize`/`resizeFloors` in
  `src/lib/layout-editor/resize.ts`: this ticket uses the server's `minW/minH` and `resizeRoom` (which calls
  `resizeFloors`), not `minimumGridSize` directly.
- **A2 SIM-119.4b** (contract in the SIM-119.4 plan, `## Slice B contract`): `POST .../ai/generate {runId, tried?}`
  (≤ 5 entries) → `AiGenerateResponse { runId, baseVersion, grid, repairRounds, degraded, layout: AiLayoutResult }` and
  `readAiGenerateResponse` in `src/lib/layout-ai/api.ts`; codes as the size POST, plus 422 `ai_prompt_invalid`
  without `reason` for an expired or foreign run and 409 `layout_out_of_bounds` with `min: AI_MIN_GRID`; total
  deadline `T_TOTAL` 120 s (SIM-119.4 Q2). If SIM-119.4b changes the expired-run signal (for example a new code),
  only `aiErrorFor` and its test change.
- **A3 AiLayoutResult** (SIM-119.3 plan §8, SIM-119.3b `src/lib/layout-ai/types.ts`): `{ w, h, floors, fixtures,
  seats: { seatId, code, setId, sprite, x, y, rotation }[], removedSeatIds, unplacedSeatIds, warnings: { code:
  "dropped_item" | "too_few_desks" | "no_door" | "unreachable_seat" | "walls_missing"; ref?; detail? }[], summary }`;
  every existing seat appears exactly once across `seats`/`removedSeatIds`/`unplacedSeatIds`; the result passes
  `checkLayoutRulesSpec`; `unreachable_seat.ref` is a slot key (not shown). SIM-119.3b's open Q1 default (a) puts
  leftover protected seats into `unplacedSeatIds` with `too_few_desks`; the draft then has a tray and Save is blocked
  until the Admin places them (existing behaviour). SIM-119.3b's caveat (a stored-unplaced seat of a hidden set placed
  by the compiler) surfaces through the editor's existing `hiddenNewSeatSets` Save block; nothing extra here.
- **A4 SIM-119.1** (`/home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md`, READY): `GET /api/org/ai-settings` →
  `AiSettingView { provider, model, configured, last4, needs_reentry }` (Admin); a row that does not decrypt is
  `configured:false, needs_reentry:true`; `readAiSettingView` in `src/lib/ai-settings.ts`; `createAiSettingsApi` in
  `src/ui/ai-settings/ai-settings-api.ts`; `AI_SETTINGS_PATH = "/configurations/ai"` in `src/lib/nav.ts`. Usable =
  `configured && !needs_reentry`. If SIM-119.1 is split (its fallback 119.1b), slice B needs the 119.1b nav constant.
- **A5** The editor mounts only for Admins on a wide screen (`LayoutEditorPage.tsx:51-117`), so the gate has no tier
  input.
- **A6** "No occupant" in the UI is a convenience check over placed seats; the server's 409 `room_occupied` (before any
  lease or provider call) is authoritative and has its own copy.
- **A7** With a clean draft (Q1) the present equals the baseline by value, so `draftFromAiResult` uses the baseline and
  `aiResized` can reset the history.
- **A8 Hotspots** (expect rebases): `src/lib/layout-editor/editor-state.ts`, `editor-state.test.ts`,
  `src/ui/copy/roomlayout.ts` (slice A); `LayoutEditor.tsx`, `EditorToolbar.tsx`, `LayoutEditorPage.tsx` (slice B).
  SIM-119.4 edits `src/lib/layout-editor/draft.ts` (`resizeRoom` refactor), which this ticket only reads. No ticket is
  IN_PROGRESS, REVIEW or DONE on these files (board: only BUG-026 DONE, cookie pop-up, unrelated).
- **A9** On `main` the ticket depends on SIM-119.4b (the worktree copy still says SIM-119.4; the orchestrator syncs it).
  Implementation starts after SIM-119.4b merges, which brings SIM-119.4, 119.3b and 119.1. Slice A does not depend on
  SIM-119.2.
- **A10** Terms follow the spec: "tiles" (l.855), "Draw" (ticket). UI copy is English (D36).
- **A11** The in-tab lock (busy state and `inFlight` ref) covers this tab; other tabs and Admins hit the server lease
  (409 `ai_run_in_progress`), which shows "Try again in a minute" and never traps the user.
- **A12** Playwright fake provider: SIM-119.5b uses `page.route` stubs unless a dev fake exists by then.

## Blocking questions
Each has a default; if Ming accepts all defaults the status flips to READY with no plan change. Q1-Q6 change the UX.

1. **Unsaved changes.** The button is disabled while the editor has unsaved changes ("Save or undo your changes
   first"), because the server builds the layout from the saved room and the size save bumps the layout version. This is
   one reason more than the ticket lists. Alternative: offer "discard changes and continue" (more code, still races the
   version). **Default: disabled.**
2. **Where the result lives.** Keep the result step in the same modal (summary, counts, warnings, option switcher,
   "Another option", "Done"), or close the modal after the first draft and show a non-modal sidebar panel with the same
   controls next to the canvas. **Default: modal.** Why: it is the cheaper option, and the size is already tight. With
   the modal the editor stays frozen while options exist, so switching options never loses edits. A panel lets the
   Admin edit the draft in between, so it would need edit tracking, a warning on switch, clearing options on a manual
   resize, and a second surface (about 150-200 more lines plus tests). Trade-off: the canvas is dimmed behind the
   modal. The Admin judges the draft after "Done" and can go back with one Undo. The panel can be a follow-up.
3. **Closing and stopping.** Done, Close or Esc outside a call closes the dialog and drops options and tried summaries
   (AC4). Esc or "Stop waiting" during a call aborts the wait and keeps the dialog open. No client cooldown after a
   stop: a quick retry may get the server's "already being generated, try again in a minute". **Default: yes.**
4. **Client wait limits.** The client gives up after 75 s for the size call and 135 s for Draw (SIM-119.4b `T_TOTAL`
   120 s + 15 s), and the copy says "This can take up to 2 minutes". This follows SIM-119.4 Q2 (production proxy
   timeout). If `T_TOTAL` changes, the constants follow. **Default: yes.**
5. **Changing the description.** "Change description" after a size suggestion starts a new series: a new prompt check
   and size step, with options and tried summaries cleared. The draft on the canvas stays until the next one replaces
   it. The prompt text is kept while the editor is open, so reopening shows it again. **Default: yes.**
6. **AI off.** When the org has no usable AI setting, the button stays visible but disabled, with the reason ("Set up
   AI in Settings" or "The API key needs to be entered again") and a link "Open Settings → AI". The link goes through
   the leave guard. **Default: yes.**
7. **Split.** Accept the split below (SIM-119.5 = this slice A, SIM-119.5b = dialog UI and wiring). **Default: yes.**

## Split proposal
Total ticket estimate: about 1,250 product lines plus about 1,100 test lines, well above M.

| Slice | Contents | Ticket ACs | Depends on | Estimate |
|---|---|---|---|---|
| **A: this plan (SIM-119.5)** | `src/lib/layout-editor/{ai-draft,ai-dialog,ai-gate}.ts`, editor actions `aiResized`/`aiDraft`, `src/ui/roomlayout/layout-ai-api.ts`, `src/ui/copy/layout-ai.ts`, the `roomlayout.ts` notice line; tests | Logic of AC1-AC5 | SIM-119.4b (brings 119.4, 119.3b, 119.1) | ~725 product + ~850 test |
| **B: new ticket SIM-119.5b** "Layout editor: Generate with AI dialog UI and wiring" (Areas ui, ux; Gate none) | `useLayoutAiRun.ts`, `LayoutAiDialog.tsx`, `useAiSetting.ts`, `EditorToolbar.tsx` button and reason, `LayoutEditor.tsx`/`LayoutEditorPage.tsx` wiring, static render tests including escaping, Playwright check | Visible AC1-AC5 | SIM-119.5 | ~540 product + ~250 test |

- Fallback if slice A passes ~800 product lines: `layout-ai-api.ts` and its test (~140 + ~150) move to SIM-119.5b.
- The orchestrator creates SIM-119.5b with the `## Slice B contract (SIM-119.5b)` section as its technical notes, and
  points SIM-119.6 (image upload) at SIM-119.5b.
- Follow-ups (not in either slice): the sidebar result panel if Ming prefers it (Q2); a lasting "N seats will be
  deleted when you save" line in `EditorWarnings` for any draft with `removed` seats; the audit-log view of AI runs
  (SIM-119.4 A9).
