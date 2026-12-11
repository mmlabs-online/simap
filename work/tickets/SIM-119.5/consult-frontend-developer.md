# Consult: frontend-developer — SIM-119.5

# Consult: frontend-developer, SIM-119.5 ("Generate with AI" dialog)

Read: the ticket; spec LAY-08 (l.838-881) and §4; D110-D117 and D190 (D113 sits in an omitted long line, so I used the spec text l.866-868); the 119.4 consult; the 119.3 plan (`## Exported interfaces`, §5-8); the 119.1 plan (`AiSettingView`, route `/api/org/ai-settings`); and these files in the 119.5 worktree: `src/lib/layout-editor/{draft,types,editor-state,save-plan,history}.ts`, `src/lib/api/fetch.ts`, `src/lib/sprites/map-view.ts`, `src/ui/roomlayout/{LayoutEditor,LayoutEditorPage}.tsx`.

## Findings

1. **Editor architecture.**
   - `LayoutEditor` owns an `editorReducer` (`EditorState`: `history`, `baseline`, `baseVersion`, `readOnly`, `specs`, `seatSets` (hidden ones included), `save`, `notice`).
   - The page remounts the editor (`key=seen.current.n`) whenever `useRoomLayout` returns a new `view`, which `onReload` triggers. A dialog rendered inside `LayoutEditor` therefore loses all of its state on a reload.
   - `saveDone` rebuilds via `initEditor`. `apiFetch` passes `...init`, so a `signal` works.
   - Modal dialogs are everywhere under `src/ui/**/*Dialog.tsx`. Reuse that kit.
2. **The draft model has what D113 needs.**
   - `Draft = { w, h, floors, items, tray, removed, nextKey }`.
   - `planSave` refuses while `tray.length > 0`, so Save is blocked until the Admin places tray seats.
   - `buildSavePayload` and `isDirty` diff against `baseline`. `removed` is deleted on save.
   - `commit` and `replacePresent` in `history.ts` give one undo step.
   - New desks use keys `n:${nextKey}`, fixtures `f:${nextKey}`. A new seat has `sprite = anchorKey(set)` and no `set` field for Standard. This is the convention `draftFromAiResult` must follow.
3. **The server's seat snapshot is the saved state, not the editor's.** The AI result lists every existing seat id exactly once, in `seats`, `removedSeatIds` or `unplacedSeatIds`. An unsaved editor change (deleted seat, new desk, tray state) is invisible to the server. Applying the result to a dirty draft would be ambiguous.
4. **The size PUT bumps `layout_version`.** `state.baseVersion` and `baseline.w/h/floors` then go stale. `onReload` would fix them but remounts the editor and kills the dialog.
5. **Occupancy in the UI.**
   - `MapView.seatViews[id].state` is one of `empty|occupied|mine|pending|cannot`. An occupant means `occupied` or `mine`; `pending` is a request, not an occupant.
   - `seatViews` covers placed seats only. Unplaced seats could have occupants and are not in it. The server's 409 `room_occupied` (checked before any provider call) is authoritative. The UI check is a convenience.
6. **"Usable AI setting".** `GET /api/org/ai-settings` returns `AiSettingView { configured, needs_reentry, ... }`, Admin only. Usable means `configured && !needs_reentry`. The 119.4 routes also return 409 `ai_not_configured` as a backstop.
7. **API contract (119.4), in practice.**
   - `POST .../ai/size {prompt}` returns `{runId, w, h, reason, sizeReason, room:{w,h,minW,minH,layoutVersion}}`, or 422 `ai_prompt_invalid` with `error.reason` and `error.runId`.
   - `PUT .../ai/size {w,h,baseVersion}` returns `{w,h,layoutVersion}`. Errors: 409 `layout_out_of_bounds` with `error.min`, and 409 `layout_stale`.
   - `POST .../ai/generate {runId, tried?}` returns `{runId, baseVersion, grid, repairRounds, degraded, layout}`. Its `ai_prompt_invalid` with `reason: "prompt not checked"` means the run id is expired or invalid.
   - `tried` holds at most 5 strings; the prompt is read server-side from the run row.
   - The 119.4 plan puts `AiGenerateResponse`, `AiSizeResponse` and `readAiGenerateResponse` in `src/lib/layout-ai/`. The UI must reuse them, not re-declare them.
   - Other codes: 409 `ai_run_in_progress`, 409 `room_occupied`, 409 `ai_not_configured`, 422 `ai_key_invalid` and `ai_quota`, 502 `ai_unavailable` and `ai_bad_output`, 503 `unavailable`.
   - Responses can take up to about 120 s. A reverse proxy may cut them (119.4 Q4).
8. **Warnings overlap.** `EditorWarnings` already shows `noDoor` and `unreachable` from `draftWarnings` on the live draft. The result's `warnings` (`dropped_item`, `too_few_desks`, `no_door`, `unreachable_seat`, `walls_missing`) must not double-report the first two.

## Recommendations

### A. File and state structure (R1: all of it in ui and lib, no server imports)

| File | Content | Tested by |
|---|---|---|
| `src/lib/layout-editor/ai-draft.ts` | Pure `draftFromAiResult(result, base: Draft, seatSets: readonly SeatSetDto[]): { ok:true; draft; summary: AiDraftSummary } \| { ok:false; reason:"seats_changed" }` | `ai-draft.test.ts` |
| `src/lib/layout-editor/ai-dialog.ts` | Pure dialog reducer and helpers (below) | `ai-dialog.test.ts` |
| `src/ui/roomlayout/layout-ai-api.ts` | `createLayoutAiApi(apiFetch)` with `suggestSize`, `confirmSize`, `generate` (each takes a `signal`). Never throws, returns a discriminated `{ok:true,value}` or `{ok:false,code,reason?,min?,runId?}`, mirroring `theme-api.ts` / `ai-settings-api.ts` | `layout-ai-api.test.ts` (fake `fetchFn`) |
| `src/ui/roomlayout/LayoutAiDialog.tsx` | Presentational view over reducer state (steps, option switcher, warnings, errors) | render test |
| `src/ui/roomlayout/useLayoutAiRun.ts` | Hook: `useReducer`, `AbortController` ref, run-token counter, calls the api, dispatches | indirectly |
| `src/ui/copy/layout-ai.ts` | All copy, including one message per code and warning labels | none |
| `src/ui/roomlayout/ai-gate.ts` | Pure `aiButtonState({tier, setting, seatViews, unplacedCount, readOnly, dirty, running})` returning `{kind:"hidden"} \| {kind:"enabled"} \| {kind:"disabled", reason:"occupied"\|"unsaved"\|"read_only"\|"setting_off"\|"setting_loading"\|...}` | `ai-gate.test.ts` |

Placement:
- Mount the dialog and its hook inside `LayoutEditor`, next to `EditorToolbar`.
- Fetch the AI setting once in `AdminEditor` and pass it as a prop, so tests can inject it. `AdminEditor` already builds the other api clients.
- Use `readAiSettingView` from 119.1.
- While the setting loads or errors, show the button disabled with a short reason, not hidden. AC1 says "appears only for an Admin"; the editor is already admin-only.

**Dialog reducer** (all pure):
- `Step`: `"prompt" | "sizing" | "size" | "confirming" | "ready" | "drawing" | "result"`.
- State: `{ step, prompt, runId, suggestion:{w,h,reason,sizeReason}, minW, minH, w, h (editable), options: Option[], active: number, tried: string[], error: AiUiError | null, runToken }`.
- `busy = step in {sizing, confirming, drawing}`. Disable every action button while busy (AC5). Also guard in the hook with an `inFlight` ref, like `save()` does, so a double-click before the next render cannot start a second call.
- Editing the prompt after the size step goes back to `prompt` and clears `runId` and `options` (119.4 requires a fresh `POST size`).
- Option history: `{ id, summary, result: AiLayoutResult, warnings, repairRounds, degraded }`. Cap at 5 (last few). Store the `AiLayoutResult` and build the `Draft` at apply time, which is cheap and keeps the pre-AI base in one place.
- `tried` is a separate list of every summary generated this session, sent as the last 5, deduped. It survives option eviction. The server cleans each entry again.

### B. Building the editor draft (`draftFromAiResult`, D110/D113)

- **Input base:** the pre-AI draft, captured at dialog open. It must equal the baseline (see D).
- **Build:**
  - `w/h/floors` from the result.
  - Fixtures become `EditorItem{kind:"fixture", key:"f:"+k, seatId:null, code:null}`, replacing every existing fixture (D113).
  - Reused seats (`seatId != null`) become `{key:"s:"+id, seatId, code, sprite, x, y, rotation}`. The set comes from the base's seat or tray entry for that id, falling back to `seatSets` via `toShapeRef` (`seat-sets.ts:17`). `state.seatSets` includes hidden sets, so a hidden set still resolves. Standard (`setId` null) gets no `set` field.
  - New seats (`seatId: null`) become `{key:"n:"+k, seatId:null, code:null, sprite: anchorKey(set), set when setId!=null}`.
  - `nextKey` = the max key counter used + 1, shared across `n:` and `f:` as `placeSeat` and `placeItem` do.
- **`removed`:** `removedSeatIds` resolved to `SeatRef{id, code, set}` from the base (items with `seatId`, plus tray). This feeds `planSave.deletes` and the existing delete path.
- **`tray`:** `unplacedSeatIds` resolved the same way (D113 "protected seat stays"). Seats already in the base tray that the result puts in `seats` are placed; those in `removedSeatIds` are removed.
- **Invariant check** (returns `seats_changed`, so the UI says "the room changed, reload"): every seat id known to the base appears exactly once in `seats ∪ removed ∪ unplaced`, and every non-null `seatId` in the result is known to the base. Never silently drop a base seat into nothing; if one is missing, fail.
- **Validation:** run `checkLayoutRulesSpec(rulesInput(draft), state.specs)` and `savePayload`-style validation on the result. The compiler guarantees validity, so a failure is a client/server drift: surface "the draft could not be loaded" instead of loading a broken draft. Use `withoutDeskFixtures` as a cheap guard, as `initEditor` does.
- **Not dirty after apply is a bug.** The draft differs from the baseline, so `isDirty` is true and Save and the leave guard work through the normal path (AC3).

**Reducer action** (`editor-state.ts`; hotspot, keep it small):
- `{ type:"aiDraft"; draft: Draft; baseVersion: number; replace: boolean }`.
- `replace:false` (first option of the dialog session): `commit(history, draft)`, one undo step back to the pre-AI draft.
- `replace:true` (Another option and switching back): `replacePresent`, so undo always returns to the pre-AI draft in one step.
- In both cases: clear `selection` and `tool`, set `notice` to a new kind (e.g. `{kind:"done", what:"ai_draft"}`), set `baseVersion` from the response. If the response `baseVersion` differs from `state.baseVersion` after the size step, show `layout_stale` copy (reload) instead of applying.
- The editor is frozen while the dialog is open, so no manual edits happen between options. Closing the dialog keeps the last shown option as the draft.

### C. Size step and the `layout_version` bump

- Step 1 shows the suggested `w × h`, `reason` and `sizeReason` as plain text, plus two editable number inputs. Validate inline against `[minW..grid max]` × `[minH..grid max]` from the response's `room` (`LAYOUT_LIMITS.grid`), and still show a server `layout_out_of_bounds` with `min` as inline copy ("the smallest size that fits your items is W × H").
- "Confirm size": if `w,h` equal the current grid, skip the PUT (the server is idempotent anyway) and move to `ready`. Otherwise `PUT size {w,h,baseVersion: state.baseVersion}`.
- On success, dispatch `{type:"aiResized", w, h, version}` (hook-level, no remount). The reducer:
  - sets `baseVersion = version`;
  - applies `resizeRoom` to baseline AND present locally, with the same function and `state.specs`, to mirror the server's floor rule (119.4 aims to share that logic);
  - keeps `history` as a fresh `startHistory(newBase)`, valid because the draft was clean.
- If `resizeRoom` fails locally after a server success, fall back to `onReload()`, accepting the remount (draft was clean, so no loss; the dialog closes with a notice).
- On 409 `layout_stale`, show reload copy with a reload button that calls `onReload()`.
- Closing after confirm and before Draw leaves the room resized and the editor consistent (not dirty). Say so in the dialog ("size saved").

### D. Require a clean draft (open question below, recommended default)

Because the server snapshot ignores unsaved edits (finding 3) and the size PUT bumps the version, require `!dirty` to enable the button, with the reason "Save or undo your changes first". The alternative is to confirm discarding changes, then reset the draft to the baseline. That is more code and still races `baseVersion`. This adds a third disabled reason beyond the ticket's list; flag it in the plan.

### E. "Another option" and `tried`

- "Another option" is enabled only in `result`, with `runId` set, not busy. It calls `generate {runId, tried: last 5 summaries}`. On success it appends an option, makes it active, and dispatches `aiDraft{replace:true}`.
- Option switcher: a small list or tabs "Option 1..N" with each summary as plain text. Selecting dispatches `aiDraft{replace:true}` from the stored result. No server call.
- Edge: a response whose `layout.summary` is already in `tried` is still shown, since the server dedupes in the prompt, not the client.
- Keep at most 5 options. On the sixth, drop the oldest, but keep its summary in `tried`.
- Closing the dialog clears `options` and `tried` (AC4 "until the dialog closes"). Reopening starts at `prompt` with an empty state (ideally keep the last prompt text for convenience).

### F. Abort on close and the run lock

- The hook keeps `abortRef: AbortController | null` and `token: number`. Every call: `abort previous (should not exist) → new AbortController → token+1`. After each `await`, drop the result if `signal.aborted` or the token changed.
- Close, unmount and Escape abort. Do not dispatch after abort. An `AbortError` is silent. Reuse the `ApiAccessError` handling other flows use for `signed_out` and similar (no extra sign-out path; `apiFetch` does the 401/403 resend only before side effects).
- The server records `client_aborted` and releases the lease. A quick reopen may get 409 `ai_run_in_progress`. Copy: "A run for this room is still finishing. Try again in a moment."
- Block closing by Escape or backdrop while `confirming`, because the PUT must finish or fail cleanly (no abort of a write). It is fast. Allow abort while `sizing` and `drawing`.
- A dropped connection (proxy cut, network error, not abort) maps to a retry message that says the run may still be finishing for up to a minute (119.4 risk).

### G. Error display (plain text)

- Pure `aiErrorFor(res): AiUiError` in `ai-dialog.ts`, mapping each code to a copy key. Unknown or missing codes map to a generic error.
- **Rendering rule:** the model's `reason`, `summary`, warning `ref`/`detail` and `tried` are untrusted text. Render them only as React text children, never HTML or markdown. Truncate defensively to 200 chars. Add a test that a `<script>`-style reason renders escaped, via `renderToStaticMarkup`.
- Step 0 refusal: show `error.reason` under a heading ("The model could not use this prompt:"), keep the prompt editable, show no size and no layout (AC2). Keep `runId` null.
- `ai_prompt_invalid` from `generate` with reason `"prompt not checked"` (server literal) is an expired run. Don't show the raw string: return to `prompt` with "Check your description again".
- Copy for each of: `ai_prompt_invalid`, `ai_key_invalid`, `ai_quota`, `ai_unavailable`, `ai_bad_output`, `room_occupied`, `ai_run_in_progress`, `ai_not_configured` (with a link to Settings → AI), `layout_out_of_bounds` (with min), `layout_stale` (reload), `unavailable`, generic. `src/ui/copy/layout-ai.ts` must be exhaustive against the 119.4 code list; do not duplicate into `copy/api.ts` (that one is `Record<ApiErrorCode,string>` and belongs to 119.4).
- Only `signed_out`-type access errors escape the dialog (global handler).

### H. Warnings and the result summary

- Show `layout.summary`, `repairRounds` and `degraded` ("partly repaired" for `repair_failed`, "stopped early" for `deadline`).
- List `dropped_item` entries (count plus up to N refs) and `too_few_desks`. Skip `no_door`/`unreachable_seat` (the editor already shows them). Show `walls_missing` as a one-line note.
- Always state counts: "N seats left in the tray, place them before saving", "N seats will be deleted when you save".
- Do not auto-close on success. Show "Use this draft" (just closes) and "Another option".

### I. Testability (Vitest, no DOM library per D2)

Pure tests:
- `ai-draft.test.ts`: reused seat keeps id, code and own set; new seats get `n:` keys and `anchorKey` sprite; fixtures replaced; `removed` and `tray` resolved; `nextKey` correct; invariant failure returns `seats_changed`; result passes `checkLayoutRulesSpec`; Standard has no `set`; hidden set resolves; resulting draft is dirty and `planSave` is blocked iff tray is non-empty (use `editor.golden-harness.ts` fixtures).
- `ai-dialog.test.ts`: step transitions; `busy` blocks every start action; option cap of 5 with `tried` retention; switch-back; prompt edit resets `runId`; stale token ignored; abort leaves state unchanged.
- `ai-gate.test.ts`: every disabled reason, occupied via `occupied|mine`, `pending` not occupied, read-only and dirty.
- `layout-ai-api.test.ts`: call shapes (URLs, bodies, `signal` passed), `tried` capped at 5, error body mapping (including `reason`, `min`, `runId`), a non-JSON body, and that the prompt never appears in logs.
- Reducer tests in `editor-state.test.ts`: `aiDraft` first/replace and undo, `aiResized` after a clean draft.
- Static render tests via `renderToStaticMarkup` for each step and for plain-text escaping (pattern in `EditorWarnings.test.tsx`).
- Browser (Playwright at review): the full flow with a fake provider, plus disabled states (occupied room, unconfigured org, dirty draft, double-click on Draw).

### J. Ordering with 119.4

- Write the UI against `readAiGenerateResponse` and the size reader from `src/lib/layout-ai/`. If 119.4 has not merged `ApiErrorBody.reason/min/runId`, write a local `readAiErrorBody(unknown)` that defaults safely. Declare it a dependency in the plan.

## Risks

- **Remount destroys the dialog** if any step calls `onReload`. Keep the dialog state above the draft; the `aiResized` action exists to avoid a remount.
- **Client and server resize rules can drift** (`resizeRoom`). Mitigation: use the shared pure function and fall back to `onReload` if the local resize fails.
- **Occupant detection in the UI is incomplete** (unplaced seats, seats the Admin can't see as "occupied"). The server's `room_occupied` remains the real guard, and its copy must work from inside the dialog.
- **`reason`, `summary`, `ref` come from a model**. Any `dangerouslySetInnerHTML` or markdown rendering is a regression. Keep them text-only and bounded.
- **Late results after Close:** a response that arrives after abort or reopen must be dropped (token check), or it loads a draft the Admin never asked for.
- **Long calls (up to ~120 s):** a user may think the UI froze. Show a spinner with elapsed time or "this can take up to two minutes", and keep Close available.
- **Hotspot files** (`editor-state.ts`, `LayoutEditor.tsx`, `copy/roomlayout.ts`): rebase conflicts are likely if other ticket branches touch them. Keep new copy in `copy/layout-ai.ts` as the ticket says.
- **Size:** M is tight (lib draft builder, reducer, api client, hook, dialog, copy, reducer action, tests). Fallback split if over: 119.5a = pure lib (`ai-draft`, `ai-dialog`, `ai-gate`, api client, reducer actions) and 119.5b = dialog UI and wiring.
- **Dependency on unplanned shapes:** `AiLayoutResult` (119.3b) and the DTO readers (119.4). Changes there change `draftFromAiResult`.

## Open questions

1. **Dirty draft:** is "disabled with reason" when there are unsaved changes acceptable, or should the Admin be offered "discard changes and continue"? I recommend disabled, since the server ignores unsaved edits. It is an extra condition beyond the ticket.
2. **"Settings → AI" link:** what is the route? 119.1's page path was not visible to me; I did not find it in the files I read. Needs a nav constant from `src/lib/nav`.
3. **Setting state source:** one `GET /api/org/ai-settings` at editor load (my default), or a cheaper "AI enabled" flag in an existing payload? The setting GET is Admin-only; fine here.
4. **After Draw, if the Admin closes the dialog:** keep the draft as unsaved (my default) or ask? D110 says it stays a draft, and undo reverts it.
5. **Tray seats at open:** if the base tray is non-empty, is that allowed (the result may place or remove them)? I assume yes, since the server sees them too.
6. **Elapsed-time display and the proxy timeout** (119.4 Q4): should the copy promise "up to 2 minutes"? Depends on Ming's answer on `T_total`.
7. **Reusing the prompt text** on reopen: keep the last prompt in memory for the session, or always blank? I default to keeping it until the editor unmounts.

Files referenced (absolute): /home/user/wt-SIM-119.5/work/tickets/SIM-119.5/ticket.md, /home/user/wt-SIM-119.5/src/lib/layout-editor/draft.ts, /home/user/wt-SIM-119.5/src/lib/layout-editor/types.ts, /home/user/wt-SIM-119.5/src/lib/layout-editor/editor-state.ts, /home/user/wt-SIM-119.5/src/lib/layout-editor/save-plan.ts, /home/user/wt-SIM-119.5/src/lib/layout-editor/history.ts, /home/user/wt-SIM-119.5/src/lib/api/fetch.ts, /home/user/wt-SIM-119.5/src/lib/sprites/map-view.ts, /home/user/wt-SIM-119.5/src/ui/roomlayout/LayoutEditor.tsx, /home/user/wt-SIM-119.5/src/ui/roomlayout/LayoutEditorPage.tsx, /home/user/wt-SIM-119.4/work/tickets/SIM-119.4/consult-api-platform-engineer.md, /home/user/wt-SIM-119.3/work/tickets/SIM-119.3/plan.md, /home/user/wt-SIM-119.1/work/tickets/SIM-119.1/plan.md.
