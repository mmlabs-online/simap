# Review — SIM-245

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Run on `ticket/SIM-245` at 918abcd (plus f8c8ee7, which changes only `ticket.md`), compared with `origin/main`.
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2677 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2554 files, no violations"
- `pnpm test`: exit 0, "Test Files 1008 passed | 1 skipped (1009)", "Tests 10676 passed | 7 skipped (10683)" (same as impl-log)
- `pnpm build`: exit 0
- `pnpm test:db src/server/lottery src/app/api/lottery` (local Postgres, throwaway DB): exit 0, "Test Files 5 passed (5)", "Tests 192 passed (192)" (same as impl-log)

### Acceptance criteria
- [x] 0 h 0 min and 24 h 1 min are refused with field `drawInterval`; 0 h 1 min and 24 h 0 min save. Evidence: `src/lib/validate/lottery-settings.ts:41-43` (`isValidIntervalMinutes`, field `drawInterval`); `route.test.ts:113-114` (0 and 1441 give 422 `drawInterval`); `interval.test.ts › joinParts` (0/0 and 24/1 give null, 0/1 gives 1, 24/0 gives 1440); `GamingSettingsView.test.tsx:76` (24 h 1 min shows the error and disables Save); DB `admin-settings.db.test.ts › saves 1 minute and 1440 minutes` passes. Screenshot `gaming-interval-error.png` shows the error under the fields and Save disabled.
- [x] The hint switches between the 10-second and 1-minute text at 10 minutes, and shows the note only under 10 minutes. Evidence: `interval.ts` `salesCloseHint` uses `SHORT_INTERVAL_MINUTES = 10` (`types.ts:10`), so the check is strictly under 10; `interval.test.ts:63,67` (1 and 9 give 10 s plus the note; 10, 90, 240 and 1440 give 1 min and no note); `GamingSettingsView.test.tsx:63`. Screenshots `gaming-interval-1min.png` (10-second text plus the note) and `gaming-interval-default.png` / `-390.png` (1-minute text only).
- [x] The wording helper returns the OQ-325 forms for 1, 5, 60, 90, 150 and 240 minutes. Evidence: `interval.test.ts:45-56` gives "every minute", "every 5 minutes", "every hour", "every 90 minutes", "every 2 h 30 min" and "every 4 hours", plus 119, 120, 121 and 1440. It is used on the Cookie rules page (`cookie-rules.ts:75`, `cookie-rules-rows.test.ts`).
- [x] Public settings expose `intervalMinutes`, and `intervalHours` remains. Evidence: `state.ts:53,259`; `state.db.test.ts:70` (defaults give 4/240, a minutes row gives 4/90, a legacy hours row gives 360) passes. `points-member-api.ts:186-194` prefers minutes and falls back to hours × 60, which the tests cover.
- [x] Plan item 5: the Admin GET returns `intervalMinutes` and a change is audited. Evidence: `admin-settings.db.test.ts › read returns intervalMinutes (minutes row and legacy hours-only row)`; the audit test now expects `changed.intervalMinutes {240→120}` only; the no-op save test still writes no audit row.
- Ming verification after merge (for the PR): on the deployed Gaming page, set 1 h 30 min and check that the status block and Cookie rules read "every 90 minutes"; set 0 h 1 min with SiLoteri on and check that a draw runs each minute.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/lottery/interval.ts` is pure and imports only lib; the UI and copy import only `@/lib/**`; `check:layers` is clean.
- R2: no schema change.
- R6: the new `select` lists stay inside `orgQuery` with `org_id = $1`.
- R7: validation refusals (400/422) still come before any write; no new 401/403.
- D36: UI copy is in `src/ui/copy/gaming.ts` and `cookie-rules.ts`. The "every …" strings are in `src/lib/lottery/interval.ts` by design (plan Approach 1, one shared source).
- R4 scope: all 30 changed `src/` files are in the plan's file list. `src/app/dev/gaming/page.tsx` sits with `GamingDemo.tsx` under the plan's dev-preset row, and the page stays dev-only (`notFound()` outside development). No High path is touched.

### Blockers from review agents
None reported to the reviewer (`security-review.md` belongs to the orchestrator).

### Nits (do not block)
- `SiLoteriSection.tsx:211-226`: the Hours and Minutes inputs get `error={undefined}`, so neither input gets `aria-invalid` or a danger border when the interval is invalid. The error text is still linked through `describedBy`. Passing the error state to both inputs would mark them like the other fields.
- `gaming-state.ts:121` `isDirty` compares typed text, so "04" against a saved "4" turns Save on. The save is then a no-op on the server (no audit row), which is harmless.
- `LOTTERY_SETTINGS_COLUMNS.intervalMinutes = "interval_minutes"` is a select alias, not a real column. A later writer that maps these names to columns would break. The doc comment on `LOTTERY_SETTINGS_SELECT` explains this; it could also be noted on the map itself.

### Follow-ups (out of scope)
- Panel rule line with "A draw every …" (plan Assumption 1), if Ming wants it.
- Drop the public `intervalHours` in SIM-247. For a non-legacy interval such as 90 min it can be stale.
