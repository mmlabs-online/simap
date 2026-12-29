# Review — SIM-285

## Attempt 1 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2865 files, no violations
- `pnpm format:check` — exit 0
- `pnpm test` — exit 0; 1118 files passed, 1 skipped; 12226 tests passed, 7 skipped (matches impl-log)
- `pnpm build` (after typecheck) — exit 0
- `pnpm test:db` — not run: no server or schema change
- Throwaway harness (real `useXidach`, `useRoomXidach`, `XidachHost` over a scripted server, Playwright Chromium; removed afterwards): 21 flow cases. All 12 demo states measured at 390x844, 667x375 and 320x568: no sideways page scrolling.

### Acceptance criteria
- [x] Open sheet asks for range and bank, shows the balance and the possible loss — `src/ui/xidach/OpenView.tsx:73-100`, `OpenView.test.tsx`, harness. The figure is too high for a large bank, see Issue 5.
- [x] Bet sheet shows banker, range, covered bet, balance, most to lose — `src/ui/xidach/BetView.tsx`, `BetView.test.tsx`, `screenshots/phone-bet.png`
- [x] Both say it is just for fun — `src/ui/copy/xidach.ts` (`fun`), both view tests
- [ ] Every refusal clear; a lost answer never leads to a second hold — no second hold in any case tried, but FAILED on what the member sees after a lost answer: Issues 2 and 4
- [ ] Deal with a bet, cancel before the first, closing cancels — normal paths and the race with the first bet work; FAILED on Issues 1 and 3
- [x] Keyboard, screen reader, 390 px — Enter, Escape, focus on the first field, names, linked errors, alert and polite join message checked in the accessibility tree. No real screen reader was used.

### Issues
#### Issue 1 — 🔴 blocker — cancel sent with another organization's token
- **Where**: `src/ui/xidach/round-flow.ts`, `opened()` called from the success branch of `open()`; `withdraw()` has no `disposed` check before its first cancel
- **Expected**: plan *Requests*: after dispose no new follow-up cancel starts, because it could run with another organization's token
- **Actual**: `apiFetch` reads the token at call time (`src/lib/api/fetch.ts`). Press Open round, switch organization while the request is in flight, then the answer arrives: the harness logged `open[A] ... cancel[B]`. The server would answer 404 (R6), so the old bank also stays held until the 60 s end.
- **Fix instruction**: when `disposed`, do not start a cancel from a late open answer (check in `withdraw()` before the first `api.cancel`, which covers every caller). The bank then returns at the 60 s end, as for a closed tab. The synchronous cancel in `dispose()` is right and stays. Add a test: open in flight, dispose, release a successful answer, expect only `open` in the log.

#### Issue 2 — 🟡 should-fix (must be in this rework) — a held round can become invisible until the page is reloaded
- **Where**: `src/ui/xidach/round-flow.ts` `recover()` and `sheetClosed()` (one read, result ignored); `src/ui/xidach/useXidach.ts` `active` and `pollMs`
- **Expected**: the chip shows while an own round is live
- **Actual**: the answer is lost and `/me` fails too (the usual case when the network drops); the member closes the sheet; the network returns. `active` is false, so `own.refresh()` does nothing, also on an `xidach` signal. Harness, 12 s after recovery: bank 60 held, another member's bet accepted, no chip, no table button, no read. The same for a lost bet (10 held). The banker can neither deal nor cancel. Related: if the room read shows the own bet while `/me` fails through its retries, the sheet stays on "Loading your round…" without a retry button (still so 18 s later, server healthy).
- **Fix instruction**: keep an "unresolved" flag in the flow from a lost open or bet until a `/me` read succeeds; while it is set (or the bet sheet is loading because the room read shows the member in the round) keep the own read active with the 10 s safety poll. On the first success after a closed lost open, cancel the round if it is empty, else show the chip. Test the flag in `round-flow.test.ts` and record a browser check in impl-log.

#### Issue 3 — 🟡 should-fix — "Closing this cancels the round." is false after a refused cancel
- **Where**: `src/ui/xidach/WaitingView.tsx` footer (`closingCancels`) against `src/ui/xidach/useXidach.ts` `close()` (`!flowState.failure`)
- **Actual**: cancel refused with 429 `too_many_xidach_requests`: the footer still promises a cancel, but the next Close only hides the sheet; the bank stays held and the chip appears.
- **Fix instruction**: the deviation itself (never trap the member) is fine. Show `copy.goesOn` whenever Close will not cancel, so the text and `close()` use the same condition. Add a view test.

#### Issue 4 — 🟡 should-fix — "nothing changed" is not known while an earlier try is unconfirmed
- **Where**: `src/ui/copy/xidach.ts` `xidachRefusalText`, where the busy case comes before `held`
- **Actual**: lost bet, Try again, 503 with Retry-After: the locked sheet says "The table was busy, so nothing changed. Try again." The first try may have held the cookies.
- **Fix instruction**: when `o.held`, return the "We could not confirm this…" text for the busy answer too. Test both orders.

#### Issue 5 — 🟡 should-fix — the banker's "You can lose up to" is too high for a large bank
- **Where**: `src/ui/xidach/OpenView.tsx` footer, `copy.canLose(bank)`
- **Expected**: the most they can lose (ticket Goal). At most 6 players x 2 x the highest bet can be paid (GAM-14 *Payout*, GAM-15 *Bet*).
- **Actual**: bank 300, highest bet 10: "You can lose up to 300 cookies", beside "Covers 6 bets of 10". The most is 120.
- **Fix instruction**: show `min(bank, MAX_PLAYERS * HOLD_MULTIPLIER * maxBet)` when both parse; the held note already says the whole bank is held. Test below, at and above the limit.

#### Issue 6 — 🟡 should-fix — a cancelled open leaves its request id in use
- **Where**: `src/ui/xidach/round-flow.ts` `cancel()` while `open` is in flight
- **Actual**: a read shows the round before the open answer; Cancel; open again with bank 100: the same id is sent with the new body, the server replays the cancelled round and the sheet says "Round closed". No second hold, but the new round is not opened.
- **Fix instruction**: take a new `openId` when `cancel()` runs with an open in flight, and let a late answer of the older open change neither the newer request's id nor its busy state. Add a test.

### Deviations judged
- Accepted: 503 keeps the id and stays editable; no-bet countdown text; `followMine` drop after the deadline; ignoring the just-cancelled round; empty-balance message; short-screen handling; `autofocus`; size.
- Accepted with a wording fix: Close after a refused cancel (Issue 3).

### Cases that held up
Open closed in flight (one cancel); lost open or bet retried with the same id and body; retry of an open that was really held; cancel losing to the first bet; lost cancel with an unmount (no second cancel); unmount while waiting (one cancel, old token); three Escapes during a cancel; room switch in flight; round started or replaced, or cap lowered, under the bet sheet; round ended by the server; hidden tab.

### Rules (CLAUDE.md)
No violations found. R1: layers check green. R4: every changed file is in the plan. R5: the gaps are named in the issues.

### Blockers from review agents
None.

### Nits (do not block)
- `OpenView.tsx`: with bank 301 and balance 300 the footer still says "You can lose up to 301 cookies" although the form cannot be sent.
- After three Escapes during a cancel, the focused chip disappears and focus falls to the page body; the table button is available.
- The chip's "xì dách" has no `lang="vi"`.

### Follow-ups (out of scope)
- SIM-287: check in the real page where focus goes when an ended sheet closes and no table button is shown.

## Attempt 2 — 2026-12-29
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2865 files, no violations
- `pnpm format:check` — exit 0
- `pnpm test` — exit 0; 1118 files passed, 1 skipped; 12240 tests passed, 7 skipped (matches impl-log)
- `pnpm build` (after typecheck) — exit 0
- Throwaway harness (real hooks and host, scripted server, Chromium; removed afterwards): 17 flow cases, one fails (Issue 1).

### Attempt 1 issues
- [x] 1 other organization's token — late open answer after unmount and switch: no request at all. Also with the repeat timer waiting, and with a read in flight, at the switch: nothing sent as org B. `round-flow.ts` `withdraw()`; test "starts no cancel for a late successful open".
- [x] 2 invisible round — sheet closed, reads failing, network back: an empty round is cancelled once and the reads stop (none in the next 12 s); a round with a bet, and a lost bet, show the chip. The loading sheet offers "Try again" and recovers by itself through the 10 s poll (this also covers the gap named in impl-log).
- [x] 3 footer after a refused cancel — says the round goes on; reopened from the chip, Close cancels again.
- [x] 4 lost, then busy — "We could not confirm this…"
- [x] 5 most to lose — bounded by 12 x the highest bet; `OpenView.test.tsx`
- [x] 6 cancel during an open — the next open has a new id and its round survives the late first answer.

### Acceptance criteria
- [x] Open sheet, bet sheet, just-for-fun line, refusals and lost answers, keyboard and 390 px — as attempt 1, with the fixes above
- [ ] Cancel only when the banker asks or closes — FAILED in one case, see Issue 1

### Issues
#### Issue 1 — 🔴 blocker — the recovery can cancel a new round the member has just opened
- **Where**: `src/ui/xidach/round-flow.ts:197` (`if (round === undefined) abandoned = true`), with `reset()` (line 310 on), which clears `abandoned` but not `closeRequested`
- **Expected**: a sheet opened again is never cancelled under the member (the rule the rework itself states in `reset()`)
- **Actual**: new in this rework. Press Open round, the request fails and the read after it hangs (up to 4 s); close the sheet; press the table button again; the read then fails. The old `closeRequested` sets `abandoned` after `reset()` cleared it. The member opens a second round with bank 100; the repeated read finds it before its answer arrives and cancels it. Harness log: `open 60 | mine | mine | open 100 | mine | cancel bank100`, then "Round closed". No cookies are lost, but a wanted round is cancelled, on exactly the slow connection this code is for.
- **Fix instruction**: in `reset()` also set `closeRequested = false`. The reopened sheet then shows the locked first request with "Try again", or its round when it is found. Tried on a throwaway copy: the new case passes and all existing `round-flow` tests stay green; on the committed code the new case fails. Add the test: open lost with the read held, `sheetClosed()`, `reset()`, release the read as lost, second open held, advance 1.5 s, expect no `cancel`.

### Implementer's choice judged
Accepted: a sheet opened again while reads still fail shows the round instead of cancelling it. The sheet changes to the waiting view with the server's numbers, "Cancel round" and a true footer, and the plan already says that a form whose member is in a round follows that round. Issue 1 is the one path that breaks this choice.

### New faults looked for
- Endless loop: stops at the first successful read and on unmount; otherwise one repeat timer, at most every 10 s after the first retries.
- Reads or writes after unmount or an organization switch: none.
- First bet against cancel, two lost cancels, leaving the page, room switch in flight: unchanged and correct.

### Rules (CLAUDE.md)
No violations found. The longer recovery read goes beyond the plan's "read once"; it answers attempt 1, Issue 2, and is logged.

### Blockers from review agents
None.

### Nits (do not block)
- `findLost()` also repeats while the tab is hidden and for a permanent access refusal, every 10 s until the page is left.

### Follow-ups (out of scope)
- As attempt 1.

## Attempt 3 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2865 files, no violations
- `pnpm format:check` — exit 0
- `pnpm test` — exit 0; 1118 files passed, 1 skipped; 12241 tests passed, 7 skipped (matches impl-log)
- `pnpm build` (after typecheck) — exit 0
- Throwaway harness (real hooks and host, scripted server with a round per room, Chromium; removed afterwards): 30 cases. In none was there a second hold, a cancel of a round the member had come back to, or a request as another organization.

### Attempt 2 blocker
- [x] Fixed — `src/ui/xidach/round-flow.ts` `reset()` clears `closeRequested`; test "does not cancel a round opened after the sheet was closed during the read". In the browser the reopened sheet shows the locked first request (bank 100), and a second round (bank 150) opened over the repeated reads stays.

### Neighbours tried, each for an open and for a bet
- Close and reopen with the request in flight, answer ok / lost but held / never arrived; with the read in flight; after the lock, with a second request over the repeats: the held round or the locked request is shown, with the server's numbers.
- Reopen, then close again: an empty round is cancelled once; a bet stays and shows the chip.
- Room switch in flight, reopened in the other room: the found round is shown. Not reopened: the empty round is cancelled, the bet shows the chip. Switched back while the round is held: no table button, as intended (the harness case ended there).
- Organization switch, also after reopening: nothing sent afterwards; the one cancel at unmount uses the old token.
- Lost answer with the sheet closed, back online: cancelled once, or the chip.

### Acceptance criteria
- [x] All six met. Evidence as in attempts 1 and 2; the open case of attempt 2 is closed above.

### Issues (should-fix, not blocking: brief, no wrong hold, and nothing is mounted for users before SIM-287)
#### Issue 1 — 🟡 should-fix before SIM-287 — a sheet reopened during a request shows other numbers than those sent
- **Where**: `src/ui/xidach/XidachHost.tsx:81` and `:104` (only `locked` carries the sent body)
- **Actual**: bet 20, close, reopen before the answer: field 5, "You can lose up to 10 cookies", "Betting…", while the bet in flight can lose 40. An open of 100 shows 60 the same way. The answer or the next read corrects it. Present since attempt 1; not found then.
- **Fix instruction**: keep the body of the request in flight in `FlowState` and show it while busy, as for a locked request.

#### Issue 2 — 🟡 should-fix before SIM-287 — a locked request shows in another room's sheet
- **Where**: `XidachHost.tsx:81`, `:104`; the lock is not compared with the sheet's room or round. Reachable since rework 2.
- **Actual**: a bet of 20 is lost, its reads fail too, and the member reopens in another room (bets 1 to 8): the sheet shows 20, "Try again", but sends a new bet to that room's round. The server allows one round per member, so nothing is held twice; an out-of-range bet is refused, one in range is placed.
- **Fix instruction**: treat a locked or in-flight request as this sheet's only when its `roomId` or `roundId` matches; otherwise show a fresh form.

### Flag list in impl-log judged
Correct for `abandoned`, `findTimer`, `findTries`, `disposed`, `withdrawn`, `attempt` and the `dispose()` / `attach()` pair. Incomplete for `locked`: "only when nothing is in flight, as intended" misses that a request in flight at `reset()` can lock a sheet for another room afterwards (Issue 2).

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- None new.

### Follow-ups (out of scope)
- Issues 1 and 2 belong in SIM-286, which edits the same files, and at the latest before SIM-287 mounts the sheet.
- The hidden-tab repeat of the read is already noted in the SIM-286 ticket.
