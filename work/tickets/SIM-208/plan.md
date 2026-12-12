Status: READY

# Plan — SIM-208: AI dialog says "size saved, could not refresh" when the room reload fails

## Scope summary
From `ticket.md` (fast lane, S, Gate none, no consult). Spec LAY-08, D195, BUG-028 follow-ups.
- "`onReload` (`LayoutEditor.tsx`, `useLayoutAiRun.ts`, `ai-run.ts`, and the page that passes it) reports success or failure, for example by returning `Promise<boolean>`."
- "After a saved size, a reload that succeeds continues as today. A reload that fails dispatches `failed` with a dedicated code, for example `size_saved_reload_failed`."
- "`src/ui/copy/layout-ai.ts` gets dedicated copy. Draft: 'The new room size was saved, but the room could not be refreshed. Reload the room to continue.' It keeps the 'Reload room' action and a working Close."
- Out of scope: automatic retry of the reload; changing the size route or its errors.

## Findings (can the page observe a reload failure? Yes)
- The page passes `onReload={() => void map.reload()}` (`src/ui/roomlayout/LayoutEditorPage.tsx:98`). `map` is `useRoomLayout` (`src/ui/seats/useRoomLayout.ts:30-47`).
- `reload` is already async and knows the outcome: `result.ok` at line 36. On failure it sets `status: "error"` and keeps the old `view` for `unavailable` and `internal` (`keepRowsOnError`, `src/ui/seats/seat-actions.ts:353`). The editor then does not remount (`LayoutEditorPage.tsx:79-83`), which is the BUG-028 case. Only the `void` discards the outcome. So the full plan is possible with a small change to `useRoomLayout.reload`, which can return `Promise<boolean>`.
- Stale or unmounted results (`useRoomLayout.ts:34`) are not failures of this call: return `true` (a newer reload decides, or the editor is gone).
- `seatsApi.layout` has no client timeout (`src/ui/seats/seats-api.ts:69-77`). A reload can hang, so the dialog must not wait for it while in `confirming` (Cancel and Esc are disabled there). This decides the sequencing below.
- Reducer constraint: `failed` is accepted only while busy with a matching token (`src/lib/layout-editor/ai-dialog.ts:313-314`). After BUG-028's first `failed(size_unknown)` the step is `size` and `token` is null, so a second `failed` would be ignored. The reducer needs a narrow rule for the replacement.
- Other users of `useRoomLayout.reload`: `CheckinPage.tsx:213,524,625` (`void map.reload()`, `Promise.all([...])`). A `Promise<boolean>` return does not break them. No test file exists for `useRoomLayout`.
- `close` after this path does not trigger another reload: `needsReloadOnClose` needs `sizeSaved`, which is false when `confirmOk` was never sent (`ai-dialog.ts:149`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Size saved and reload fails (resolves `false` or throws): the dialog shows the new copy with "Reload room" and Close. It is never stuck on "Saving size". | `ai-run.test.ts` new tests (reload false, reload throws): after `await`, `h.s.step === "size"`, `h.s.error` equals `{ key: "size_saved_reload_failed" }`, `isBusy(h.s)` false, `h.lock.inFlight` false; `runClose(h.d, { reload: false })` closes. `LayoutAiDialog.test.tsx`: error key renders the new copy and the "Reload room" button (`reloadable` true). |
| 2 | Size saved and reload succeeds: unchanged. | `ai-run.test.ts`: the existing test "confirm: a size that cuts items reloads once and sends no confirmOk" and the Close test stay green with a harness reload that resolves `true` (error stays `size_unknown`, `reloads === 1`, no `confirmOk`, no editor actions). |
| 3 | Other `onReload` callers keep working. | `ai-run.test.ts` existing `runClose` reload tests unchanged; `pnpm typecheck` (SaveErrorBanner `() => void` and `LayoutAiDialog` `() => void` accept a promise-returning function; `CheckinPage` callers compile). A new test: `runClose` with a rejecting `onReload` does not throw an unhandled rejection (see Approach 3). |
| 4 | The copy is in `src/ui/copy/layout-ai.ts` (D36). | `layout-ai.test.ts` › "every error key has non-empty copy" (key lists must match). Code review: no string in `.tsx`. |
| 5 | All checks pass. | `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`. |

## Ming verification after merge
None. (A failed reload after a saved size needs a layout GET failure right after a successful PUT. The sequencer and reducer tests cover it.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/seats/useRoomLayout.ts` | `reload` returns `Promise<boolean>`: `false` only when `result.ok` is false for the current, mounted call; `true` otherwise (ok, stale, unmounted, `roomId === null`). | The page can observe the failure here. | No |
| `src/ui/roomlayout/LayoutEditorPage.tsx` | Line 98: `onReload={() => map.reload()}` (return the promise). Line 110 `onRetry` unchanged. | Passes the outcome up. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` | Props `onReload: () => Promise<boolean>` (line 68). Passing to `useLayoutAiRun`, `SaveErrorBanner` and `LayoutAiDialog` is unchanged. | Type of the contract. | No |
| `src/ui/roomlayout/useLayoutAiRun.ts` | `onReload: () => Promise<boolean>` (line 33); deps wrapper (line 71) returns the promise. | Contract. | No |
| `src/ui/roomlayout/ai-run.ts` | `AiRunDeps.onReload: () => Promise<boolean>`; new sequencing in `runConfirm` reload branch (lines 95-100); `runClose` line 180 uses `void` and swallows rejection. | Core logic. | No |
| `src/lib/layout-editor/ai-dialog.ts` | Add `"size_saved_reload_failed"` to `AI_ERROR_KEYS` and to `reloadable`; narrow `failed` rule (see Approach 2). No `SIMPLE` mapping (the code is raised by the sequencer, not the API). | New error key and the replacement transition. | No |
| `src/ui/copy/layout-ai.ts` | `errors.size_saved_reload_failed`: "The new room size was saved, but the room could not be refreshed. Reload the room to continue." (`satisfies Record<AiErrorKey, string>` forces it.) | D36 copy. | No |
| `src/ui/roomlayout/ai-run.test.ts` | Harness `onReload` returns a promise with a configurable result; new tests. | Tests. | No |
| `src/lib/layout-editor/ai-dialog.test.ts` | Reducer tests for the key and the replacement rule; check the key list near line 369 if it enumerates keys. | Tests. | No |
| `src/ui/roomlayout/LayoutAiDialog.test.tsx` | Add the new key to the reloadable list at line 232 and assert the copy. | Tests. | No |

`EditorViews.tsx`, `LayoutAiDialog.tsx` need no change (their `onReload: () => void` accepts the promise-returning function). No file is on a High path. Estimated change: about 80 lines including tests.

## Data model / migration
None.

## API contract
None. (The size route and its errors are unchanged.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `ai-run.test.ts` › "confirm: reload plan, reload resolves false -> size_saved_reload_failed" (write first; fails before the change) | AC1. After the first `failed(size_unknown)` and the awaited `false`, last event is `failed`, `h.s.error` is `{ key: "size_saved_reload_failed" }`, step `size`, not busy, `reloads === 1`, no `confirmOk`, no editor actions. |
| same › "... reload rejects -> size_saved_reload_failed" | AC1, throw path. |
| same › "... reload resolves true keeps size_unknown" | AC2. |
| same › "... Close during a slow reload: late false is ignored" | Reload promise held open; `runClose(h.d, { reload: false })`; then resolve `false`: `h.s.open` stays false, step `prompt`, no error. Guards the token/state check. |
| same › "... user edits the size before the reload fails: the late failure is ignored" | `editSize` clears the error; the late `false` must not bring the error back. |
| same › "close after the failure works" | `runClose(..., { reload: false })` closes, `reloads` stays 1. |
| same › "runClose reload: a rejecting onReload does not throw" | AC3. |
| `ai-dialog.test.ts` › "failed(size_saved_reload_failed) replaces size_unknown only in step size" | Reducer rule: accepted from `{step:"size", error:{key:"size_unknown"}, token:null}`; ignored from `prompt`, `ready`, from `size` with another error, and from `size` with no error. `reloadable("size_saved_reload_failed")` is true. |
| `LayoutAiDialog.test.tsx` › reloadable keys | Renders the copy and "Reload room" for the new key. |
| `layout-ai.test.ts` (existing) | Key list and copy list stay in sync (no edit needed). |
| `useRoomLayout` | Not unit tested (no existing harness, hook only). Covered by typecheck and a short note in impl-log; reviewer reads lines 30-47. |

Domain edge cases: not applicable beyond the above (pure sequencing and copy; no names, dates or pagination).

## Approach
1. `useRoomLayout.reload`: `return result.ok` after the existing `setHeld`; early returns (`roomId === null`, unmounted or stale) return `true`. Type the callback `Promise<boolean>`.
2. `ai-dialog.ts`: add the key to `AI_ERROR_KEYS` and `reloadable`. In reducer `failed`: keep the existing rule; add one more branch: when `a.error.key === "size_saved_reload_failed" && s.step === "size" && s.error?.key === "size_unknown"`, return `{ ...s, error: a.error }`. Nothing else changes.
3. `ai-run.ts` `runConfirm`, reload branch (keep BUG-028's dispatch first so a slow or hanging reload never leaves `confirming`):
   - `d.dispatch({ type: "failed", token, error: aiErrorFor("confirm", { code: "size_unknown" }) })`;
   - `settle(d, token)` (release the lock; the `finally` call is then a no-op);
   - `const ok = await d.onReload().catch(() => false)` (use try/catch if `onReload` can throw synchronously);
   - `if (ok === false && token === d.lock.token) d.dispatch({ type: "failed", token, error: { key: "size_saved_reload_failed" } })`; the reducer rule ignores it if the user closed, edited or moved on. On success nothing more is dispatched; the editor remounts and discards the dialog, as today.
   - `runClose`: `void d.onReload().catch(() => {})` (a failed reload on close stays silent as today; the page shows its own error state).
4. Types: `LayoutEditor.tsx`, `useLayoutAiRun.ts`, page as listed. Copy as listed. Run the four checks.
Rules: R1 holds (`ui` and `lib` only; `ai-dialog.ts` stays pure in `lib`). R4: files listed only. R5: tests added. D36: copy only in `layout-ai.ts`.

## Specialist input used
None (fast lane).

## Assumptions
- The brief flash of the `size_unknown` copy before the replacement is acceptable: the reload usually answers within a moment, and on success the editor remounts so the user never reads it. This keeps BUG-028's guarantee that a hanging reload cannot trap the dialog (the layout GET has no timeout).
- `true` for stale or superseded reloads: the newer reload decides what the user sees.
- The wording of the new copy is the ticket's draft.
- Hotspots: `ai-run.ts`, `ai-run.test.ts`, `ai-dialog.ts`, `layout-ai.ts` were last touched by BUG-028 (check the board for other open AI dialog tickets). `LayoutEditorPage.tsx` and `useRoomLayout.ts` may be touched by other room layout/check-in tickets; the orchestrator should expect a possible rebase.

## Blocking questions
None. Non-blocking, with defaults:
1. Wait for the reload while still in `confirming` (simpler, one dispatch) or leave `confirming` first (above)? Default: leave first, because the layout GET has no timeout and BUG-028 must stay fixed.
2. Add a narrow `failed` rule in the reducer (default) or a separate `reloadFailed` action? Default: the narrow `failed` rule, as the ticket asks for `failed` with a dedicated code.

## Split proposal
None.
