## Attempt 1 — 2026-11-30
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 ("Finished in 84ms on 1091 files").
- `pnpm typecheck && pnpm check:layers`: exit 0 ("check-layers: 1034 files, no violations").
- `pnpm test`: exit 0. "Test Files 399 passed | 1 skipped (400)", "Tests 4004 passed | 7 skipped (4011)". This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db`: not applicable (no DB change).
- Reviewer browser run (impl-log has none). Playwright Chromium ran the real `SeatsPage` built with Vite against `src/`, with shims for `next/navigation` (history-backed) and `next/link`. `/api/*` was answered by `page.route` fixtures and every `/api/*` and `/sprites/*` request was logged. Harness: `/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/tabs/` (`run.cjs`, `run2.cjs`, screenshots in `out/`). No page errors in any run.

### Acceptance criteria
- [x] 1. Two tabs, Seats is the default, showing the list and occupant info. Map shows the map with zoom, pan and seat detail on click. Evidence: `SeatsView.test.tsx › Seats tab selected by default…` and `› Map tab shows the map slot…`. In the browser: Seats is `aria-selected=true` and the map panel is `hidden`. On Map, 1x–4x work (3x click → pressed "3x"). Clicking "Seat C302-01" on the map opens the detail `<dialog>` with `?tab=map&seat=C302-01`, and Esc goes back to `?tab=map` with the map still shown.
- [~] 2. No layout request on open, one after Map, none on re-open. The behaviour is correct: in the browser, opening `/rooms/C302` requested only `GET /api/rooms` and `GET /api/rooms/r1/seats` (no layout, no `/sprites/office.*`). The first click on Map showed "Loading the room map...", then the map, with 1 layout request. Seats → Map again left the count at 1. The arrow-key path also gave 1. **But no automated test covers it.** The test the plan names for this criterion does not exist, and neither does the plan's fallback (hook test plus a network check recorded in impl-log). See Issue 1.
- [x] 3. `?tab=map` opens the Map tab and loads the map, and `?seat=` opens the detail on either tab. Evidence: `room-tabs.test.ts › parseRoomTab` and `› roomHref`. In the browser, `?tab=map&seat=C302-01` gives Map selected, 1 layout request and the panel open. `?seat=C302-01` gives Seats selected, 0 layout requests and the panel open. Opening a seat from the list keeps the URL without `?tab`.
- [x] 4. An Admin sees "Edit layout" and a Manager or User does not. The gate is unchanged (`canManageSeats(tier)`, `SeatsPage.tsx:230`) and is covered by `seat-actions.test.ts:71 › canManageSeats is admin only`. In the browser with `?tab=map`: admin shows "Edit layout /rooms/C302/edit", manager and user show no edit link. This is enough because the ticket adds no new logic here.
- [x] 5. Keyboard and 390 px. Evidence: the shared TabBar is covered by its `tab-keys` tests, and `SeatsView.test.tsx › tab ids and aria-controls match panels`. In the browser at 390 px: ArrowRight → Map selected, focused, tabIndex 0/-1 swapped. ArrowLeft → Seats. End → Map. Home → Seats. Tab moves on to the table region. `scrollWidth` equals `clientWidth` (390) on both tabs. Each tab is 179×44 px.

Ming verification after merge (carry to the PR): a visual check on a real phone at 390 px, and confirming in the browser network tab that the map request appears only after tapping Map.

### Issues
#### Issue 1 — 🔴 blocker — tests (R5, plan verification table row 2)
- **Where**: `src/ui/seats/SeatsPage.tsx:54-57` (`mapOpened` state and effect), `:75` (`useRoomLayout(seatsApi, mapOpened ? roomId : null)`), `:225`.
- **Expected**: The plan names an automated test for the lazy-load gate. It asks for `SeatsPage.test.tsx › no layout fetch before Map, one after, none on re-open`, or failing that a hook-level test ("`room-tabs.test.ts › mapEnabled stays true once Map was opened`" / `useOpenedOnce`). Lazy loading is the core of this ticket, and R5 says new logic has tests.
- **Actual**: No test covers when the map is enabled. A refactor could make the map load eagerly again, or re-fetch it, and every check would stay green. (The reviewer's browser run shows the current behaviour is correct, but it is not a regression guard.)
- **Fix instruction**: Add a pure function to `src/ui/seats/room-tabs.ts`, for example `mapEnabled(openedBefore: boolean, tab: RoomTab): boolean` returning `openedBefore || tab === "map"`. Use it in `SeatsPage.tsx` as `const mapOn = mapEnabled(mapOpened, tab)` and pass `mapOn ? roomId : null` to `useRoomLayout`. Gate the `RoomMapSection` element on `mapOn` too. Keep the `mapOpened` effect that latches it to true. Add tests to `room-tabs.test.ts`: false for (false, "seats"); true for (false, "map"); true for (true, "seats"), meaning it stays on after going back. This also removes the one render where `tab === "map"` but the map panel is empty, before the effect runs. Do not add a page-level render test (the setup has no DOM environment). Record the change in impl-log.

### Rules (CLAUDE.md)
- R5: see Issue 1.
- R1: no violations (`check:layers` is clean; `room-tabs.ts` is UI and imports nothing).
- R4: every changed file is in the plan. `RoomMapSection.tsx` is untouched, as planned. Under `work/`, only this ticket's files changed.
- D36: tab labels are in `src/ui/copy/seats.ts`.
- R2, R3, R6 and R7 do not apply (UI only, no API, schema or env change).

### Blockers from review agents
None

### Nits (do not block)
- `SeatsView.tsx`: when the room is not found, the seats wrapper `<div>` still renders, without tab roles. This is harmless, but it could render only when `room` is set.
- `room-tabs.test.ts › ids pair per tab` checks very little. A test that `tabId("map") === "room-tab-map"` (the ids the SeatsView tests rely on) would be clearer.

### Follow-ups (out of scope)
- Some map copy now points the wrong way. `src/ui/copy/roomlayout.ts:13` (`tooLarge`: "Use the seat table below.") and `:16-19` (`unplacedNote`: "Find them in the seat table below.") are shown on the Map tab, where the table is no longer below; it is on the Seats tab. This copy is shared with the layout editor and the check-in map, so reword it in its own ticket (for example "in the Seats tab" / "in the seat list").

## Attempt 2 — 2026-11-30
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0 ("All matched files use the correct format. Finished in 82ms on 1091 files").
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0 ("check-layers: 1034 files, no violations").
- `pnpm test`: exit 0. "Test Files 399 passed | 1 skipped (400)", "Tests 4005 passed | 7 skipped (4012)". This matches impl-log attempt 2 (one more test than attempt 1, the new `mapEnabled` case). `room-tabs.test.ts` alone gives "Tests 5 passed (5)".
- `pnpm build`: exit 0. The implementer did not run it this round, so the reviewer did.
- `pnpm test:db`: not applicable (no DB change).
- Reviewer browser re-run. The harness `dist` was rebuilt from the current `src/` with Vite, then `run.cjs` and `run2.cjs` were run again (`/tmp/claude-0/-home-user/5a2259c9-7a39-50f2-a096-24788558cb8f/scratchpad/tabs/`). Results: on open (Seats) there were 0 layout requests and no `/sprites/office.*`. After Map there was 1 `GET /api/rooms/r1/layout`, and Seats → Map left it at 1. `?tab=map&seat=C302-01` gave 1 layout request and the panel open, and Esc returned to `?tab=map`. At 390 px, `scrollWidth == clientWidth == 390`. Admin sees "Edit layout /rooms/C302/edit". There were no page errors.

### Attempt-1 issues
- Issue 1 (🔴, lazy-load gate untested): **fixed** as instructed. `src/ui/seats/room-tabs.ts:27-29` adds the pure `mapEnabled(openedBefore, tab) = openedBefore || tab === "map"`. `SeatsPage.tsx:55` computes `mapOn = mapEnabled(mapOpened, tab)` and uses it for `useRoomLayout(seatsApi, mapOn ? roomId : null)` (`:76`) and for the `RoomMapSection` gate (`:226`). The latch effect (`:56-58`) is kept. `room-tabs.test.ts › mapEnabled is off before Map was opened, on for Map, and stays on after going back` covers (false, seats) → false, (false, map) → true, (true, seats) → true and (true, map) → true. Using `mapOn` also removes the render where the Map tab was selected but its panel was empty.

### Acceptance criteria
- [x] 1. Two tabs with Seats as the default: unchanged since attempt 1 (`SeatsView.test.tsx`), and confirmed again in the browser.
- [x] 2. No layout request on open, one after Map, none on re-open. The regression guard is `room-tabs.test.ts › mapEnabled …`, which `SeatsPage.tsx:76` and `:226` use. The browser re-run gave 0 → 1 → 1.
- [x] 3. `?tab=map` and `?seat=`: `room-tabs.test.ts › parseRoomTab` and `› roomHref`, plus the browser re-run.
- [x] 4. "Edit layout" for Admin only: the `canManageSeats` gate is unchanged (`seat-actions.test.ts:71`), and the browser shows the link for Admin only.
- [x] 5. Keyboard and 390 px: unchanged since attempt 1 (TabBar `tab-keys` tests, `SeatsView.test.tsx › tab ids and aria-controls match panels`), and the width was checked again in the browser.

Ming verification after merge (carry to the PR): a visual check on a real phone at 390 px, and confirming in the browser network tab that the map request appears only after tapping Map.

### Issues
None.

### Rules (CLAUDE.md)
- R1: clean (`check:layers`). R4: attempt 2 touched only `room-tabs.ts`, `room-tabs.test.ts` and `SeatsPage.tsx` (all in the plan) and this ticket's `impl-log.md`. R5: checks are green and the new logic has a test. D36: no new copy. R2, R3, R6 and R7 do not apply.

### Blockers from review agents
None

### Nits (do not block)
- `SeatsView.tsx`: when the room is not found, the seats wrapper `<div>` still renders without tab roles (carried from attempt 1, harmless).

### Follow-ups (out of scope)
- `src/ui/copy/roomlayout.ts:13` and `:16-19` still say "seat table below", which is wrong on the Map tab. Reword them in their own ticket (carried from attempt 1).
