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

## Attempt 2 — 2026-12-29
Verdict: REWORK

The four findings of attempt 1 are fixed. One new 🟡 fault: the change in `layoutTags` moves tags on pet arena maps that have no xì dách round.

### Checks (run by reviewer, on the merged head)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0; 2920 files, no violations.
- `pnpm format:check` — exit 0; 3079 files.
- `pnpm test` — exit 0; 1142 files passed, 1 skipped; 12458 tests passed, 7 skipped (same as impl-log).
- `pnpm build` (after typecheck) — exit 0.
- `pnpm test:db` — not run (no server or schema change in the rework).

### Findings of attempt 1 (real `CheckinPage` in Chromium, fake API)
- [x] Issue 1, focus — after "Round closed" and after the own result the focus is on the map frame, and an arrow key walks (5,5 to 4,5). Open form: the table button. Waiting and play sheets: the chip. The page does not scroll away on a phone. (With React strict mode, so in `pnpm dev` only, a sheet that opened by itself returns to the map frame although the chip is there: the effect runs twice. With strict mode off it goes to the chip.)
- [x] Issue 2, names behind the table — two members on (6,3) and (7,3) keep their tags above the button, free of label and button; pill and bubble follow. Walking along the row the tag changes height once each way, not per step.
- [x] Issue 3, seat tag on the cards — 390 px, zoom 0.6: the tag "Lan" is now under the label (y 189) and off the cards.
- [x] Issue 4, list choice — closed at an empty table, then three reveals: closed, open, open.

### Acceptance criteria
- [x] All five still hold; evidence as in attempt 1. Frame time again, 1x, 8 s: p95 16.8 ms with and without the table.

### Issues
#### Issue 1 — 🟡 should-fix — regression on other maps
- **Where**: `src/lib/sprites/tag-layout.ts`, the new branch in `layoutTags` (`candidates.every((c) => hits(c, obstacles) > 0)`, rows -1 to -3)
- **Expected**: maps without a xì dách round keep their name tags as they were.
- **Actual**: any overlap with an obstacle, even one pixel, counts as "blocked", and pet arena boards and "Move here" buttons are obstacles too. A tag that was readable above its owner is then thrown up to three rows down. `/dev/xidach/map?state=empty&arena=left&people=1&zoom=1` (no round, a pet battle running): "Phúc" was at y 1, fully readable above the board; now it is at y 121, on the arena art, about 120 px from its place, and reads as a label of the arena.
  - Old and new code on 400 random 16 x 14 rooms per case, real `buildDrawList`: rooms with neither are identical. With an arena board, tags change in 128 rooms at zoom 0.6, 48 at 1, 15 at 1.5 and 5 at 2; with "Move here" buttons in 57 at 0.6 and 2 at 1. In most of them the total overlap gets smaller, so the idea is sound; the condition is too wide.
- **Fix instruction**:
  1. Go below only for the table: give `layoutTags` a separate optional list (the table's label, button and art, passed only while a round is on the table) and use the branch only when boxes of that list are what blocks the rows above. Without it the result must equal the old code.
  2. Even then, go below only when it overlaps clearly less than the best place above.
  3. Prefer a place below that is free of `reserved`, then any free one, as the rows above do; now a tag can take the slot of a later seat.
  4. Tests: an arena board that leaves a tag 1 px short keeps the tag above; the same with an open-tag button; the case of attempt 1 still clears the cards.

### Shared files, judged
- `LotteryDialog.tsx`: sound. A string or no `fallbackFocus` behaves as before; the lottery panel returns the focus to the kiosk, the pet battle sheet behaves as in attempt 1.
- `KioskOverlay.tsx`: sound. The lift is the same formula, moved into a function.
- `follow.ts`: sound. Without a table `boxes` is empty and no tag moves; `tagBottom` always ends, as each step goes up.
- Tags compared between old and new code on dev pages with tags: lobby identical; `xidach/map` as in Issue 1. The Tết corner has no obstacle of its own, so its tags follow the plain-room result; its dev pages show no name tags to compare.

### Rules (CLAUDE.md)
No violations found. The three shared files are listed and justified under *Out-of-plan files* (R4).

### Blockers from review agents
None.

### Nits (do not block)
- With a jukebox right above the table, the label and button now stand about 130 px to the left of the table's middle, so it is less clear what "Join" belongs to. Under the table would be closer.
- On the welcome page there is no map frame, so closing the own result there leaves the focus on `<body>`.

### Follow-ups (out of scope)
- As in attempt 1 (second tab or device, before SIM-288; pet battle focus fallback). A tag of someone standing in front still covers part of the bottom cards; the list shows them.

## Attempt 3 — 2026-12-29
Verdict: PASS

The fault of attempt 2 is fixed and no new one was found.

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0; 2920 files, no violations.
- `pnpm format:check` — exit 0; 3079 files.
- `pnpm test` — exit 0; 1142 files passed, 1 skipped; 12460 tests passed, 7 skipped (same as impl-log).
- `pnpm build` (after typecheck) — exit 0.
- `pnpm test:db` — not run (no server or schema change).

### Issue 1 of attempt 2
- [x] **Maps without a round equal `origin/main`** — own comparison: `layoutTags` of `origin/main` against this branch on random 16 x 14 rooms from the real `buildDrawList`, a quarter of the tags with a status pill. Plain, "Move here" buttons, arena board with hearts, and both together; zoom 0.4, 0.6, 1, 1.5 and 2; 400 rooms each: 8000 layouts, about 57,000 tags, 0 differences. `RoomMap.tsx` fills the separate list only while a round is on the table (`cardsBox`).
- [x] **"Phúc"** — `/dev/xidach/map?state=empty&arena=left&people=1&zoom=1` at 1280 and 390 px: back at y 1, readable above the board.
- [x] **Finding 3 of attempt 1** — 390 px, zoom 0.6, table at (6,4), seat at (7,8), label under the table, betting and reveal: the seat tag is off the cards and off the label (y 178). With an arena on the left as well: y 218, clear of both; the `origin/main` placement would put it 19 px over the cards.
- [x] **Arena and round together** — zoom 0.6, 1 and 1.5, arena left and right, browser and pictures: "Phúc" stays above the board, the seat tag goes under the label, both boards stay readable. In 4000 random rooms with an arena and a round (half of them with "Move here" buttons) a tag moved below never touched a board, a button, the label or the cards. Tags more than a tenth over the cards, against the `origin/main` placement: at zoom 1 from 66 to 5, at 0.6 from 139 to 73, at 2 from 60 to 11.
- [x] The four tests asked for are there (`tag-layout.test.ts`): 1 px short under an arena board and under an open-tag button, little covered by the table, a later seat's slot.

### Acceptance criteria
- [x] All five hold; evidence in attempts 1 and 2. Rework 2 changes only where seat tags go during a round; the frame time was not measured again.

### Rules (CLAUDE.md)
No violations found. `SeatOverlay.tsx` is listed under *Out-of-plan files* (R4).

### Blockers from review agents
None.

### Nits (do not block)
- In very full small rooms (zoom 0.4 and 0.6) a few tags still overlap the cards, and in 18 of 6000 random rooms with a round the total overlap is a little larger than before. The list shows every hand.
- From attempt 2, still open: with a jukebox right above the table the label stands far to the left; no focus target on the welcome page.

### Follow-ups (out of scope)
- **Before SIM-288**: a second tab or device of a member in a round shows nothing of it (attempt 1).
- The tag of someone standing in front of or beside the table covers part of the cards, most of a row at zoom 0.6; the list shows the hands.
- The pet battle sheet's focus fallback (`PetBattleHost.tsx:211`).

### Ming verification after merge (not checked here)
- Card fonts on Windows and Mac at zoom 1, 2 and 4; two real browsers with the SIM-288 release.
