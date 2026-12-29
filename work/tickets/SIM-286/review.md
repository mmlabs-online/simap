# Review — SIM-286

## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2875 files, no violations
- `pnpm format:check` — exit 0
- `pnpm test` — exit 0 (counts below)
- `pnpm build` (after typecheck) — exit 0
- `pnpm test:db` — not run: no server or schema change
- Throwaway tests, removed afterwards:
  - 3000 random rounds over the real `phases.ts` and `view.ts` (10,463 finished player hands): title, net and returned amount always equal the server's; the play sheet of the banker and of player 1 only ever draws the own cards; the banker's sheet body is identical before and after a player stands; the buttons always equal `allowedActions`. (All assertions held; the run took 21 s, so Vitest reported its 5 s time limit.)
  - Browser harness: real `createXidachApi`, `useXidach`, `useRoomXidach` and `XidachHost` over a scripted server built on the real phase rules, about 30 cases in `next dev`; focus and double presses repeated on a production build.
  - Demo states measured at 390x844, 320x568, 667x375 and 844x390: no sideways page scrolling, all buttons at least 44 px high.

- Test run: Test Files  1123 passed | 1 skipped (1124)
- Test run: Tests  12320 passed | 7 skipped (12327)

### Acceptance criteria
- [x] Own cards and total, only counts for others, bets for the banker — `PlayView.tsx:65-117`, `PlayView.test.tsx`, random rounds
- [x] Stand and Draw disabled with the reason — `sheet.ts` `actionsFor`, `PlayView.tsx:14-40,78-103`
- [ ] Phase and countdown clear, a member who returns plays on — works after unmount, reload, room switch and closing; FAILED on a false statement, Issue 2
- [ ] Reveal — hands, names, results and amounts are right; Issue 5 on its footer
- [x] Reduced motion; each new card and the result said once — no animation runs with reduced motion; reopening repeats nothing. Wording: Issue 6
- [ ] Keyboard, 390 px with seven people — layout fine; FAILED on the keyboard, Issue 1
- [x] (SIM-285) Reopened while unanswered: bank 200 is shown again with "You can lose up to 120", the true most for bets up to 10 — `round-flow.ts` `flowFor`, `XidachHost.tsx` `sent`. What follows a refusal is Issue 3.
- [x] (SIM-285) A locked bet of 20 does not appear in another room's sheet; a fresh bet is sent there

### Issues
#### Issue 1 — 🔴 blocker — one double press, held key or late Enter draws an unwanted card
- **Where**: `src/ui/xidach/PlayView.tsx:159` (Draw), `src/ui/xidach/XidachHost.tsx:69` (focus effect on `viewKey`), `src/ui/xidach/round-play.ts` `run()`
- **Expected**: a draw only for a card the member asked for. The lock covers only the time of the request.
- **Actual**, also on the production build where marked:
  - Double click on Draw, answer in 5 or 60 ms (production too): `draw 2 | draw 3`. Two clicks 150 ms apart at 60 ms: the same. At 120 ms and more the lock holds.
  - Enter held for about 0.8 s: `draw 2 | draw 3 | draw 4`, up to five cards.
  - The sixth bettor presses Enter to bet and once more (production too): the cards are dealt at once, the focus lands on Draw, and the second Enter draws. The same can happen to anyone pressing Enter or Space when the sheet opens by itself.
  - On 16 or more this can lose the round, and a draw cannot be undone.
- **Fix instruction**: (a) ignore a Draw or Stand press for a short time (about 500 ms) after the buttons first appear for this turn and after the own card count changes; (b) ignore repeated key events (`event.repeat`) for Enter and Space on both buttons. Keep the buttons looking and reading as they do now. Keep the rule outside the view (for example in `round-play.ts` with an injected clock) and test: second press right after the answer, press right after the deal, press after the pause. Repeat the double click, held Enter and sixth-bet cases in the browser.

#### Issue 2 — 🟡 should-fix (in this rework) — "Time was up for this hand." after the member's own stand
- **Where**: `src/ui/xidach/round-play.ts:100`, `if (kind === "draw" && (r.ok || late) && found && handOver(found)) set({ timedOut: roundId })`
- **Actual**: Stand lands but its answer and the read are lost ("We could not confirm this"); the member then presses Draw. With 39 s left the sheet says "Time was up for this hand." and "You stood. Waiting for the others." The line stays in the result. A stand on another device does the same.
- **Fix instruction**: set it only when the answer or read that shows the ended hand has `serverNow` at or after the `deadlineAt` of the round as pressed. Apply the same condition to a lost draw whose read shows the hand ended (says nothing today). Test both directions.

#### Issue 3 — 🟡 should-fix — a refusal after reopening names other numbers than those sent
- **Where**: `src/ui/xidach/XidachHost.tsx:115`, `:140` (`typed`, `bet`, `sent`); `OpenView.tsx` and `BetView.tsx` compute `need` from the field
- **Actual**: open with bank 200, close, reopen (200 shown), then `not_enough_points`: the field jumps to 60 and the text says "You do not have enough cookies. You need 60." beside a balance of 300. A 503 also puts the fields back to the defaults, by the same code. The bet sheet has the same code.
- **Fix instruction**: when a pending request of this sheet ends without success, keep its numbers in the fields (copy the sent body into `typed` / `bet` while it is pending). Test a refusal and a 503 after reopening, for open and bet.

#### Issue 4 — 🟡 should-fix — an old bet is filled in for the next round
- **Where**: `src/ui/xidach/XidachHost.tsx:34`, the effect that clears `typed` and `bet` only when the sheet closes
- **Actual**: new with this ticket, because one open sheet now goes from bet to result to **Join**. Bet 20, play, Join the next round (1 to 50): the field holds 20, not the lowest bet, and Enter sends it. The open form has the same code.
- **Fix instruction**: clear both when the sheet leaves the open or bet form for the member's round (or key them by room and round). Test or record a browser check.

#### Issue 5 — 🟡 should-fix — "Open a new round" appears under the pointer on its way to Close
- **Where**: `src/ui/xidach/RevealView.tsx:122` footer (`justify-end`, the new button last)
- **Actual** at 390 px: Close is at x 265 to 346; about a second after the 10 s, Close moves to x 91 to 172 and **Open a new round** takes x 180 to 346. A press where Close was opens the open form. No cookies move by that press alone.
- **Fix instruction**: keep Close where it is, for example the new button first in the row, or a fixed two-column grid with Close always in the same column.

#### Issue 6 — 🟡 should-fix — "You drew …" for cards simap drew
- **Where**: `src/lib/xidach/announce.ts:44` (`drew`), `src/ui/copy/xidach.ts` `xidachSaidText`
- **Actual**: time ends at 5 points; the screen reader hears "You drew four of diamonds, two of clubs, three of clubs. Ngũ linh." The member pressed nothing, and nothing on screen explains the three new cards either.
- **Fix instruction**: when new own cards arrive with the hand no longer the member's to play (`turnOf` is not `act`), say "Time was up. simap drew …" and show "Time was up for this hand." for it as well. Test in `announce.test.ts`.

#### Issue 7 — 🟡 should-fix — **See your last round** drops an unconfirmed open without looking for it
- **Where**: `src/ui/xidach/OpenView.tsx:76` (`onLast`), `src/ui/xidach/useXidach.ts:326` `showLast` → `show` → `flow.reset()`
- **Actual**: closing a sheet with a locked request reads `/me` again (`sheetClosed`); leaving it by this button only clears the lock. When the open then landed late, the harness showed the round `betting` with the bank held, no chip and no table button.
- **Fix instruction**: do not offer the button while an open is in flight or locked (`busy`, `locked` or `blocked`). Add a view test.

### Deviations judged
- Accepted: tests in `src/ui/xidach/` (layer rule); "could not confirm" for a lost draw; no last round for a cancelled one; footer in view and own cards first on short screens; two-line cells; closing the sheet of a dropped round; a newer live round taking the sheet; demo countdowns; `copy.test.ts` exemption (card points, exact strings).
- Out-of-plan files (`round-flow.ts`, `BetView.tsx`, `copy.test.ts`) are justified by the two added criteria and the spec's wording.

### Cases that held up
Draw lost, landed but lost, 503, 429, no answer for 4 s, each pressed again: never a second card for one shown count. Late answer after the timeout. Deadline during a draw. Countdown at 0 with reads failing: presses send nothing. Room switch and unmount in flight; organization switch after it: no request afterwards. Reveal under another dialog and typing at the deal: chip and region text, also after the 10 s. Last round after an absence. Reopening says nothing twice. Double press on Stand. Polls every 2 s with the stream down. Repeated Enter on the result does nothing.

### Rules (CLAUDE.md)
No violations found. R1: layers check green. R4: see above. R5: new logic has tests; the gaps are named in the issues.

### Blockers from review agents
None.

### Nits (do not block)
- "Tie. Nothing moves." directly above "20 returned to your balance" reads as a contradiction; "Tie. You keep your cookies." would not.
- "If time runs out, simap draws to 16 and stands for you." also shows to a member who has stood.
- At 667x375 the reveal shows only the title and the own cards; its name and all other hands need scrolling, because the footer takes two rows. Timer and buttons in one row under `tight:` would help.
- A round dealt while a form for another room is open shows only the chip afterwards; the "Your cards are dealt" text is never said.

### Follow-ups (out of scope)
- As listed in impl-log.md.
