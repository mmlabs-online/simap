# Review — SIM-091

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 158ms on 1820 files".
- `pnpm typecheck` — exit 0 ("Types generated successfully", tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1716 files, no violations".
- `pnpm test` — exit 0, "Test Files 683 passed | 1 skipped (684); Tests 7021 passed | 7 skipped (7028)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, no Postgres here; no server/DB change in this diff).

Extra reviewer checks (scratch, outside the repo, in `$TMPDIR` scratchpad):
- Headless Chrome, plain scroll box 390x300 with a button at (2500, 2500): `before 0,0` → `after focus() 2333,2378` → with `focus({preventScroll:true})` `0,0`. So `el.focus()` scrolls the map instantly before the new smooth `scrollIntoView` runs (Issue 1).
- Headless Chrome at 390 px, `FindColleagueView` bundled with the repo's Vite and driven by key events: typing opens the list (`aria-expanded=true`, `aria-activedescendant=…-0`, 3 options, checked-in seat first); ArrowDown/ArrowUp move and clamp; Enter on the "No seat" row closes the list with no pick; Enter on a seat row picks `{"roomCode":"R2","seatCode":"A2"}`; Escape closes and clears the query. Combobox keys work as specified.
- Not verified: the full page (room switch then centre then highlight) at 390 px. A local app run needs an Identity dev token and Postgres; neither is available here (no Docker daemon, no token).

### Acceptance criteria
- [x] 1 Typing part of a name (diacritics-insensitive) lists matching members from existing org-scoped APIs. Evidence: `find-colleague.test.ts › matchesName › matches diacritics-insensitively`; `useFindColleague.ts:681-690` calls only `/api/chat/mentionable`, `/api/search?kind=seat` and `/api/rooms/:id/presence` (all `withAuth(..., { tier: "user" })`, org-scoped).
- [ ] 2 Opens the room, centres the seat **eased**, highlights it not by colour alone. Room switch and focus logic: `focusPlan` / `readyToFocus` tests pass; dashed-outline shape cue in `globals.css`. FAILED on easing, see Issue 1. The plan's RoomMap flash test is missing, see Issue 3.
- [ ] 3 Several seats listed, checked-in first; no seat shows "No seat". Ordering and "No seat" row: `seatRows` tests, `FindList` test. FAILED for members whose seats fall past the first search page: they show a wrong "No seat", see Issue 2.
- [x] 4 "Checked in today" / "Not in today" from PRE-06 presence. Evidence: `seatRows › is checked in only when the presence lists the member at that seat`, `FindList › shows Checked in today / Not in today as text`.
- [x] 5 Nothing beyond the member directory and PRE-06. Evidence: mentionable selects only id, display name, look and photo flags (`src/server/chat/mentionable.ts:34-38`); seat hits carry only the occupant id and display name; no `/api/members`, no email field; no server change.
- [x] 6 Keyboard-operable (combobox) and works at 390 px. Evidence: static markup tests (`role="combobox"`, `aria-expanded`, `aria-controls`, live region) plus the headless key run above. At 390 px the box is `w-full min-w-0` and the list is `absolute inset-x-0 max-h-72 overflow-auto` in the switcher slot. Code check only, the full page was not run.

### Issues
#### Issue 1 — 🔴 blocker — correctness (AC 2, eased centring)
- **Where**: `src/ui/roomlayout/RoomMap.tsx:453` (`el?.focus();`) before the new `scrollIntoView` at 454-458.
- **Expected**: when `flash` is set and motion is allowed, the camera eases to the seat (spec PRE-12: "centres the camera on their seat (eased …)").
- **Actual**: `focus()` without `preventScroll` scrolls the map container instantly to the seat (headless Chrome: 0,0 → 2333,2378 synchronously), so the following `behavior: "smooth"` call only nudges the last few pixels to centre. The move is effectively an instant jump.
- **Fix instruction**: when `focusFlash` is set, call `el.focus({ preventScroll: true })`, then `scrollIntoView({ block: "center", inline: "center", behavior: reduced ? "auto" : "smooth" })`. Keep today's `el.focus()` with no options for non-flash focus requests (Online cards) so their behaviour does not change. Cover it with the test from Issue 3.

#### Issue 2 — 🔴 blocker — correctness (AC 3, wrong "No seat")
- **Where**: `src/ui/checkin/useFindColleague.ts:684` (`search.searchSeats(m.displayName)`) and `src/ui/search/search-api.ts:814-818`.
- **Expected**: every seat of the member is listed. "No seat" appears only when the member has no visible seat.
- **Actual**: `searchSeats` reads only the first page of `/api/search?kind=seat`, which is `SEARCH_LIMITS.defaultLimit` = 20 hits (not 50 as the plan assumed) ordered by seat code. The server matches the pattern against every seat's code **and** occupant name (`src/server/search/search.ts` seat `match`). A short or common display name ("An" also matches "Văn", "Lan", "Tuấn"; "Nguyễn Văn A" also matches "Nguyễn Văn Anh") easily yields more than 20 hits. The member's own seats can then sort past the first page, and the member shows a false "No seat" / "Not in today". `nextCursor` is ignored.
- **Fix instruction**: read every page of the seat group for that name. In `search-api.ts`, either have `searchSeats` request `limit=50` (`SEARCH_LIMITS.maxLimit`) and follow `nextCursor` (the `searchMore("seats", q, cursor)` path, or the same URL with `cursor`) until it is `null`, or add a sibling `searchAllSeats` that does so. Cap the loop (e.g. 10 pages). If the cap is hit or any page fails, return a failure so the hook shows the error line instead of a false "No seat". Add a `search-api.test.ts` case: two pages, where the member's seat is only on page 2, and both pages are requested. Also add a cap/failure case.

#### Issue 3 — 🟡 should-fix — tests (R5, plan test list)
- **Where**: `src/ui/roomlayout/RoomMap.tsx:448-466`; the plan's test row "RoomMap focus … `flash` sets/removes `data-found`; smooth vs auto by reduced motion" has no test.
- **Expected**: the new focus/flash logic has a unit test. The node env is no excuse: the repo already tests DOM-ish behaviour with fakes (e.g. `useCameraEase.test.ts` drives `createCameraEase` with fake frames).
- **Actual**: no test; Issue 1 went unnoticed because of that.
- **Fix instruction**: extract the effect body into an exported helper (e.g. `focusMapSeat(el, { flash, reduced, setTimer, clearTimer })` returning a cleanup) in `src/ui/roomlayout/` and call it from the effect. Unit-test it with a fake element object recording `focus` args, `scrollIntoView` args and `setAttribute`/`removeAttribute` calls. Assert: flash → `focus({preventScroll:true})`, `behavior:"smooth"` (or `"auto"` when reduced), `data-found` set, then removed after 3000 ms and on cleanup; no flash → `focus()` with no options, no `behavior`, no `data-found`.

### Rules (CLAUDE.md)
No violations found. R1: new UI files import only `ui`/`lib` (check:layers clean). R6/R3: no server, query or config change. R4: changed files match the plan's list (plus workflow files). D36: copy in `src/ui/copy/find-colleague.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `src/ui/checkin/CheckinPage.tsx:279-280`: `eslint-disable-next-line` comment in a repo with no ESLint (D2); the explanatory comment alone is enough.
- `FindColleague.tsx:577-581`: `onChange` sets `active` to 0 even when the new rows are empty, so `aria-activedescendant` can briefly point at a missing option id while loading.
- Picking a seat in the shown room whose code is not on the map does nothing and gives no feedback. The stale `pendingFind` noted in impl-log can also fire later if the user switches to that room manually. Consider clearing `pendingFind` on any manual room switch.
- A display name longer than 80 characters (`SEARCH_LIMITS.q`) makes the seat read return 400, so the whole search shows the error line.

### Follow-ups (out of scope)
- A dedicated org-scoped "seats of member" read would avoid the name-pattern seat search entirely (needs its own ticket and plan).
