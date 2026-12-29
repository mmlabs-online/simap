# Implementation log — SIM-296

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/server/points/history.ts` | Join `tug_plays` (org and member repeated, cast guarded by source), select the opponent number (AC 1) |
| `src/lib/points/history.ts` | `tug?: { opponent }`, `tug_opponent`, mapping through `opponentByNo` (AC 1) |
| `src/ui/points/history-format.ts` | "<source label> · <opponent>" (AC 1) |
| `src/ui/points/cookie-rules-rows.ts` | `tugRule`, 7th argument, row built from `TUG_FEE` and `TUG_OPPONENTS` (AC 2) |
| `src/ui/points/CookieRulesPage.tsx` | Read the public tug-of-war setting (AC 2) |
| `src/ui/copy/cookie-rules.ts` | `costs.tug`, plan default wording (D36) |
| `src/lib/tug/settings.ts` | `TUG_AVAILABLE = true` (AC 3) |
| `src/test/db/tug.ts` | Two comments the switch made wrong |
| `src/app/dev/tug/cookies/{page.tsx,page.test.tsx,TugCookiesDemo.tsx}` | Dev demo for the screenshots |
| `work/tickets/SIM-296/screenshots/*.png` | UI PR rule |

No migration, no endpoint, no High path. `src/server/tug` production code, the API routes and the match rules are unchanged.

### Tests added / changed
- `lib/points/history.test.ts` › toHistoryItem tug
- `lib/points/celebration.test.ts` › tug-of-war rows are not celebrated
- `ui/points/history-format.test.ts` › entryLabel tug-of-war (5 opponents, both sources, never reversible)
- `ui/points/HistoryList.test.tsx` › tug-of-war rows, member and Admin
- `ui/points/cookie-rules-rows.test.ts` › tug-of-war row; `CookieRulesView.test.tsx` › tug-of-war row
- `ui/gaming/GamingSettingsPage.test.tsx` › Admin sees the section; Manager and User make no tug request
- `server/tug/history.db.test.ts` (new) › own and Admin view, unpaid second win, org and member scope, paging, no notification
- `server/tug/settings.db.test.ts`, `plays.db.test.ts` › `false` passed explicitly; default flag and stays-off cases
- `server/tug/read.db.test.ts` › "off by default" no longer relies on the constant
- `app/dev/tug/cookies/page.test.tsx`

### Checks (actual output summary)
Final code is commit `618e726b`. Local PostgreSQL 16 on port 5433 (cluster 16/simap, UTF8); production and CI use 17.

First parallel run, at `e2b7ad02`: `typecheck` exit 2 (my `cookie-rules-rows.test.ts`: excess property `eventRunning`),
so `build` exit 1 on the same error. Fixed in `618e726b`.

Second parallel run, at `618e726b` (format:check, typecheck, check:layers, and `build && check:dev-bundle` chained,
because the latter reads the build output):
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 2, `TS6053: File '.next/types/validator.ts' not found` (build was rewriting `.next/types`).
  Run again alone: exit 0.
- check:layers: exit 0, "3007 files, no violations"
- build: exit 0, "Compiled successfully"
- check:dev-bundle: exit 0, "no dev-token strings in .next/static"

Then, one after the other:
- test (alone): exit 0, "Test Files 1183 passed | 1 skipped (1184)", "Tests 13129 passed | 7 skipped (13136)"
- test:db (whole suite): exit 0, "Test Files 118 passed (118)", "Tests 2107 passed (2107)"

`test:db` was run as `node scripts/test-db.mjs` with `DATABASE_URL` set in the shell, so no env file was read by it.

### One-off check 6a: end to end with no `available` argument
Temporary `src/server/tug/e2e-tmp.db.test.ts` (removed). It waited the full match time (3 s + 300 ticks + 0.5 s)
before each real `sendResult`.

| Step | Result |
|---|---|
| Start with no `tug_settings` row | 409 `tug_off` |
| `saveTugSettings(..., true)` | ok |
| Cat | 201, won, reward 50, `rewardPaid: true` |
| Cat again | 201, won, `rewardPaid: false` |
| Buffalo | 201, won, reward 100, `rewardPaid: true` |
| Switch off, then start | ok, then 409 `tug_off`; own history unchanged |

History from `listOwnHistory` through `entryLabel`, newest first; `listMemberHistory` gave the same:
1. "Tug-of-war won · Buffalo" +100
2. "Tug-of-war play · Buffalo" -50
3. "Tug-of-war play · Sleepy cat" -50
4. "Tug-of-war won · Sleepy cat" +50
5. "Tug-of-war play · Sleepy cat" -50
6. "Grant" +200 (the test's starting cookies)

Balance 200. Notification rows: 0.

### One-off check 6b: real pages in Chromium over a stubbed API
The real `GamingSettingsPage` and `CookieRulesPage` (with `PointsGateProvider`), bundled with Vitest's Vite and the app's
stylesheet into one HTML file outside the repo (removed). Stubbed: `/api/tug/settings` (GET, PUT) and
`/api/points/settings`; every other path answered 404. Run at 1280 and 390 px, same results:
- Cookie rules, `enabled: true`: one row with 50 cookies and both lines. `enabled: false`: no row. One GET each.
- Gaming, by keyboard: Tab to the switch, Space, Tab (focus on Save), Enter in one run and Space in another: exactly one
  `PUT {"enabled":true}`, "Tug-of-war settings saved.", switch stays checked.
- Sideways overflow 0; no page errors.

### Screenshots
`work/tickets/SIM-296/screenshots/`, 1280 and 390 px, `deviceScaleFactor` 2, `next dev` (stopped afterwards), Next dev
badge hidden: `history-member`, `history-admin` (no Reverse), `cookie-rules`, `gaming-tug`. All looked at; no sideways
overflow. `gaming-tug` comes from the `/dev/gaming` fixture, which has the switch **on**; the real default is off. At
390 px in the member view "Sleepy cat" wraps to a second line (the cookie icon takes the width).

### Not verified
- No run in the real app with a real sign-in, API routes and map (plan: Ming step 5). 6a calls the services directly;
  6b stubs the API, so the tab count there is not that of the real page (the other sections were in their error state).
- That SIM-290 and SIM-293 are live in production, and that no `tug_settings` row is enabled there (Ming steps 1 and 3).
- That Ming has tried the match (merge condition).
- PostgreSQL 17; real devices, screen reader and browsers other than Chromium.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The list in the plan under "Not needed now" still stands.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: 22 files, +562 / -22 (about 60 production lines; the rest demo and tests), plus this log and screenshots.
