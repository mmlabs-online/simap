## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/lib/lottery/settings.ts | `twoDigitPrize` in type, column map, defaults (100), range, field union |
| src/lib/lottery/two-digit.ts (new), two-digit.test.ts (new) | hint maths (0.12447 x prize, one decimal) |
| src/lib/validate/lottery-settings.ts (+ .test.ts) | sixth key, number check, range, field `twoDigitPrize` |
| src/server/lottery/admin-settings.ts (+ .db.test.ts) | upsert writes `two_digit_prize`; audit/diff follow from the column map |
| src/server/lottery/state.ts, src/lib/lottery/types.ts (+ state.db.test.ts) | public `settings.twoDigitPrize` |
| src/ui/gaming/lottery-api.ts, lottery-fixtures.ts | tolerant state reader; fixture |
| src/ui/gaming/gaming-api.ts (+ test), gaming-state.ts (+ test) | client view, PUT body, draft, validation |
| src/ui/gaming/SiLoteriSection.tsx (+ GamingSettingsView.test.tsx), src/ui/copy/gaming.ts | field, hint, copy |
| src/app/dev/gaming/page.tsx, GamingDemo.tsx (new) | dev-only demo for screenshots |
| src/app/api/lottery/settings/route.test.ts | six-key body, 422 for 10001 |
| src/lib/lottery/kiosk-view.test.ts, panel.test.ts | typecheck: DTO fixtures gain `twoDigitPrize` |
| work/tickets/SIM-237/screenshots/gaming-prize-{default,edited,error}.png | PR screenshots (deviceScaleFactor 2) |

### Tests added / changed
- two-digit.test.ts › one decimal (100 -> 12.4, 0 -> 0.0, 10000 -> 1244.7, 1 -> 0.1, 200 -> 24.9)
- lottery-settings.test.ts › prize boundaries, 422 field (10001, -1, 1.5, NaN), string -> body, six keys
- gaming-state.test.ts › prize validation and round trip; gaming-api.test.ts › six-key PUT, 422 field maps
- GamingSettingsView.test.tsx › hint 12.4 / 24.9, 0 = none, invalid hides figure
- route.test.ts › PUT 422 field twoDigitPrize for 10001
- admin-settings.db.test.ts › save 0/100/10000, audit old/new, no change = no row, open draw snapshot kept, org isolation
- state.db.test.ts › settings.twoDigitPrize default 100 and saved value

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0; "check-layers: 2543 files, no violations"
- test: Test Files 1003 passed | 1 skipped; Tests 10568 passed | 7 skipped
- test:db (src/server/lottery src/app/api/lottery): Test Files 5 passed; Tests 169 passed
- build: exit 0
(all re-run after the last change)

### Screenshots
work/tickets/SIM-237/screenshots/gaming-prize-default.png (hint 12.4), gaming-prize-edited.png (200 -> 24.9), gaming-prize-error.png (10001 -> field error). Dev server I started was stopped.

### Out-of-plan files
src/lib/lottery/kiosk-view.test.ts, src/lib/lottery/panel.test.ts: fixtures needed the new required DTO key to typecheck.

### Follow-ups (noticed, not done)
- The prize hint is `aria-describedby` of the field even when hidden (invalid draft); harmless.
- Spec wording also mentions "(price P)" in the hint; plan wording used, price omitted.

### Scope self-check
- Could the diff be smaller? No.

## Attempt 2 (REWORK) — 2026-12-17
Fixed only review Issue 1 (payout hint must include "(price P)", spec GAM-01 / OQ-299).

### Files touched
- src/ui/copy/gaming.ts — `twoDigit.average(n, price)` now ends "(price P)." (required by Issue 1)
- src/ui/gaming/SiLoteriSection.tsx — passes the draft ticket price when valid, else the saved one (required by Issue 1)
- src/ui/gaming/GamingSettingsView.test.tsx — asserts "(price 10)" by default, "(price 25)" after a valid edit, saved price kept when the draft price is invalid
- work/tickets/SIM-237/screenshots/gaming-prize-{default,edited}.png — re-taken (default: 12.4, price 10; edited: 200 + price 25 -> 24.9, price 25); gaming-prize-error.png unchanged (hint not shown)

### Checks
- format:check: exit 0
- typecheck + check:layers: exit 0; "check-layers: 2543 files, no violations"
- test: Test Files 1003 passed | 1 skipped; Tests 10568 passed | 7 skipped
- build: exit 0
Dev server I started was stopped.

### Out-of-plan files
None new.

### Follow-ups
- Review nits not done (not listed as issues): dangling `aria-describedby` when hint hidden; `lottery-api.ts` reader default for `twoDigitPrize` (SIM-238).

### Scope self-check
Only the hint copy, its call site, its test and two screenshots changed.
