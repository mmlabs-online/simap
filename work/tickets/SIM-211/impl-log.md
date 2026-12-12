# Impl log — SIM-211

## Attempt 1 — 2026-12-12

### Files touched
| File | Required because |
|---|---|
| `src/ui/roomlayout/ai-run.ts` | New `runReload`: manual reload failure maps to `size_saved_reload_failed`, guarded by the token check. |
| `src/ui/roomlayout/useLayoutAiRun.ts` | Exposes `actions.reload` and imports `runReload`. |
| `src/ui/roomlayout/LayoutEditor.tsx` | Line 377: dialog `onReload={ai.actions.reload}`. Banner keeps `onReload`. |
| `src/ui/roomlayout/ai-run.test.ts` | New tests (below). |

### Tests added / changed
- ai-run.test.ts › confirm: a retired run's late reload failure is ignored even when the reducer would accept it
- ai-run.test.ts › runReload: manual reload fails while the automatic reload is pending -> size_saved_reload_failed
- ai-run.test.ts › runReload: manual reload fails after the automatic reload settled true -> size_saved_reload_failed
- ai-run.test.ts › runReload: manual reload rejects after the automatic reload settled true -> size_saved_reload_failed
- ai-run.test.ts › runReload: success calls onReload once and leaves the dialog state unchanged
- ai-run.test.ts › runReload: Close before a failing manual reload settles is ignored
- ai-run.test.ts › runReload: failure on a non-size step does not change the dialog

Mutation check (criterion 1): removed `&& token === d.lock.token` at ai-run.ts:109 -> the "retired run's late reload failure" test failed (1 failed, 30 passed). Restored; 31 passed.

### Checks (actual output summary)
- format / format:check: ok ("All matched files use the correct format")
- typecheck: exit 0
- check:layers: 2268 files, no violations
- test: exit 0
- build: exit 0

### Out-of-plan files
`src/ui/roomlayout/LayoutAiDialog.test.tsx` — the plan said no change, but it casts a hand-built actions object to `LayoutAiActions`; the new `reload` member made typecheck fail (TS2352). Added `reload: noop` (1 line).

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +150 / -1 lines, mostly tests.
