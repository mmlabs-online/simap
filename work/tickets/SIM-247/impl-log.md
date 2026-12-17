# Impl log — SIM-247

## Attempt 1 (step 1 only: app-only, no migration; SIM-247.1 split is not part of this work)

### Files touched
- src/lib/lottery/settings.ts: `coalesce(draw_interval_minutes, 240)` select; removed `legacyHoursFor` (required: stop reading hours)
- src/lib/lottery/settings.test.ts: replaced legacy test with SELECT and row-mapping tests (R5)
- src/lib/lottery/types.ts: removed `LOTTERY_INTERVALS` and DTO `intervalHours`
- src/server/lottery/admin-settings.ts: upsert no longer names hours; params renumbered ($1 = org id from orgQuery, unchanged)
- src/server/lottery/settle.ts, src/server/lottery/state.ts: minutes with 240 fallback; DTO field dropped
- src/ui/points/points-member-api.ts (+ .test.ts): no hours fallback; only-intervalHours body is not ok
- src/ui/gaming/lottery-fixtures.ts, src/app/dev/kiosk/KioskDemo.tsx, src/lib/lottery/kiosk-view.test.ts, src/lib/lottery/panel.test.ts: DTO type change
- src/test/db/lottery.ts: helper always writes minutes (default 240), never hours
- src/server/lottery/{admin-settings,state,settle}.db.test.ts: rewritten per plan
- docs/spec-v1.md: one sentence under GAM-02 Migration

### Tests added/changed
Per plan "Tests to write" (settings.test, points-member-api.test, state/admin-settings/settle db tests). The "previous image's upsert" test is kept.

### Checks
- pnpm format:check: all matched files use the correct format
- pnpm typecheck && pnpm check:layers: exit 0, "2567 files, no violations"
- pnpm test: 10812 passed | 7 skipped
- pnpm test:db src/server/lottery src/lib/lottery: 5 files, 192 passed; points history/settings-write db tests (use the helper): pass
- AC1 rg: only matches are the two negative assertions in settings.test.ts naming the column
- AC2 rg: only the two intended negative tests (state.db.test.ts, points-member-api.test.ts)
- pnpm build not run (typecheck green; no config change)

### Out-of-plan files
None.

### Follow-ups
SIM-247.1 (contract migration) per the plan's Split proposal.

### Scope self-check
Only plan files touched; no migration; no High path.
