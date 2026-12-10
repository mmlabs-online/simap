# Consult — database-optimizer — SIM-194 (2026-12-10)

Findings
- The source check was last set in db/migrations/20261211110000_points_checkin_rule.sql:12-14 by drop + add. It is a plain `source in (...)` list with 9 values, and `checkin` must stay (header, lines 7-9). The checkin migration did drop and re-add without `not valid`.
- The sign check is at 20261209120000_points_ledger.sql:33-34. Negative sources are `purchase` and `reversal`. Every other source must be positive. The new check needs music_upload, music_queue and music_skip negative, and music_refund positive.
- The trigger `points_ledger_before_insert` is at ledger.sql:52-69. The reversal rule at line 60 refuses a reversal when `r.source in ('purchase','reversal')`. Extend that list with the four music sources, using `create or replace function`. The trigger itself stays, because it binds by function name. Keep errcode 23514 and constraint `points_ledger_reversal_rule`, because src/server/points/reversals.ts:96 maps it to 422 `not_reversible`.
- Application code has its own copies of the "not reversible" and "not earned" rules, separate from the SQL:
  - reversals.ts:60 tests `purchase`/`reversal` by hand. It must use the shared list. Otherwise a music row would pass the app check, hit the trigger, and only get 422 through the defence path at line 96. The result is the same, but the app check should come first.
  - src/ui/points/history-format.ts:58 `canReverse` is hand-written.
  - src/server/points/balance.ts:24-25 and ranking.ts:42 use `source <> 'purchase'`.
  - src/lib/points/sources.ts:23-26 `EARNING_SOURCES` is derived from `POINTS_SOURCES`.
  - src/ui/copy/points.ts:128 has the source labels.
- Test files with the same hardcoded rule: src/lib/points/sources.test.ts:7 reads the checkin migration by file name and compares its list to `POINTS_SOURCES`. After the change this test would fail or go stale. Point it at the new migration, and have it pick the latest migration that defines the check. Other tests with it: points.db.test.ts:26 (NEGATIVE list), points.db.test.ts:252, history.db.test.ts:50, schema-check.mjs:3408, and history-format.test.ts:65.
- Prices: add 3 columns, `integer not null default 1/1/2`. Constant defaults mean no table rewrite. Use one named check per column, or one combined `points_settings_music_prices_check`, with `between 0 and 1000`. Note that the existing `points_settings_points_check` uses 1..1000, and these start at 0. schema-check.mjs:3457-3477 lists constraint names, so add the new name there plus a column/default check.

Recommendations
1. Migration `db/migrations/<ts>_points_music_costs.sql`, after 20261211110000. It runs in its own transaction, and the README (db/migrations/README.md:8) forbids begin/commit and `concurrently`. Contents:
   - `set local lock_timeout='5s'`.
   - Drop and add `points_ledger_source_check` with the 9 old values in the old order, then the 4 music sources appended. Appending keeps the sources.ts list order aligned. `not valid` and `validate` are not needed for this widening: existing rows satisfy a superset, and the table is small. If you still want it, use `add constraint ... not valid` followed by `validate constraint` in the same file. Validate takes only a SHARE UPDATE EXCLUSIVE lock, which is cheap.
   - Sign check: `source in ('purchase','reversal','music_upload','music_queue','music_skip')` implies amount < 0. Everything else, including `music_refund`, implies amount > 0.
   - `create or replace function points_ledger_before_insert()` with the longer refusal list. Update the error message text to "non-spend row".
   - The 3 price columns plus their check.
   - A header comment in the style of the checkin migration: expand-only, no rollback, and "any later widening must keep checkin and the music sources".
2. Index (the main risk). The partial index `points_ledger_org_month_member_idx ... include (amount) where source <> 'purchase'` (ledger.sql:49-50) would, after the change, also hold music_* rows. A new earned filter `source not in (5 values)` is still provably implied by the index predicate only in one direction: the query qual implies `source <> 'purchase'`, so the planner can use the index, but it then has to re-check `source`. `source` is not in the index columns or INCLUDE list, so the index-only scan degrades to a heap-fetching scan. Results stay correct. Two options:
   - (a) Create a new index with predicate `where source not in ('purchase','music_upload','music_queue','music_skip','music_refund')` under a new name. Then drop the old one. This is safe in one migration, because no index is needed for correctness. The previous image's `<> 'purchase'` queries lose index support, which is a slow path only; the previous image never sees music rows anyway until SIM-195 ships. Alternatively keep both until a contract migration. Dropping the old one is what makes the previous image slower, so choose deliberately. The new `create index` cannot be `concurrently` under this migrator, and takes a short SHARE lock while it builds. The table is small, so this is acceptable.
   - (b) Keep the old index and accept the heap fetch. The ticket (technical notes, line 50) says keep it; that is only valid if EXPLAIN confirms index use.
   I recommend (a), because the music refund and spend rows would otherwise bloat the earned scans. Whichever you choose, the DB test must run EXPLAIN. Use `set enable_seqscan = off` or insert enough rows, and use literal values in the query. A bound `$n::text[]` array parameter will not match the partial predicate. So either inline the list in SQL built from the shared constant, or write the same SQL literal in balance.ts and ranking.ts. Also check the EXPLAIN plan text for the index name. The planner proves `x <> ALL('{...}')` implies `x <> 'purchase'` only for constant arrays.
3. Shared list in sources.ts: export `SPEND_SOURCES = ["purchase","music_upload","music_queue","music_skip","music_refund"]` and set `EARNING_SOURCES` to everything else. `reversal` stays in the earned list, as sources.test.ts:17 requires. Add a derived `SPEND_SOURCES_SQL` or build the `not in` list from the constant with literals only, never user input. Add `NON_REVERSIBLE_SOURCES = [...SPEND_SOURCES, "reversal"]` for reversals.ts and `canReverse`.
4. Rule to confirm: a `music_refund` is a spend-side row (positive), so it counts in the spend balance but not in earned. A reversal is earned-side, which matches the existing behaviour. The balance code has to sum all rows for the spend balance, and the earned filter only for the earned figures.
5. schema-check.mjs: add the new constraint names, the 3 columns with defaults and the range refusal, the 4 sources with right/wrong sign, the reversal refusal for a music row, and the new index name. Update the check at line 3490, whose index count `=== 3` depends on the old index name being kept or replaced.

Previous-image compatibility
- The old image never writes a music source and never reads the new columns. Its settings `update` names its columns explicitly, so the new defaults stay untouched. Check that no old-image statement does `insert into points_settings` with positional values or `select *` into a strict mapper. The expand rule says the old image keeps working.
- If the app is rolled back to the old image after SIM-195 writes music rows, the old `source <> 'purchase'` filter would count `music_refund` (positive) as earned and would let music spends lower nothing. The old image also shows unknown sources in history. This is a rollback-only risk. Note it in the plan: do not ship SIM-195 until SIM-194 is live and stable.

test:db cases (points.db.test.ts, plus new tests in ranking/balance db tests)
- Each music source accepts the correct sign and refuses the wrong sign with 23514 `points_ledger_sign_check`: upload/queue/skip with +, refund with -. Existing sources, including `checkin`, still insert.
- A reversal pointing at each of the 4 music rows is refused with 23514 `points_ledger_reversal_rule`. Cover the refund row (positive) too, since the old rule only caught purchases.
- Price columns: defaults are 1/1/2 on a freshly inserted settings row. Values -1 and 1001 are refused. Values 0 and 1000 are accepted. A row inserted before the migration (the old row) also gets the defaults.
- Balance: after a mix of grant +10, purchase -3, music_queue -1, music_refund +1, the spend balance is 7, earned all time is 10 and earned this month is 10. The ranking shows no change from the music rows, and a member with only a music_refund does not appear in the ranking.
- EXPLAIN: the earned query uses `points_ledger_org_month_member_idx` (or the new name). Add a check for no seq scan, with a seeded table.
- Unit: `SPEND_SOURCES`, `EARNING_SOURCES`, the `canReverse` result for the music rows, and the sources.test.ts match against the new migration.

Risks
- Index drop or replacement affects the old image's query plans (see 2).
- The sources.test.ts regex reads one migration file by name (`[^)]*` stops at the first `)`), so it will be silently wrong if the new migration adds a second check.
- Hand-written source lists in the app code (reversals.ts:60, history-format.ts:58) can diverge from the shared constant. Replace them all and grep for `'purchase'` and `"purchase"` afterwards.
- Previously applied migrations must not be edited (R2). Only add the new file.

Open questions
- Do you want the old index dropped in the same migration, or kept until a contract migration?
- Should the price check allow 0 (free), and may SIM-197 change that? D182/D183 say 0-1000, so it does, as the ticket states.
- Should the `reason` check require a reason for `music_refund`? Not in the ticket, so the answer is no unless SIM-196 needs it.
- Does history UI need the music rows to be labelled spend vs earned (sign alone decides)?
