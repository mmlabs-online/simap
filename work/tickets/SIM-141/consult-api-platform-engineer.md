# Consult — api-platform-engineer — SIM-141 (2026-12-07)

**Findings**
- Current PUT (`src/lib/validate/season.ts`) is strict: the body must have exactly one key, `season`. Any extra key gives `field:"body"` → 400 `invalid_request`. An `{season, effects}` body would 400 today, so the validator must change. The route maps `field:"body"` to 400 and `field:"season"` to 422 `invalid_season`.
- Old and new tabs and servers:
  - Old tab, new server: sends `{season}` only. Must be accepted and keep the stored effects.
  - New tab, old server: sends `{season, effects}`; the old validator returns 400. Nothing to fix server-side; SIM-142's UI treats a 400 as a failed save.
  - New tab reading an old server: GET has no `effects`; the client reads a missing field as `[]`.
- Reader tolerance: `readSeasonSetting` (`src/lib/season.ts`) and `flow.ts` line 149 only read `season` and ignore extra keys, so adding `effects` to GET and `/api/me` is additive and safe for old clients.
- `src/server/org-settings/org-settings.ts`: `getOrgSeason` selects only `season`. `setOrgSeason` runs in a transaction: insert-if-missing, `select … for update`, update, audit row `action "org_settings.season_set"`, `meta {from, to}`. It always writes an audit row, even when nothing changed. It uses `orgQuery` with scope (R6); keep that.
- `/api/me` (`src/app/api/me/route.ts`) has a best-effort `readSeason` returning null on error, used in GET and in the PATCH response body. `flow.ts` parses `obj.season` at line 149 and the `ready` type at line 62.
- Error codes: `invalid_season` is registered in `src/lib/api/error.ts:72` with copy in `src/ui/copy/api.ts:82`; a new code needs entries in both.

**Recommendations**
1. GET `/api/org/settings`: return `{season, effects}`; `effects` is the stored list filtered to keys known to the code, canonical order. Keep `season` unchanged.
2. PUT:
   - Accept `{season}` or `{season, effects}`; any other key → 400.
   - `season` stays required (missing → 400). `effects`, when present, must be an array of strings (else 400). Duplicates: dedupe or reject — pick one and test it.
   - Missing `effects` keeps the stored value, except: if the season changes to None or to a season that does not define a stored effect, drop those effects (OQ-128), so stale keys do not stay in the DB. State this rule in the plan.
   - 422 for an unknown key or one the chosen season does not define: new code `invalid_effect` (register in `error.ts` and `copy/api.ts`); do not change `invalid_season`.
   - Validation order: shape (400) → `season` (422 `invalid_season`) → effects against the parsed season (422 `invalid_effect`). The validator is in `lib` and can import `SEASONS`.
   - `effects: []` with None is valid; `effects: ["snowfall"]` with None → 422.
   - Response: `{season, effects}` in the GET shape.
3. Lib (`src/lib/season.ts`): `EFFECT_KEYS = ["snowfall","season-cursor"] as const` and `Effect`; `SEASONS` entries gain `effects: readonly Effect[]` (Christmas both; keep `as const`); `parseEffects(v)` (listed keys only, dedupe, canonical order); `effectiveEffects(season, stored)` (stored ∩ the season's effects; `[]` for null/unlisted). Drift test: `EFFECT_KEYS` match the DB check regex.
4. Migration: `alter table org_settings add column effects text[] not null default '{}'` (expand-only, no rewrite on PG11+). Prefer a format check over an enum list so a new effect kind needs no migration (D153). Old image: its `insert (org_id)` and `update season` leave `effects` at the default.
5. Server: `setOrgSettings(pool, scope, actor, {season, effects?})` in one transaction; `select season, effects … for update`; compute new season and effects (keep-on-missing, then filter by the new season); audit only if season or effects changed, exactly one row, `meta {from, to, effects_from, effects_to}`. Keep action `org_settings.season_set` and its `from`/`to` keys; grep audit consumers. The existing code audits no-op saves; decide explicitly whether a no-op writes none (behaviour change from SIM-136; update tests). The row lock serialises the merge. Admin tier is enforced by `withAuth` before side effects; 400/422 come after auth and before writes (R7 fine). `getOrgSettings` returning `{season, effects}` serves GET, `/api/me` and the PUT response.
6. `/api/me`: add `effects: Effect[]` (effective, canonical order) next to `season`, from one best-effort read (one query, consistent); on error `season: null, effects: []`; same read in the PATCH response. `flow.ts` and the `ready` type parse `effects` tolerantly via `parseEffects` (missing → `[]`); `me.season` is optional in the type at line 57, mirror it.
7. Tests:
   - Unit: validator (shape 400, unknown key 422, not defined by the season 422, `{season}` only, dupes, non-array, extra key), `effectiveEffects` (null, unlisted, season without the effect, order), `parseEffects`, drift test.
   - Route (`route.test.ts`): 403 for Manager and User, 400/422 paths, error shape `{error:{code}}`, PUT response shape.
   - DB: default `[]` after migrate; PUT with effects; keep-on-missing; the clear rule; one audit row with old and new values; none on a no-op if chosen; another org untouched; old-image-style insert works.
   - `/api/me`: switched on and defined → effects; None → `[]`; stored but undefined filtered; stale season key → `[]`; read error → `[]`.
   - `pnpm schema:check`, `pnpm migrate:smoke`; `theme-api.test.ts` only if its types change.

**Risks**
- High path (migration) → plan approval.
- The strict one-key validator is the main trap; keep an allow-list rather than just relaxing it.
- Without the drop rule, an old tab's `{season:null}` leaves `snowfall` stored: harmless to members (effective rule) but wrong audit/form state later.
- Changing audit `meta` could affect an audit viewer; grep consumers and keep existing keys.
- SIM-142 depends on a stable GET shape: freeze `{season, effects}` (array of canonical keys).

**Open questions for the planner**
1. GET `effects`: raw stored list or effective? Recommend stored (filtered to known keys) on GET, effective on `/api/me`.
2. New 422 code `invalid_effect` (recommended) or reuse `invalid_season`?
3. Should a no-op Save skip the audit row, and is changing SIM-136 behaviour acceptable?
4. Keep-on-missing with a season change: drop effects the new season does not define (recommended) or keep them hidden?
5. Does the DB check constrain key format only, or also length and duplicates?
