## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- Regression test with fix reverted (ai-run.ts from origin/main): `pnpm vitest run src/ui/roomlayout/ai-run.test.ts` — 2 failed | 16 passed (`expected 'confirming' to be 'size'`; `expected true to be false` on isBusy). Matches impl-log.
- Same test with fix: 18 passed (18). Tree restored (git status clean).
- pnpm format:check — exit 0.
- pnpm typecheck — exit 0.
- pnpm check:layers — 2267 files, no violations.
- pnpm test — 893 files passed | 1 skipped; 9241 tests passed | 7 skipped. Matches impl-log.
- pnpm build — exit 0.

### Acceptance criteria
- [x] Regression test shows the dialog leaves `confirming` after a `reload` plan, fails before the fix — evidence: src/ui/roomlayout/ai-run.test.ts:291 (`step` is "size"), :296 new Close test; both fail on origin/main code, pass with fix.
- [x] Dialog shows the reloadable "Reload room" error and Close works without a remount — evidence: ai-run.ts:96-97 dispatches `failed{size_unknown}` before `onReload()`; test asserts `error` equals `{ key: "size_unknown" }`, `isBusy` false, `runClose` closes (open false, step "prompt") and reloads stay 1 (ai-run.test.ts:291-308).
- [x] All checks pass — see Checks.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1 unchanged (ui imports lib only); R4 diff limited to the two planned files plus ticket docs; R5 tests added. Matches D195 (dispatch `failed(size_unknown)` before `onReload()`, reuse copy).

### Blockers from review agents
None

### Nits (do not block)
- The size is in fact saved, but the reused `size_unknown` copy says it "may or may not" be saved. Accepted in D195.

### Follow-ups (out of scope)
- Dedicated "size saved, room could not be refreshed" copy, and `onReload` reporting failure back to the dialog (plan open questions 2 and 3).

### Ming verification after merge
None.
