# SIM-214 security review

## SIM-214 security review: PASS with 2 should-fix items (no blockers)

**I did not write `work/tickets/SIM-214/review-security.md`.** I only had read access in this session (Read, Grep and Glob; no Write and no Bash). The full text for the file is below; please save it as-is. Without Bash I could not run `git diff origin/main...HEAD`, so I reviewed the files in the worktree directly. I also did not run any check commands.

Files read:
- `/home/user/wt-SIM-214/db/migrations/20261216110000_lottery_schema.sql`
- `/home/user/wt-SIM-214/scripts/schema-check.mjs` (lines 10-39, 5665-5705, plus greps)
- `/home/user/wt-SIM-214/src/lib/points/sources.ts`
- `/home/user/wt-SIM-214/src/server/lottery/schema.db.test.ts` (greps)
- `/home/user/wt-SIM-214/src/server/db/pool.ts`
- `/home/user/wt-SIM-214/src/server/points/auto.ts`
- `/home/user/wt-SIM-214/work/tickets/SIM-214/plan.md`

---

```markdown
# SIM-214 security review (AI-generated code auditor)

Scope: db/migrations/20261216110000_lottery_schema.sql, scripts/schema-check.mjs (stage 6 / §45),
src/lib/points/sources.ts, src/server/lottery/schema.db.test.ts. Read-only static review; the checks were not run
by this reviewer.

Verdict: PASS. No blockers; 2 should-fix items (DB-level integrity of money and commit-reveal rows).

## Findings

### 🔴 Blocking
None.

### 🟡 Should-fix

1. **`lottery_draws` has no guard, so the commit-reveal values can be changed after commit**
   (migration:50-93; plan A8).
   - Risk: `number`, `salt` and `commitment` can be updated while a draw is open, after tickets are sold. A settled
     draw can be changed or put back to `open` by nulling the result columns (result_check allows it). A draw with no
     tickets can be deleted or truncated. The published commitment is only meaningful if the DB keeps it fixed, and
     this is the only migration that can add that cheaply (A7: later tickets need no migration). A bug in SIM-215
     (for example a settlement UPDATE that sets `number`) or a direct DB write would silently break the
     commit-reveal promise in GAM-02 and GAM-07.
   - Fix (same pattern as `lottery_tickets_guard`): add `lottery_draws_guard()`, BEFORE UPDATE OR DELETE plus BEFORE
     TRUNCATE. Allow only an UPDATE where `old.status = 'open' and new.status = 'settled'` and
     `(to_jsonb(new) - '{status,jackpot,winning_ticket_count,prize_per_ticket,remainder_out,settled_at}'::text[])
       = (to_jsonb(old) - same list)`.
     Raise anything else as 55000 `lottery_draws_append_only`. Add DB tests: changing number, salt or commitment on
     an open draw is refused; settled → open is refused; delete and truncate are refused; open → settled still works.
     Update §45 and the README bullet.
   - If Ming keeps A8 as it is, record it in decisions.md as an accepted risk.

2. **A ticket is not tied to a matching `lottery_ticket` debit** (migration:104, 110).
   - Risk: `lottery_tickets_ledger_fkey (org_id, ledger_id)` checks only the org. The DB accepts a ticket whose
     `ledger_id` points at:
     - another member's row,
     - a row from another source, including a positive `grant` or `lottery_prize` row (a free ticket that still
       wins a real `lottery_prize`),
     - a row whose amount ≠ -price_paid,
     - a row whose `ref` ≠ ticket id.
     Spec §4 (line 174) says "each ticket has one `lottery_ticket` ledger row (ref = ticket id)", but only SIM-217's
     engine enforces it. For a table that pays out cookies, the DB should back this up, as it already does for the
     ledger sign and reversal rules.
   - Fix (pick one):
     - (a) Add a BEFORE INSERT trigger on `lottery_tickets`. It selects the ledger row by (org_id, ledger_id) and
       raises 23514 `lottery_tickets_ledger_match` unless `source = 'lottery_ticket'`,
       `member_id = new.member_id`, `amount = -new.price_paid` and `ref = new.id::text`. This needs no new index on
       `points_ledger`.
     - (b) Use a composite FK `(org_id, member_id, ledger_id)` onto a new unique key
       `points_ledger (org_id, member_id, id)`. This covers the member only, adds an index build on a large table
       and still needs (a) for source and amount.
   - With either fix, add DB tests for a wrong member, a wrong source (a `grant` row) and a wrong amount.

### 🟢 Verified / notes

- **R6, org isolation.** Every new table has `org_id`. Each PK, unique key and index leads with `org_id`. All three
  ticket FKs are composite `(org_id, …)` with NO ACTION, so the DB refuses a ticket on another org's draw, member or
  ledger row. The kiosk partial unique index is per org. `lottery_settings.updated_by` has no FK on purpose (D86).
  I found no cross-org reads.
- **Ticket guard.** UPDATE, DELETE and TRUNCATE raise 55000. Only `active → won|lost` with every other column
  unchanged passes (the `to_jsonb` diff). `won ↔ lost` and `active → active` are refused. `TRUNCATE … CASCADE` from
  members, draws or points_ledger also fires the statement trigger. Referenced draws, members and ledger rows cannot
  be deleted (FK, and the ledger is append-only).
  - Same accepted limit as the ledger (README:259): the table owner (the `simap` role that runs migrations) or a
    superuser can `disable trigger` or set `session_replication_role = replica`. If the app connects as the owner
    role, a runtime role without ownership would close this. Follow-up, not this ticket.
- **Ledger signs.** `lottery_ticket` must be < 0 and `lottery_prize` must be > 0; zero is refused by both branches.
  So a positive "ticket" cannot mint cookies and a negative "prize" cannot drain them.
  - `points_ledger_before_insert` refuses a reversal of either source (23514 `points_ledger_reversal_rule`). A
    reversal without `reverses` is still caught by `points_ledger_reversal_check`.
  - `points_ledger_org_member_source_ref_key` makes one debit per ticket (ref = ticket id) and one prize per member
    per draw (ref = draw id). That matches "one number per member per draw" (only one winning ticket per member).
  - The 13 old sources and their signs are unchanged.
  - `sources.ts` puts both lottery sources in NOT_EARNED and NOT_REVERSIBLE. `lottery_ticket` is in SPEND and
    NEGATIVE; `lottery_prize` is not.
- **Commitment strength.** The salt must be at least 16 bytes (128 bits), so the 1000 possible numbers cannot be
  brute-forced from the published SHA-256 commitment. The commitment is fixed at 32 bytes.
- **Defaults are safe.** `enabled` defaults to false and a missing row means off. Ranges are bounded and every amount
  stays under 99,999,999, so the 32-bit integer cannot overflow. The split check casts to bigint.
  `show_winner_names` defaults to on, as decided in OQ-265 (a privacy choice already made, not a defect).
- **R3, secrets.** I found no secret values in the migration, tests or schema-check. Test draws use `Buffer.alloc(16)`
  salt, a zero commitment and a fixed number. Neither the tests nor schema-check print `number`, `salt` or
  `DATABASE_URL`: schema-check prints only "DATABASE_URL is not set" and pass/FAIL step names, and its refusal message
  is the guard's message, not the URL. The header warns never to `select *` or log the two secret columns. The
  existing server logging (`pool.ts`, `points/auto.ts`) logs only `code` and `constraint`, never `err.detail`.

## Follow-ups (out of scope)

- **SIM-215 (R3, GAM-07).** When an insert or update on `lottery_draws` violates a check, Postgres puts the whole row
  in the error DETAIL ("Failing row contains (…)"), including `number` and `salt`. The same text goes to the
  Postgres server log at the default `log_min_error_statement`. The draw engine must log only
  `{event, code, constraint}`, never `err.detail` or `err.message`, and must not send the error to clients. Consider
  setting `log_min_error_statement`, or checking the server log policy, for the shared mmlabs Postgres.
- **SIM-215.** Select explicit columns from `lottery_draws`; only after `draw_at` may `number` and `salt` appear in
  any read model or API.
- **SIM-215.** The DB does not limit the `lottery_prize` amount (ref is text, with no FK to a draw and no link to
  `prize_per_ticket`). The settlement must pay exactly `prize_per_ticket`, under the lock and in one transaction with
  the draw update.
- **OQ-273.** Lottery rows cannot be reversed, so a wrong prize can only be corrected by other means (for example an
  Admin action). Document the operational path.
```

---

The two should-fix items are both gaps between what the spec promises and what the DB enforces:
- `lottery_draws` has no guard, so `number`, `salt` and `commitment` can be changed after tickets are sold, a settled draw can be reopened, and a draw with no tickets can be deleted.
- A ticket's ledger link checks only the org. The DB does not check member, source, amount or ref, so a ticket could be backed by a positive `grant` row and still win a real prize.

The first conflicts with plan A8, where `lottery_draws` gets no guard on purpose. Fixing it, or recording A8 as an accepted risk in decisions.md, is Ming's call.

Everything else you asked about holds up:
- **Org isolation:** all keys and FKs lead with `org_id`.
- **Ticket guard:** update, delete and truncate are refused, including truncate cascading from other tables.
- **Ledger signs:** a positive ticket or a negative prize is refused, as is a reversal of either.
- **Secrets:** nothing prints the secret columns or `DATABASE_URL`.
- **Defaults:** lottery is off by default.

For SIM-215, the main follow-up: when a write breaks a check on `lottery_draws`, Postgres puts the whole row in the error detail, including `number` and `salt`. The draw engine must never log that detail.

Round 2 (reviewer, 2026-12-16, HEAD d9f66b9d): 🟡 item 2 (ticket tied to its debit) is RESOLVED (`lottery_tickets_before_insert`, migration:171-184, tested). 🟡 item 1 (draws guard) is resolved for its security intent (number/salt/commitment fixed, no settled changes, no delete/truncate), but the open -> settled clause (migration:153-158) also refuses carry_in/seed_added, which SIM-215 plan step 4 writes in its settle UPDATE; see review.md Round 2 Issue 1 (REWORK).
Round 3 (reviewer, 2026-12-16, HEAD 4733f137): 🟡 item 1 RESOLVED. The open -> settled clause now also excludes carry_in/seed_added (migration:154-160), so SIM-215's settle UPDATE passes; number, salt and commitment stay immutable in every allowed transition (refusals tested in schema.db.test.ts and schema-check §45); settled rows, delete and truncate are still refused. Both items resolved; no open security findings.
