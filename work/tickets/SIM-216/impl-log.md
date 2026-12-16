# Implementation log — SIM-216

## Attempt 1

### Files touched
- New: `src/lib/lottery/settings.ts`, `src/lib/validate/lottery-settings.ts` (+ test), `src/server/lottery/admin-settings.ts` (+ `.db.test.ts`), `src/app/api/lottery/settings/route.ts` (+ test), `src/ui/copy/gaming.ts`, `src/ui/gaming/*` (api, state, Page, View, SiLoteriSection, tests), `src/app/(app)/configurations/gaming/page.tsx` — required by the plan.
- Modified: `src/lib/api/error.ts`, `src/ui/copy/api.ts` (`invalid_settings`, one line each, next to `invalid_points`); `src/lib/nav.ts`, `src/lib/icons.ts`, `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts`, `src/ui/index.ts` (nav wiring); `src/ui/points/PointsSettingsView.tsx` (export `Group`, `NumberField`, `Switch`; `Switch.describedBy`); tests `nav.test.ts`, `ConfigurationsView.test.tsx`, `NavGroup.test.tsx`, `AppShellView.test.tsx`.

### Tests added
Validator (5), route (10), gaming-api (7), gaming-state (8), GamingSettingsView (10), GamingSettingsPage (2), admin-settings db (20).

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: 2418 files, no violations.
- `pnpm test`: Test Files 951 passed | 1 skipped; Tests 9852 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db`: Test Files 86 passed; Tests 1377 passed (one earlier run failed once, apparent interference from the SIM-217 run on the same server; rerun green).

### Out-of-plan files
None.

### Deviations from the plan (names and details)
- Real SIM-215 names used as is: `lockLottery`, `settleDue`, `logSettleFailure`, `findKiosk`, `LOTTERY_MAX_TICKETS_PER_MEMBER`, `LOTTERY_INTERVALS`; `lotterySettings` fixture resets `carried_jackpot` unless `carried` is passed (tests pass it).
- Route test mocks `logSettleFailure` and asserts it is called; the `{event, code}` shape is covered by SIM-215's own tests.
- `ROOMS_PATH` is a local const in `SiLoteriSection.tsx` (no shared constant exists for `/rooms`).
- A save that changes nothing inserts no row (no row stays = defaults), as planned (A6).
- Copy: "Draws" section title and the jackpot/interval hints worded by me; no sales-close minute count anywhere.

### Follow-ups
- None.

### Scope self-check
Only plan files touched; no migration; `carried_jackpot` never written; lock taken before settings are read/updated; settle runs after commit and only logs on failure.
