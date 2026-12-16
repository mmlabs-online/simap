## Attempt 1 — 2026-12-16
Verdict: REWORK

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-098.2` on `ticket/SIM-098.2` (HEAD 605b0be0, main merged in).
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2482 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 2366 files, no violations"
- `pnpm test` — exit 0, Test Files 933 passed | 1 skipped (934); Tests 9711 passed | 7 skipped (9718)
- `pnpm build` — exit 0
- impl-log reports 926 files / 9639 tests; the higher count here comes from the later merge of `origin/main` (SIM-119.7c and others), not from a mismatch.
- Browser check at 390 px (Manager/User, light/dark): not run by the implementer or the reviewer (no DB/browser). It stays a Ming check.

### Scope
`git diff origin/main...HEAD --stat`: 17 source files, all under `src/lib/dashboard/seat-usage-chart*`, `src/ui/dashboard/**`,
`src/ui/copy/dashboard.ts`, `src/ui/screen-tokens.test.ts`, plus the ticket folder. Every file is in the plan's file list.
No `src/server/**`, `src/app/api/**`, `db/**`, `package.json` or lockfile change. No High path touched. No out-of-plan files.

### Acceptance criteria
- [x] AC1 Manager+ see the card; Users / no session do not and never fetch — `SeatUsageCard.tsx` `canViewSeatUsage` (atLeastTier on the session), `DashboardPage.tsx:21,55-63` (slot built only when `canExport && data`), `DashboardView.tsx:151` (slot after `HoldersWarning`, before the "Rooms" h2, inside the ready block); tests `SeatUsageCard.test.ts` › "user/null false, manager/admin true", `DashboardView.test.tsx` › "seat usage slot renders between holders and Rooms", "no slot -> no seat usage heading; slot not rendered while loading or error". Pass.
- [x] AC2 Query shape `?range=<r>[&room=<id>]`, GET via `apiFetch`, defaults 30 / All rooms — `seat-history-api.ts:15-19`, `SeatUsageCard.tsx` (`useState(30)`, `useState(null)`); tests "org query", "room query". Pass.
- [ ] AC3 Range/room switching refetches, previous chart stays with `aria-busy`, stale responses dropped — logic and tests are right in isolation (`useSeatUsage.test.ts` › "stale response is dropped", "keeps ready data as refreshing"; `SeatUsageView.test.tsx` › "refreshing sets aria-busy and keeps the chart"), but the hook never applies any response under React StrictMode (on in this repo). FAILED, see Issue 1.
- [x] AC4 Values match the API; table newest first with "No data" / "Disabled" — `SeatUsageChart.tsx:117-124` (paths from `days[i].assigned/total` only), `:195` (reversed rows), `:198-214` cells; tests "table rows equal the DTO values, newest first; null day shows No data", "room scope summary names the room and disabled days" (asserts `disabledCell`). Pass.
- [x] AC5 Gaps for null/disabled days, "No data before <date>" — `seat-usage-chart.ts` `seriesPath` (flush on null or `disabled`), `noDataBefore`; `SeatUsageChart.tsx:154`; tests "splits at null and disabled days", "isolated data day is a zero-length subpath", "No data before text". Pass.
- [x] AC6 Empty states — `emptyKind` + `SeatUsageView.tsx:40,93-101`; tests `emptyKind` ×3, "empty states". Pass.
- [x] AC7 Loading skeleton with `aria-busy`, error `role="alert"` + "Try again", controls stay usable — `SeatUsageView.tsx:76-92`; tests "loading skeleton keeps controls", "error: alert + retry + controls still rendered". Pass (see nit on the skeleton's name).
- [x] AC8 Text summary, two series by style and colour, HTML legend, svg `role="img"` + `aria-label` + `aria-describedby` — `SeatUsageChart.tsx:89-93,117-124,158`; tests "summary text", "room scope summary…", "legend labels", "svg role, label and describedby the summary", "two paths: assigned solid info, total dashed". Pass.
- [x] AC9 Tokens only, HTML text, non-scaling strokes — `screen-tokens.test.ts` (3 new files in `MIGRATED`, green), test "no <text> in svg, no hex colour"; `LINE.vectorEffect`. The 390 px / dark-mode visual check is a Ming check. Pass on code evidence.
- [x] AC10 Room picker from `DashboardDto.rooms`, "All rooms" first, truncated note — `SeatUsageView.tsx:51-74`; tests "room options from rooms, All rooms first, selected current", "truncated note only when roomsTruncated". Pass.
- [x] AC11 No dependency, no server/route/migration change, R1 holds — diff stat above; `pnpm check:layers` green. Pass.

Accessibility review: the chart has a visible text summary linked by `aria-describedby`, an HTML legend, a `<details>` data table with `<caption>`, `th scope="col"` and a focusable labelled scroll box (`SeatUsageChart.tsx:175`); the range control is `SegmentedFilter` (buttons with `aria-pressed`), the room `<select>` has a visible `<label htmlFor>` (`SeatUsageView.tsx:52`); the error is `role="alert"`; series differ by dash and width, not colour alone. Adequate for this ticket; tooltip is a recorded follow-up (D205).

### Issues
#### Issue 1 — 🔴 blocker — correctness (React StrictMode, effects)
- **Where**: `src/ui/dashboard/useSeatUsage.ts:64-77` (gate created once in a ref at :65; closed in the mount-effect cleanup at :67-70; load effect at :72-77).
- **Expected**: the card loads and switches range/room in every supported React mode; a closed gate only drops responses of an unmounted component.
- **Actual**: `next.config.ts` sets `reactStrictMode: true`. In development React runs every effect setup, then its cleanup, then the setup again, and keeps refs between the passes. Pass 1: the load effect calls `gate.begin()`. Cleanup: `g.close()` sets `closed = true` for good, because `createLatestGate` has no way to reopen and the ref keeps the same gate. Pass 2: the load effect calls `begin()` again, but `isCurrent` is `!closed && …` (:28), so it is false for that request and every later one. Result under `pnpm dev`: the card stays on the loading skeleton forever and range/room switches never land. Production builds do not run the second pass, so the bug hides there. It also blocks the plan's own manual check (`pnpm dev`, step 10). The existing `useDashboard.ts:19-24` avoids this by setting `mounted.current = true` again in its setup.
- **Fix instruction**: make the gate survive a cleanup followed by a new setup. Either (a) create the gate in the mount effect's setup (`gate.current = createLatestGate(); const g = gate.current; return () => g.close();`), keep that effect declared before the load effect so the load effect uses the new gate, and drop the lazy creation in render (or keep it only as a type-safe fallback); or (b) add `reopen()` to `createLatestGate` (sets `closed = false` and increments the counter so requests begun before the close stay stale) and call it in the mount effect's setup. Add a unit test in `useSeatUsage.test.ts` for the StrictMode sequence: begin → close → reopen (or new gate) → begin → resolve both; only the request begun after the reopen yields a state, and the one begun before the close yields `null`.

### Rules (CLAUDE.md)
No violations found. R1: `pnpm check:layers` green; the new lib file imports only `@/lib/dashboard/seat-history` types; ui files import `@/lib/**` and sibling ui only. D36: all strings in `src/ui/copy/dashboard.ts` (`usage` block). R4: only planned files. R5: new logic has tests (but see Issue 1, which the tests do not cover). R6/D127: the UI gate reads `session.tier` (token roles), not `members.tier`; the server gate is SIM-098's `withAuth`.

### Blockers from review agents
None.

### Nits (do not block)
- `SeatUsageView.tsx:77-81`: `aria-label` on a generic `div` with no role is ignored by most screen readers (ARIA forbids naming generic elements). Add `role="status"` or put the "Loading seat usage" text in an `sr-only` span.
- `SeatUsageChart.tsx:175`: the scroll box and the `<caption>` both say "Seat usage by day"; a screen reader announces it twice. Harmless.
- `DashboardPage.tsx:21`: `canExport = canViewSeatUsage(session)` reads a little oddly; a neutral name like `isManager` would fit both uses.
- If a picked room disappears from `DashboardDto.rooms` after the tiles' retry, the `<select>` keeps a value with no matching option (the browser shows the first option while the chart still shows that room). Rare; the summary names the right scope.

### Follow-ups (out of scope)
- Pointer/keyboard crosshair tooltip with a polite live region (plan follow-up, D205).
- Room picker including disabled rooms would need a room list from SIM-098 (plan follow-up).

### Ming verification after merge
- Dashboard as Manager (or Admin) at 390 px, light and dark: the "Seat usage" card sits below the tiles/holders warning and above "Rooms", is readable, the solid (assigned) and dashed (total) lines are distinguishable, and switching 30/90/365 and a room updates it. Optional: the last org-scope point equals the "Seats" and "Occupied seats" tiles.
- Dashboard as a User: no "Seat usage" card and no `/api/dashboard/seat-history` request in the network tab.

## Round 2 — 2026-12-16
Verdict: PASS

### Scope of the rework
`git diff 59fb355a c41004f9`: `src/ui/dashboard/useSeatUsage.ts` (+3/-2), `src/ui/dashboard/useSeatUsage.test.ts` (+18), `work/tickets/SIM-098.2/impl-log.md` (Rework 1 section), `work/tickets/SIM-098.2/ticket.md` (State → REWORK). Commit 660ea525 only touches `ticket.md`. No other code changed.

### Checks (run by reviewer)
- `pnpm format:check` exit=0 ("All matched files use the correct format.")
- `pnpm typecheck` exit=0
- `pnpm check:layers` exit=0 ("2366 files, no violations")
- `pnpm test` exit=0: Test Files 933 passed | 1 skipped (934); Tests 9712 passed | 7 skipped (9719). Matches impl-log.
- `pnpm test src/ui/dashboard/useSeatUsage.test.ts`: 7 passed.
- `pnpm build` exit=0.

### Issue 1 — fixed
- `useSeatUsage.ts:66-71`: the mount effect now creates a fresh gate in its setup (`const g = createLatestGate(); gate.current = g; return () => g.close();`); the lazy creation in render is gone.
- Effect order: the mount effect is declared before the load effect (`:73-78`), so on every mount pass React runs it first and the load effect reads the new `gate.current`.
- StrictMode sequence: setup 1 (gate A; load begins on A) → cleanup (A closed; load A's response dropped) → setup 2 (gate B; load begins on B → state lands). Later range/room/reload changes rerun only the load effect, which uses B; unmount closes B. Correct.
- Test: `useSeatUsage.test.ts:27-43` "remount (StrictMode: mount, cleanup, mount)" — request on the closed first gate yields `null`, request on the new gate yields `ready`. Covers the requested sequence at the helper level (no hook-level render test: @testing-library is not installed, as impl-log notes; acceptable).

### Issues
None.

### Nits, Follow-ups, Ming verification after merge
Unchanged from Attempt 1 (above); the PR should carry the Attempt 1 "Ming verification after merge" list.
