## Attempt 1 — 2026-12-23
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — all matched files use the correct format (2893 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; 2747 files, no violations
- `pnpm test` — exit 0; 11751 passed, 7 skipped (more than the impl-log's 11720: SIM-273 is merged in)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no server or DB change)

### Acceptance criteria
- [ ] Button from anywhere in the room; near it is **Accept** as today — button rules met (`sheet.test.ts`, browser B1).
      **At 390 px it is not visible or cannot be tapped unless the arena is low in the map**: FAILED, see Issue 1
- [x] Far press walks, the sheet opens on arrival, nothing staked before confirm — browser: one POST, one room read, one
      sheet, 0 accept requests until **Stake and battle** is pressed (then 1); with a slow (6 s), lost, refused and 429
      write; stream up and down. Test gap: Issue 2
- [x] Challenge ends on the way: no sheet, message — cancelled, expired, taken, replaced x walking, write held, just
      before the fresh read, stream up and down (24 runs): message, no sheet
- [x] Walks elsewhere: no sheet; no free tile: message — click, arrow, Back to my seat, check-out, seat move, room switch,
      hidden, reload, during the walk, the held write and (stream up) the fresh read; walled arena: message, no POST.
      Exceptions with the stream down: see Known points
- [x] Challenger, fighter, not checked in here: no button — `sheet.test.ts`; browser B1 (D86 account: unit test only)
- [ ] Keyboard, 390 px, reduced motion — keyboard and reduced motion met (held Enter: one POST, one sheet, no accept;
      typing in the real chat composer on arrival: Enter neither stakes nor posts, focus and draft return).
      **390 px: FAILED, see Issue 1**

### Issues
#### Issue 1 — 🔴 blocker — acceptance criteria 1 and 6 (390 px)
- **Where**: `src/ui/roomlayout/RoomMap.tsx:1110-1117` (`data-map-top-right`, filled at `CheckinPage.tsx:920`)
- **Expected**: at 390 px a checked-in member sees **Accept** and can tap it, wherever the arena stands.
- **Actual**: the music volume card (214 x 46 px) lies over the button. 14 x 11 and 22 x 15 rooms, share of the button that
  takes a tap: arena in row 0 or 1: 20 % at zoom 0.4/0.7, 1 and 3 (in row 0 the word **Accept** is completely hidden, and
  no zoom or pan uncovers it); arena in the middle: 20 to 40 % at fit zoom and, in the small room, at zoom 1; arena at the
  bottom: 100 %. A tap in the middle of the button lands on the volume slider or **Unmute music**. The committed 390 px
  screenshots show only the bottom arena.
  The cover is older than this ticket (confirmed on origin/main for a near member). It still has to be fixed here: this
  ticket promises the button to every member of the room at 390 px, and the far button is the only way in.
- **Fix instruction**: below `lg`, take the block out of the map's overlay and put it in the flow above the map; keep it as
  it is from `lg` up and under a `cover`. On the wrapper at line 1113:
  `cover ? "absolute top-3 right-5 z-30 flex flex-col items-end gap-1" : "order-first mb-2 flex flex-col items-end gap-1 lg:absolute lg:top-3 lg:right-5 lg:z-10 lg:mb-0"`.
  Tried in a scratch copy: the button's centre takes the tap in all 8 cases (two rooms, arena rows 0, 1, 4, 8), the walk
  message stays on screen at fit zoom, no horizontal scroll. If the parent is not a flex column (`fill` off), check the
  order there. Record the file as out of plan for this reason, and add a 390 px screenshot with the arena at the top.

#### Issue 2 — 🟡 should-fix — tests (R5)
- **Where**: `src/ui/pet-battle/arena-approach.test.ts:58-75`, rule in `arena-approach.ts` `check()` (the `tile` condition)
- **Expected**: a test fails when the sheet may open before the character has arrived.
- **Actual**: removing the whole `tile` condition leaves all tests green. The assertion for "written first" passes only
  because the fixture's read is still number 1. The other 18 mutations tried were caught.
- **Fix instruction**: in `writtenFirst`, after `written` and before arrival, call `update({ readNo: 2 })` and assert that
  `refresh` and `onOpen` were not called; also assert it for the right tile in another room.

### Rules (CLAUDE.md)
No violations found (R1 checked by `check:layers`; R3, R6, R7 untouched). R5: see Issue 2. The out-of-plan files
(`battle-sync.ts`, `useRoomBattle.ts`, `PetBattleDemo.tsx`) are justified in impl-log.

### Blockers from review agents
None.

### Known points, judged
- Stream down, seat move or move elsewhere not heard of: confirmed; not a blocker. Nothing is staked and the server
  answers `too_far`. The spec says such a move drops the walk, without this limit. With the stream up, another tab's move while the own write is held also
  leaves the walk on: the own write lands later and wins, so the sheet is right.
- Button over the open board: 8 px (row 0) and 2 px (row 1) at zoom 0.4 with the SIM-273 board; none at 0.7 and above. Not
  a blocker.
- Message below the fold at zoom 3: not a blocker (it is announced, and the map shows the walk). Issue 1's fix moves it
  about 50 px further down.
- Layout with SIM-273 at 390 px and 1100 px (arena top, row 1, middle, bottom; zoom 0.4 or fit, 1, 3): board and hearts
  inside the map, no overlap of board and hearts, no horizontal scroll; a far viewer gets the same places as a near one.
- Ordinary walks (click, quick clicks, arrow, sofa, refused, 429, other tab, Back to my seat): the same position requests in
  the same order as origin/main. SiLoteri: its code and inputs are unchanged by the diff; not run in the browser.
- Lobby member without a seat and a member on a sofa: both walk and get one sheet.

### Nits (do not block)
- 💭 A challenge that ends during the fresh read itself: the accept sheet opens and turns into "Challenge closed" (stream up),
  or stays until the confirm or the next read (stream down). The same as an end just after opening.
- 💭 `far-button.png`, `walking.png` and the others were taken before SIM-273 was merged in; retake them with Issue 1.

### Follow-ups (out of scope)
- At 1100 x 800 the volume card can also cover the button when the arena stands in the upper right (seen with a 14 x 11
  room); whether zooming out clears it was not checked.
- With the stream down, read presence and positions again on arrival.
