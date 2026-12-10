# Consult — software-architect — SIM-194 (2026-12-10)

SIM-194 architect consult, code side (read-only)

## Findings
1. The list already exists in half-form. `src/lib/points/sources.ts:2-12` has `POINTS_SOURCES`, and `:24-26` defines `EARNING_SOURCES` as "everything except purchase". Nothing in `src/` or `scripts/` imports `EARNING_SOURCES` apart from its own test (`src/lib/points/sources.test.ts:14-18`). Every real filter hard-codes the rule instead.
2. Places that hard-code purchase as special:
   - Balance: `src/server/points/balance.ts:24-25`, `source <> 'purchase'` in two places (earned all time, earned this month). The doc comment at `:10-11` says the same.
   - Ranking: `src/server/points/ranking.ts:42`, `source <> 'purchase'`.
   - `canReverse`: `src/ui/points/history-format.ts:54-58`, `amount > 0 && source !== "purchase" && source !== "reversal"`. **Real bug once the sources exist:** `music_refund` is positive, so this would show a Reverse button on refund rows.
   - Server reversal guard: `src/server/points/reversals.ts:60`. It is not in the ticket's file list, but it must change too. If it doesn't, reversing a music row (a refund in practice) gets past the 422 `not_reversible` check and only fails in the DB trigger with a 23514. That becomes an unhandled error or 500 instead of a domain refusal.
   - DB trigger: `db/migrations/20261209120000_points_ledger.sql:60`, `r.source in ('purchase','reversal')`. The new migration must `create or replace` the function with the music sources added (OQ-204).
   - Sign check: same file `:33-34`. Partial index: `:49-50` (`where source <> 'purchase'`).
   - schema-check: `scripts/schema-check.mjs:3408` (`neg` = purchase or reversal), the constraint list at `:3457-3477` (no new constraint name is needed if the checks keep their names), and the reversal-of-purchase case at `:3626-3634`. It's a `.mjs` file and can't import the TS list, so it needs its own literal list.
   - Tests that will break or need extending: `src/lib/points/sources.test.ts:7` reads the source list from the hard-coded file `20261211110000_points_checkin_rule.sql` and has to point at the new migration. `src/server/points/points.db.test.ts:26` (`NEGATIVE`) and `:232` loop over `POINTS_SOURCES` with that sign map, so music sources get the wrong sign unless `NEGATIVE` comes from the new list. `history.db.test.ts:50` uses the same sign rule.
   - Copy: `src/ui/copy/points.ts:119-129` `sources` is an untyped object literal. `sourceLabel` (`history-format.ts:32-34`) casts it to `Record<string,…>` and falls back to "Other". The guard at `src/ui/points/history-format.test.ts:44` only checks that the label isn't empty, so a missing music label would still pass as "Other".
3. Own cross-org total: `src/lib/points/cross-org.ts:23-28` just adds up each org's `earnedAllTime` from the server. It has no source logic, so fixing `balance.ts` fixes it. No change needed.
4. There's a precedent for putting a constant list into SQL: `src/server/points/history.ts:28` (`WORK_DATE_LIST` built from `WORK_DATE_SOURCES`, as trusted literals).
5. The previous image keeps working on the new schema. Its `sourceLabel` shows "Other" for unknown sources. Its `canReverse` would offer Reverse on `music_refund`, but music rows only appear once SIM-195 ships, and by then the new image is running. The DB trigger refuses it in any case.

## Recommendations
- R-1 (spec "Not earnings"; AC4): in `sources.ts`, add the four sources to `POINTS_SOURCES` in the same order as the new SQL check. Then add:
  - `SPEND_SOURCES = ["purchase","music_upload","music_queue","music_skip"]` (negative)
  - `NOT_EARNED_SOURCES = [...SPEND_SOURCES, "music_refund"]`
  - `NOT_REVERSIBLE_SOURCES = [...NOT_EARNED_SOURCES, "reversal"]`
  - `EARNING_SOURCES` = `POINTS_SOURCES` minus `NOT_EARNED_SOURCES`
  - a `NEGATIVE_SOURCES = [...SPEND_SOURCES, "reversal"]` helper for tests and the sign map
  
  Name the list by what it means ("not earned"), not "spend": `music_refund` is positive, so calling it a spend source misleads whoever writes the next filter.
- R-2 (AC4 + index note): the SQL filter should be a literal built from the constant, like `history.ts:28`, e.g. `source not in ('purchase','music_upload',…)`. Never pass it as a bound `$n::text[]`. Postgres can prove the partial-index predicate `source <> 'purchase'` from `source <> ALL(constant array)`, but with a parameter it can't on a generic plan. Keep the existing index unchanged, as the ticket says, and run EXPLAIN in `test:db` for both the ranking and the earned-month query. If the planner ever disagrees, the cheap fallback is `source <> 'purchase' and source not in (…)`. Export one `NOT_EARNED_SQL` string from a shared spot (`src/lib/points/sources.ts` works, it's pure) and use it in `balance.ts` and `ranking.ts`.
- R-3 (OQ-204, AC2): make `canReverse` and `reversals.ts:60` both use `NOT_REVERSIBLE_SOURCES` (add it to the plan's file list). The server answer stays 422 `not_reversible` (R7), and the DB trigger is the backstop. Unit test: `canReverse` is false for every music source, including a positive `music_refund`.
- R-4 (AC1): migration. Keep `checkin` (the note at `20261211110000_points_checkin_rule.sql:8-9`). New sign check: negative for `NEGATIVE_SOURCES`, positive for everything else, `music_refund` included. Make the trigger the single `create or replace function points_ledger_before_insert` with the full non-reversible list, and update the `raise` message. Keep constraint names as they are, so `schema-check.mjs:3457` needs no new names except, optionally, a new settings price check (name it e.g. `points_settings_music_prices_check` and add it to `wantConstraints`).
- R-5 (AC5): in `schema-check.mjs`, add a literal `NEG` list at `:3408`. Add cases: each music source with the wrong sign is refused (`points_ledger_sign_check`); each with the right sign inserts; reversing each music row is refused (`points_ledger_reversal_rule`); price defaults are 1/1/2; 0 is accepted; -1 and 1001 are refused.
- R-6 (copy): add four labels to `pointsCopy.sources`. To make the compiler catch a missing one, type it as `satisfies Record<PointsSource,string>` (`src/ui` → `src/lib` import is allowed under R1). Also tighten `history-format.test.ts:44` to assert the label isn't `otherSource`.
- R-7 (R5): point `sources.test.ts` at the new migration file, or better, at the newest migration that contains `points_ledger_source_check`, so the next widening doesn't break it again. Add tests that `EARNING_SOURCES ∩ NOT_EARNED_SOURCES = ∅`, that their union equals `POINTS_SOURCES`, and that `reversal` is earning.

## Risks
- The partial-index predicate isn't proven (perf only, results stay correct). Cover it with the EXPLAIN test in R-2.
- If `reversals.ts:60` isn't changed, a 23514 from the trigger surfaces as a 500 on a music row (R7 and error mapping).
- Order drift between `POINTS_SOURCES` and the SQL check. The parsing test catches it only if it reads the new file.
- Dropping and re-adding the CHECK constraints takes an ACCESS EXCLUSIVE lock and rescans the ledger. It's fine at current size with `lock_timeout = '5s'`, as SIM-191 did. `NOT VALID` + `VALIDATE` is optional.

## Open questions
- Is `reversals.ts` in SIM-194 scope? I recommend yes: it's the same "treats purchase specially" rule, one line, and needed for R7. Otherwise it should be logged as a follow-up before SIM-195.
- Should the settings DTO and readers (`readPointsSettings`) learn the three price columns now or in SIM-197? I'd say SIM-197, and SIM-195 reads them. SIM-194 is schema plus filters only (R4).
