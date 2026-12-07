# Consult — database-optimizer — SIM-141 (2026-12-07)

**Findings**
- `org_settings` columns today: `org_id` (pk), `season`, `updated_at`, `updated_by`. Season check is format-only: `org_settings_season_check` `^[a-z][a-z0-9-]{0,31}$`.
- The SIM-136 migration starts with `set local lock_timeout = '5s';` and a header comment: expand-only, previous image unaffected, no backfill.
- `setOrgSeason` (`src/server/org-settings/org-settings.ts`) in `withTx`: insert … on conflict do nothing; `select … for update`; update; `writeAudit(action "org_settings.season_set", entity "org_settings", entityId null, meta {from, to})`. The audit row is written on every PUT, even unchanged; SIM-136 tests assert it ("same value again still writes one audit row"). Every query goes through `orgQuery(c, scope, …)`.
- Route: GET tier `user` returns `{season}`; PUT tier `admin` runs `validateSeasonPut` (field `body` → 400, else 422 `invalid_season`).
- `/api/me` reads the season through a best-effort `readSeason` (try/catch, logs `org_season_read_failed`, returns null), called in 3 places (GET super_admin branch, GET normal branch, PATCH); `body()` takes the season as a parameter.
- `scripts/schema-check.mjs` section 28 asserts `org_settings` has exactly 4 columns (line ~2557); it fails after the migration unless updated to 5.
- `src/lib/season.ts`: `SEASONS` `{key, name}`, `parseSeason`, device-cache helpers, `readSeasonSetting` (reads only `season`; stays compatible).

**Recommendations**

*Migration* (`db/migrations/<ts>_org_settings_effects.sql`, after `20261206150000`):
```sql
set local lock_timeout = '5s';
alter table org_settings
  add column effects text[] not null default '{}';
alter table org_settings
  add constraint org_settings_effects_check
  check (…)  -- see below
```
- `add column … not null default '{}'`: no table rewrite on PG11+; no backfill.
- Check constraint options (a CHECK cannot contain a subquery):
  - `effects <@ array['snowfall','season-cursor']::text[]`: simple, but needs a migration per new effect kind (against D153/OQ-127).
  - An `immutable` SQL helper function: clean, but adds an object.
  - Recommended to honour D153 in one statement: `check (cardinality(effects) <= 8 and array_position(effects, null) is null and effects::text ~ '^\{([a-z][a-z0-9-]{0,31}(,[a-z][a-z0-9-]{0,31})*)?\}$')`. Postgres renders `text[]` as `{a,b}` with unquoted plain `[a-z0-9-]` words; brittle, so pin it in tests and say so in the migration comment.
- Duplicates cannot be rejected in a check without a function: dedupe and sort in code on write; the API stores a sorted, distinct list.
- No index (reads by pk).
- Header comment: expand-only; the previous image never selects or writes the column.
- Previous image: its `insert (org_id)` works via the default; `update … set season` leaves effects; `select season` unaffected. An old image saving None or another season leaves stored effects — harmless under the effective rule.
- README entry (migrations README lines ~147–156): forward-only, the column stays.

*Queries / transaction / audit*
- `setOrgSettings(pool, scope, actor, {season, effects?})` (or keep `setOrgSeason` as a wrapper), same `withTx` flow: ensure row, `select season, effects … for update`, compute new effects:
  - missing → keep `old.effects`; given → dedupe and sort (validation already 422'd anything else).
  - Recommend: when missing and the season changes, drop effects the new season does not define (OQ-128). Planner to confirm (Q1).
- One update: `set season=$2, effects=$3::text[], updated_at=now(), updated_by=$4::uuid … returning season, effects`.
- Audit: recommend a row only if season or effects changed (sets / sorted arrays); a no-op writes none. This changes the SIM-136 test, or keep the old behaviour (Q2). Keep action `org_settings.season_set`; meta `{from, to}` plus `effects_from` / `effects_to` (or `{from, to, effects: {from, to}}`).
- Read: `getOrgSettings(db, scope)` → `{season, effects}` raw; keep `getOrgSeason` for existing callers. `effectiveEffects(season, stored)` (pure, `src/lib/season.ts`): stored ∩ the season's effects, SEASONS order; `[]` for null/unlisted; ignore unknown keys.
- GET: return stored effects filtered to known kinds (the Theme page needs them); confirm whether a stored key the season does not define is still returned (Q3).
- `/api/me`: replace the `season` param with `{season, effects}`; compute `effectiveEffects`; one query, one try/catch; `[]` on error.
- Validator: `effects` optional; array of strings, size-capped (reject > 8 before lookup), each key known and defined by the chosen season; season null with non-empty → 422; `[]` accepted; duplicates deduped, not refused. Code: `invalid_effects` vs `invalid_season` (domain 422 after auth, R7). Keep 400 for a non-object body.
- R6: `orgQuery` everywhere; never take org from the body.

*DB tests* (`org-settings.db.test.ts`, `pnpm test:db`)
- Fresh org reads effects `[]`; a row inserted with the old column list reads `{}` (previous-image check).
- Set effects, then a `{season}`-only PUT keeps them; clear with `[]`; a season change that does not define an effect drops it.
- Audit: one row per changing Save with old and new values; no-op per Q2; failed write → no row (bad actor uuid pattern).
- Org isolation; concurrent writes chain on `effects` too (`for update`).
- Route unit tests (mocked): Manager/User PUT → 403 from the wrapper; 422 for unknown / undefined effect and the DB layer not called; `/api/me` effective only, `[]` for None.
- Unit: `effectiveEffects`, validator.
- `pnpm schema:check` section 28: column count 4 → 5; default `{}`; null effects refused (23502); uppercase, space, comma, empty string, quoted text or `{NULL}` refused (23514 `org_settings_effects_check`); `{snowfall,season-cursor}` accepted; too many refused. Drift-guard unit test between an exported `EFFECT_KEY_RE` and the check.
- `pnpm migrate:smoke` and the migrations README entry.

**Risks**
- High path (migration): plan approval.
- The `effects::text ~` regex depends on Postgres array output quoting; pin with schema-check cases; the alternative is an immutable function (extra object).
- Schema-check column count breaks until updated (CI runs it).
- Audit semantics change (every PUT → only on change) modifies SIM-136 tests and the observed audit trail; decide deliberately.
- An old image's season write can leave stale keys; harmless under the effective rule.
- `lock_timeout` 5s: `add column` takes ACCESS EXCLUSIVE briefly; fails safe, retry works.
- An old tab's `{season}`-only Save must not clear effects (covered).
- A stale client cache may keep snow up to ~5 min (OQ-105 accepts).

**Open questions**
1. `{season}`-only PUT changing the season: keep stored effects as-is, or intersect with the new season's effects (recommended, OQ-128)?
2. Audit on a no-op Save: keep SIM-136's "always one row" or "only on change" (ticket wording)?
3. GET `/api/org/settings`: raw stored effects or filtered to the chosen season?
4. Audit action and meta: keep `org_settings.season_set` + `effects_from/effects_to`, or a new action?
5. DB element check: `::text` regex (one statement) vs an immutable helper function?
