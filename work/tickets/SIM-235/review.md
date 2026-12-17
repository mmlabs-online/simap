## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 2520 files, no violations".
- `pnpm test` (full run, after the implementer's last test-data fix): exit 0, "Tests 10464 passed | 7 skipped (10471)".
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres 16): `src/server/lottery` 5 files, 150 passed. The full suite also passed (93 files, 1514 tests). The shared helper `src/test/db/lottery.ts` changed, so I ran everything.
- impl-log matches my runs. The implementer reported 10463 tests; I counted 10464 after the fix, and that one-test difference matches its account.

### Acceptance criteria
Status code: the ticket says 409 `number_taken`, but spec GAM-03 (`docs/spec-v1.md:3529`) and the existing code use 422. The spec wins, so I judged against 422.
- [x] Buying 158 after holding 581 on an `any_order` draw is refused with `number_taken` and the balance does not change. A single request with 581 and 815 is refused as a whole. Evidence: `buy.db.test.ts:618` (also checks 815+7 is refused and spend is unchanged), `buy.db.test.ts:628` (no rows written), `buy-plan.test.ts:47`, `:53`.
- [x] `exact` draws behave as before (500 cap, number uniqueness). Evidence: all existing buy/buy-plan tests pass unchanged. `buy.db.test.ts:686` (581 and 158 are both allowed on `exact`, `digit_set` null). `buy-plan.test.ts:60` (79 held + 2 is ok on `exact`). `buy-plan.ts` keeps the identity key on `exact`.
- [x] The 81st ticket on an `any_order` draw is refused with `ticket_cap` (cap 80, remaining 0), and the state read reports the right remaining count. Evidence: `buy.db.test.ts:654`, `buy-plan.test.ts:60`, `state.db.test.ts:216` (79 on `any_order`, 499 on `exact`), `dto.test.ts` cap option.
- [x] Unit tests for the canonical set and the match count (115/155 = 2, 111/112 = 2, 158/581 = 3). Evidence: `match.test.ts:16`, plus `canonicalDigits` keeps leading zeros ("015", "000").
- [x] A concurrent double buy of two orderings of one set writes one ticket. Evidence: `buy.db.test.ts:677` (one ok, one 422 `number_taken`, one row). Backstop: `conflictKind` maps `lottery_tickets_org_draw_member_digit_set_key` to `number_taken` (`buy.ts:53-57`, `buy.test.ts`).
- [x] Storage matches the SIM-234 trigger and check: `any_order` stores the sorted integer plus `digit_set`, `exact` stores null. Evidence: `buy.db.test.ts:635` (581 → 158/"158", 105 → 15/"015"), `buy.ts:249-252`.

Ming verification after merge: none in the plan.

### Issues
None.

### Scope
Every changed file is in the plan except `src/test/db/lottery.ts`, which impl-log justifies under Out-of-plan files. It adds an optional `matchRule` to `insertDraw` and an optional `digitSet` to `buyTicket`. The existing behaviour stays the default, and the full `test:db` suite still passes. No High path changed (no migrations, nothing under `src/server/http`, no config).

### Rules (CLAUDE.md)
No violations found. R1: `match.ts` is pure lib code, and `check:layers` is clean. R6: the new queries go through `orgQuery` and are scoped by org. R7: refusals are returned as 422 before any write. R5: the new logic has unit and DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `buy.db.test.ts:654-675`: the 81st-ticket test builds its list of ascending numbers inline, and the oxfmt wrapping makes it hard to read. A small `const sets = ...` helper would be cleaner.
- The `held` query in `buy.ts` reads `number` instead of `digit_set`. On `any_order` the stored number is already canonical, so the result is the same (noted in impl-log).
- The top-level `maxTicketsPerMember` in the state DTO stays 500. This is intended: the plan conveys the per-draw cap only through `myRemaining`, and SIM-238 should read `myRemaining`.

### Follow-ups (out of scope)
- Change the ticket/backlog wording from "409 `number_taken`" to 422 so it matches spec GAM-03.
