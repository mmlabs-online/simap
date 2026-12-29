## Attempt 1 — 2026-12-29

Not committed (the orchestrator commits). No migration, no High path (`near.ts`, `positions.ts` are not in
`.github/risk-tiers.yml`).

### Files touched
| File | Required because |
|---|---|
| `src/server/points/history.ts`, `src/lib/points/history.ts` | history rows name the other side (AC 1, 2) |
| `src/ui/points/history-format.ts`, `src/ui/copy/points.ts` | labels |
| `src/ui/points/cookie-rules-rows.ts`, `CookieRulesPage.tsx`, `src/ui/copy/cookie-rules.ts`, `src/ui/copy/no-literals.test.ts` | Cookie rules row (AC 3), D255 exception |
| `src/lib/xidach/settings.ts` | `XIDACH_AVAILABLE = true` (AC 5), done last |
| `src/lib/xidach/sheet.ts`, `announce.ts`, `src/ui/xidach/round-play.ts`, `src/ui/copy/xidach.ts` | SIM-286 review: wrong "simap drew" |
| `src/ui/xidach/useXidach.ts` (+ `unfollowedRound` in `sheet.ts`) | SIM-287 review: second tab or device |
| `src/server/xidach/tx.ts`, `docs/xidach-runbook.md` | security note (a): one line a minute, runbook |
| `work/ming-todo.md` (M-288), `plan.md` release checklist step 4a | security note (b) |
| `src/server/lottery/near.ts`, `src/server/xidach/read.ts`, `src/server/positions/positions.ts` (export only) | security note (c): walk grid cached for the room read |
| `src/app/dev/xidach/cookies/*`, `screenshots/*.png` | UI PR screenshots |
| `src/test/db/xidach.ts` | two comments that became wrong |

### Tests added / changed
- `server/xidach/history.db.test.ts` (new): finished, nothing left, running (betting, players, banker, overdue),
  cancelled, left members, org scope, paging, no notification, and the whole path with the real shuffle and default
  flag (switch on, open, two bets, deal, draw/stand, reveal, every history, sums 0, switch off).
- `lib/points/history.test.ts`, `history-format.test.ts`, `HistoryList.test.tsx`, `celebration.test.ts`,
  `cookie-rules-rows.test.ts`, `CookieRulesView.test.tsx`, `dev/xidach/cookies/page.test.tsx`.
- `sheet-play.test.ts` (`playedByServer`, `unfollowedRound`), `round-play.test.ts`, `announce.test.ts`.
- `tx.test.ts` (log throttle), `read.db.test.ts` (grid cached, rebuilt after a layout change).
- With the flip: `GamingSettingsPage.test.tsx`, `settings.db.test.ts`, `rounds.db.test.ts`.

### Deviations from the plan
- "Time was up. simap drew …" is now "Time was up. New cards: …". The fix of the SIM-286 review (banker deadline =
  old deadline + `BANKER_MS`; a player says neither once finished) is in (`phaseRanOut`), but it alone cannot meet the
  criterion: a member who draws on another device, or loses the answer, and then runs out of time would still hear
  "simap drew" for their own card. Who drew a card is stored nowhere, so no wording names simap. Also for the banker.
- A player whose page first reads the round after it finished now gets no "Time was up for this hand." line.
- A lock timeout (`55P03`) is not throttled: it is a busy round, not a broken one, and existing tests count it.
- The grid cache is `deps.grids`, the one positions already use (same stamp: layout version, seats, sets, items).
  Only the room read passes it; bets, opens, kiosk, arena and tug reach checks are unchanged.
- `HistoryList.tsx` not changed: six long names wrap at 390 px without overflow.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: exit 0, 2953 files, no violations
- format:check: exit 0, 3117 files
- test: exit 0; 1156 files passed, 1 skipped; 12628 tests passed, 7 skipped
- build (after typecheck): exit 0; `check:dev-bundle` exit 0
- test:db: exit 0; 117 files, 2066 tests passed
- schema:check: exit 0, "schema check ok"

One-off checks (temporary files, removed):
- `explain (analyze, buffers)`, Admin history page of a member with 5,000 ledger rows, 1,700 of them xì dách, limit 50:
  1.97 ms; the lateral join ran 51 times (the page), by `xidach_rounds_pkey`, `xidach_hands_pkey` and
  `xidach_hands_round_seat_key`.
- Runbook: on a dealt round broken by a card out of deck order, five settle sweeps logged one line; the runbook SQL
  ran as written, ended the round `finished`, net 0, 4 ledger rows, no participant left.
- Second tab, real `useXidach` / `useRoomXidach` / `XidachHost` over a fake API in `next dev`: five signals as a
  spectator added no `/me` read; joining elsewhere added one and showed the chip; the sheet opened.
- Screenshots at 390 px and 1280 px, scale 2: no sideways overflow, no page errors.

### Out-of-plan files
`src/lib/xidach/sheet.ts`, `announce.ts`, `src/ui/xidach/round-play.ts`, `useXidach.ts`, `src/ui/copy/xidach.ts`,
`src/server/xidach/tx.ts`, `read.ts`, `src/server/lottery/near.ts`, `src/server/positions/positions.ts`,
`docs/xidach-runbook.md`, `work/ming-todo.md` and their tests: all from the criteria added to `ticket.md` after the plan
(SIM-286 and SIM-287 reviews, SIM-284 security notes).

### Not checked
- The browser against the real server with a sign-in; two real browsers; screen reader; real phone.
- The `CookieRulesPage` wiring has no test of its own (typecheck only); the demo page builds the rows directly.
- The `useXidach` wiring of the second tab has no committed test (pure decision tested; browser check above).
- The Postgres logging settings of the shared server (M-288, Ming).

### Follow-ups (noticed, not done)
- A second tab that shows another room than the round's gets no signal, so it sees the round only when it shows that
  room or is reloaded.
- An action (deal, draw, stand) on a broken round logs `api_unhandled` per request, without the round id.
- Merge condition unchanged: only after the release with SIM-280 and SIM-284 is live.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` at commit time (35 tracked files +584 / -96, plus 4 new files and screenshots).
