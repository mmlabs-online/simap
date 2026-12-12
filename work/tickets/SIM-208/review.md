## Attempt 1 — 2026-12-12
Verdict: PASS

### Checks (run by reviewer)
- pnpm format:check — exit 0, "All matched files use the correct format."
- pnpm typecheck — exit 0.
- pnpm check:layers — "check-layers: 2267 files, no violations".
- pnpm test — exit 0; "Test Files 893 passed | 1 skipped (894)", "Tests 9250 passed | 7 skipped (9257)". Matches impl-log.
- pnpm build — exit 0.
- Fail-without-fix check: `ai-run.ts` and `ai-dialog.ts` temporarily replaced with the origin/main versions, then `pnpm vitest run src/ui/roomlayout/ai-run.test.ts src/lib/layout-editor/ai-dialog.test.ts` — "3 failed | 48 passed": the reducer rule test (ai-dialog.test.ts:229), "reload resolves false" (ai-run.test.ts:302) and "reload rejects" (ai-run.test.ts:322). Files restored with `git checkout HEAD --`; `git status` clean.

### Acceptance criteria
- [x] Size saved and reload fails: new copy, "Reload room" and Close, never stuck on "Saving size". Evidence:
  - ai-run.ts:100 still dispatches BUG-028's interim `failed(size_unknown)` first, so the dialog leaves `confirming` before any await. ai-run.ts:101 `settle` releases the lock, and the `finally` call at :119 is then a no-op. The reload is awaited inside try/catch, which catches a reject or a sync throw. ai-run.ts:109-110 dispatches `size_saved_reload_failed` only when `!ok` and the token is still current.
  - Reducer rule ai-dialog.ts:316-323 is narrow: the new key only, step `size` only, current error `size_unknown` only. `reloadable` at ai-dialog.ts:225 shows the button and blocks submit (LayoutAiDialog.tsx:85).
  - Tests: ai-run.test.ts:302 (false: step `size`, error key, not busy, lock free, reloads 1, no `confirmOk`, no editor actions, Close closes without another reload) and :322 (reject). LayoutAiDialog.test.tsx:235 checks the Reload room button and the disabled submit.
- [x] Size saved and reload succeeds: unchanged. Evidence: ai-run.test.ts:334 (resolves true, error stays `size_unknown`, reloads 1). The existing BUG-028 tests are green.
- [x] Other `onReload` callers keep working. Evidence:
  - `runClose` (ai-run.ts:193) now swallows a rejection: `void Promise.resolve(d.onReload()).catch(() => {})`. Test ai-run.test.ts:376.
  - `SaveErrorBanner` (EditorViews.tsx:79) and `LayoutAiDialog` (LayoutAiDialog.tsx:30) keep `() => void`, which accepts the promise-returning prop.
  - The CheckinPage callers (CheckinPage.tsx:213, :524 `Promise.all`, :625) are unaffected by the `Promise<boolean>` return. Typecheck is green.
- [x] Copy in `src/ui/copy/layout-ai.ts` (D36): layout-ai.ts:114, the ticket's draft wording verbatim. `satisfies Record<AiErrorKey,string>` and layout-ai.test.ts keep the keys in sync. No literal in `.tsx`.
- [x] All checks pass: see Checks.

`useRoomLayout.reload` contract (useRoomLayout.ts:30-49):
- `roomId === null` → `true` (:32). Stale or unmounted → `true` (:35). Otherwise `result.ok` (:48), after the existing `setHeld`.
- This matches the plan and D196. A superseded reload returns `true`, so the newer reload decides, and no false failure is shown.
- `seatsApi.layout` returns a result object, so `reload` does not reject on API errors. The catch in ai-run.ts is defence in depth.

Races:
- Close during a slow reload: `retire` bumps the token, so the late `false` is dropped. Test ai-run.test.ts:344.
- Size edit before the failure: `editSize` clears the error, so the reducer rule ignores the late failure. Test ai-run.test.ts:361.
- Re-confirm: blocked while a reloadable error shows. Any new `runConfirm` would also take a new token.
- No unhandled rejection on any path in ai-run.ts.

Scope:
- Every changed file is in the plan's file list, plus impl-log.md and ticket.md. No High path.
- The `ReloadRoom` alias in ai-run.ts:21 is a justified deviation. With the type written inline in `LayoutEditor.tsx`, `() => Promise<boolean>` matches the JSX_TEXT regex in src/ui/copy/no-literals.test.ts (`=>` ... `<`). The alias lives in `ui` and is imported only by `ui`, so R1 holds.

### Issues
None.

### Rules (CLAUDE.md)
No violations found:
- R1: changes are in `ui` and `lib`, and `ai-dialog.ts` stays pure. check:layers is clean.
- R4: only plan files changed.
- R5: checks are green and the new logic has tests that fail without the fix.
- D36: the copy is in layout-ai.ts.

### Blockers from review agents
None.

### Nits (do not block)
- The Close and size-edit race tests (ai-run.test.ts:344, :361) also pass without the `token === d.lock.token` check at ai-run.ts:109, because the reducer rule already drops the late failure once step or error changes. The token check is defence in depth and has no test of its own.
- Clicking the dialog's "Reload room" button while the first reload is still pending makes the first reload stale, so it resolves `true`. The button's own reload outcome is discarded (`() => void`), so if that second reload fails, the dialog keeps the generic `size_unknown` copy. This is a small window, and the button behaved this way before this ticket.

### Follow-ups (out of scope)
- None.
