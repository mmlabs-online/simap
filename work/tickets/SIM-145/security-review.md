# SIM-145 security review (security-ai-generated-code-auditor)

(Saved by the orchestrator from the auditor's read-only report, 2026-12-09. The auditor read files directly; it ran no checks.)

**Verdict: PASS** — no 🔴, no 🟡.

## Findings
- 🟢 R6 org scoping correct: `src/server/points/balance.ts:20-27` via `orgQuery` (`org-scope.ts:15-24`), `where org_id = $1 and member_id = $2`, foreign member id → zeros (test `points.db.test.ts:316`); `src/server/points/settings.ts:14` by PK.
- 🟢 No SQL injection: `${cols}` from constant `POINTS_SETTINGS_COLUMNS` (`src/lib/points/settings.ts:39-54`); values bound.
- 🟢 Cross-org references closed: composite FKs `(org_id, member_id)`, `(org_id, reverses)` (`20261209120000_points_ledger.sql:27-28`); trigger lookup scoped (`:56`); tests `schema-check.mjs:3415,3427`, db test line 148.
- 🟢 Append-only: row trigger for update/delete + truncate trigger, 55000 (`:73-80`); `on conflict do update` also blocked. Owner bypasses documented (`:5-7`), as for audit_log. Tests db test line 133, `schema-check.mjs:3506-3523`.
- 🟢 Trigger correctness: SECURITY INVOKER, no `SET search_path` — consistent with all 20 existing trigger functions, single owning role. Reversal rule (`:55-64`) and partial unique index (`:45`) hold; `reversal` with null `reverses` refused by `points_ledger_reversal_check` (`:32`) — deviation from the plan is behaviour-equivalent and gives a clearer error.
- 🟢 Migrator guard `\bgrant\s` (`db/migrator.test.ts:213`) still catches `grant select`, `grant\tall`, end-of-line `grant`, `alter default privileges ... grant`, dynamic `execute 'grant ...'`.
- 💭 Narrow regex gap: `grant/**/select ...` is valid SQL and no longer caught. One-line fix: `/concurrently|create\s+extension|\bgrant\b(?!')|create\s+role/`.
- 💭 `amount` has no magnitude bound in the DB (`:16,29`): a huge raw insert would make `sum(amount)::int` raise 22003 forever for that member. Optional: `check (abs(amount) <= 100000)` while the table is empty, or map the bigint sum in JS.

## Follow-ups (SIM-146/147 and later)
1. Ledger writers must never take `created_at` from request/job input (it drives `earn_month` → ranking month and Manager budget window).
2. `member_id` from the verified session / an active member of the token's org (SIM-146).
3. `actor` from the token's `sub`; `reason` rendered as text only (SIM-149).
4. A future org purge ticket must handle the append-only trigger explicitly.
