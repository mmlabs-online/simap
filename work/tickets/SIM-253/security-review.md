# Security review — SIM-253

## Attempt 1

**Verdict: PASS (security). No blockers and no should-fix items.**

(The auditor had no Bash and reviewed HEAD contents of the focus files against plan.md, plus `src/lib/lottery/match.ts`, `src/lib/lottery/buy-plan.ts`, `src/lib/validate/lottery-buy.ts`.)

### Findings

🟢 **Input reaching the SQL is server-derived and fully validated.** `src/server/lottery/buy.ts:249-254`
- `numbers` comes from `validateBuyTicketsBody`: only "000".."999" strings, 1..500 of them, distinct, exact keys (`src/lib/validate/lottery-buy.ts:22-26`).
- `digit_set` is computed on the server with `canonicalDigits(n)` (pads to 3 digits, `match.ts:3-9`). The client cannot supply it.
- Every query uses `$n` parameters through `orgQuery`, scoped by `org_id = $1` (R6). No string interpolation.

🟢 **Duplicate / "held" check is still enforced on the server, by digit set.** `src/lib/lottery/buy-plan.ts:23-27`
- `planPurchase` re-canonicalises both the request and the held rows (held read under the member lock at `buy.ts:219-224`), so 158 over a held 581, or 581 and 158 in one request, is refused with `number_taken` before any write.
- DB backstop `lottery_tickets_org_draw_member_digit_set_key` still applies. `conflictKind` (`buy.ts:48-59`) maps it to 422 (R7 holds).
- The client-side `addToSlip` change (`src/lib/lottery/picker.ts:115-130`) is cosmetic; bypassing the picker gains nothing.

🟢 **The arrays passed to `unnest` stay aligned.** `buy.ts:250-255, 280-283`
- `sorted`, `digitSets` and `ids` come from the same sorted `rows` array; `ledger_id` mapping is keyed by `ref = id` (`buy.ts:266`).
- A drift would be rejected by the new check (23514) and roll back.

🟢 **The migration is safe and the constraint is correct.** `db/migrations/20261218090000_lottery_ticket_entered_order.sql:15-27`
- `set local lock_timeout = '5s'`; drop and re-add in one transaction; same constraint name.
- `number` is smallint 0..999, so least / middle (sum − min − max) / greatest each give one digit; the result is always 3 chars (5 → "005", 50 → "005").
- Regex and ascending clauses kept; `[581,'581']` refused. Existing rows validate, no backfill; previous image writes sorted numbers which pass (R2). Forward-only.

💭 Ticket guard trigger unchanged: `number` / `digit_set` cannot change after insert.
💭 No secrets, env, auth wrapper, LLM call sites or new endpoints touched; `picker.ts` stays pure lib (R1).

### Follow-ups
- None security-relevant. Orchestrator to confirm from the real diff that nothing outside the plan's file list changed.
