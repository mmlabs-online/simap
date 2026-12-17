## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2513 files, no violations".
- `pnpm test` — exit 0, Test Files 993 passed | 1 skipped; Tests 10448 passed | 7 skipped.
- `pnpm build` — exit 0.
- `pnpm test:db src/server/lottery` (local Postgres 16) — exit 0, Test Files 5 passed; Tests 142 passed.
- `pnpm test:db` (full suite) — exit 0, Test Files 91 passed; Tests 1487 passed. (The implementer's last full run had 1 failure, since fixed; the full suite is now green.)
- `pnpm schema:check` — exit 0, "schema check ok", 0 FAIL lines; includes "1 later run applies lottery_any_order" and all 7 "47 …" checks.
- impl-log numbers match the reviewer's runs.

### Acceptance criteria
- [x] Forward-only migration in `db/migrations`; applies in `pnpm test:db`; `pnpm schema:check` passes. Evidence: the only migration change is the new file `db/migrations/20261217160000_lottery_any_order.sql` (`git diff --stat origin/main...HEAD -- db/migrations`: 1 file, +136). It is the newest migration. The full test:db suite is green, and schema:check is green, including "1 later run applies lottery_any_order".
- [x] Existing draws and tickets read as `exact` with a null digit set; the previous image's open, buy and exact settle still work (R2). Evidence: schema-check "47 stage 11 rows read exact …" and "47 stage 11 open draw settles with the previous image's SQL". In `schema.db.test.ts`, "previous image: open, buy and exact settle (verbatim SQL) still work" passes; its settle SQL matches `settle.ts:136-138` and `settle.ts:170-171` verbatim. `settle/buy/state/admin-settings.db.test.ts` and `src/test/db/lottery.ts` are unchanged and green.
- [x] Two tickets with the same digit set for the same member on an `any_order` draw are refused by the unique index, and `exact` draws keep unique (org, draw, member, number). Evidence: the "same member + digit set twice … -> 23505" and "exact: two tickets with the same number -> lottery_tickets_org_draw_member_number_key" tests pass. schema-check "47 unique digit-set key is (org_id, draw_id, member_id, digit_set)" passes.
- [x] Guards: a draw's match rule and 2-digit prize cannot change after opening, and `won_2` is reachable only from `active`. Evidence: tests "draw guard: match_rule and two_digit_prize frozen …" and "ticket guard: … won_2 -> lost, lost -> won_2, -> active … refused" (55000) pass. The guard bodies in migration l.61-81 and l.84-94 match the SIM-214 bodies plus only the planned changes.
- [x] The previous image cannot silently settle an `any_order` draw under the exact rule (DB test). Evidence: the test "previous image settle SQL on an any_order draw -> 23514 lottery_draws_any_order_settled; the transaction aborts, draw stays open, tickets active" passes. The second-layer test "previous image ticket settle on an any_order ticket -> 23514 lottery_tickets_digits_matched_check" also passes, as does schema-check "47 previous-image settle on an any_order draw refused".

Ming verification after merge (carry into the PR):
- At release, the `pnpm migrate` log shows `20261217160000_lottery_any_order` applied, and on production `select match_rule, count(*) from lottery_draws group by 1` returns only `exact`.
- Operations note for when SIM-236 ships: once any `any_order` draw exists, rolling back to a pre-SIM-235/236 image stalls that org's lottery (23514). Nothing is paid wrongly, and a roll-forward recovers it.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R2: expand-only, and no applied migration was edited.
- R6: the new columns are on org tables, the unique key leads with `org_id`, and the trigger lookup is scoped by `org_id` (migration l.106).
- R3: the trigger messages are fixed and carry no row data.
- R1/R7: no app code changed.
- R4: scope is fine. `work/ming-todo.md` (M-243 tick) and the `ticket.md` notes are the orchestrator's plan-approval bookkeeping (commit 209d2bc), not implementation changes.
- R5: the new logic has DB tests.

### Blockers from review agents
None.

### Nits (do not block)
- `lottery_tickets_digit_set_check` forces `digit_set = lpad(number::text, 3, '0')`. This makes `lottery_tickets_org_draw_member_digit_set_key` equivalent to the existing number key on `any_order` draws, so the AC3 test cannot show which key refuses the duplicate (accepted as plan A4 / Q5: the spec column and key are kept). No change needed.
- The extra `or status not in (...)` branch in `lottery_tickets_digits_matched_check` (migration l.126) is a documented deviation from the plan. It only makes an unknown status get reported by `status_check`, and it does not change which statuses are allowed.
- The "previous image" test opens and buys through the local `draw()`/`ticket()` helpers rather than the verbatim `settle.ts:242` / `buy.ts:252` SQL. The column lists are equivalent (neither names a new column), and the unchanged `src/test/db/lottery.ts`, which `settle/buy/state.db.test.ts` use, covers the verbatim shape.

### Follow-ups (out of scope)
- SIM-235: map both 23505 key names to `number_taken`.
- SIM-236: write 0/0 on the exact draws it settles, compute the total as bigint, and add the Ming rollback-stall step.
