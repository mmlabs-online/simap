Verdict: PASS

This is the verdict of attempt 2 (below).

## Attempt 1 — 2026-12-29
Verdict: REWORK

No defect was found in the product code. The rework is tests only: rules the plan promised to test survive being removed.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, all matched files use the correct format
- `pnpm check:layers`: exit 0, 3043 files, no violations
- `pnpm typecheck`: exit 0
- `pnpm test` (in parallel with build): exit 0, 1197 files passed, 1 skipped; 13294 tests passed, 7 skipped. `tug/runner.test.ts` passed, so it was not run alone.
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI-only; no server or SQL change)

### Acceptance criteria
- [x] 1 Walk after an accepted open or bet, none after a refusal: `round-flow.test.ts`, `ownMove.test.ts`; seen in Chromium on the demo (bet only)
- [ ] (met in attempt 2) 2 Only the sending tab, once per round, never on reload: once per round, reload, cancelled and page-left are proved; "another tab" is not, see Issue 1
- [x] 3 Return by click, arrow or button: `ownMove.test.ts`, `chairs.test.ts`; button used in Chromium. The re-send after a lost write lacks tests, see Issue 2
- [x] 4 Another player's chair moves nobody and shows the text: `chairs.test.ts`, `ownMove.test.ts`, `other-chair.png`
- 5 Belongs to SIM-304.1, with the flip of `OFFERED_XIDACH_TABLE`
- [x] 6 Reduced motion and one announcement: `ownMove.test.ts`; in Chromium the open sheet announced once, with and without reduced motion
- [x] 7 390 px: `seated-390.png`, `away-390.png`; both Back buttons fit (they wrap to two rows)

### Rules broken on purpose (scratch worktree, one at a time, matching test files)
Caught (a test fails without the rule):
- fires on refusal; open or bet answer does not fire; recovered answer does not fire; once per round; cancelled; withdrawn open; page left
- wrong room or not checked in here; earlier sitter blocks the own chair; other chairs blocked for click and arrow; re-send from `toChair`; a reload using the blocked list
- `not_your_chair` moves the character off, reaches the map, and is not repeated; displaced only for another member, and said; sheet or map announces, not both; reveal cut-off

Survived (no test fails): see the issues. Three wiring points also survive: the chair branches of the click handler in `RoomMap`,
`onAccepted` in `CheckinPage`, and an extra walk started from followed state in `useXidach`. The node test setup does not run them; they were checked by reading, and the demo
exercises the walk but not `CheckinPage`.

### Issues
#### Issue 1 — 🟡 should-fix (R5, planned test missing) — matching a recovered round — RESOLVED in attempt 2
- **Where**: `src/ui/xidach/round-flow.ts`, `isSought` and its use in `findLost`; `src/ui/xidach/round-flow.test.ts`
- **Expected**: a round found after a lost answer counts only if it is this tab's (plan step 1; "another tab's bet" in *Tests to write*).
- **Actual**: replacing `round && isSought(round)` with `round` passes all 57 tests. So does dropping the round id, `you === "player"`, the room, or the `closeRequested` guard, the `sought = null` in `cancel`, or the `sought = lost` in `sheetClosed`. The test "nothing fires for a read with no request of this tab" never triggers a read: `visible()` returns at once.
- **Fix instruction**: add tests that expect no call for a lost bet when the read returns (a) another round where the viewer is a player, (b) the same round with the viewer not a player; for a lost open when it returns (c) a round of the viewer's in another room; and (d) for a cancel during the read after a lost open. Add one that expects one call when a locked request's sheet is closed and the read then finds the round. Correct or drop the test that triggers no read.

#### Issue 2 — 🟡 should-fix (R5, planned test missing) — lost write — RESOLVED in attempt 2
- **Where**: `src/lib/xidach/chairs.ts` `chairClick`; `src/ui/checkin/useXidachChair.ts` `refused`, `showBack`; `src/ui/checkin/position-answers.ts`
- **Expected**: after a lost write, a click on the own chair re-sends and **Back to my chair** is offered.
- **Actual**: checking `on` before `ownChair` (so the click no longer re-sends) passes; so does removing `setUnsent(true)`, `unsent` from `showBack`, or the `o.chair?.()?.refused` call.
- **Fix instruction**: assert `click(own, own, own) === "own"`. Assert that `positionAnswers` passes a non-superseded refusal, and not a superseded one, to `chair().refused`. Move the "unsent" decision into a small pure function if the hook cannot be tested with state, and test it.

#### Issue 3 — 🟡 should-fix (R5) — refused chair, displaced, arrival line — RESOLVED in attempt 2
- **Where**: `src/ui/roomlayout/sceneMove.ts` `chairRefused`; `src/lib/xidach/chairs.ts` `lostChair`; `src/ui/xidach/XidachHost.tsx`
- **Actual**: these removals pass: going home when no tile is free; the tile check for a member who has moved on (the test stands, so only `kind` is checked); `entry` still on the chair in `lostChair`; `{arrival}` in the dialog.
- **Fix instruction**: test a refusal with no free tile beside the chair (ends at home), a refusal while the character sits on another spot (stays), `lostChair` with `entry` on the same chair (false), and that `XidachHost` renders `arrival` in its live region.

### Points asked for
- **Hooks**: no stale closure found. Callbacks go through refs written on each render, `toChair` gets the new chair explicitly, and the own chair is a string key in the sync dependencies.
- **Old table, no table, sofas, Tết scene**: unchanged by reading. Without chairs `blockedSpots` returns the held spots as before, and `chairClick` returns null.
- **Reveal cut-off**: both sides use `endedAt + REVEAL_MS`, the server by database time, the client by its estimate of server time. A small clock error can only cause a 409, which is handled.
- **Focus**: after **Back to my chair** disappears, focus is on the map frame (checked in Chromium, also with reduced motion).
- **Refused own chair**: "Chairs are for players…" is right for the realistic case, a round that has just ended. It would mislead someone still in the round; the button stays available. Accepted.
- **Screenshots**: six of the eleven files were opened (not the GIF); they show what the log says. The doubled names and covered bodies belong to SIM-304.1.

### Rules (CLAUDE.md)
- R5: Issues 1 to 3. No other violation found.

### Scope
- Out-of-plan files (`useXidachChair.ts`, `BackToChairButton.tsx`, `XidachWalkDemo.tsx` and three test files) are justified in impl-log. No High path changed.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `round-flow.ts` `bet`: the branch `round?.id === roundId` relies on `findLost` having called `accept`. If a repeated read clears `sought` while a second try is in flight, that walk is skipped (from reading, not reproduced). The button remains.
- 💭 With the sheet open, the "can't reach" cue and a refusal text appear only behind the dialog, where a screen reader does not hear them.
- 💭 The own name pill no longer shows the full name on hover, only on focus.

### Follow-ups (out of scope)
- (Resolved in attempt 2) Spec GAM-16 says that when the position write is "refused or lost … the character stays"; plan step 6, approved by Ming, moves it off the chair on `not_your_chair`. The code follows the plan. Clarify the spec sentence.
- Not verified: a real phone, a screen reader, two browsers in one round, and the server's refusal or displacement end to end (after SIM-304.1).

## Attempt 2 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer on 800750bd)
- `pnpm format:check`: exit 0
- `pnpm check:layers`: exit 0, 3044 files, no violations
- `pnpm typecheck`: exit 0
- `pnpm test` (in parallel with build): exit 0, 1198 files passed, 1 skipped; 13308 tests passed, 7 skipped, `tug/runner.test.ts` included
- `pnpm build`: exit 0
- `pnpm test:db`: not run (CI-only; no server or SQL change)

### Acceptance criteria
- [x] 1, 3, 4, 6, 7: as in attempt 1
- [x] 2 Only the sending tab, once per round: `round-flow.test.ts` now covers another tab's bet, another round, another room and a cancel during the read
- 5 belongs to SIM-304.1

### Earlier findings
Every rule of Issues 1 to 3 was broken again in a scratch worktree with the reviewer's own changes; each now fails a test.
- [x] Issue 1: resolved. The test that triggered no read is replaced by one that checks the read happened.
- [x] Issue 2: resolved.
- [x] Issue 3: resolved.
- [x] Spec sentence: GAM-16 now separates a lost write (stays, can send again) from `not_your_chair` (beside the chair, or home). It matches plan step 6 and the code.

### Product change
`round-flow.ts`: a live banker round of another room, found after a lost open, is still shown but starts no walk. This matches
plan step 1. Undoing or inverting it fails a test. Attempt 1 missed this defect: it reported none in the product code.

### Tests
They assert outcomes: calls made, where the character ends, what is written, what is rendered. One helper in
`useXidachChair.test.tsx` relies on the server renderer repeating a render after a state change; acceptable without a DOM.

### Issues
None that block.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
Three further breaks, not asked for in attempt 1, fail no test. The code is right in each case by reading.
- 💭 `opened(round, walks)` ignoring `walks`: a lost open closed during the read, with a round of another room that has bets.
- 💭 `isSought` refusing every open whose sheet was closed: a locked open, closed, then found with a bet.
- 💭 `positionAnswers` not calling `chair().written`: **Back to my chair** would stay after a successful re-send.
- 💭 The nits of attempt 1 still stand. The wiring in `RoomMap`, `CheckinPage` and `useXidach` is still checked by reading only.

### Follow-ups (out of scope)
- Not verified: a real phone, a screen reader, two browsers in one round, the server's refusal or displacement end to end (after SIM-304.1).
