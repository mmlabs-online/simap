# Security review — SIM-194

## Attempt 1
## Security review: SIM-194, attempt 1 (read-only)

**Verdict: no blockers (🔴 none).** All five areas you asked about pass: SQL injection, R6 org scoping, the reversal guard, the sign and trigger rules, and secrets. I could only use Read, Grep and Glob, so I did not run `git diff` or any checks. I compared the worktree files against the originals: the earlier migration `20261209120000_points_ledger.sql` and the `main` copies under `/home/user/simap/src/server/points/`. The check results quoted here come from `impl-log.md`; I did not re-run them.

### Findings

**🟢 SQL built from constants contains only fixed literals (no injection)**
- `/home/user/wt-SIM-194/src/server/points/balance.ts:7`: `NOT_EARNED_SQL` is built once at module load from `NOT_EARNED_SOURCES`, which is a constant subset of the `POINTS_SOURCES` `as const` tuple (`/home/user/wt-SIM-194/src/lib/points/sources.ts:2-16, 28-36`). No request value ever reaches it.
- It is used at `balance.ts:28-29` and `ranking.ts:25`. Every runtime value is still bound as `$n`.
- `sources.test.ts:91` asserts every source matches `/^[a-z_]+$/`, so a future source containing a quote would fail the tests.
- `/home/user/wt-SIM-194/src/lib/validate/points.ts` has no `source` field, so clients cannot choose a ledger source.

**🟢 R6 org scoping is unchanged**
- `balance.ts:30`, `ranking.ts:25/28` and `reversals.ts:43/67` still filter on `org_id = $1` through `orgQuery`.
- `RANKING_SQL` is exported only so the EXPLAIN test runs the same text. It adds no unscoped path.
- No new query reads or sums points across orgs (D161).

**🟢 The reversal guard cannot be bypassed**
- App check: `reversals.ts:61` uses `isNotReversible(original.source)`. The source comes from the locked DB row (`for update`), not the request, and the check runs before any write (R7). The refusal is 422 `not_reversible`, not 401/403.
- The replay branch at `reversals.ts:56-60` runs before this check. It is safe because it only returns a reversal row that already exists.
- DB backstop: `20261211120000_points_music_costs.sql:31-35` refuses any reversal whose target is `purchase`, `reversal` or one of the four music sources. The lookup is scoped by `org_id` (line 27).
- The other conditions (same member, whole amount, `earn_month` copied) match the original function body (old migration lines 52-69).
- A reversal without `reverses` is still refused by `points_ledger_reversal_check`.
- The TS list at `sources.ts:42` (`NOT_REVERSIBLE_SOURCES` = purchase, the three music spends, `music_refund`, reversal) is the same set as the trigger's list. `impl-log.md` says a parity test against the latest migration was added.
- The UI check `/home/user/wt-SIM-194/src/ui/points/history-format.ts:57` (`canReverse`) only hides the button. The server enforces the rule on its own.

**🟢 Sign and trigger rules are correct**
- Migration lines 18-20: `purchase`, `reversal`, `music_upload`, `music_queue` and `music_skip` must be negative. Every other source, including `music_refund`, must be positive. Existing sources are unchanged.
- The source check (lines 13-15) keeps `checkin`, which SIM-191 added.
- `NEGATIVE_SOURCES` (`sources.ts:39`) matches the migration's negative list.
- The earned and ranking totals still include reversals; only spends and `music_refund` are excluded. This matches the old `<> 'purchase'` behaviour plus the music sources, so a refund cannot raise anyone's rank.
- The price columns have constant defaults and a 0-1000 range check (lines 44-49). This is expand-only, the only change to the function is its source list, and nothing is `security definer`.

**🟢 No secrets**: none in the migration, `sources.ts`, `balance.ts`, `ranking.ts`, `reversals.ts` or `history-format.ts`.

**💭 Note for the music writer ticket (not this one).** Migration lines 18-20 combined with line 44 ("0 = free"):
- **Zero price:** the sign check refuses `amount = 0` for music spends. The future writer must skip inserting a ledger row when the price is 0, not insert `-0`.
- **Refund size:** nothing in the database limits how large a `music_refund` is or which spend it belongs to. The writer must take the refund amount from the original spend row on the server, never from the request.

**💭 Minor wording.** The doc comment at `reversals.ts:24-25` still says "Purchases and reversals cannot be reversed". Music rows are now refused too. This is a comment only.

### Follow-ups (out of scope)
- SIM-197 (already planned): map the three price columns in `settings.ts`. Its validator should apply the same 0-1000 range on the server, matching `points_settings_music_prices_check`.
- The future music spend/refund writer ticket should carry both rules from the first note above.
