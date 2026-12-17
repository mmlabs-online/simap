# Review — SIM-236

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Branch `claude/cool-sagan-8o7f6b`, diff base `origin/main`.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2539 files, no violations".
- `pnpm test`: exit 0, Test Files 1002 passed | 1 skipped, Tests 10563 passed | 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db` (full, local Postgres 16): exit 0, Test Files 95 passed, Tests 1550 passed.
These match the impl-log numbers.

### Acceptance criteria
- [x] Drawn 1 5 8: 581 jackpot, 501 2-digit, 123 lost; drawn 1 1 5: 155 2-digit, 151 jackpot. Evidence: `settle.db.test.ts › any-order settlement (db) › drawn 158: 581 won (3), 501 won_2 (2), 123 lost (1)` and `› drawn 115: 155 won_2 (2), 151 won (3), 999 lost (0)` check status, digits_matched and prize rows. Unit test: `match.test.ts › matchCount table`.
- [x] One jackpot ticket plus three 2-digit tickets give one row = share + 3 × prize, and a re-run writes nothing. Evidence: `› one member with a jackpot ticket and three 2-digit tickets …` (row 40 + 300; `counts()` is the same before and after the second `settleDue`).
- [x] Jackpot, carry and ceiling are not affected by 2-digit prizes, and a draw with only 2-digit winners carries the whole jackpot. Evidence: `› only 2-digit winners …` (carry_in 1010, seed 0, carried 1010, row 100), `› ceiling …` (jackpot 99,999,999 plus a 100 row), `› reconciliation …`. Code: only `jackpotCounts` goes into `settleChain` (settle.ts, the `winners: jackpotCounts[i]` line).
- [x] An `exact` draw open at deploy settles under the exact rule, and the next draw opens `any_order` with the prize copied. Evidence: `› overlap …` (581 vs 158 lost, digits_matched null, 0/0, carry flows into N+1) and `opening any_order (db) › opens any_order with two_digit_prize copied from settings …`, `› the settings default (100) is copied …`.
- [x] A settings change while a draw is open does not change that draw's prize. Evidence: `› settings prize changed while the draw is open …` (pays 100 while the settings say 500), plus the opening test (250 stays after the settings change to 400).
- [x] 2-digit winners are never named in public results (OQ-300). Evidence: `state.db.test.ts › any-order results (db) › a won_2-only member is not in winners …` (winners = ["Jackpot Jane"], "Pair Pat" is absent from the whole state JSON, twoDigitTicketCount 3). The winners query still filters `status = 'won'`.
- [x] Extra plan items: prize 0 (`› prize 0 …`), refused open with a fixed message and no detail (`› refused open …`), payload scheme (`› notifications …`, `notifications.test.ts › lotteryResult: twoDigitCount/twoDigitAmount only when > 0`), odds 5,140 / 124,470 (`match.test.ts › exhaustive 1000 x 1000`), `open-values.test.ts`, `dto.test.ts`.

Ming verification after merge (not reviewer-verifiable; carry into the PR):
- Release pairing: deploy SIM-236 together with SIM-238, or SIM-238 right after it.
- Rollback stall: once an org's first `any_order` draw has opened, do not roll back to an image without SIM-236. Recorded as M-244 in `work/ming-todo.md`.
- After deploy: the next draw is `match_rule = 'any_order'` with `two_digit_prize` = the settings value, and it settles (prize rows and bell notification).

### Issues
None.

Points I checked that need no change:
- Order of writes: the ticket UPDATE now runs before the ledger insert and the holders query, and both read the settled statuses. The holders query drops the `status = 'active'` filter. That is correct here because the tickets of a just-settled draw are all `won`/`won_2`/`lost`, and the status CHECK allows only `active|won|won_2|lost`.
- `exact` notification amount: it is now `count(won) × prize_per_ticket` instead of `prize_per_ticket`. On `exact` draws the result is the same, because `lottery_tickets_org_draw_member_number_key` allows at most one winning ticket per member. The existing exact notification test (l.391) still passes.
- The 2-digit count from the count query and the `won_2` statuses from the ticket UPDATE use the same `twoPrize > 0` gate, under the lottery lock. The reconciliation test confirms they agree.
- R3: `checkOpenValues` runs before `newDrawSecret` and throws a fixed message. Settle failures log only the code.

### Rules (CLAUDE.md)
No violations found.
- R1: lib stays pure, server imports lib through `@/`, and `check:layers` is clean.
- R2: no schema change.
- R6: every new or changed query goes through `orgQuery` with `org_id = $1`.
- R7: no route change.
- R3: no values in errors or logs.
- R4: every changed code file is in the plan's file list. `work/ming-todo.md` M-244 was added by the orchestrator, as the plan says.
- R5: unit and DB tests were added.
- No High path was touched.

### Blockers from review agents
None. `security-review.md` attempt 1 reports no blockers and no should-fix findings.

### Nits (do not block)
- `settle.ts` computes `digitSetMatches(row.number)` twice for each any-order draw (once for counts, once for the ticket UPDATE). It is cheap, but the first result could be reused.
- `src/test/db/lottery.ts` `insertDraw` builds its optional-column placeholders by hand (`$${o.matchRule ? 12 : 11}`). A third optional column would be cleaner with a small builder.

### Follow-ups (out of scope)
- `toNotificationDto` drops `twoDigitCount` / `twoDigitAmount` on read (impl-log follow-up). SIM-238 must add them before the UI shows the 2-digit part.
- SIM-238: normalise the optional DTO fields in `readState`. PTS-14 history count per row (architect Q2).
