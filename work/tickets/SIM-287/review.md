## Attempt 1 — 2026-12-29
Verdict: REWORK

No 🔴 blocker. Four 🟡 faults, all small; each was seen in Chromium on the real `CheckinPage` / `RoomMap` (a throwaway page with a fake API, outside the repo).

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0; 2918 files, no violations.
- `pnpm format:check` — exit 0; 3077 files.
- `pnpm test` — exit 0; 1140 files passed, 1 skipped; 12445 tests passed, 7 skipped (same as impl-log).
- `pnpm build` (after typecheck) — exit 0.
- `pnpm test:db` — not run (CI-only; no server or schema change).

### Acceptance criteria
- [x] Open and Join for a near member, by keyboard — evidence: `CheckinPage.tsx:647` (`near`), `RoomMap.tsx` `XidachOverlay` mount, `XidachOverlay.test.tsx`. Browser: walking to (5,5) shows "Open a round of xì dách", with a round "Join the xì dách round"; Enter opens the sheet; walking away removes the button.
- [x] Banker, range, players and backs, then all hands and who won — evidence: `scene.test.ts`, `table-art.test.ts`, `XidachBoard.test.tsx`, `XidachTableList.test.tsx`. Browser: label, state line, canvas and list agree in all four phases. Legibility faults: Issues 2 and 3.
- [x] Bets and the bank never shown to other viewers — evidence: `scene.ts:35-64` copies field by field. Browser: marker amounts for the bank, the bets and the winnings were not in the page HTML in any phase; before the reveal the card canvas drew only "B" and "1"; the banker's own cards were not in the state line.
- [x] Follows the room signal and its fallback — evidence: `CheckinPage.tsx:244,253,304-307`, `useRoomEvents.test.ts`, `live: events.live`. Browser: 300 signals gave 2 reads and 2 card repaints; after a dropped stream, `ready` read the table once and the round appeared; failed reads keep the last answer. The 30 s interval poll itself was not waited for (SIM-285 code).
- [x] Reduced motion and VIS-05 with seven at the table — evidence: no `requestAnimationFrame`, `transition` or `animate` in the new files; 0 running animations with reduced motion. `/dev/roommap-busy`, 1x, 8 s, two runs each: p95 16.8 ms and 0.0% over 20 ms with and without the table; 0 card repaints while idle, 0 while a member walked behind the table. 2x was not measured again.

### Issues
#### Issue 1 — 🟡 should-fix — accessibility (focus)
- **Where**: `src/ui/xidach/XidachHost.tsx:246` (`fallbackFocus`), mounted by this ticket at `src/ui/checkin/CheckinPage.tsx:871,895,1184`
- **Expected**: closing a sheet leaves the focus on something useful near the table.
- **Actual**: the focus falls to `<body>` when neither the table button nor the chip exists. Seen after closing the own result during the reveal (the normal end of a round), after "Round closed" (the deal came, or the game was switched off, while the bet sheet was open), and after closing the open form once the table was removed. The arrow keys then no longer walk and Tab starts at the top of the page.
- **Fix instruction**: add a last resort, the map frame (`role="region"` in `RoomMap`; give it a data attribute). Do not just append it to the selector: `querySelector` returns the first match in document order, and the frame comes before the button and the chip. Let `LotteryDialog` take an ordered list and try each in turn, keeping a plain string valid for the other sheets. Add a test. `src/ui/xidach/**` is "not touched" in the plan, so list the files under *Out-of-plan files*.

#### Issue 2 — 🟡 should-fix — map legibility (names)
- **Where**: `src/ui/roomlayout/XidachBoard.tsx` (`z-20`) over `src/ui/roomlayout/FollowTags.tsx:74` (`z-10`); `obstacles` in `RoomMap.tsx` reach only `SeatOverlay`
- **Expected**: the label and the button do not hide the name of a member at the table.
- **Actual**: anyone standing in the row behind the table, a usual place to play from, loses the name and the head. Measured at zoom 1.7 on tile (7,3): the label covers the lower 11 of 22 px of the tag and the button the upper 7. Also seen at zoom 1.5; at 2 half of the name is covered. impl-log lists it as a limit. The arena's match board has the same layering, so this is not a blocker.
- **Fix instruction**: pass the shown label and button boxes to `applyFollow` and lift a follow tag that meets them to just above the topmost one (its pill, bubble and emote follow the tag), as seat tags already give way. Unit test in `follow.test.ts`.

#### Issue 3 — 🟡 should-fix — map legibility (cards)
- **Where**: `src/ui/roomlayout/RoomMap.tsx`, `obstacles`
- **Expected**: making room for the label does not put another tag on the hands.
- **Actual**: when the label goes under the table, the tag of a seat below moves up onto the cards. On `CheckinPage` at 390 px and the default zoom 0.6, the tag "Lan" moves from y 385 to y 337, over the lower 18 of 48 px of the cards and almost their whole width, during the reveal. Also seen in `/dev/xidach/map?state=reveal&people=1&arena=right&zoom=1` (tag "Vy").
- **Fix instruction**: while `tableScene` is set, add the table's art box (the `screenRect` of the footprint plus `XIDACH_HEADROOM`) to `obstacles`. Add a `RoomMap.test.tsx` case with a seat in the row below.

#### Issue 4 — 🟡 should-fix — logic (list)
- **Where**: `src/lib/xidach/scene.ts`, `listOpen` (`choice.roundId === null || …`); `src/ui/checkin/XidachTableList.tsx` (`setChoice`)
- **Expected**: plan: the choice is "reset by a new round"; code comment: a choice made with no round "also holds for the next".
- **Actual**: it holds for every later round until the room changes. After opening and closing the list once at an empty table, it stayed closed in three reveals in a row, so a desktop spectator no longer gets the hands by itself.
- **Fix instruction**: bind a choice made with no round to the first round that follows (for example, set its `roundId` when a round appears), or let only `open: true` carry over. Test two rounds in a row.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` green. R3, R6, R7: no config, server or route change. R4: all 43 changed files are in the plan or are ticket and board files. D36: words are in `src/ui/copy/xidach.ts`.

### Deviations in impl-log, judged
All accepted: sideways before under the table; avoiding the arena art; the `xidach:<room>` key; centred stacks; badge places; no "0 cards"; the button text from `xidachSettingsCopy`; own rounds in `scene.test.ts`; only `button` and `press` reach the map. The kiosk's lifted Buy button: see Nits.

### Blockers from review agents
None. No review trigger matches the changed paths.

### Checked and found sound
- One host per return: map and welcome returns seen in the browser with one dialog or chip; the request-a-seat return (`CheckinPage.tsx:871`) only read in the code.
- Room switch with the bet sheet open closes it, nothing of R1 shows in R2, and coming back does not announce the old round. Organization switch: nothing carried over (harness keyed like `AuthGate.tsx:677`).
- Game switched off: a running round stays visible, no button; the list goes when the round ends. Table moved: near, button and label follow after the layout is read again.
- Pet battle and xì dách at once: never two dialogs; the second waits behind its chip, and the chips do not overlap each other.
- Kiosk, arena, Tết tree and lantern, jukebox, walkers and pets draw as before; a tall plant in front covers the cards; a walker behind is cut at them.
- Pictures: at 1.5 and 2 ranks, suits and marks read well on phone and desktop; at 1 the ranks read but the seat digits do not; at 0.5 only the label and the list carry the content, as planned.

### Nits (do not block)
- `RoomMap.tsx` `avoid` leaves out the jukebox: with one above the table, the button covers the lower 21 of its 54 px (the rest still works). One more box in the list solves it.
- `avoid` uses `lift: 0` for the kiosk's Buy button, which moves up during a draw.
- At 1280 px the list that opens at the reveal covers a pet arena on the right of the map for up to 10 s. It can be closed; the plan accepts it.
- The `CheckinPage` wiring and the `eraseMask` call in `XidachCards` have no test of their own.

### Follow-ups (out of scope)
- **Before SIM-288**: a second tab or device of a member who is already in a round shows no chip, sheet, announcement or self-opening list. `useXidach` reads `/api/xidach/me` once and then only during an own round, so `xidach.refresh()` on a signal does nothing there, while the map treats the viewer as a player and stays silent. Start the own read when the room read says `you` is not `spectator`.
- The pet battle sheet has the same focus fallback gap (`PetBattleHost.tsx:211`).

### Ming verification after merge (not checked here)
- Card fonts on Windows and Mac at zoom 1, 2 and 4; two real browsers with the SIM-288 release.
