## Attempt 1 — 2026-12-11
Verdict: PASS

Reviewed `ticket/SIM-119.5b` at 4aff2045 against `origin/main` (18 files, +2018 / -4; product code only under
`src/ui/**`).

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format", exit 0
- `pnpm typecheck` — route types generated, exit 0
- `pnpm check:layers` — "2267 files, no violations", exit 0
- `pnpm test` — Test Files 893 passed | 1 skipped (894); Tests 9240 passed | 7 skipped (9247), exit 0 (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (needs Postgres; CI runs it). The diff touches no server, route or SQL file.
- `grep dangerouslySetInnerHTML` over `LayoutAi*.tsx`, `useLayoutAiRun.ts`, `ai-run.ts`, `useAiSetting.ts`,
  `EditorToolbar.tsx` — no output. No `console.*` or `process.env` in the new files.
- Browser check (Playwright, Chromium; plan AC13): `pnpm dev --port 3100` in the worktree, with no dev-token file and no DB.
  Every `/api/**` request was answered by `page.route` stubs: `/api/me` (Admin), `/api/rooms`, layout GET/PUT (8×6 room,
  two seats `Phòng-A-01`/`Phòng-A-02`, version 3), map items, seat sets, `/api/org/ai-settings`, size POST/PUT, and
  generate (two layouts, the second with a `dropped_item` warning). Unknown paths got 404. No `.env*` or token file was
  read. This follows the SIM-093.2 precedent. Script and screenshots are in the reviewer scratchpad only. **43/43
  assertions passed**, covering P1–P10 (details below).

### Acceptance criteria
- [x] 1 Toolbar button, reasons, Settings/Retry, distinct ids. Evidence: `EditorToolbar.tsx:39-47` (button after Undo,
  `tonal`/`sm`, `aria-describedby` only when disabled) and `:68-82` (`#editor-ai-reason`, re-entry variant, Settings
  link for `setting_off`, Retry for `setting_error`). Tests in `LayoutEditorViews.test.tsx`: "toolbar AI button:
  enabled…", "one reason per disabled kind…", "setting_off shows the Settings link; reentry text; setting_error shows
  Retry", "Save block and AI reason render together with distinct ids". Browser: P7.off, P7.reentry, P7.link (navigates
  to `/configurations/ai` through `guard.request`, `LayoutEditor.tsx:284`), P8.occupied, P9.unsaved (button disabled,
  `aria-describedby="editor-ai-reason"`, "Save or undo your changes first.").
- [x] 2 Prompt step and invalid prompt. Evidence: `LayoutAiDialog.tsx:127-143`, `:231-235`. Tests in `LayoutAiDialog.test.tsx`:
  "prompt step…", "prompt at the limit…", "prompt_invalid: alert holds the lead line and the quoted reason". Test in
  `ai-run.test.ts`: "submitPrompt failure…". Browser P2: a 422 reason with `<script>` shows as literal text, focus is
  on the TEXTAREA, and no size step appears.
- [x] 3 Size step, out of bounds, rebase/reload. Evidence: `LayoutAiDialog.tsx:145-197`, `ai-run.ts:67-106`. Tests in
  `ai-run.test.ts`: "confirm sends {w,h,baseVersion} read at call time and no signal", "confirm: rebase dispatches
  aiResized before confirmOk; same does not", "confirm: a size that cuts items reloads once…", "confirm failures:
  out_of_bounds keeps min; timeout and network read as size_unknown". Browser P1.confirm-put (`{"w":8,"h":6,
  "baseVersion":3}`); P3 ("Smallest size: 7 × 5", "Use 7 × 5" fills 7/5, the second PUT passes and shows "Room size
  saved: 7 × 5"; Close then reloads the room once because `needsReloadOnClose`).
- [x] 4 Draw loads an unsaved draft; frozen editor → `layout_stale`. Evidence: `ai-run.ts:108-148`. In the
  `ai-run.test.ts` draw tests the generate result `runId` is `RUN2`, so sending the option's id would fail them. Tests
  in `ai-run.test.ts`: "draw ok…", "draw reads baseline and baseVersion after the await", "editor read-only or saving
  at result…", "seat list mismatch…". Browser P1: the canvas changes behind the dialog; after Done, "Unsaved changes"
  shows; one Undo restores the item list ("Desk Phòng-A-01 at 1, 1" / "at 4, 1"), leaves the editor clean and disables
  Undo. A second draw followed by "Save layout" sends the normal layout PUT (`{"baseVersion":3,"w":8,"h":6,…}`).
- [x] 5 Result step, Another option, switcher. Evidence: `LayoutAiResult.tsx:22-55`, `ai-run.ts:150-156`. Tests in
  `LayoutAiDialog.test.tsx`: "result step…", "result with notes…". Tests in `ai-run.test.ts`: "draw ok … second draw
  replace:true with tried", "select applies the stored draft with no API call…". Browser P4: the second generate body
  is `{"runId":<size run id>,"tried":["Phòng họp 12 chỗ: hai dãy bàn"]}`; "Option 2 of 2" has `aria-pressed="true"`;
  the dropped ref `Cây xanh <b>lớn</b>` shows as literal text; pressing "Option 1 of 2" sends no request and the canvas
  pixels equal option 1 again.
- [x] 6 Lock, token, Stop waiting, `confirming` cannot be dismissed. Evidence: `ai-run.ts:34-48` (lock taken
  synchronously before the first await; `settle` releases only on a matching token), `:159-179` (retire, and no-op in
  `confirming`), `LayoutAiDialog.tsx:123-124` (`dismissible={step !== "confirming"}`, `onClose` → stop while busy).
  Tests in `ai-run.test.ts`: "double start while in flight…", "stop aborts the signal…", "a stale call's finally keeps
  the newer call's inFlight", "stop and close while confirming do nothing". Test in `LayoutAiDialog.test.tsx`:
  "confirming: Saving size..., Cancel disabled". Browser P5 (a double-click on Draw sends exactly 1 generate request).
  Browser P6: with a 30 s generate delay, Stop waiting returns to the ready step with no alert, and the next Draw shows
  the `ai_run_in_progress` copy.
- [x] 7 Status region and wait phases. Evidence: `useLayoutAiRun.ts:24-34` (two `setTimeout`s keyed on step+token, no
  interval), `LayoutAiDialog.tsx:34-40`, `:218-220`. Tests in `LayoutAiDialog.test.tsx`: "one role=status region in every
  step", "drawing: waiting line per phase…". Browser P6.phase: at 1 s the status reads "Asking the AI to plan the room..."
  and at 21 s "Still working. Placing desks and furniture...", and the background hint appears only after 20 s.
  P1.status-region shows exactly 1 region; P4.status reads "Showing option 1 of 2".
- [x] 8 Errors and next actions. Evidence: `LayoutAiDialog.tsx:222-258`, `:85-89`. Tests in `LayoutAiDialog.test.tsx`:
  "reloadable errors show Reload room and disable submit", "settings errors show the Settings link", "every error key
  renders its copy…". Browser P8.server: a 409 `room_occupied` on the size POST shows the copy, "Reload room" and a
  disabled submit. Reload refetches the layout, the editor remounts and the dialog closes.
- [x] 9 Close, unmount, shortcuts. Evidence: `ai-run.ts:172-179`, `useLayoutAiRun.ts:36-39` (unmount abort),
  `LayoutEditor.tsx:258` (`dialogOpen: guard.pending !== null || ai.s.open`), `LayoutEditor.tsx:372-381` (dialog
  rendered inside the `onKeyDown` div). Test in `ai-run.test.ts`: "close aborts, bumps the token…; reload:false skips".
  Browser P1.ctrlz-blocked: Ctrl+Z and Delete with the dialog open leave the canvas pixels unchanged. P10.esc: Esc
  closes in the size step. P10.focus-return: focus goes back to "Generate with AI". P1.no-reload: Done after a draft
  makes no layout GET.
- [x] 10 B-7 model text only as text. Evidence: every model string is a text node (`LayoutAiDialog.tsx:150,153,233`,
  `LayoutAiResult.tsx:27,48`). No `aria-label`/`title` carries model text, and there is no `dangerouslySetInnerHTML`.
  Test in `LayoutAiDialog.test.tsx`: "B-7 escapes model text and keeps it out of attributes". Browser P1: the
  suggestion reason `<img src=x onerror=alert(1)>` shows literally, the dialog holds 0 `<img>` elements, and no JS
  dialog fired.
- [x] 11 AI setting fetch. Evidence: `useAiSetting.ts:15-40` (counter + mounted ref; `aiSettingFrom`). Test in
  `useAiSetting.test.ts`: "maps ok/error". Browser P7. In dev the GET runs twice per mount; that is StrictMode's
  double effect (`next.config.ts:7`), and production runs it once.
- [x] 12 Vietnamese kept. Test in `LayoutAiDialog.test.tsx`: "Vietnamese text is kept". Test in `ai-run.test.ts`:
  "submitPrompt…prompt unchanged". Browser P1.prompt: the size POST body is `{"prompt":"phòng họp 12 chỗ cho nhóm thiết
  kế"}`.
- [x] 13 Browser check P1–P10. All ran and passed; see above. P10: at 390×844 the "Use a desktop to edit the layout"
  gate shows with no AI button. At 1024×768 the size step has no document or form horizontal scroll and the footer is
  `position: sticky` inside the dialog box.
- [x] 14 Checks green, layers respected (above).

Items the reviewer checked specifically:
- Token, abort and double-click: `begin` sets `inFlight`, `abort` and the token before any await (`ai-run.ts:34-41`).
  Every post-await path checks `token !== lock.token` first (`:59`, `:83`, `:118`). `retire` aborts, bumps the token
  and frees the lock (`:159-164`). A stale `finally` cannot free a newer call (`:44-48`).
- `editorRef` freshness: `dialogRef`, `editorRef` and `propsRef` are reassigned on every render
  (`useLayoutAiRun.ts:20-22`). `runConfirm` and `runDraw` call `getEditor()` after the await (`ai-run.ts:93`, `:123`),
  and `replaceNext(d.getDialog())` is read after the await (`:142`).
- Draw sends the size run id: `ai-run.ts:117` uses `s.runId`, a test checks it, and browser P1/P4 bodies carry the
  size run id.
- PUT `timeout`/`network` map to `size_unknown`: `ai-run.ts:86-89` and the test, which offers Reload because
  `size_unknown` is reloadable.

Deviations in impl-log, judged:
- Slice A names (`isBusy`, `planSizeSaved({…})`, `planDraftApply({…})`, `createLayoutAiApi(fetcher, waits?)`,
  `AiSettingState {status, view}`). Accepted: these follow the ticket's Technical notes and plan A1.
- Draw sends `state.runId`, and `timeout`/`network` on PUT map to `size_unknown`. Accepted: both are required by the
  Technical notes.
- Ready-step focus goes to the "Room size saved" line instead of the Draw button. Accepted: the kit exposes no submit
  ref, the kit is unchanged by contract, and the focused line names the state.
- The sizing status line is always "Checking...". Accepted: the plan's 20/60 s phases are for drawing (AC7 lines).
- `planSizeSaved` → `reload` calls `onReload()` and leaves the dialog as it is. Accepted: this is the plan's step 1
  wording ("the editor remounts"). See the follow-up about a failed reload.
- Copy keys added: `size.minimum`, `ready.background`, `result.showing`. Accepted: plan step 8 allows this and they are
  recorded. There is no Done hint, because the undo hint covers it.
- The switcher shows only when there is more than one option. Accepted: one option has nothing to switch to.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the new files are under `src/ui/**` and import only `@/lib/*` and siblings; `check:layers` is clean.
- R2, R6, R7: no schema, route or server change.
- R3: no env and no secrets; the prompt goes only into the POST body.
- R4: every changed product file is in the plan's file list, and the `work/` files are ticket bookkeeping.
- R5: green checks, and the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `LayoutAiDialog.tsx:90-97`: `cancelLabel` for `confirming` is "Close" while disabled. "Stop waiting" would not fit
  either, so this is fine; noted for SIM-119.6 when it extends the dialog.
- `useLayoutAiRun.ts:267`: `running` reads `lockRef.current.inFlight` during render. This is harmless because
  `isBusy(s)` already covers every dispatched call, but the extra term only matters in the gap before the first
  dispatch.

### Follow-ups (out of scope)
- `ai-run.ts:95-97`: after a saved size whose local rebase fails, the dialog stays in `confirming` until `onReload()`
  remounts the editor. If that layout GET fails with a code that keeps the old view (`useRoomLayout.ts:36-44`,
  `keepRowsOnError`), the view object does not change and the editor does not remount. The modal then stays in
  `confirming` (Cancel disabled, Esc ignored) until a browser reload. This needs a local rebase failure (rare: the
  server already checked bounds) plus a transient reload failure, and the behaviour is what the plan specified. A later
  ticket could dispatch a `failed{size_unknown}`-like state, or close the dialog, before calling `onReload()`.
- Ming verification after merge (from plan): with a real key of each provider on production, open a room with no
  occupant, generate, confirm a size, draw, ask for another option, switch back, Done, Save. This is the single
  `work/ming-todo.md` entry for SIM-119.4/4b/4c/5/5b.
