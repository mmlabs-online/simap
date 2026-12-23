## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`: exit 0 (2640 files, no violations)
- `pnpm test`: exit 0, 11289 passed, 7 skipped
- `pnpm build`: exit 0
- `pnpm test:db`: exit 0, 99 files, 1736 passed
- `pnpm migrate:smoke`, `pnpm schema:check`: exit 0
- These match impl-log. impl-log's lock mutation checks were not repeated.
- `origin/main` moved during the build (SIM-264 merged). A scratch merge of HEAD and `origin/main` has no conflict,
  typechecks, and its points, lottery and pet-battle DB tests pass (588). No newer migration on `main`.

### Reviewer probes (scratch copy of the merged tree, nothing added to the repo)
DB, 4 temporary tests, all pass:
- 12 rounds of gifts, grants, holds, repeated holds and returns in random order: no error, no negative balance; after the
  last return the org total equals the cookies granted, and every hold row has exactly one matching return row.
- The audit insert fails: the whole hold rolls back; a retry with the same request id gives 201.
- Cookies switched off while a hold waits on the org lock: 409 `points_off`. A balance above 2,147,483,647 is held up to
  that number and nothing fails.
- 2,000 members with 100,000 ledger rows: hold and return finish inside the 5 s statement timeout.

`EventHoldCard` container, in Chromium with a stubbed API:
- Network error, then `points_off`, then retry: same request id. Cancel and reopen: new id.
- Three submits in one tick: one POST. Esc while sending does nothing.
- Success and `not_allowed`: the dialog closes, one GET, the card shows the hold. Nobody has cookies: its own text.
- Return after a network error sends the same hold id. Success with a failed reload: error card, "Try again" recovers.

### Acceptance criteria
- [x] Hold after a confirmation, every positive balance becomes 0 — `event-hold.db.test.ts` "holds every positive balance"; container probe; `screenshots/hold-*.png`
- [x] Return gives exactly the held amount and keeps event earnings — "return gives exactly the held amounts"; random-order probe
- [x] Double click, retry or two Admins never hold or return twice — "the same request id holds once", "returns once", "two parallel holds"; unique key in `points.db.test.ts` and `schema:check`; both probes
- [x] Never earned, never on a weekly or event board — `sources.test.ts`, `ranking.db.test.ts`
- [x] Both rows in the member's own history with a clear label — "the member sees both rows", `history-format.test.ts`, `screenshots/hold-390.png`
- [x] Admin only, org-scoped, audited without per-member balances — `admin-points-routes.test.ts`, "another org is untouched", audit meta `{ members }` at `src/server/points/event-hold.ts:82`

### Issues
None.

### Ming verification after merge (for the PR body)
- Take the pre-release DB backup before the migration and deploy at a quiet time.
- Press **Hold all cookies** only once the release is confirmed good: an older image cannot return cookies.
- Hold and return are manual (Configurations → Cookies).

### Rules (CLAUDE.md)
No violations found (R1, R2, R3, R4, R5, R6, R7 checked).

### Blockers from review agents
None (`security-review.md`: no 🔴 or 🟡).

### Nits (do not block)
- 💭 `src/ui/points/EventHoldCard.tsx:134`: if a hold succeeded but its answer was lost, and another Admin returned it
  before the retry, the retry shows "No member has cookies to hold." Balances are right; only the text is wrong.
- 💭 `src/server/points/event-hold.ts:106`: `created_at` is the transaction start, so a hold that waited for a spend can
  sort just before that spend in the history.
- 💭 `work/tickets/SIM-268/ticket.md` (State → MERGED) is changed on this branch but not listed in impl-log. Bookkeeping only.
- 💭 impl-log and the ticket still list the SIM-264 lock order as open. It is met on `main`: accept locks both members
  `order by id for no key update` (`src/server/pet-battle/challenge.ts:297`).

### Follow-ups (out of scope)
- The container's request-id and reload logic has no automated test; the repo has no DOM test setup.
- `src/server/identity/sync.ts:124` locks members without `order by id`, so a sync and a hold can deadlock. Postgres aborts
  one of them; an aborted hold rolls back whole and can be retried.
