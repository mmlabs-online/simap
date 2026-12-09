# SIM-145 consult: software architect

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09.)

## Findings
- **Spec conflict to flag.** The PointsLedger row in spec §4 (`docs/spec-v1.md:162`) still says the unique key covers every source "except `grant` and `reversal`". It also has no earn-month field. PTS-01 (line 2037) and D168 already apply the key to every source. Build to PTS-01/D168 and add a follow-up to fix §4 (add `earn_month`, drop the exception).
- **Defaults the spec gives** (PTS-02, OQ-136, OQ-137, OQ-146):
  - points off
  - cutoff 09:00 UTC+7, set in 15-minute steps
  - kudos points 5, kudos weekly budget 3, kudos pair limit 2 per UTC+7 month (range 1–10)
  - Manager per-grant cap 50, Manager monthly budget 300, Admin per-grant cap 500
  - points values are whole numbers 1–1000
- **Defaults the spec does not give.** There are no default points or default on/off for the three auto rules. See Open questions.
- **Patterns to follow:**
  - `src/server/org-settings/org-settings.ts` plus `src/lib/season.ts`: a settings row with "no row = defaults", and the pure parsing in lib.
  - The `audit_log_append_only` triggers in `db/migrations/20261120150000_init.sql:273-281`: one row trigger refuses update and delete, one statement trigger refuses truncate.
  - Composite FKs `(org_id, member_id) references members (org_id, id)`.
  - Helpers take `(db, scope: OrgScope, …)` and query through `orgQuery`, never a bare `orgId` string (`src/server/http/org-scope.ts`). `now: Date` is injected (`presence.ts`).
  - DB tests use `@/test/db/fixtures`; the test database is created and dropped per run, so the truncate trigger does not get in the way of cleanup.
- **Super-admin accounts can never earn.** A `NOT NULL` composite FK from `member_id` to `members` means a super-admin account with no member row can never get a ledger row.

## Recommendations

### 1. Schema (AC1, AC2; R2, R6)
`points_ledger`:
- `id uuid pk`, `org_id`, `member_id` (composite FK to members, no cascade)
- `amount int check (amount <> 0)`
- `source text check (source in (...8 sources...))`
- `ref text not null check (length(ref) between 1 and 100)`
- `reason text null`
- `actor text not null check (actor <> '')`: the Identity `sub` or `'system'`
- `reverses uuid null`
- `earn_month date not null check (extract(day from earn_month) = 1)`
- `created_at timestamptz not null default now()`

Constraints:
- `check ((source = 'reversal') = (reverses is not null))` (stricter than the AC: `reverses` only on a reversal).
- `unique (org_id, member_id, source, ref)` — the D168 key; its prefix also serves the balance sums.
- `unique (org_id, member_id, id)` as FK target, plus `foreign key (org_id, member_id, reverses) references points_ledger (org_id, member_id, id)`: a reversal always targets a row of the same org and member.
- Partial unique index on `(org_id, reverses) where reverses is not null`, so a row cannot be reversed twice (D168 refs are a new UUID per request, so the main key alone would allow double reversals).

Append-only: copy the audit_log pattern (`before update or delete` row trigger that raises, plus a `before truncate` statement trigger). Trigger over rule, because `DO INSTEAD NOTHING` hides bugs silently.

Month rule (OQ-149) in a `before insert` trigger: when `source = 'reversal'`, raise unless `NEW.earn_month` equals the target's `earn_month` and the target is not a `purchase` or a `reversal`. Optionally require `NEW.amount = -target.amount`.

Indexes:
- history: `(org_id, member_id, created_at desc, id desc)`
- ranking: `(org_id, earn_month, member_id) include (amount) where source <> 'purchase'`
- Manager budget / "grants I made" (SIM-146, OQ-144): `(org_id, actor, earn_month) where source in ('grant','mission')`

`points_settings`: `org_id pk`, plain columns `not null default <spec default>` with range checks:
- `enabled bool default false`
- per rule: `checkin_early_on`, `checkin_early_points`, `device_return_on_time_on`, `device_return_on_time_points`, `profile_complete_on`, `profile_complete_points`
- `early_cutoff_min smallint default 540`, checks 0–1439 and `% 15 = 0`
- `kudos_points`, `kudos_weekly_budget`, `kudos_pair_limit` (1–10)
- `manager_grant_cap`, `manager_monthly_budget`, `admin_grant_cap`
- `updated_by`, `updated_at`

Include the kudos columns now (PTS-02, P1, already shows them). Columns, not jsonb, so the DB enforces ranges. Update `scripts/schema-check.mjs` for both tables, triggers and indexes.

### 2. Pure code in `src/lib/points/` (R1)
- `sources.ts`: `POINTS_SOURCES` const tuple, `type PointsSource`, `EARNING_SOURCES` (all but `purchase`). The SQL check lists the same values; schema:check verifies it.
- `settings.ts`: `type PointsSettings` (camelCase, cutoff in minutes), `DEFAULT_POINTS_SETTINGS`, `POINTS_VALUE_MIN/MAX = 1/1000`, `settingsFromRow(row | undefined)`. Validator stays in SIM-146.
- `month.ts`: `earnMonthUtc7(now: Date): string` → `YYYY-MM-01`, built on `workDateUtc7` from `@/lib/presence/work-date`. Time-zone math here, not in SQL (`at time zone 'UTC+7'` is a POSIX sign trap meaning UTC−7).

### 3. Server code in `src/server/points/` (`import "server-only"`)
- `settings.ts`: `readPointsSettings(db: Query, scope: OrgScope): Promise<PointsSettings>`; defaults (enabled false) when no row. Not used for authorization.
- `balance.ts`: one query: `readMemberBalance(db, scope, memberId, now = new Date())` → `{ spend, earnedThisMonth, earnedAllTime }` via `sum(amount)`, `sum(amount) filter (where source <> 'purchase')`, and the same with `earn_month = $3`, `coalesce(…,0)::int`. Takes `memberId` so the Admin view can reuse it.
- `ledger.ts`: one write primitive now (needed for the AC5 idempotency test; avoids SIM-146/147 each writing one): `insertLedgerRow(c, scope, { memberId, amount, source, ref, reason, actor, reverses?, now })` → `{ id, inserted }`; `insert … on conflict (org_id, member_id, source, ref) do nothing returning id`, then select the existing id (D168 "first result"). For a reversal, copy `earn_month` from the target row in the same statement; otherwise `earnMonthUtc7(now)`. No policy (settings, limits, active member, audit, notify).
- No `grantAuto` here (SIM-147). No HTTP codes (R7); unique-violation → 409 mapping is SIM-146's.

### 4. Tests (AC5; R5)
- Unit: `earnMonthUtc7` edges (16:59:59Z / 17:00Z on month end, year rollover); `settingsFromRow` with/without row.
- DB (`*.db.test.ts`): every AC2 refusal (amount 0, unknown source, reversal without `reverses`, duplicate key per source, update, delete, truncate); cross-member/cross-org reversal fails on FK; double reversal; wrong `earn_month` on reversal; sums incl. a purchase and a reversal in M+1 of an M row (counts in M); org isolation; repeated `insertLedgerRow` returns same id with `inserted: false`; drift guard `insert into points_settings (org_id) … returning *` equals `DEFAULT_POINTS_SETTINGS`.
- Balance sums tested as DB tests (SQL is the source of truth); no test-only reducer.

### 5. Out of scope
API routes, validators, settings write/audit, history paging, ranking query, Manager budget computation (SIM-146 / P4); auto-grant policy (SIM-147); purchase locking (P5); mission/kudos/unlock tables; UI.

## Risks
- `insertLedgerRow` goes slightly beyond "read helpers"; the plan must name it (R4).
- Defaults in two places (DB column defaults, `DEFAULT_POINTS_SETTINGS`) — drift-guard test.
- Source list in two places (SQL check, `POINTS_SOURCES`); adding a source later = drop/re-add check (expand-safe if only adding).
- FKs to members block hard delete of a member with ledger rows; `src/server/music/library.db.test.ts:182` deletes members — safe while that org has no ledger rows.

## Open questions
1. Default points and on/off for the three auto rules (spec gives none). Suggest 5 / 10 / 10, all rules on.
2. Ranges for kudos weekly budget and Manager monthly budget (does 1–1000 apply to budgets and counts?).
3. Does reversing a Manager's grant refund the Manager's monthly budget? (SIM-146.)
4. Fix spec §4 PointsLedger row (D168 key, `earn_month`) as a doc follow-up?
