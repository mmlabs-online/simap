# Impl log — BUG-047

## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/ui/pet-battle/battle-flow.ts` | the fix: `cancel()` renews `openId` when `lost` is set |
| `src/ui/pet-battle/battle-flow.test.ts` | regression test and two guard tests (criteria 1, 2) |

### Tests added / changed
All in `battle-flow.test.ts` › "leaving after a lost answer":
- cancelling the waiting sheet after a lost answer: the next open has a new request id (regression, written first)
- cancelled from a read before the lost answer: one cancel, then a new request id (guard)
- closing the sheet after a lost answer: the next open has a new request id (guard)

Criterion 2 is covered by the unchanged test "keeps the request id after an unknown outcome and renews it after a refusal".

Regression before the fix (`pnpm exec vitest run src/ui/pet-battle/battle-flow.test.ts`, exit 1):
```
FAIL  src/ui/pet-battle/battle-flow.test.ts > leaving after a lost answer > cancelling the waiting sheet after a lost answer: the next open has a new request id
AssertionError: expected 'id-1' not to be 'id-1' // Object.is equality
Tests  1 failed | 28 passed (29)
```

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers` 2745 files, no violations
- format:check: all matched files use the correct format (oxfmt run first on the two files)
- test: pet-battle 28 files, 310 passed; `pnpm test` 1077 files passed, 1 skipped; 11685 tests passed, 7 skipped
- build: `pnpm build` exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `recover()` reads `/me` after a sheet is closed; a new **Challenge** pressed before that read is answered can be returned by it and cancelled (plan, question 1; needs a read slower than the member, no cookies move).

### Scope self-check
- Could the diff be smaller? No (one product line, three planned tests).
- Diff size: +37 / -0 lines (code and tests)
