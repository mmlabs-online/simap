# SIM-235 security review — security-ai-generated-code-auditor

## Attempt 1

**Verdict: PASS. I found no blockers and nothing that needs fixing before merge.** This was a static, read-only review. I had no Bash, so I did not run the checks, `git diff` or the DB tests. I read the changed files and the parts they depend on: the SIM-234 migration, the validator, and the lock helpers.

### Findings

🟢 **R6 (org scoping) holds.** Every query that changed or was added goes through `orgQuery` with `$1` set to the token's org:
- `/home/user/simap/src/server/lottery/buy.ts:170-171` (draw select now includes `match_rule`, filtered `where org_id = $1 and id = $2`)
- `:219-224` (held tickets)
- `:254-263` (ledger insert)
- `:265-283` (ticket insert, `o.org_id = $1`)
- `/home/user/simap/src/server/lottery/state.ts:77-84` (`d.match_rule` added inside the existing org-scoped select)

The match rule is read from the org's own draw row, never from the request. So a client cannot choose `exact` to get the 500 cap on an `any_order` draw. The validator does not allow a rule field anyway (`/home/user/simap/src/lib/validate/lottery-buy.ts:15`).

🟢 **The cap and the digit-set uniqueness cannot be bypassed.**
- **Request shape:** the validator allows 1..500 distinct strings, each matching `^\d{3}$` (`lottery-buy.ts:7,22-26`). That rejects `"7"`, `" 07"`, `"1000"`, numbers instead of strings, and exact duplicates.
- **Orderings and leading zeros:** on `any_order`, `planPurchase` compares sets on both sides using `canonicalNumber` (`/home/user/simap/src/lib/lottery/buy-plan.ts:23-27`). It checks the request against held tickets and also within the request (581 and 815 together is refused). `canonicalDigits` pads to 3 digits before sorting (`/home/user/simap/src/lib/lottery/match.ts:3-15`), so 105, 015 and 501 all become `"015"` / 15. That matches the trigger and the CHECK constraint (`db/migrations/20261217160000_lottery_any_order.sql:121-125`). A canonical number stored again gives the same canonical value, so held tickets compare correctly.
- **Cap:** `held.length + numbers.length > ticketCapFor(rule)` (`buy-plan.ts:28-35`). The rule comes from the DB (`/home/user/simap/src/lib/lottery/types.ts:15-17`). The held count includes every status, which is the stricter choice.
- **Concurrency:** buys are serialized by the per-org advisory lock (`lockLottery("wait")`) and then `members ... for no key update` (`buy.ts:145-147`). The held count and the balance are read after both locks. If the locks were missed, the unique key `(org_id, draw_id, member_id, digit_set)` (`migration:135-136`) is the backstop for set uniqueness, mapped to 422 `number_taken` at `buy.ts:53-57`. Exact draws store `digit_set` as null, so that key never collides on them (Postgres treats nulls as distinct). DB test `buy.db.test.ts:677` covers the race between 581 and 158 in parallel.

🟢 **A refused buy cannot spend points or write the ledger.** Every refusal returns at `buy.ts:236-247`, before the first write at `:254`. The only failure after a write is a thrown 23505, which `withTx` rolls back before `buyTickets` maps it (`buy.ts:111-121`). That leaves no ledger row and no ticket. The ledger-match trigger (`migration:98-104`) also ties each ticket to its own `-price` ledger row. Tests cover this at `buy.db.test.ts:618` and `:628` (no ledger row, balance unchanged).

🟢 **R7 holds.** The changed code adds no 401/403. Super-admin gets 422 `not_allowed`, returned before the transaction (`buy.ts:110`). The 23505 mapping after rollback returns 422. The route handler is not in the diff.

🟢 **The drawn number and salt do not leak.** `buy.ts` and `state.ts` never select `lottery_draws.number` or `salt` for open draws. `toUnsettledDraw` still builds its output from an explicit list of keys (`/home/user/simap/src/lib/lottery/dto.ts:11-31`), and the new `cap` option only changes `myRemaining`. The test fixture `/home/user/simap/src/test/db/lottery.ts:62-103` only adds an optional `match_rule` column and prints nothing. The plan said not to edit this file unless unavoidable; the change is small and additive, so the implementer should just record it in `impl-log.md`.

### Notes (non-blocking)
- **No `any_order` cap-race test.** There is a parallel cap-race test for `exact` only (`buy.db.test.ts:491`). The same locks protect `any_order`, but an "79 held, two parallel buys of 1 → one ok, one `ticket_cap`" test would pin the 80 cap under concurrency. Optional, and the plan did not ask for it.
- **Large `any_order` requests get the wrong refusal.** Only 220 distinct 3-digit sets exist, so a request of more than 220 numbers always gets `number_taken` before it reaches `ticket_cap`. That is the correct refusal order, but the UI may want to say why (SIM-238).
- **Status code conflict.** The plan flagged it: the ticket says 409 for `number_taken`, the spec and the code say 422. Ming should confirm.

### Follow-ups
None security-related.
