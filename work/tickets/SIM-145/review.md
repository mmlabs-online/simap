# Review — SIM-145

## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
Run on `ticket/SIM-145` (HEAD 7f6b1941), `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap`.
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: both exit 0.
- `pnpm test`: exit 0. Test Files 734 passed, 1 skipped (735); Tests 7532 passed, 7 skipped.
- `pnpm build`: exit 0.
- `pnpm schema:check`: exit 0, "schema check ok". Includes "1 later run applies points_ledger" and 33 section-33 passes, among them "33 update, delete and truncate refused (55000 points_ledger_append_only)".
- `pnpm test:db`: exit 0. Test Files 53 passed (53); Tests 819 passed (819). `origin/main` has 52 `*.db.test.ts` files, so the new `points.db.test.ts` with its 15 cases is in the 53.
- These results match impl-log Attempt 1.

### Acceptance criteria
- [x] AC1: migrate creates both tables with `org_id`, forward-only and expand-safe. Evidence: `db/migrations/20261209120000_points_ledger.sql` is a new file and sorts after the newest file on `origin/main` (`20261208170000_music.sql`). `set local lock_timeout = '5s';` is the first statement (:10). It only creates tables, indexes, functions and triggers, and changes no existing object. The only outside reference is the FK to `members (org_id, id)`, which briefly takes a SHARE ROW EXCLUSIVE lock on `members` under the lock_timeout. There is no `grant`, no `concurrently` and no `begin`/`commit`. `org_id` comes first in every key, FK and index. schema:check step 1 and section 33 pass.
- [x] AC2: the DB refuses amount 0, an unknown source, a reversal without `reverses`, a duplicate key, UPDATE and DELETE. Evidence: `points.db.test.ts:81,90,99,108,133` (each asserts the SQLSTATE and the constraint name) and `:148` (reversal rule, second reversal, other org). schema:check section 33 adds wrong sign, ref, reason, actor, cross-org member and TRUNCATE.
- [x] AC3: a missing settings row reads as off with the spec defaults. Evidence: `points.db.test.ts › points settings (db) › no row -> off + POINTS_DEFAULTS` and the `insert (org_id) returning *` drift test. `src/lib/points/settings.test.ts › POINTS_DEFAULTS equal the spec values` checks cutoff 540, kudos budget 3, pair limit 2, Manager cap 50 and budget 300, and Admin cap 500.
- [x] AC4: the balance helpers return spend, earned this month and earned all time, scoped to the org, and apply the OQ-149 month rule. Evidence: `src/server/points/balance.ts:20-28` runs one `orgQuery` with `where org_id = $1 and member_id = $2`. `src/server/points/settings.ts:14` also uses `orgQuery` with `org_id = $1`. Tests `points.db.test.ts:274` (sums), `:305` (a November grant reversed in December lowers November and leaves December alone), `:316` (another org's scope gives zeros as numbers) and `:208` (the reversal stores the earn month of the row it reverses).
- [x] AC5: tests cover the sums, the reversal month rule and the idempotency key. Evidence: `points.db.test.ts:228` tries `on conflict ... do nothing` for each of the 8 sources. `src/lib/points/month.test.ts` covers the UTC+7 month boundary at 2026-11-30T17:00Z and the year rollover at 2026-12-31T17:00Z. `points.db.test.ts:196` ties the SQL `Asia/Ho_Chi_Minh` month to `earnMonthUtc7` at 2026-11-30T17:30Z and shows that a supplied `earn_month` is overwritten.

Ming verification after merge: none (plan).

### Implementer deviations judged
1. The trigger takes the reversal branch only when `reverses is not null` (`20261209120000_points_ledger.sql:55`). **Accepted.** The plan's version raised 23503 from the trigger for a reversal with no `reverses`, which would contradict AC2 (`points_ledger_reversal_check`). With this guard, the row falls through to the else branch, which sets `earn_month`. The CHECK then refuses it, and the test at `:99` proves it. A non-reversal row with `reverses` set also falls through and is refused by the same check (schema:check "33 non-reversal with reverses refused"). The guard weakens no rule: every valid reversal still goes through the whole-row, same-member and not-purchase/reversal checks.
2. A reversal of a purchase or of a reversal is refused with `points_ledger_reversal_rule`, not the sign check. **Accepted, and it matches the plan.** The plan's test table already listed both cases under `points_ledger_reversal_rule`. BEFORE ROW triggers run before CHECK constraints, so the trigger's error is the one raised (`points.db.test.ts:158-174`).
3. Out-of-plan change to `db/migrator.test.ts:213`, from `\bgrant\b` to `\bgrant\s`. **Accepted.** It is justified under "Out-of-plan files", and without it `pnpm test` fails on the quoted `'grant'` source literal. The guard is not meaningfully weaker. A GRANT statement keyword must be followed by whitespace, so every real form still matches: `grant select …`, `grant all …`, `grant usage …`, a newline after `grant`, and upper case, because the text is lowercased first. `manager_grant_cap` did not match before or after, because `_` is a word character. The new pattern misses only a literal followed by a quote, comma or paren, and a contrived `grant/*c*/select`. No migration on `origin/main` relied on those forms. See the nit about a self-test.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/points/*` imports only `@/lib/presence/work-date`. Both `src/server/points/*` files start with `import "server-only"`. check:layers is green.
- R2: the migration is a new forward-only, expand-only file with `lock_timeout` first. No applied migration was edited. The README bullet includes a rollback note.
- R6: both tables carry `org_id`, and both helpers go through `orgQuery`. `memberId` is documented as the verified member's id. The reversal FK `(org_id, reverses)` and the trigger lookup `where org_id = new.org_id` keep reversals inside the org.
- R3 and R7: not touched.
- R4: every changed file is in the plan, except `db/migrator.test.ts`, which is justified.
- R5: checks are green and the new logic has unit and DB tests.

### Blockers from review agents
None. `security-review.md` has Verdict PASS with no 🔴 and no 🟡.

### Nits (do not block)
- `db/migrator.test.ts:213` has no positive self-test showing that the forbidden-statement regex still matches `grant select on t to r`. A one-line `expect("grant select on t to r").toMatch(...)` would protect the guard from a future narrowing.
- `pointsSettingsFromRow` (`src/lib/points/settings.ts`) passes values through untyped. That is fine for `pg` booleans and int4. SIM-146 should keep every settings column `integer` (not `bigint` or `numeric`) so the values stay JS numbers.

### Follow-ups (out of scope)
- SIM-146: add the partial index `(org_id, actor, earn_month) where source in ('grant','mission')` together with its query (plan, deferred).
- SIM-146/147: write the ledger row last in the transaction (KEY SHARE lock on `members`). Writers should use `on conflict (org_id, member_id, source, ref) do nothing` for re-sent requests.
