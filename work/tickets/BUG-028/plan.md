Status: READY

# Plan — BUG-028: AI dialog stays stuck on "Saving size" when the room reload after a saved size fails

## Scope summary
Scope reference is the bug report in `ticket.md` (fast lane, no consult):
- Expected: "The dialog leaves the 'Saving size' step and shows an error with 'Reload room' and a working Close."
- Actual: "The dialog stays on 'Saving size'. Cancel and Esc are disabled until the browser is reloaded."
- Scope: "Fix the cause above. For example, dispatch `failed(size_unknown)` (reloadable) before or after calling `onReload()`, so the dialog leaves `confirming`." Out of scope: "Other AI dialog behaviour."
- Decisions: D191 (separate PUT size route, D116) and D194 (SIM-119.5b: "reloadable errors disable submit; a pure `ai-run.ts` sequencer") are respected. The fix stays inside the pure sequencer.
- The SIM-119.5b review follow-up (`work/tickets/SIM-119.5b/review.md:140-145`) proposes the same fix: "dispatch a `failed{size_unknown}`-like state, or close the dialog, before calling `onReload()`."

## Root cause (confirmed, with one path correction)
- Confirmed: `src/ui/roomlayout/ai-run.ts:93-98`. When `planSizeSaved` returns `reload`, `runConfirm` calls `d.onReload()` and returns. It dispatches neither `confirmOk` nor `failed`, so the reducer state stays `step: "confirming"` (`src/lib/layout-editor/ai-dialog.ts:298`). The `finally` at `ai-run.ts:103-105` releases the lock, but the step is still busy.
- In `confirming`, `runStop` and `runClose` return early (`ai-run.ts:167`, `:174`), and the reducer ignores `close` (`ai-dialog.ts:259`). `isBusy` is true (`ai-dialog.ts:143`), so Cancel and Esc are disabled. Only a remount of `LayoutEditor` (and with it `useLayoutAiRun`) resets the dialog.
- The remount depends on a new `map.state.view` object (`LayoutEditorPage.tsx:79-83`, `key={seen.current.n}`). The path correction: the ticket says `useRoomLayout.ts:36-44`, but the file is `src/ui/seats/useRoomLayout.ts:35-46`. On a failed GET with `keepRowsOnError` codes (`unavailable`, `internal`; `src/ui/seats/seat-actions.ts:353`), it keeps `prev.state.view`. The view is unchanged, so there is no remount. `onReload` is fire-and-forget (`LayoutEditorPage.tsx:98`: `() => void map.reload()`), so `ai-run.ts` cannot see the failure.
- `planSizeSaved` → `reload` happens when `rebasedToSize` returns null (`ai-dialog.ts:352-354`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | After a `reload` plan the dialog leaves `confirming` (regression test; fails on `main` before the fix) | `pnpm vitest run src/ui/roomlayout/ai-run.test.ts`. The updated test "confirm: a size that cuts items reloads once and sends no confirmOk" asserts `h.s.step !== "confirming"`. Run on `main` first (or with the fix reverted): it fails because `h.s.step === "confirming"`. |
| 2 | The dialog shows the "Reload room" error and Close works when the reload does not remount the editor | Same test: `h.s.step === "size"`, `h.s.error` equals `{ key: "size_unknown" }` (reloadable, so `LayoutAiDialog.tsx:244-249` renders the "Reload room" button and disables submit). Then `runClose(h.d, { reload: false })` dispatches `close` and resets the dialog (`h.s.open === false`, `h.s.step === "prompt"`). The reducer allows `close` outside `confirming` (`ai-dialog.ts:259`). |
| 3 | All checks pass | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test` (the checks in `.claude/loop.config.md`). |

## Ming verification after merge
None. (The failure path needs a rebase failure plus a reload failure. The sequencer unit test covers it.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/ai-run.ts` | In `runConfirm`, in the `plan.kind === "reload"` branch (lines 95-97), dispatch `{ type: "failed", token, error: aiErrorFor("confirm", { code: "size_unknown" }) }` before `d.onReload()`. Add a one-line comment. | The fix (root cause) | No |
| `src/ui/roomlayout/ai-run.test.ts` | Extend the test at lines 281-290 (see Tests) | Regression test | No |

`useLayoutAiRun.ts`, `LayoutAiDialog.tsx`, `ai-dialog.ts`, `LayoutEditorPage.tsx` and `LayoutEditor.tsx` are read-only for this ticket. No file is on a High path.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/roomlayout/ai-run.test.ts` › "confirm: a size that cuts items reloads once and sends no confirmOk" (extend; keep the existing `reloads === 1`, `editorActions` empty and no `confirmOk` assertions) | Regression (written first, must fail on `main`): after `await p`, `h.s.step` is `"size"` (not `"confirming"`), `h.s.error` is `{ key: "size_unknown" }`, `h.s.token` is null, `h.lock.inFlight` is false, and the last event is `failed`. |
| Same file › new test "confirm: after a reload plan Close works and a retry is not blocked" | Calls `runClose(h.d, { reload: false })`: `h.s.open` is false and `h.reloads` is still 1 (no extra reload). Also `isBusy(h.s)` is false before closing. Covers AC2. |

Edge cases: the rebase-failure path only (the `same` and `rebase` paths are untouched and keep their existing tests at lines 266-279). The Vietnamese diacritics, date and pagination items in Domain focus do not apply to this pure state sequencing.

## Approach
1. Write the regression assertions first and run them on the unmodified code to confirm they fail (record in impl-log).
2. In `ai-run.ts:95-97`, change the branch to dispatch `failed` with `size_unknown` first, then call `d.onReload()`, then return. Dispatching first means that if the reload succeeds the editor remounts and the transient error is discarded with the old dialog. If it fails, the dialog is already out of `confirming`. The `finally` still calls `settle`. `failed` is accepted by the reducer because the step is busy and the token matches (`ai-dialog.ts:314`, `failedStep` → `step: "size"` at `:246`).
3. No UI or copy change. `size_unknown` is already reloadable and already has a "Reload room" button (`LayoutAiDialog.tsx:244-249`, `copy.reload`).
4. Run `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`.
Rules: R1 (`ui` imports only `lib`) is unchanged. R4: nothing outside the file list. R5: tests added.

## Specialist input used
None (fast lane).

## Assumptions
- Reusing `size_unknown` copy ("The size may or may not have been saved. Reload the room to see it.", `src/ui/copy/layout-ai.ts:112`) is acceptable. The size is in fact saved, but the wording is still true and tells the user to reload. This is the ticket's own suggestion.
- Hotspots: `ai-run.ts` and `ai-run.test.ts` were last changed by SIM-119.5b (merged, #451). No other open ticket is known to edit them. The orchestrator should check the board for other open AI dialog tickets.
- The size field values are kept in `s.size` after `failedStep`, but the dialog is blocked until the reload or Close. This is the same as the existing timeout/network path.

## Open questions (non-blocking, each with a default)
1. Dispatch before or after `onReload()`? Default: before (above). If `onReload` ever threw synchronously, the dialog would still leave `confirming`.
2. Should a dedicated error key with copy like "The size was saved but the room could not be refreshed" be added? Default: no. It would add a copy key and touch `ai-dialog.ts` and `layout-ai.ts` plus the copy test, which is outside "smallest fix". It can be a follow-up if Ming wants clearer wording.
3. Should `LayoutEditorPage` make `onReload` report failure back to the dialog (the more general cause)? Default: no. That changes the editor/page contract and is out of scope ("Other AI dialog behaviour").

## Blocking questions
None.

## Split proposal
None. Estimated change: about 25 lines.
