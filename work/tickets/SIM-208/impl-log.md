
# Implementation log: SIM-208 (attempt 1)

## Files touched
- `src/ui/seats/useRoomLayout.ts`: `reload` returns `Promise<boolean>` (false only for this call's failed, current load). Required: page must observe the failure. Not unit tested (no harness); covered by typecheck.
- `src/ui/roomlayout/LayoutEditorPage.tsx`: `onReload={() => map.reload()}`. Required: pass the outcome up.
- `src/ui/roomlayout/LayoutEditor.tsx`, `useLayoutAiRun.ts`: `onReload: ReloadRoom` (type). Required: contract.
- `src/ui/roomlayout/ai-run.ts`: `ReloadRoom` type; reload branch settles, awaits reload, dispatches `failed(size_saved_reload_failed)` on false/throw if the token is still current; `runClose` swallows a rejected reload. Required: core logic.
- `src/lib/layout-editor/ai-dialog.ts`: new key, `reloadable`, narrow `failed` rule (size step, current error `size_unknown`).
- `src/ui/copy/layout-ai.ts`: new copy (D36).
- Tests: `ai-run.test.ts` (7 new, harness reload configurable), `ai-dialog.test.ts` (1), `LayoutAiDialog.test.tsx` (key added to reloadable list).

## Deviation
The `ReloadRoom` type alias lives in `ai-run.ts` because `no-literals.test.ts` flagged `Promise<boolean>` written inline in `LayoutEditor.tsx` as a user-facing literal.

## Checks
- format:check: all matched files use the correct format
- typecheck: clean
- check:layers: 2267 files, no violations
- test: 893 files passed | 1 skipped; 9250 tests passed | 7 skipped
- build: exit 0

## Out-of-plan files
None (plus this log).

## Follow-ups
None.

## Scope self-check
Only plan files changed.
