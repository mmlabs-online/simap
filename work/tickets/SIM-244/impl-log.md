# Implementation log — SIM-244

## Attempt 1
### Files touched
- `src/lib/lottery/types.ts`: short close constants (required: D222 sales-close rule).
- `src/lib/lottery/schedule.ts`: rewritten for anchor model (`salesCloseMs`, `salesCloseAt`, `ceilToMinute`, `nextDrawAt`, `effectiveAnchor`, `anchorOnSave`; `isAlignedSlot` removed).
- `src/lib/lottery/settings.ts`: `effectiveIntervalMinutes`, `legacyHoursFor`.
- `src/server/lottery/settle.ts`: reads minutes and anchor, opens draws on anchor slots with per-interval close.
- `src/server/lottery/anchor.ts` (new): `dbNow`, `sellingDrawAt`, `reanchorOnPointsOn`.
- `src/server/lottery/admin-settings.ts`: `intervalMinutes` argument, anchor write, conditional hours write, audit `intervalMinutes`.
- `src/app/api/lottery/settings/route.ts`: passes hours × 60.
- `src/server/points/settings-write.ts`: re-anchor on points off -> on.
- Tests: `schedule.test.ts`, `settings.test.ts` (new), `route.test.ts`, `settle.db.test.ts`, `admin-settings.db.test.ts`, `buy.db.test.ts`, `settings-write.db.test.ts`, fixture `src/test/db/lottery.ts`.

### Tests added
All listed in plan (unit, settle/admin-settings/buy/points DB, route). One existing audit assertion in `admin-settings.db.test.ts` updated for the new `intervalMinutes` key (plan assumption 5).

### Checks
- `pnpm format:check`: all files formatted
- `pnpm typecheck && pnpm check:layers`: exit 0, no violations
- `pnpm test`: exit 0
- `pnpm build`: exit 0
- `pnpm test:db src/server/lottery src/app/api/lottery src/server/points`: 18 files, 406 tests passed

### Out-of-plan files
None.

### Follow-ups
- Rollout drift (OQ-322): during rollout an old image may open draws on the old aligned slots; put in PR body.

### Scope self-check
Only plan files touched; no migration; API/validator/UI unchanged.
