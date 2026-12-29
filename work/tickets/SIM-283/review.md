## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2972 files
- `pnpm typecheck` — exit 0; `pnpm check:layers` — 2819 files, no violations
- `pnpm test` — 1102 files passed, 1 skipped; 12023 tests passed, 7 skipped
- `pnpm build` — exit 0, the five new routes listed
- `pnpm test:db` (full) — 112 files, 1959 tests passed
- These match the numbers in `impl-log.md`.

**Attack script** (outside the repo, service functions with `available` = true, throwaway database). 9 orgs, 12 members each
with 10 to 89 cookies, 3 tables, 24 parallel loops, about 80 s. It ran opens, bets, cancels, lapses, re-sends (parallel and
late) and room moves; some orgs also had event holds and returns, the switch toggled, or a transaction shaped like the member sync.
- 1321 rounds: 900 cancelled, 406 with a bet finished as ties by the script (SIM-284 does not exist yet), 15 left in betting.
  532 bets, 3353 late re-sends.
- 1484 samples during the run: no negative balance, no bank below 2 x its bets, no member in two live rounds.
- At the end: every cancelled round has one hold and one return and sums to 0; every hand has one hold of 2 x its bet;
  no ledger row without a round or hand.
- No service call threw. Every late re-send answered 200 with the same round.
- Not reached by the script: a full table (at most 3 hands) and `too_many_rounds`. The DB tests cover both.

### Acceptance criteria
- [x] Holds in one transaction, no balance below 0 — `rounds.db.test.ts` › open, bet, "parallel spends"; attack script
- [x] Range and `bank_limit` with the highest bet that fits — `round.test.ts`; `rounds.db.test.ts` › "bank limit"; `routes.test.ts` › `cap`
- [x] At most six players, parallel bets take only what fits — `rounds.db.test.ts` › "last place", "last of the bank"
- [x] Cancel only before the first bet, lapse after 60 s, bank returned once — `rounds.db.test.ts` › cancel (also against a
  parallel bet); `settle.db.test.ts`; attack script
- [x] Refusals before any write (R7) — read in `rounds.ts`: every refusal of open and bet stands above the first insert, and
  of cancel above `closeEmptyRound`. One test per code with row counts unchanged, and neighbouring pairs for the order.
  The resolver commits earlier in its own transaction, as planned
- [x] Re-send writes nothing (D168); another org is 404 (R6) — `rounds.db.test.ts` › re-sends, org scope; `read.db.test.ts`
- [x] Bet only for its player and the banker, bank only for the banker — `view.test.ts` (exact keys), `read.db.test.ts` ›
  viewers. See *What `betCap` reveals*

### Judged points
- **Ticket notes.** Points, switch and event ranking are read inside the round transaction. Open and bet also need
  `XIDACH_AVAILABLE`; no route passes it. The room is looked up by org and id before the insert. No server code writes
  `xidach_participants` or deletes a hand. Database errors leave the service with SQLSTATE and constraint only.
- **Viewers.** Banker: `bank` and every `bet`. Player: own `bet`. Spectator with a member row, Manager and Admin included:
  `betCap` only. Grant account: none of these. No query selects `deck` or `banker_cards`.
- **What `betCap` reveals.** More than the plan told Ming ("roughly what is left of the bank"). Once it is below the round's
  highest bet, the difference between two reads is the exact bet placed in between, and an only player who shares their own
  bet with a spectator can work out the bank to within one cookie. Any member who can see the room can read it, without being near.
  The spec requires the number (GAM-15 `bank_limit`, GAM-16 bet sheet) and the plan was approved with it, so this is not a
  blocker. See Follow-ups.
- **Round with a bet after its deadline.** Untouched by the resolver, cancel and bets (`round_has_bets`, `round_started`), also
  when the game stops. Status, deadline, hands and holds stay as SIM-284 needs them.
- **404 for a room the caller cannot see (deviation 3).** Accepted. It matches open and the room read and does not reveal a
  disabled room. It writes nothing, and a re-send of an accepted bet is still answered first.
- **Lock order.** Open takes the hold key shared, then its member; the hold takes the key exclusive, then all members, so
  they cannot form a cycle. Bet takes its member, then the round. Cancel and the resolver take the round, then `for key
  share` on the banker. A cycle with the member sync (`for update` on all members) stays possible: this side retries it, but
  the sync does not. This is the known SIM-264 follow-up; the attack script did not hit it.
- **Load.** `points/me` gains one probe. With 50,000 ended rounds in the org it used the partial live-round index and took
  0.1 ms; it opens a transaction only when the own round is due. The reads are one unlocked probe and one short read-only snapshot.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1, R3, R4, R5, R6, R7 checked; no schema change).

### Blockers from review agents
None recorded in the ticket folder at the time of this review.

### Nits (do not block)
- `impl-log.md` says "Out-of-plan files: None", but `src/ui/copy/no-literals.test.ts` changed. The orchestrator note below it
  explains why, so it is justified.
- `view.ts`: `betCap` also goes to a member who is already in a round at another table and so cannot bet.
- The room read and `/me` report `enabled: true` for a stored "on" while `XIDACH_AVAILABLE` is false, although open refuses. It
  cannot happen through the API.

### Ming verification after merge
None now. Before SIM-288 is released: confirm that the release before it contains SIM-280 and SIM-284.

### Follow-ups (out of scope)
- For Ming, before SIM-288: accept that `betCap` can reveal exact bets and the bank, or limit it (for example, send it only
  to a member near the table, or only as the `bank_limit` answer).
- `src/server/identity/sync.ts`: lock members in id order or retry a deadlock (open since SIM-264).
- From the plan: correct the release notes of SIM-283, SIM-284 and the SIM-280 plan; add the release condition to SIM-288.
