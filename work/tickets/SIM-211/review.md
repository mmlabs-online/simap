# Review — SIM-211

## Attempt 1 — 2026-12-12
Verdict: PASS

### Checks (run by reviewer)
Run in /home/user/wt-SIM-211 on 16dce3a7.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "check-layers: 2268 files, no violations".
- `pnpm test` — exit 0, Test Files 893 passed | 1 skipped; Tests 9262 passed | 7 skipped; no unhandled errors reported.
- `pnpm build` — exit 0.
- Mutation (criterion 1): removed `&& token === d.lock.token` at src/ui/roomlayout/ai-run.ts:109, ran `pnpm vitest run src/ui/roomlayout/ai-run.test.ts` — exit 1, "1 failed | 30 passed (31)", failing test "confirm: a retired run's late reload failure is ignored even when the reducer would accept it". Restored with `git checkout`; re-run 31 passed, worktree clean.
These match impl-log.md attempt 1.

### Acceptance criteria
- [x] Removing the token check in `ai-run.ts` makes at least one test fail — evidence: mutation run above; test at src/ui/roomlayout/ai-run.test.ts:377-395 bumps `h.lock.token` without any dialog event, so the reducer rule (src/lib/layout-editor/ai-dialog.ts:316-323) would accept the late failure and only the token check stops it.
- [x] A failed manual "Reload room" during or after the automatic reload ends with `size_saved_reload_failed` — evidence: ai-run.test.ts:398-420 (pending automatic reload, superseded one resolves true), :422-433 (after automatic reload, resolves false), :435-444 (rejects). All pass.
- [x] A successful manual reload still remounts the editor — evidence: ai-run.test.ts:446-459 (onReload called once, dialog state identical, no editor actions); useLayoutAiRun.ts:73 forwards to the page's `onReload` unchanged, so the remount path is the same as before.
- [x] All checks pass — see Checks.
- [x] (plan #4) No regression of SIM-208 races — ai-run.test.ts:461-474 (Close before a failing manual reload settles), :476-484 (non-size step with `layout_stale` unchanged).

### Code review
- `runReload` (src/ui/roomlayout/ai-run.ts:196-209): token captured at :198 before the await at :201; reject caught at :202-204 and treated as failure; no `begin`/`settle`, so no lock taken and the token is not bumped; returns a promise that cannot reject (only the awaited call is inside try, the dispatch cannot throw from the reducer). `runConfirm` is untouched (diff only adds lines after `runClose`).
- Wiring: useLayoutAiRun.ts:87 `reload: () => void runReload(deps())`; LayoutEditor.tsx:377 dialog gets `ai.actions.reload`; LayoutEditor.tsx:294 `SaveErrorBanner` still gets plain `onReload`.
- Other reloadable errors (`reloadable`, ai-dialog.ts:222-227: `layout_stale`, `seats_changed`, `room_occupied`, `size_saved_reload_failed`, `size_unknown`): the dispatched `failed` with `size_saved_reload_failed` is accepted by the first branch only for step `size` + `size_unknown` (ai-dialog.ts:316-322). The fallback branch (:324) needs `busy && a.token === s.token`; the error block with the button is only shown while an error is set, and every busy-entering action clears the error and bumps `lock.token` via `begin` (ai-run.ts:37-44), so a captured token can never equal a later busy run's token. Successful reloads for those errors behave as before (same page callback). Test :476-484 pins the `layout_stale` case.
- Side benefit: a rejecting page `onReload` from the dialog button no longer becomes an unhandled rejection (previously `onClick={onReload}` dropped the promise).

### Scope
Changed files: ai-run.ts, useLayoutAiRun.ts, LayoutEditor.tsx, ai-run.test.ts (all in plan), plus work files.
Out-of-plan: src/ui/roomlayout/LayoutAiDialog.test.tsx:29 `reload: noop` — justified in impl-log "Out-of-plan files": the test casts a literal to `LayoutAiActions` and the new required `reload` member makes that cast fail typecheck (TS2352). Test-only, one line, no behaviour change. Accepted. No High paths touched. Matches D197 (sequencer route, size-only mapping, token check, button not disabled).

### Rules (CLAUDE.md)
No violations found. R1: changes stay in `src/ui/**`, no new imports beyond `./ai-run` (check:layers clean). R4: within plan plus the justified one-liner. R5: checks green; new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- The token check in `runReload` (ai-run.ts:206) has no test of its own: removing it still gives 31 passed, because the Close test's `close` action already moves the dialog out of step `size`, so the reducer drops the failure. Same defence-in-depth pattern SIM-208 nit 1 described for :109. A test like the one at :377 (bump `h.lock.token` while a manual reload is pending in step `size` + `size_unknown`) would pin it.

### Follow-ups (out of scope)
- None.
