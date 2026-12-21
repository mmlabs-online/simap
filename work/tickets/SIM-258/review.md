## Attempt 1 — 2026-12-21
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2593 files, no violations"
- `pnpm test` — exit 0; "Test Files 1023 passed | 1 skipped (1024); Tests 10984 passed | 7 skipped (10991)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` (local Postgres 16 system cluster, throwaway role/DB `rv_sim258`, dropped afterwards, cluster stopped) — exit 0; "Test Files 96 passed (96); Tests 1648 passed (1648)" (matches impl-log)
- `pnpm migrate` on that DB — applied `20261221100000_cookie_gifts`; `pnpm schema:check` — exit 0, "schema check ok", all 18 section 49 checks pass (incl. "49 a member of another org refused (FK)")

### Acceptance criteria
- [x] AC1 POST moves N cookies, one gift + `gift_sent` + `gift_received` + audit + notification, one transaction — evidence: `src/server/points/gifts.db.test.ts:67` (rows, ref, actor, reason, audit meta, notification, balances), `:147` (forced notification insert failure rolls back every row); service writes all inside one `withTx` (`src/server/points/gifts.ts:62-190`); route contract `src/app/api/points/gifts/gifts-route.test.ts:63`.
- [x] AC2 Refusals 409 `points_off`, 422 `self_gift`, 422 `not_found` (unknown, deactivated, left, removal pending, invitation id, other-org), 422 `not_enough_points`, 422 validation, no late 401/403 — evidence: `gifts.db.test.ts:169,177,189,204,229` (each asserts zero new rows); `src/lib/validate/gifts.test.ts:23-50` (NFC, code points, control chars, amount bounds); `gifts-route.test.ts:77,102`; R7 by reading: `route.ts` only returns 401/403 via `withAuth`, all refusals in `gifts.ts:73-126` precede the first write at `:129`.
- [x] AC3 Replay writes nothing and returns the first result; concurrent gifts never overspend — evidence: `gifts.db.test.ts:252` (200 after balance spent and recipient left), `:267` (other sender 409 `not_allowed`), `:283` (7+7 from 10: one 201, one 422, balance 3), `:294` (A->B / B->A no deadlock). Lock design checked: sender `for no key update` (same as `music-charge.ts:41`, unlock), recipient `for key share`.
- [x] AC4 `gift_received` earned + Top Hoa Hau; `gift_sent` not earned + Kẻ hủy diệt cookie — evidence: `ranking.db.test.ts` "earners: gift_received rows count with kudos; gift_sent does not; a reversal of a gift_received subtracts", "spenders: gift_sent counts as a spend", "richest: both balances change"; `gifts.db.test.ts:304`; `src/lib/points/sources.ts` (`gift_sent` in `SPEND_SOURCES` → NOT_EARNED/NEGATIVE/NOT_REVERSIBLE) with parity tests against the migration in `sources.test.ts`; `ranking.ts:43-44`.
- [x] AC5 Both histories name the other member and carry the message; R6 — evidence: `history.db.test.ts` gift case (own + Admin view, reverse direction for the other member, check-in row next to a gift, uuid cast guarded by CASE in `history.ts` HISTORY_GIFT_JOIN); every new SQL goes through `orgQuery` with `org_id = $1`; `gifts.db.test.ts:204` other-org recipient → `not_found`.
- [x] AC6 Unit + DB tests pass; forward-only migration, previous image keeps working — evidence: checks above; migration only adds a table/function/triggers and widens checks; `points_ledger_before_insert()` diffed against `20261216110000_lottery_schema.sql`: the only change is `'gift_sent'` in the refused list; notification kind list keeps all 19 previous kinds (parity test + schema check 49); header and `db/migrations/README.md` state previous-image and rollback behaviour.

Ming verification after merge (not verified here, carry into the PR):
- Manual run on a real org after deploy (two members; via API or after SIM-259): gift, then check both balances, both histories, the recipient's notification and the Top Hoa Hau / Kẻ hủy diệt cookie boards.
- Pre-release: DB backup before `pnpm migrate` on production (ledger checks widened under ACCESS EXCLUSIVE, `lock_timeout 5s`).

### Scope
All code files are in the plan's file list. `docs/spec-v1.md`, `work/decisions.md` (D233), `work/backlog.md`, `work/ming-todo.md`, `work/runs/vm.jsonl` and `work/tickets/SIM-259/ticket.md` come from the orchestrator's board/spec commit `b37572c` and the planning commits, not from the implementation commit `d1ad538`. High path touched: `db/migrations/20261221100000_cookie_gifts.sql` — named in the plan and approved by Ming (plan gate).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: validator and pure logic in `src/lib/**`, service starts with `import "server-only"`, only the route imports server code (`check:layers` clean). R2: one expand-only migration, no applied migration edited. R3: message not logged, not in audit meta (`gifts.ts:162-168`). R6: org-scoped queries, sender from token `sub`, recipient looked up in the scope org only. R7: see AC2. R5: checks green, new logic tested.

### Blockers from review agents
None (`security-review.md`: no blockers; one 🟡 about reversals of `gift_received` not refunding the sender, see Follow-ups).

### Nits (do not block)
- Plan "Tests to write" listed "a recipient's own unlock in parallel with an incoming gift both commit"; it is not in `gifts.db.test.ts`. The same lock pair (recipient `for key share` vs the recipient's own `for no key update`) is exercised by the A->B / B->A test at `:294`, so coverage is effectively there.
- The two-parallel-gifts test (`:283`) does not force a lock wait (`waitForLockWait` was optional in the plan); it passes whether or not the transactions actually overlap.
- `displayName: ""` for a recipient with a null display name in the response (`gifts.ts:96,182`); the history DTO uses `null` for the same case. SIM-259 may want one convention.

### Follow-ups (out of scope)
- Admin reversal of a `gift_received` row does not refund the sender (security review 🟡; plan Assumptions). Record in D233 / reversal copy, or a follow-up ticket to refuse it or write a matching refund.
- Gift cycles (A->B->A) inflate earned and Top Hoa Hau (accepted, D233); mention in the PR.
