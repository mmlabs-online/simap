## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed `618e726b` (code) and `8ad052c1` (log). The game is fit to be switched on once the merge conditions below are met.

### Checks (run by reviewer)
- `pnpm typecheck`, `pnpm format:check`, `pnpm check:layers` (in parallel): exit 0 each, "3007 files, no violations"
- `pnpm build`: exit 0; `pnpm check:dev-bundle`: exit 0
- `pnpm test` (alone): exit 0, "Tests 13129 passed | 7 skipped (13136)", as in impl-log
- `node scripts/test-db.mjs` (cluster 16/simap, port 5433): exit 0, "Test Files 118 passed (118)", "Tests 2107 passed (2107)", as in impl-log

### Acceptance criteria
- [x] History names the right opponent: `history-format.test.ts`, `lib/points/history.test.ts`, `server/tug/history.db.test.ts`; my route run and the real My Portal and Members pages (below)
- [x] Cookie rules row while on, nothing while off: `cookie-rules-rows.test.ts`, `CookieRulesView.test.tsx`; real page checked on, off, with a failed read, during the event ranking and with cookies off
- [x] Section visible, game off in every org: `GamingSettingsPage.test.tsx`, `settings.db.test.ts` › stays off, `plays.db.test.ts` › stays off; the real page shows the switch off, and no row is created by reading
- [x] No notification and no pop-up: `celebration.test.ts`, `history.db.test.ts` › no notification; 0 `notifications` rows after four paid or unpaid wins, no pop-up seen in the browser

Ming verification after merge (for the PR): plan steps 1 to 6.

### Own run 1: the real route handlers, no `available` anywhere
Scratch copy, throwaway database, real services and member gate, only the token check stubbed. Real match times.

| Step | Result |
|---|---|
| Settings PUT without a token / User / Manager / Admin | 401 / 403 / 403 / 200 |
| No settings row: settings, room and own reads, start | `enabled: false` three times, 409 `tug_off`; still no row |
| Buffalo before the cat; monkey after two cat wins | 422 `opponent_locked` both times |
| Cat: result at once, after the match, sent again | 422 `invalid_timeline`; won and paid 50; the same answer |
| Cat again | Won, `rewardPaid: false`, no reward row |
| Switched off during the buffalo match | New start 409 `tug_off`; the running match won and paid 100 |
| Event ranking on | Start 409 `event_running`; settings say `eventRunning: true` |
| Cookies off during the monkey match | Start and history 409 `points_off`; the match won and paid 200; the stored switch stays on |
| History, member and Admin | Same tug-of-war rows, right order; Manager 403 on the Admin route |
| Play id, request id or seed in either history | 0 of 3 plays |
| Ledger against plays | One fee per play, one reward per paid play; 3 audit rows for 3 switch changes |

### Own run 2: the real app in Chromium
`next dev` from a scratch copy over a migrated and seeded database, real pages, routes and token verification; only the Identity service was a local stand-in.
- **Off:** a checked-in User next to a machine sees nothing of the game. The page newly makes one `GET /api/tug?roomId=` per room visit, with no polling while the live stream is up.
- **On:** the Admin did it by keyboard: exactly one PUT.
- **Play:** walk to the machine, **Play**, cat (+50), cat again (told before paying that it pays nothing), buffalo (+100) with the Admin switching off mid-match. A second member saw the player, the cat on the screen and the win line.
- **After:** My Portal → Cookies and the Admin's Members → Cookies show the five rows as in AC 1; **Reverse** only on the grant.
- **Event ranking, 390 px:** the sheet says "This game is paused while the event ranking is on." and Pay is off.
- **Cookies off:** no **Play**; the Admin's switch is disabled with "Turn cookies on first". The Manager's Gaming page makes no tug-of-war request.
- **Cookie rules, 390 px:** a 500 or a dropped tug read removes only that row. No sideways overflow.

### History query
- The join repeats org and member (`src/server/points/history.ts:111-113`); foreign refs name nobody (`history.db.test.ts`).
- 300,000 ledger rows and 100,000 plays, 100,000 rows for one member: first page of 20 in 1.5 ms, a page of 50 from the middle in 1.6 ms. `tug_plays` is read by primary key, once per row.
- I walked that member's whole history, 50 rows a page, with refs that are dates and plain text: 99,999 rows, each once, no cast error, opponent on tug-of-war rows only.

### Other points asked
- Numbers come from `TUG_FEE` and `TUG_OPPONENTS`; none is copied.
- The refusal with `false` is still covered: `settings.db.test.ts` › not available (5th argument), `plays.db.test.ts` › not available (6th argument), and one read assert each for room and own state.
- Screenshots, both widths: correct, no overflow. The copy is clear; see the nits.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1, R3, R4, R5, R6, R7, D36; no schema change, no High path, no out-of-plan file).

### Blockers from review agents
None (`security-review.md`: no 🔴 and no 🟡).

### Nits (do not block)
- "A win pays: Sleepy cat 50 cookies, Buffalo 100 cookies…" can be read as the cat being paid. "Beat the sleepy cat for 50 cookies, …" or "Rewards: Sleepy cat 50, …" is clearer. Wording is plan question 1 for Ming.
- The row does not say that each opponent opens by beating the one before. The sheet does, and the spec does not ask for it here.
- `gaming-tug-*.png` show the switch on; the PR text should say that the real default is off.

### Follow-ups (out of scope)
- **The header cookie balance stays old after a match** until the member changes page: 300 shown, 250 in the database, 90 s later. This follows SHL-01 (refresh on navigation), and the sheet shows the right balance. A member who pays 50 cookies on the check-in page will notice it. Gifts already refresh it with `balanceChanged()`.
- **An open check-in page does not learn of the switch at once.** After the Admin turns the game on, **Play** appears on reload, when the tab is shown again, or at the next tug signal. After turning it off, an old **Play** can stay; the sheet then says the game is not turned on and Pay is off, so nothing is charged. Tell the Admin of the test org to reload.
- The list in the plan under "Not needed now" still stands.

### Not verified
- Production itself. The tags `v0.7.7`, `v0.8.0` and `v0.8.1` all contain SIM-290 and SIM-293 (`src/server/tug/plays.ts` and the migration), and `work/ming-todo.md` says 0.7.7 is live; I did not check the server. **Merge conditions left for Ming:** that release is live (D258), and he has tried the match. Before the deploy: no enabled `tug_settings` row (plan step 3).
- The real Identity service, PostgreSQL 17, real phones, screen readers, browsers other than Chromium.
