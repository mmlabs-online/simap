## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
Throwaway Postgres 16 from system binaries (no Docker), `DATABASE_URL=postgres://simap@127.0.0.1:5432/simap`, stopped and removed afterwards.
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (typegen + tsc clean)
- `pnpm check:layers` — "check-layers: 2579 files, no violations"
- `pnpm test` — exit 0, 10895 passed | 7 skipped (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0, 95 files, 1626 passed (matches impl-log)
- `pnpm migrate:smoke` — "migrate smoke ok"
- `pnpm migrate` — applied `20261218090000_lottery_ticket_entered_order` (3 ms)
- `pnpm schema:check` — "schema check ok"; stage 47 new checks pass ("any_order ticket keeps the entered number (581, '158') accepted", "digit_set must be the sorted digits of number (581, '581') -> 23514 lottery_tickets_digit_set_check").
  Note: a first run on a cluster initialised with SQL_ASCII `template1` failed three unrelated emoji/UTF-8 checks (16, 32, 42); after recreating `template1` as UTF8 it is fully green. Environment only, not this diff.
- Extra: compared the migration's least/middle/greatest expression with a string sort of `lpad(n,3,'0')` for all n in 0..999 — 0 mismatches.

### Acceptance criteria
- [x] Buying 581 stores `number = 581`, `digit_set = '158'`; response, "My tickets" and results show 5 8 1 — evidence: `buy.db.test.ts` "stored as entered with sorted digit_set: 581 -> 581 / '158'; 105 -> 105 / '015'; 51 refused as same" (response `["105","581"]`, rows `{105,'015'},{581,'158'}`); "replay returns the entered numbers"; `state.db.test.ts` "any_order ticket stored as 581 reads \"581\" in myTickets and in my results"; `src/server/lottery/buy.ts:249-296`.
- [x] Reordered duplicate still 422 `number_taken`; settlement unchanged — evidence: existing buy.db any_order held / same-request / parallel tests green; `planPurchase` still keys on `canonicalNumber` (`src/lib/lottery/buy-plan.ts:23`); `conflictKind` still maps `lottery_tickets_org_draw_member_digit_set_key` (`buy.ts:54-55`); new `settle.db.test.ts` "ticket stored as entered (581 / '158') wins 3 against drawn 158; 105 / '015' is won_2" green.
- [x] DB refuses a digit_set that is not the sorted digits of number; existing sorted rows stay valid — evidence: `schema.db.test.ts` "tickets on any_order: digit_set must be the sorted digits of number…" (accepts 10 shapes incl. leading zeros and repeats, refuses 581/'581', 581/'159', 158/'185', 500/'500', 15/'15', 15/'abc'); 581 after 158 → 23505 `lottery_tickets_org_draw_member_digit_set_key`; schema:check stage 47; exhaustive 0..999 SQL check above.
- [x] Buy sheet keeps picked order; adding 158 over held/slip 581 refused naming 5 8 1 — evidence: `picker.test.ts` "addToSlip any_order: keeps the picked order; …"; `LotteryBuySheet.test.tsx` "same-set refusal shows 'Same as 5 8 1'…"; `src/lib/lottery/picker.ts:123-130`; screenshot `work/tickets/SIM-253/screenshots/buy-sheet-same.png` (slip 5 8 1, "Same as 5 8 1.").
- [x] Spec §4, GAM-03, GAM-05, OQ-303 updated; D228 recorded — evidence: `docs/spec-v1.md:180, 3601-3602, 3624, 3672-3673, 5124`, change-log row at 5230; `work/decisions.md` D228 row.

Ming verification after merge (carry into the PR): after deploy, buy e.g. 581 on the live `any_order` draw; slip, "My tickets" and the result after the draw show 5 8 1. Tickets bought before the deploy keep showing sorted (expected). Deploy order: migration before the new image.

### Issues
None.

Scope: every changed code/doc file is in the plan's file list. Workflow files (`work/backlog.md`, `work/ming-todo.md`, `work/runs/vm.jsonl`, consult files, plan, ticket, impl-log) are orchestrator bookkeeping. The only High path touched (`db/migrations/20261218090000_lottery_ticket_entered_order.sql`) is named in the plan and the plan was approved (M-253).

### Rules (CLAUDE.md)
No violations found.
- R1: `picker.ts` stays pure lib; `check:layers` clean.
- R2: new forward-only migration; the applied `20261217160000_lottery_any_order.sql` is untouched. Expand-safe: the previous image writes sorted numbers with `digit_set = lpad(number)`, which equals the sorted digits, so it passes the new check. Header and README carry the rollback note and deploy order.
- R6/R7: no query or refusal path changed.
- R5: new logic covered by unit and DB tests.

### Blockers from review agents
None (to be filled by the orchestrator from `security-review.md` if any).

### Nits (do not block)
- `src/server/lottery/buy.ts:253` — the local `sorted` now means "entered numbers ordered ascending"; a name like `numbersAsc` would read better.
- `docs/spec-v1.md:3602` and `:3672` — the edited lines are not re-wrapped to the surrounding ~120-column width.
- The plan's separate "051 after 105" test was folded into the first buy test (`51` refused); impl-log notes this. Coverage is equivalent.

### Follow-ups (out of scope)
- `lottery_tickets_org_draw_member_number_key` is now redundant on `any_order` draws (the digit-set key is stricter); a later contract migration could make it partial to `exact` draws if ever useful.
