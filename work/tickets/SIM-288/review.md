## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed commit 5437dbd8. **Do not merge before Ming reports that the release with SIM-280 and SIM-284 is live** (ticket *Notes*, plan *Release checklist*). This is not in the code and cannot be checked here.

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0; 2953 files, no violations
- `pnpm format:check` — exit 0; 3117 files
- `pnpm test` — exit 0; 1156 files passed, 1 skipped; 12628 tests passed, 7 skipped
- `pnpm build` (after typecheck) — exit 0
- `pnpm test:db` — exit 0; 117 files, 2066 tests passed
- `pnpm schema:check` — exit 0, "schema check ok"
- All numbers match impl-log.md.

Throwaway checks (in a copy outside the repository, removed):
- **History, 90 random rounds**, 8 members, 0 to 6 players, real shuffle, random draws, stands and walk-aways. Every row label and return amount was compared with a text built separately from the raw round, hand and member rows: own and Admin view, betting to finished, cancelled, whole bank or 2 x bet lost, random page sizes 1 to 9 over up to 180 rows. No difference, no missing or repeated row. Names included commas, " · " and diacritics.
- **Stops at a random moment of those rounds**: game off, points off, event ranking on, table removed, banker or player deactivated. Every round with a bet finished, every round without one was cancelled, the ledger summed to 0 and no participant was left.
- **Another org** holding rounds and hands with the same ids and other names: no name crossed over; a member id of one org is `not_found` in the other.
- **Runbook**: its SQL blocks were taken from the file and run with `psql` on broken rounds in `players` and `banker`, 1 and 3 players. Net 0, 4 and 8 rows, balances back to the start; a second run changes nothing. A broken `betting` round: see nit 1.
- **Second tab** (real `useXidach`, `useRoomXidach`, `XidachHost` in Chromium, scripted API): a spectator made 1 `/me` read at load and 0 more over an opening, 6 bets, a deal, draws and the banker's phase. A second tab of a member who joined elsewhere made one more read and showed the chip, then the sheet at the deal.

### Acceptance criteria
- [x] Player's and banker's rows — `src/server/points/history.ts:87-104`, `src/ui/points/history-format.ts:65-100`; `history.db.test.ts` › finished round, nothing left; random rounds above.
- [x] Admin sees the same names — same query in `memberPage` for both lists; `history.db.test.ts` `rows()` compares both. The Admin route is `tier: "admin"`, so a Manager or User is refused (`src/app/api/admin/points/members/[id]/history/route.ts:24`).
- [x] Cookie rules row — `src/ui/points/cookie-rules-rows.ts:50-53,191-198`, `src/ui/copy/cookie-rules.ts:90-98`, wiring `CookieRulesPage.tsx:40-70`; `cookie-rules-rows.test.ts`, screenshot `cookie-rules-390.png`.
- [x] No notification, no celebration — `history.db.test.ts` › no notification; `celebration.test.ts` › xì dách rows.
- [x] Switch visible — `src/lib/xidach/settings.ts:3`, `GamingSettingsPage.tsx:49`; `GamingSettingsPage.test.tsx`, `settings.db.test.ts` › the default flag.
- [x] "simap drew …" is never said — the words are gone (`src/ui/copy/xidach.ts:411`); `phaseRanOut` in `src/lib/xidach/sheet.ts:237-247`; `sheet-play.test.ts`, `round-play.test.ts`, `announce.test.ts`. See nit 2.
- [x] Second tab or device — `src/ui/xidach/useXidach.ts:190-214`, `unfollowedRound`; browser run above.

Notes in the ticket:
- [x] (a) Log at most once a minute and runbook — `src/server/xidach/tx.ts:67-87`, `tx.test.ts`, `docs/xidach-runbook.md`.
- [x] (b) Postgres logging — `work/ming-todo.md` M-288 and plan step 4a.
- [x] (c) Walk grid cached — `src/server/lottery/near.ts:60-67`, passed only by `src/server/xidach/read.ts:61`; same stamp and grid as `positions.ts`; `read.db.test.ts` › keeps the walk grid.
- [x] SIM-282 notes (`false` passed explicitly, section expected) and D260/event hold (`rounds.db.test.ts` › event hold) are in. SIM-280 to SIM-287 are MERGED on the board.

### Whole game
- Switch, points, event ranking, table, room: one gate (`src/server/xidach/store.ts:80-95`) refuses opens and bets; deal, draw and stand have no gate, so a round with a bet always ends (run above).
- Maintenance mode: members get 403 `org_maintenance` before any handler; the deadlines are stored, so the first request afterwards (or an Admin's during it) ends the round with the same result. Read in the code (`with-auth.ts`), covered by `settle.db.test.ts`.
- Deactivated member: the hand is played out at the deadline, cookies returned, the name stays in the history.

### Deviations, judged
- "New cards:" instead of "simap drew": accepted. Who drew a card is not stored, so this is the only wording that is always true of the cards.
- No "Time was up" for a player whose first read comes after the finish: accepted, it cannot be known.
- A lock timeout is not throttled: accepted, it is not a failed table check.
- Grid cache shared with positions: accepted.

### Issues
None that block or need a rework.

### Rules (CLAUDE.md)
No violations found. R1, R3, R5; R6: every joined table repeats `org_id = l.org_id`; R7: no new 401 or 403. Out-of-plan files are justified by criteria added after the plan. No High path.

### Blockers from review agents
Not judged here; `security-review.md` was being written at the same time.

### Nits (do not block)
1. `docs/xidach-runbook.md:56` says a `betting` round needs no repair. If a betting round with a bet fails its check at the deal (tested with a wrong `bet_total`), it stays `betting`, its members stay blocked, and the repair SQL does not end it (net is not 0, so the operator is told to roll back). Only a manual SQL change can cause this. Say: "if a `betting` round with a bet is still there after its deadline, stop and report it".
2. "Time was up for this hand." and "Time was up. New cards: …" can still be said to a member who drew and stood on another device, when this page missed the draw's signal and another player's time then ran out (`sheet.ts:253-262`: the phase ran out, not this hand). Found by reading, not run. Rare, and the cards named are right.
3. Second tab: if `/me` fails for its first read and three retries (about 3.5 s), nothing is read until the next signal or phase; seen in the browser, the next signal repairs it. Adding `elsewhere !== null` to the `SAFETY_POLL_MS` condition (`useXidach.ts:206`) would close it.
4. `src/app/dev/xidach/cookies/XidachCookiesDemo.tsx:61`: the results add up to +20 on a bank of 120, so the return must be 140, not 100. The banker and Admin screenshots show the impossible number.
5. The runbook query shows a card out of deck order or shared with the banker, but not one shared by two players or a wrong bet total, although its comment says "which check of the app fails".

### Follow-ups (out of scope)
- Still open from earlier tickets: `src/server/identity/sync.ts` has no fixed lock order or deadlock retry (SIM-264, SIM-283, SIM-284); `sprites:xidach` is not in `CLAUDE.md` → Commands (SIM-281, needs Ming's consent); a data-only restore needs `--disable-triggers` (SIM-280).
- An action on a broken round logs `api_unhandled` per press, without the round id.
- A second tab that shows another room gets no signal of the round's room.

### Ming verification after merge (not checked here)
- The release checklist and the first real round in `plan.md`; M-288 (Postgres logging) before release N+1.
- Two real browsers with a sign-in, a real phone, a screen reader, card fonts on Windows and macOS.

## After the review (orchestrator, 2026-12-29)
The nits and security findings 1 to 5 and 7 were fixed after this verdict (impl-log.md, *Fixes after review*). The orchestrator read the diff and accepts it. The safety poll of nit 3 has no test. Merge: Ming decided not to wait for the deploy of 0.7.7, which is cut without this ticket.
