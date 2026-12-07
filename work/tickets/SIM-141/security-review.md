# Security review — SIM-141

## Attempt 1 (2026-12-07, security-ai-generated-code-auditor)

**Verdict: PASS, no blocking findings.** Read-only review (no Bash, so `git diff origin/main...HEAD` and the checks were not run; the PASS rests on reading the current files, the plan, the impl-log and schema-check §28).

### Findings
No 🔴 findings.

**🟢 R6, org scoping: every query uses the verified token's org.**
- `src/server/org-settings/org-settings.ts:20, 37-43, 44-48, 51-57` all go through `orgQuery`, which refuses any SQL without `org_id = $1` and always binds `scope.orgId` (from `ctx.scope`) as `$1` (`src/server/http/org-scope.ts:21-24`).
- The org never comes from the request body: the validator only accepts `season` and `effects`, so `{season, org}` gets a 400 (`src/lib/validate/season.ts:23`).
- The audit is written with the same `scope` (`org-settings.ts:58`).
- Only route handlers import `getOrgSettings` / `setOrgSettings` (`src/app/api/me/route.ts:12`, `src/app/api/org/settings/route.ts:5`); R1 holds.

**🟢 Roles and R7.**
- PUT uses `withAuth(..., { tier: "admin" })` (`src/app/api/org/settings/route.ts:37`), the existing wrapper path for org_roles and the D86 grant. No new role read; `members.tier` is not read.
- No 401/403 inside the handlers. Validation errors (400 / 422 `invalid_season` / 422 `invalid_effect`) return before `getPool()` and any write (`route.ts:23-33`).
- `/api/me` (`me/route.ts:49-91`) keeps its order; the settings read is after the member checks and best-effort.
- Tests: user/manager 403 with `setOrgSettings` never called, and the D86 super-admin case (`src/app/api/org/settings/route.test.ts:87, 165`).

**🟢 Input validation is strict and server-side.**
- `validate/season.ts:19-48`: object body; only known keys; `season` null or string; `effects` an array of at most 8 strings (else 400); then the season against the list (else 422 `invalid_season`); then every effect against the chosen season (else 422 `invalid_effect`). `season: null` with a non-empty list is refused.
- Exact comparison; the stored list is rebuilt from `EFFECT_KEYS`, so no client string reaches the DB.
- A `__proto__` JSON key is an own key after `JSON.parse`; `Object.keys` sees it and the body is refused.
- Server re-filters with `effectiveEffects(input.season, …)` before writing (`org-settings.ts:50`).

**🟢 Migration (R2): expand-only, DB check kept.**
- `db/migrations/20261207090000_org_settings_effects.sql`: one column (`not null default '{}'`), a format check, `lock_timeout`.
- Deviation from the plan: `array_position(effects, null) is null` dropped (impl-log line 33: 0A000 on a 2-D array instead of a check violation). NULL elements are still refused (printed as unquoted `NULL`, fails `[a-z]`), pinned in `scripts/schema-check.mjs:2623` with `{{snowfall}}`, upper case, `""`, spaces, commas, a 33-character key and 9 elements.
- A non-default lower bound prints as `[n:m]={…}`, refused by the anchored regex (fails safe).

**🟢 Audit.**
- One `org_settings.season_set` row per successful PUT, in the write's transaction, meta `{from, to, effects_from, effects_to}`, `actor_sub` from the token (`org-settings.ts:58-69`).
- The DB check bounds `effects_from` (≤ 8 short keys).
- A no-op Save still writes a row (SIM-136 behaviour; plan Assumption 2; batch question 3 answered "default").

**🟢 Logs and secrets.**
- The only log line added is `{event:"org_season_read_failed"}` with no error detail, org ID, sub or email (`me/route.ts:44`).
- No secrets, env values or server code in client bundles.

### Notes (💭)
- 💭 `effects_from` is the raw stored list (may include unknown keys) while `effects_to` is filtered; intended for forensics, matches SIM-136's `from`. No action.
- 💭 GET `/api/org/settings` is tier `user` and returns non-sensitive display settings; tier unchanged from SIM-136.

### Follow-ups (out of scope)
- None for security. Client parsing of `effects` (`flow.ts`, `session.ts`) is SIM-142; current readers ignore unknown fields.
