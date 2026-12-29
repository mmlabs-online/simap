## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed commit: a253a701.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 3000 files.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, 2844 files, no violations.
- `pnpm test` — exit 0, 1110 files passed, 1 skipped; 12097 tests passed, 7 skipped.
- `pnpm build` (after typecheck) — exit 0.
- `pnpm test:db` — exit 0, 114 files, 2013 tests passed.
- `pnpm schema:check` — exit 0, "schema check ok".

All numbers match impl-log.md.

### Attack tests (throwaway, removed)
Run on the real services in the order the routes use them (resolver, then service). Not through HTTP or `withAuth`; the
routes themselves are covered by `routes.test.ts`, with the services mocked. Payouts came from a separate calculation
written from the GAM-14 text, not from `rules.ts`.

| Test | Size | Result |
|---|---|---|
| Parallel storm: 3 to 10 calls at once of bet, deal, draw, stand, reads, own balance read, event hold and return, clock moved 10 to 200 s; hold and opening at the same moment | 300 orgs, 547 finished and 197 cancelled rounds | Every hold and return row equals the own calculation; each ref paid at most once; every round sums to 0; every balance is right; no participant left; no settlement failure logged |
| Event hold in that storm | 724 holds taken, 1799 refused | After each hold no round was live and every balance was 0 |
| Hidden information: every successful answer for banker, player, near spectator, far member and grant account, exact keys and card text | 22,725 views | No foreign card, bet, bank, `ended`, early result or misplaced `betCap`. A view with a planted leak is caught |
| Nobody plays: read once late or step by step, by many at once | 300 rounds | Cards, amounts and the 70 s duration equal an own replay of the stored deck |
| Bank 1,000,000,000 and bet 500,000,000 | 40 rounds | Right, no overflow |
| A round whose hold rows are missing | 1 | Nothing paid or changed; one log line without a card |

### Acceptance criteria
- [x] Cryptographic shuffle after betting closes, stored, never reshuffled — `shuffle.ts:9-12`; called only for a deal (`actions.ts:113`, `rounds.ts:356`, `phases.ts` `advance`); deck written only from `betting` (`play.ts:159`); `shuffle.test.ts:18`, `play.db.test.ts:158`.
- [x] Own cards and only counts before the reveal — filtered in SQL (`store.ts` `readRoundView`) and again in `view.ts` `roundViewFor`; `read.db.test.ts:170` (banker, player, spectator, Manager, Admin, grant account), `view.test.ts:128`; the 22,725 views above.
- [x] No card in a signal, log, error or audit row — `play.db.test.ts:614`, `:644`; `tx.ts` drops the Postgres detail; `deck` is selected only at `play.ts:36`.
- [x] 40 s, then 30 s; banker's xì bàng or xì dách goes to the reveal — `round.ts` `PLAYERS_MS`, `BANKER_MS`; `phases.test.ts:56`, `:74`; `play.db.test.ts:197`, `:261`.
- [x] A re-sent draw gives no second card — `actions.ts:143`, under the round lock; `play.db.test.ts:390`.
- [x] Pays once in parallel, rows sum to 0 — `play.ts:103-118`, `:161-171`; `play.db.test.ts:493`, `:513`, `:535`; the storm above.
- [x] An overdue round gives the same result whenever read — `phases.test.ts:141`; `settle.db.test.ts:262`, `:274`, `:292` (stops with points off, maintenance, deactivated members), `:321`; the replay above.
- [x] Event hold: resolve first, then 409 `xidach_running`; a return is never blocked — `event-hold/route.ts:30-32`, `event-hold.ts:109-116`; `rounds.db.test.ts:753`, `:769`, `:788`, `:806`; `admin-points-routes.test.ts:288`.
- [x] D260 — `read.ts` `canBet`, `read.db.test.ts:295`; `EMPTY_ROUNDS.max` = 5, `round.test.ts:59`, `rounds.db.test.ts:685`.

### Deviations in impl-log.md, judged
- `tableProblem` also on the stored table: good. A corrupted round stops before a new card is computed.
- Zero-sum check against the real `xidach_hold` rows: stronger than the plan.
- Overdue round without a bet answers `round_gone` to all three actions: matches GAM-15 *Start*.
- `table_full` pair removed from the refusal test: correct. The sixth bet deals in the same transaction, so a later bet gets `round_started`. The check stays as a backstop.
- `EventHoldCard.test.tsx` passes the message text: fine, the card does the same.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: check:layers. R2: no schema change. R4: every changed file is in the plan. R5: new logic has tests.
R6: every query goes through `orgQuery`; another org is 404 (`play.db.test.ts:351`). R7: refusals after a write are 409, 422 or
429 only. No High path changed.

### Blockers from review agents
None recorded by the reviewer; `security-review.md` is written separately.

### Nits (do not block)
- No committed test covers the "holds and returns do not match" guard (`play.ts:104`). It worked in the throwaway test.

### Follow-ups (out of scope)
- A round that fails its table or ledger check stays live: its members stay in it, its table stays busy and every event hold is refused until someone repairs it by hand. Failing closed is right, but SIM-288 should say who sees `xidach_settle_failed` and what they do.
- `src/server/identity/sync.ts` has no deadlock retry (already in the ticket).

## After the review (orchestrator, 2026-12-29)
Security findings 1 and 2 and the nit were fixed after this verdict (impl-log.md, *Fixes after review*). The orchestrator read that diff line by line and accepts it: the members are locked before the shuffle, and a lock wait over 1 s answers 503 without writing. The implementer ran the checks again; the attack run above was not repeated on the fixed code. Security findings 3 to 5 are in the SIM-288 ticket; finding 6 was accepted by Ming.
