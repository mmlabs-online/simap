## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed commit 10500f60 on `ticket/SIM-214` against `origin/main` (no newer migration on `origin/main`; latest there is
`20261216100000_points_limits_weekly.sql`, so `20261216110000` is the next free timestamp).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2371 files, no violations".
- `pnpm test` — exit 0, Tests 9741 passed | 7 skipped (9748).
- `pnpm test:db` (local DB) — exit 0, Test Files 83 passed (83); Tests 1309 passed (1309).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, 649 `pass:` lines, 0 FAIL, "schema check ok"; includes "1 later run applies
  lottery_schema" and 61 section-45 lines.
All match the impl-log numbers.

### Acceptance criteria
- [x] 1 One forward-only migration, no `begin`/`commit`/`concurrently`, header with R2, previous-image, pre-check,
  secrets, later-widening and rollback notes — evidence: `db/migrations/20261216110000_lottery_schema.sql:1-25`,
  `:27` (`lock_timeout`); grep for begin/commit/concurrently/ticket_cap finds nothing in SQL statements; migrate:smoke
  and schema-check "1 later run applies lottery_schema".
- [x] 2 Previous image keeps working — evidence: source check `:268-270` is the SIM-194 list
  (`20261211120000_points_music_costs.sql:13-15`) plus the two lottery sources; sign check `:272-276` keeps every old
  source on its side (lottery_ticket added to both negative lists only); `points_ledger_before_insert` diff vs
  `20261211120000_points_music_costs.sql` differs only in the refused list (`:288-289`); kind check `:141-151` equals
  `20261211090000_kudos.sql:53-61` plus `lottery_result`; `map_items_seed` `:154-251` diffed against
  `20261209140000_map_items_decor.sql`: only the added `kiosk.lottery` row (`:169`) differs. Previous image cannot
  place the kiosk: `save.ts:158-171` builds specs with `catalogSpecs`, and `customItemSpec`
  (`src/lib/sprites/item-spec.ts:185`) returns null for a non-`custom.*` key without a registry spec, so the save
  refuses `layout_unknown_sprite`. schema-check §45 "all 13 old sources accepted with the right sign", "every previous
  kind still accepted", "rows written by the previous image survive".
- [x] 3 Settings checks/defaults, no `ticket_cap` — evidence: migration `:31-46`; `schema.db.test.ts:137-216`
  (incl. `:157` information_schema check); schema-check §45 settings lines and "no ticket_cap column and no cap check".
- [x] 4 Draw checks, ceilings, unique keys, two open draws allowed, no one-open-draw index — evidence: `:50-93`
  (only a non-unique partial index at `:93`); `schema.db.test.ts:219-400`; schema-check §45 draw lines.
- [x] 5 Ticket checks, unique keys, guard — evidence: `:96-119`, guard `:124-138` (nested `if`, `to_jsonb(...) -
  'status'` comparison, TRUNCATE statement trigger); `schema.db.test.ts:402-529`; schema-check §45 guard lines.
- [x] 6 One placed kiosk per org, incl. concurrent race and move — evidence: `:263`; `schema.db.test.ts:608-685`;
  schema-check §45 kiosk lines.
- [x] 7 R6: org_id on every table, every PK/FK/unique leads with org_id, composite FKs — evidence: `:42`, `:72-74`,
  `:108-114`; `schema.db.test.ts:531-578`; schema-check §2 catalogue checks pass and §45 "another org's draw / member
  / ledger row refused (23503)".
- [x] 8 Ledger widened, reversal refused, spend-only accounting — evidence: `src/lib/points/sources.ts` diff
  (`SPEND_SOURCES` + `lottery_ticket`, `NOT_EARNED_SOURCES` + `lottery_prize`); `sources.test.ts` binds TS lists to the
  latest SQL; `points.db.test.ts › lottery sources (db)`, `ranking.db.test.ts › lottery rows in the ranking (db)`,
  `reversals.db.test.ts › reversePoints lottery rows (db)` all green.
- [x] 9 Kind `lottery_result` — evidence: `:141-151`; `schema.db.test.ts:687-700`; `notifications.test.ts:354-358`
  exemption with comment naming the owner ticket.
- [x] 10 Kiosk seed + backfill + name clash — evidence: `:154-260`; `sql-sync.test.ts` new tests (latest seed minus
  kiosk = `LIBRARY_ITEMS`, kiosk right after `door`, backfill = `[KIOSK_ROW]`); schema-check §11 counts 85 and §45
  "a name clash gets (built-in) and the renamed row stays".
- [x] 11 README bullet — evidence: `db/migrations/README.md:404-424`.
- [x] 12 All checks green — see Checks.

Test exemptions for SIM-218 are documented in the code (`map-items.db.test.ts` `SEEDED_AHEAD` comment,
`layout.db.test.ts:570`, `custom-items.db.test.ts:451`, `sql-sync.test.ts` `KIOSK_ROW` comment) and in plan A6 /
impl-log Follow-ups.

Ming verification after merge (not verified here; carry into the PR):
- Take the pre-release DB backup before the release carrying this migration.
- Run the kiosk name-clash pre-check on production (expected no rows):
  `select org_id, name from map_items where device_type_key(name) in ('kiosk lottery', 'kiosk lottery (built-in)');`
- After deploy: the app behaves as before (no lottery UI; the palette does not show the kiosk until SIM-218).

### Issues
None.

### Scope
Every changed file is in the plan's file table (plus `ticket.md` claim/notes and the consult/plan/impl-log work
files). The `scripts/schema-check.mjs` §33 truncate change (adds `lottery_tickets` so Postgres does not refuse 0A000
before the ledger guard) is inside a listed file and justified in impl-log. No unlisted High path changed.

### Rules (CLAUDE.md)
No violations found. R1: no import changes outside tests and `src/ui/copy/points.ts` (lib-only type). R2: expand-only,
supersets only, previous image verified. R3: no secrets; tests use zero buffers for commitment/salt. R4: inside plan.
R5: checks green, new logic tested. R6: composite org keys throughout. R7: no routes.

### Blockers from review agents
None.

### Nits (do not block)
- `schema.db.test.ts:674-685` ("other sprite keys … unaffected") relies on the inserts not throwing; an explicit
  count assertion would make the intent clearer.
- The race test uses the shared `waitForLockWait`, which counts any lock wait in the database; an existing pattern,
  fine while db test files run serially.

### Follow-ups (out of scope)
- SIM-218 removes the `SEEDED_AHEAD` / `+1` / `total - 1` / `KIOSK_ROW` exemptions (plan A6).
- The ticket that first writes `lottery_result` (SIM-215) adds it to `NOTIFICATION_KINDS` and removes the
  `notifications.test.ts` exemption.
- Spec §4 LotteryTicket row (`docs/spec-v1.md:174`) still reads "at most 500 tickets per draw"; OQ-257/D210 (i) say
  500 per member per draw. Worth a wording fix in the spec.

## Round 2 — 2026-12-16 (rework d9f66b9d, security items)
Verdict: REWORK

### Checks (run by reviewer, HEAD d9f66b9d)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "2371 files, no violations".
- `pnpm test` — exit 0, Test Files 935 passed | 1 skipped; Tests 9741 passed | 7 skipped.
- `pnpm test:db` (local DB) — exit 0, Test Files 83 passed (83); Tests 1316 passed (1316).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, 654 pass lines, 0 FAIL, "schema check ok".
All match impl-log "Rework 1".

### Acceptance criteria
- [x] Round 1 criteria still hold — all checks green; the rework touches only the migration (new 4b/4c blocks and header),
  README bullet, §45 of schema-check and schema.db.test.ts.
- [x] Debit tie (security item 2) — `db/migrations/20261216110000_lottery_schema.sql:171-184`: BEFORE INSERT reads
  `points_ledger` by `(org_id, ledger_id)` and raises 23514 `lottery_tickets_ledger_match` unless source
  `lottery_ticket`, same member, `amount = -price_paid`, `ref = new.id::text`. Types: `points_ledger.ref` is
  `text not null`, `member_id uuid not null`, `amount integer not null` (`20261209120000_points_ledger.sql:15-18`), so
  every `<>` is non-null and the `not found` branch covers a missing row; `uuid::text` is lowercase canonical, the same
  form SIM-217 writes (`x.id::text` from `uuid[]`, SIM-217 plan step 4f). Not bypassable: the only later write path,
  UPDATE of `ledger_id`, is refused by `lottery_tickets_guard`, and ledger rows are append-only. SIM-217 order (ledger
  insert, then tickets in the same transaction) sees its own rows, so it works; SIM-215's `buyTicket` fixture uses the
  same order. Tests `schema.db.test.ts` "ticket debit tie" (other member, grant row, amount 9, wrong ref, unknown ledger
  id) pass.
- [ ] Draws guard (security item 1) is compatible with SIM-215's planned settlement — FAILED, see Issue 1. Otherwise
  correct: delete and truncate refused (`:164-167`), settled never changes, settled -> open refused, number/salt/
  commitment/draw_at/draw_no/ticket_price/opened_at fixed on an open draw (tests `schema.db.test.ts:410-470`);
  comparisons are jsonb equality, so NULL-safe.

### Issues
#### Issue 1 — 🔴 blocker — draws guard refuses SIM-215's planned settle UPDATE
- **Where**: `db/migrations/20261216110000_lottery_schema.sql:153-158` (open -> settled clause); tests
  `src/server/lottery/schema.db.test.ts:442` and `scripts/schema-check.mjs:6053-6055` assert the conflicting rule.
- **Expected**: the guard allows every write SIM-215 plans on `lottery_draws`. SIM-215 plan step 4
  (`/home/user/wt-SIM-215/work/tickets/SIM-215/plan.md:305-307`) settles each due draw with
  `update lottery_draws set status = 'settled', jackpot, winning_ticket_count, prize_per_ticket, remainder_out,
  settled_at = $t, carry_in, seed_added (chain values for index ≥ 1) … and status = 'open'` — catch-up chains (a draw
  opened with provisional 0/0 while its predecessor was unsettled, A3) change `carry_in`/`seed_added` in the same
  statement as open -> settled. Step 5 (`:322-323`) is the open -> open refill the rework matched; step 4 was missed.
- **Actual**: open -> settled with `carry_in` changed raises 55000 `lottery_draws_append_only`; the test at `:442`
  even asserts this. SIM-215's catch-up settlement (two due draws) would fail every time.
- **Fix instruction**: in the open -> settled clause also strip `carry_in` and `seed_added` from both sides
  (`- 'carry_in' - 'seed_added'`), keeping number, salt, commitment and all other columns fixed. Update the 4b comment
  (`:142-145`), the README bullet (`db/migrations/README.md:413-416`, "six result columns" → result columns plus
  carry_in/seed_added) and impl-log guard rules. Change `schema.db.test.ts:442` and `schema-check.mjs:6053-6055` to
  assert open -> settled with `carry_in`/`seed_added` changed is **accepted**, and keep the `number = 8` refusal; add a
  refusal for `salt` or `commitment` changed together with settling. (Splitting SIM-215's UPDATE into two statements
  would also work, but SIM-215 is planned/approved as written; fix it here.)

### Changed existing tests (justified)
- Result-check tests now see 55000 (`schema.db.test.ts:305-323`): BEFORE row triggers fire before CHECK; the settled
  variants still reach `lottery_draws_result_check`. Justified.
- Member / other-org ledger / two-tickets-on-one-ledger now raise `lottery_tickets_ledger_match` instead of the FK or
  unique key (`:549-560`, `:655-673`): BEFORE trigger precedes FK/unique checks. The FKs and `_org_ledger_key` stay as
  defense. Justified.
- `price_paid = 0` case dropped (`:509-514`): unreachable since the debit of amount 0 fails `points_ledger_amount_check`.
  Justified; 1001 still covered.

### R2 previous-image safety
Unchanged: the migration is still expand-only (new tables, triggers on new tables, check widenings). The previous
image never touches `lottery_draws` / `lottery_tickets`. The migration is unmerged and unapplied, so the in-place edit
does not break "never edit an applied migration".

### Rules (CLAUDE.md)
No violations found (R1 no import changes; R2 as above; R3 no secrets; R4 rework stays inside the two audited items and
the round 1 nit; R5 green; R6 the ledger lookup is scoped by `new.org_id`; R7 no routes).

### Blockers from review agents
None. Security items: item 2 resolved; item 1 resolved in substance but introduces Issue 1.

### Nits (do not block)
- The open -> settled clause does not check `new.settled_at`/result values; `lottery_draws_result_check` covers that.

### Follow-ups (out of scope)
- Round 1 follow-ups still apply; the spec wording follow-up (§4 LotteryTicket "per member") is done in 554e74f6.

## Round 3 — 2026-12-16 (rework 2, 4733f137)
Verdict: PASS

### Checks (run by reviewer, HEAD 4733f137, local DB)
- `pnpm format:check` — exit 0, all matched files formatted.
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, 2371 files, no violations.
- `pnpm test` — exit 0, Test Files 935 passed | 1 skipped; Tests 9741 passed | 7 skipped.
- `pnpm test:db` — exit 0, Test Files 83 passed; Tests 1316 passed (1316). No failure seen in this run (the
  implementer's one-off 1/1316 flake did not reproduce).
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok", 0 fail lines; §45 draw guard lines all pass, including
  "open -> settled with carry_in and seed_added changed too accepted" and "open -> settled with number, salt or
  commitment changed too refused (55000)".

### Round 2 Issue 1 — resolved
- `lottery_draws_guard()` (migration:149-165): the open -> settled clause now strips `carry_in` and `seed_added` from both
  sides of the jsonb comparison, as instructed.
- Every UPDATE SIM-215 plans on `lottery_draws` (wt-SIM-215 plan.md Approach step 3.4 and 3.5; the task called these
  steps 4 and 5) passes the guard:
  - 3.4 settle: `set status = 'settled', jackpot, winning_ticket_count, prize_per_ticket, remainder_out, settled_at,
    carry_in, seed_added ... where status = 'open'` changes only the columns clause (b) excludes, so it is accepted
    (tested: `schema.db.test.ts` "open -> settled with the result columns (and a carry change) is accepted ..." and
    schema-check §45).
  - 3.5 refill: `set carry_in, seed_added ... where status = 'open'` matches clause (a) (already tested in Round 2).
  - 3.6 opens draws with INSERT, which the guard does not cover (trigger is `before update or delete`).
- Number, salt and commitment stay immutable: no allowed clause excludes them; refusals for each when combined with
  settling are tested (schema.db.test.ts:446-456, schema-check §45), and the open -> open refusals from Round 2 remain.
  A settled draw still cannot change; delete and truncate still refused.

### Regression check
- The diff `d9f66b9d..HEAD` touches only the migration guard and comment, the migrations README bullet, the two test
  files and impl-log. The one removed assertion (settle + `carry_in = 5` refused) was intentionally reversed to an
  acceptance and replaced by salt/commitment refusals. No other behaviour changed; all checks green.

### Acceptance criteria
- Unchanged from Round 2; all met with the evidence listed there, now with the settle-with-carry case covered.

### Rules (CLAUDE.md)
No violations found (R2: migration still expand-only, unmerged and unapplied, so the in-place edit is allowed; R4: the rework
stays inside the Round 2 issue).

### Blockers from review agents
None. Security items 1 and 2 are both resolved (review-security.md, Round 3 line).

### Nits (do not block)
- Round 2 nit stands: the open -> settled clause does not itself validate result values; `lottery_draws_result_check`
  covers that.

### Follow-ups (out of scope)
- Round 1 follow-ups still apply.
