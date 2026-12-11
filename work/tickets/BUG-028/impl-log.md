## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/ui/roomlayout/ai-run.ts | Fix: in `runConfirm`'s `reload` branch, dispatch `failed{size_unknown}` before `d.onReload()` so the dialog leaves `confirming`. |
| src/ui/roomlayout/ai-run.test.ts | Regression test: extended the reload test; added a Close-works test; imported `isBusy`. |
| work/tickets/BUG-028/impl-log.md | This log. |

### Tests added / changed
- ai-run.test.ts › "confirm: a size that cuts items reloads once and sends no confirmOk" (extended: step "size", error size_unknown, token null, lock released, last event failed)
- ai-run.test.ts › "confirm: after a reload plan Close works and a retry is not blocked" (new)

Fail before fix (`pnpm vitest run src/ui/roomlayout/ai-run.test.ts`): "Tests 2 failed | 16 passed (18)"; `AssertionError: expected 'confirming' to be 'size'` and `expected true to be false` (isBusy).
Pass after fix: all 18 pass.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2267 files, no violations
- test: Test Files 893 passed | 1 skipped (894); Tests 9241 passed | 7 skipped (9248)
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Dedicated "size saved, room could not be refreshed" copy, and onReload reporting failure back to the dialog (plan open questions 2 and 3).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +25 / -0 lines
