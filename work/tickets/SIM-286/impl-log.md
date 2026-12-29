## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/sheet.ts` | `ownHand`, `turnOf`, `actionsFor`, `autoOpen`, `chipRound`, `moneyOf` (AC 2, 3, 4) |
| `src/lib/xidach/announce.ts` (new) | What is said once (AC 5) |
| `src/lib/xidach/card-art.ts` | `CARD_SHEET_OWN_W = 55`, comment (390 px) |
| `src/ui/xidach/table-api.ts` | `draw`, `stand` |
| `src/ui/xidach/round-play.ts` (new) | Draw and stand (D168, 4 s timeout, nothing after dispose) |
| `src/ui/xidach/round-flow.ts` | SIM-285 criteria: `request` and `flowFor` (sent numbers, lock only in its room or round, new request id for another room), repeat of the read waits in a hidden tab and stops after a permanent refusal |
| `src/ui/xidach/useXidach.ts`, `XidachHost.tsx` | Play flow, automatic opening, result chip, last round, focus, announcements |
| `src/ui/xidach/PlayView.tsx`, `RevealView.tsx`, `HandRow.tsx` (new) | The two views (AC 1 to 4) |
| `src/ui/xidach/OpenView.tsx`, `BetView.tsx` | `blocked`; **See your last round** (OpenView) |
| `src/ui/xidach/xidach-fixtures.ts` | Dealt and finished rounds, 1 and 6 players |
| `src/ui/copy/xidach.ts` | Play and result copy, `cardName`, `handText`, announcement text |
| `src/ui/copy/copy.test.ts` | See *Out-of-plan files* |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx`, `page.tsx` | New states and the `flow` round |

Exports for SIM-287 (`useRoomXidach`, `useXidach` options, `XidachHost`, `createXidachApi`) keep their signatures; `useXidach` returns more fields.

### Tests added / changed
- `src/ui/xidach/sheet-play.test.ts` › turnOf, actionsFor, opening by itself, chip, moneyOf
- `src/ui/xidach/announce.test.ts`, `round-play.test.ts`, `PlayView.test.tsx` (with hidden cards, faces forced into the answer), `RevealView.test.tsx`
- `round-flow.test.ts` › a request belongs to its own room and round; the repeated read
- `OpenView.test.tsx`, `BetView.test.tsx`, `table-api.test.ts`, `copy/xidach.test.ts` extended

### Checks (actual output summary)
Run on the final code.
- typecheck: exit 0
- check:layers: exit 0, "2875 files, no violations"
- format:check: exit 0
- test: exit 0, 1123 files passed, 1 skipped; 12320 tests passed, 7 skipped
- build: exit 0
- test:db: not run (no server or schema change)

### Deviations from the plan
- The tests of `sheet.ts` additions and of `announce.ts` are in `src/ui/xidach/`: they need the fixtures and `check:layers` forbids lib to import ui.
- A lost draw that the read does not show also says "We could not confirm this. Try again." (the plan says so only for Stand); otherwise the press seems to do nothing.
- **See your last round** shows for a finished `last` only, not a cancelled one (a member's own cancel would otherwise offer it).
- In play and at the result the footer stays in view on short screens (no `onKeyDown` on the shell). Under 480 px height the own cards and total come before the others, "Your cards" is screen-reader only and the auto-play footnote is hidden. Without this the countdown scrolled away when Draw took the focus.
- Each other person is a two-line cell (name, then cards); the banker's reveal rows carry the bet on the name line and the amount on the result line, to keep seven people short.
- A followed round that is dropped with nothing to show closes its sheet; a newer own live round replaces the sheet of an older one.
- Demo states run their countdown (not frozen); extra states `drawing` and `nobody-drew`.

### Out-of-plan files
- `src/ui/xidach/round-flow.ts`, `BetView.tsx` (and their tests): the two SIM-285 criteria added to the ticket.
- `src/ui/copy/copy.test.ts`: it forbids the word "points" (the old currency name). Exempted the three strings its sample arguments make of a hand total ("19 points" is the spec's wording for card points).

### Checked by hand (Chromium, `next dev`)
- Demo page at 390x844, 667x375 and a desktop size: play as player and banker, every disabled reason, banker's turn, results won, lost, tie, banker, seven hands, special-hand line, last round. No sideways scrolling.
- Temporary harness with the real hooks and host over a server that can hold or lose answers (removed afterwards):
  - draw and stand: close and reopen in flight (busy shown, second press ignored), room switch in flight, organization switch in flight (no request as the first organization afterwards), answer lost with the sheet closed, answer and read lost then pressed again, no answer for 4 s.
  - deal: close, reopen, room switch and organization switch in flight.
  - bet: reopened in flight shows 20 and "You can lose up to 40"; another room shows a fresh open form, also after the loss. open: reopened in flight shows the bank of 100; locked in its room after the loss.
  - Automatic opening: not reopened by reads; the result opens; while typing only the chip "See the result" and the region text; chip after the 10 s; closing removes it.
  - Keyboard: focus on Draw, Enter draws, Tab to Stand, a read does not move focus, after Stand focus goes to the body, Enter on the result heading does nothing.
  - Reduced motion: no animation on a new card; otherwise the 150 ms fade.

### Not checked
- A real server, database or signal stream (SIM-287, SIM-288).
- A real screen reader, a real phone, Safari.
- A really hidden tab and a permanent refusal in the browser (unit tests only).
- A focus and announcement run on a production build. In `next dev` React runs the new dialog's effects twice; `autofocus` is set so the focus lands the same way.

### Follow-ups (noticed, not done)
- The banker's reveal with six players scrolls by about 60 px at 390x844.
- The "could not open" text is in a region outside every dialog; while another modal dialog is open a screen reader may not read it (the chip remains).
- SIM-287: check where focus goes when a sheet closes and there is no table button or chip.

### Screenshots
`work/tickets/SIM-286/screenshots/`: `phone-play-1`, `phone-play-6-under-16`, `phone-reveal-6-won`, `landscape-play-6`, `desktop-banker-turn`, `desktop-reveal-banker` (all at scale 2) and `phone-round.gif` (bet to result).

### Scope self-check
- Could the diff be smaller? no
- Diff size: tracked files +876 / -75, plus 1135 lines of new source and test files (before this log).
