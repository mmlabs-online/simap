# Implementation log — SIM-285

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/sheet.ts`, `.test.ts` | Which sheet, table button, form checks, merge, wake time (AC 1, 2, 5) |
| `src/ui/xidach/table-api.ts`, `.test.ts` | All calls |
| `src/ui/xidach/round-flow.ts`, `.test.ts` | Open, bet, deal, cancel, lost and busy answers (AC 4, 5) |
| `src/ui/xidach/useRoomXidach.ts`, `useXidach.ts` | Room read and own read, sheet, button, chip |
| `src/ui/xidach/XidachHost.tsx` | The one dialog and the chip (AC 6) |
| `src/ui/xidach/OpenView.tsx`, `BetView.tsx`, `WaitingView.tsx`, each `.test.tsx` | Sheet content (AC 1, 2, 3, 5) |
| `src/ui/xidach/sheet-parts.tsx`, `xidach-fixtures.ts` | Shared pieces, fixtures through `roundViewFor` |
| `src/ui/copy/xidach.ts`, `xidach.test.ts`, `no-literals.test.ts` | Copy and the four new Vietnamese literals |
| `src/app/dev/xidach/sheets/{page,SheetsDemo}.tsx`, `page.test.tsx` | Demo page |
| `work/tickets/SIM-285/screenshots/*.png` | PR body |

### Deviations from the plan
- **503 busy (new in SIM-284).** A 503 `unavailable` with `Retry-After` on bet or deal is a refusal: the request id is
  kept, nothing is read, the fields stay editable and the sheet says "The table was busy, so nothing changed. Try
  again." A locked request (earlier answer lost) stays locked after it, and after a 429
  `too_many_xidach_requests`, because neither says anything about the first try. `isBusyAnswer` is exported from
  `sheet.ts` for draw and stand.
- **No-bet countdown** reads "Closes in N s if nobody bets": with no bet nothing is dealt. With a bet it is the plan's
  "Dealing in N s at the latest".
- **After a refused cancel** (not `round_has_bets`), the next Close hides the sheet instead of cancelling again, so it
  cannot be trapped by a repeating refusal.
- **`followMine`** also drops a followed live round when a read newer than its deadline mentions it neither as `round`
  nor as `last`; it would otherwise stay live for ever.
- **Just-cancelled round:** `useXidach` ignores it in the older room read, so the table button is back, and takes the
  focus, as the sheet closes.
- **Empty balance:** the prefilled bank "0" says "You only have 0 cookies."
- **Short screens:** the host passes an empty `onKeyDown` to `LotteryDialog`, so the footer scrolls with the body at
  667 x 375. As a result, a sheet without a field (waiting) starts with the focus on the dialog content, not on Close.
- **Initial focus:** the first field carries a real `autofocus` attribute; without it `showModal` focused Close in
  development. "Done" takes the focus on the ended view.
- **Size:** larger than the estimate (about 1,850 production lines, 320 demo and fixture lines and 1,050 test lines).

### Tests added / changed
- `sheet.test.ts` (sheetFor, tableButton, merging, followMine, wake and busy, forms)
- `table-api.test.ts`, `round-flow.test.ts` (lost answers, close in flight, cancel and deal, dispose)
- `OpenView.test.tsx`, `BetView.test.tsx`, `WaitingView.test.tsx`, `copy/xidach.test.ts`, `sheets/page.test.tsx`
- `no-literals.test.ts` (extended list)

### Checks (actual output summary)
- typecheck: exit 0; check:layers: "2865 files, no violations"
- format:check: "All matched files use the correct format."
- test: 1118 files passed, 1 skipped; 12226 tests passed, 7 skipped
- build: exit 0 (run after typecheck)
- test:db not run: no server or schema change.

### Checked by hand (Playwright, Chromium, demo page, fake server)
- Pictures at 390 px and 1280 px of every demo state; open and bet also at 667 x 375. No sideways scrolling at 390 px,
  no console errors.
- Keyboard: Tab order in the open form, Enter submits, Enter with an invalid bank sends nothing, Escape closes the
  form and returns focus to the table button, Escape and "Cancel round" cancel an empty round, Escape with a bet hides
  it and focuses the chip, the chip reopens it, "Deal now".
- A lost open sends the same id twice (`window.xidachCalls`); so does a busy bet. The join announcement reads
  "Bình joined. 1 player.".

### Not checked
- No real server or database, no real screen reader, no real phone (on-screen keyboard), no Safari or Firefox.
- The hooks have no unit tests (no DOM in Vitest): hidden tab, org switch, leaving the page, another room shown, and a
  second Escape that the browser forces through were not exercised.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-286: replace the loading view of `play` and `result`; add `draw` and `stand` to `table-api.ts` and
  `round-flow.ts`, using `isBusyAnswer`; reopen the sheet on the deal.
- SIM-287: mount `XidachHost`, mark the map button `data-map-xidach`, call both `refresh` functions on the `xidach`
  signal and `ready`.

### Scope self-check
- Could the diff be smaller? No, within the approved plan. Nothing is mounted on the check-in page.
- Diff size: +3,259 / -0 lines in `src/`.

## Rework 1 — 2026-12-29

### Fixed (review.md, attempt 1)
1. **Blocker:** `withdraw()` starts nothing after dispose, so a late open answer cannot cancel with another
   organization's token. The synchronous cancel in `dispose()` stays.
2. After a lost open or bet the flow reads `/me` until one read succeeds (1, 2, 4, 8 s, then every 10 s), with the
   sheet closed too; each read times out after 4 s. A closed lost open then cancels an empty round, unless the member
   has opened a sheet again meanwhile (it is shown instead). A loading sheet keeps the own read active with the 10 s
   safety poll and offers "Try again" after a failed read. This extends the plan (accepted by the coordinator).
3. The waiting sheet's footer and `close()` use one condition (`closeCancels`).
4. While a request is held, a busy answer reads "We could not confirm this…".
5. "You can lose up to" is `min(bank, 6 x 2 x highest bet)`; the note says the whole bank is held.
6. Cancel during an open takes a new request id; the older answer changes neither the newer id nor its busy state.
- Nits: no "lose up to" line for a bank above the balance; the chip's "xì dách" has `lang="vi"`. Not done: focus after
  three Escapes during a cancel.

### Tests
14 more (`round-flow`, `OpenView`, `WaitingView`, `copy/xidach`). With the previous sources of `round-flow.ts`,
`OpenView.tsx`, `WaitingView.tsx` and `copy/xidach.ts`, 13 tests fail (new or changed). "Stops when the page is left"
and "does not cancel under a member who is back" are guards that the old code passes too.

### Checked in the browser (demo page, demo API patched for the run, then restored)
- Lost open that was held, `/me` failing, sheet closed: the reads go on; once they succeed, one cancel is sent.
- Room read shows the own bet while `/me` fails: "We could not load this." with "Try again", which reaches the waiting
  sheet.
- Screenshots retaken: open and refusal (phone, desktop), lost answer (phone). The chip was looked at again.
- Not covered by a test or the browser: the loading sheet's safety poll on its own (`useXidach`, no DOM in Vitest).

### Checks
- typecheck: exit 0; check:layers: "2865 files, no violations"
- format:check: "All matched files use the correct format."
- test: 1118 files passed, 1 skipped; 12240 tests passed, 7 skipped
- build: exit 0 (run after typecheck)

## Rework 2 — 2026-12-29

### Fixed (review.md, attempt 2)
- **Blocker:** `reset()` now clears `closeRequested` too, so a failed read after the sheet was reopened no longer marks
  the lost open as abandoned. Test: "does not cancel a round opened after the sheet was closed during the read"; it
  fails on the previous `round-flow.ts`.

### Other flags checked for the same leftover (`reset()`, `close()`, `dispose()`); no failing case, none changed
- `abandoned`: cleared by `reset()`, which every new sheet calls before it can send a request.
- `findTimer`, `findTries`: a waiting read is meant to outlive `reset()` and a closed sheet; `findTries` changes only
  the delay and starts at 0 again for a closed lost request or a successful read. `dispose()` stops both.
- `locked`, `failure`, `openId`: cleared or rotated by `reset()` only when nothing is in flight, as intended.
- `closeRequested` set by `dispose()`: `attach()` follows a `dispose()` only in React's development double run at
  mount, when no request is in flight.
- `disposed`: cleared by `attach()`. `withdrawn`, `attempt`: not touched by the three.

### Follow-ups (noticed, not done)
- SIM-286: `findLost()` also repeats in a hidden tab and after a permanent access refusal, every 10 s until the page is
  left.

### Checks
- typecheck: exit 0; check:layers: "2865 files, no violations"
- format:check: "All matched files use the correct format."
- test: 1118 files passed, 1 skipped; 12241 tests passed, 7 skipped
- build: exit 0 (run after typecheck)
- No visible change, so no browser run or new screenshots.
