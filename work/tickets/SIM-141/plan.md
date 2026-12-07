Status: READY

# Plan — SIM-141: Store the season effects per org and serve them via the API

## Scope summary
Spec `docs/spec-v1.md` SHL-06 (lines 1140–1158):
- *Effects in the season list*: "Each season entry in the code list (SHL-04) declares which effects it defines, from a
  fixed set of effect kinds: **Snowfall** and **Season cursor** … Christmas defines both. A season may define none.
  Giving an existing effect kind to another season is a list change with no migration; a new effect kind is new code
  (OQ-127)."
- *Org setting (Admin)*: "The effects are stored per org with the season (§4 OrgSeason, table `org_settings`), read and
  written only for the verified token's `org`, and changed only by an Admin from `org_roles` or the D86 grant (R6);
  Managers and Users get 403 from the auth wrapper (R7). An unknown effect, or one the chosen season does not define, is
  refused with 422 at the API. A Save that changes the season or any effect writes one audit row (SYS-03) with the old
  and new season key and effect list."
- *Effective rule*: "An effect shows only when the org's season is in the list, that season defines the effect and its
  switch is on. Season "None", no row, or a key no longer in the list hides both effects, whatever is stored.
  `GET /api/me` returns the effective effects next to the season."

OQ-127 (line 2259, D153): "one new column on `org_settings`, `effects text[] not null default '{}'`, each key
format-checked in the DB like `season` and checked against the season list in code at the API (keys `snowfall`,
`season-cursor`), so a later season reusing an effect kind needs no migration; expand-only, the previous image ignores it."

OQ-128 (line 2264, D153): "Saving "None" or a season that does not define an effect clears that effect from the stored
list. Orgs that already had Christmas on before SHL-06 ships have no effects until an Admin turns them on (no backfill,
no surprise snow)."

SHL-04 (line 1092): "Every change writes one audit row (SYS-03) with the old and new key."

`work/decisions.md` D153: OQ-127 to OQ-135 answered with their defaults (`effects text[]` column on `org_settings`; …).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | After migrate, every org reads effects `[]`; the previous image keeps working with the new column. | `org-settings.db.test.ts › "SIM-141 old-image insert (org_id, season) reads effects []"` and `› "no row -> {season:null, effects:[]}"`; `pnpm schema:check` section 28 (5 columns, default `{}`, null refused); `pnpm migrate:smoke`. Migration is `add column … default` only (read the SQL). |
| 2 | An Admin PUT with effects stores them; a Manager or User gets 403 from the auth wrapper; another org's row is never read or written. | `route.test.ts (org/settings) › "user and manager -> 403 forbidden, setOrgSettings not called"`, `› "admin PUT {season, effects} -> 200, scope o1, sub s1, effects passed"`; `org-settings.db.test.ts › "set effects then read them back"`, `› "org isolation …"` (extended to effects). |
| 3 | An unknown effect or one the chosen season does not define is refused with 422; a `{season}`-only PUT keeps the stored effects. | `validate/season.test.ts › "effects not offered -> field effects"`; `route.test.ts › "unknown / undefined effect -> 422 invalid_effect, setOrgSettings not called"`; `org-settings.db.test.ts › "{season}-only save keeps the stored effects"`. |
| 4 | A Save that changes season or effects writes exactly one audit row with old and new values. | `org-settings.db.test.ts › "one audit row per save with from/to and effects_from/effects_to"`, `› "a failed write leaves no row and no audit row"`, `› "two concurrent first writes: metas chain"`. |
| 5 | `/api/me` returns only effects that the current season defines and that are switched on; season None returns none. | `src/lib/season.test.ts › effectiveEffects …`; `src/app/api/me/route.test.ts › "effects field" …` (effective only, `[]` on read error, carried on super-admin GET and PATCH); `org-settings.db.test.ts › "getOrgSettings returns effective effects (None, stale key, undefined key)"`. |

## Ming verification after merge
- After the release with this migration is deployed: the migration applied on the shared Postgres without a lock
  timeout (deploy log), and the Theme page of an org with Christmas still saves (the SIM-136 page sends `{season}` only;
  it must still return 200). Nothing else is visible to members until SIM-142 to SIM-144 ship.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261207090000_org_settings_effects.sql` | New: add `effects` column + format check (below). | OQ-127 storage. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add an entry after line 181 (Org settings): column, check, expand-only, rollback note. | Repo convention for every migration. | No |
| `scripts/schema-check.mjs` | Section 28 (lines 2548–2584): column count 4 → 5; new effects checks; section 1 (after line 247): "later run applies org_settings_effects". | Section 28 fails after the migration otherwise; schema pinning of the check. | No |
| `src/lib/season.ts` | Add `EFFECT_KEYS`, `EffectKey`, `EFFECT_KEY_RE`, `EFFECTS_MAX`, `effects` on `SEASONS` entries (line 7), `seasonEffects`, `parseEffects`, `effectiveEffects`. | Frozen lib contract for SIM-142–144. | No |
| `src/lib/season.test.ts` | New cases (below). | R5. | No |
| `src/lib/validate/season.ts` | Rewrite `validateSeasonPut` to the allow-list `{season, effects?}`. | PUT contract. | No |
| `src/lib/validate/season.test.ts` | Update the "malformed" list, add effects cases. | R5. | No |
| `src/lib/api/error.ts` | Add `"invalid_effect"` after `"invalid_season"` (line 72). | New 422 code. | No |
| `src/ui/copy/api.ts` | Add `invalid_effect: "Choose effects that the selected season offers."` after line 82. | `satisfies Record<ApiErrorCode, string>` (line 119) and `auth.test.ts:78`. | No |
| `src/server/org-settings/org-settings.ts` | Add `getOrgSettings`; replace `setOrgSeason` by `setOrgSettings`; keep `getOrgSeason` unchanged. | Read/write/audit. | No (not `auth*`, not `http/**`) |
| `src/server/org-settings/org-settings.db.test.ts` | Port the SIM-136 cases to `setOrgSettings` and the new meta; add effects cases. | `pnpm test:db`. | No |
| `src/app/api/org/settings/route.ts` | GET → `getOrgSettings`; PUT → new validator mapping + `setOrgSettings`; both respond `{season, effects}`. | API contract. | No |
| `src/app/api/org/settings/route.test.ts` | Switch mocks to `getOrgSettings` / `setOrgSettings`; new cases. | R5. | No |
| `src/app/api/me/route.ts` | `readSeason` → `readSettings` (one best-effort `getOrgSettings` call); `body()` adds `effects`. | `/api/me` effects. | No |
| `src/app/api/me/route.test.ts` | Mock `getOrgSettings`; update the 3 full-body `toEqual`s (lines ~102, ~219, ~247) to include `effects: []`; port the "season field" block. | R5. | No |

Not touched (SIM-142 owns them): `src/lib/identity/flow.ts` (parses `/api/me`, line 149), `src/lib/session.ts`,
`src/ui/theme/*`, `src/ui/shell/*`. Adding `effects` to the responses is additive; these readers ignore unknown keys.

## Data model / migration
`db/migrations/20261207090000_org_settings_effects.sql` (sorts after `20261206150000_org_settings.sql`):
```sql
-- SIM-141 (SHL-06, D153/OQ-127): the org's seasonal effect switches, stored with the season. Expand-only: one new
-- column with a constant default (no table rewrite on PG 11+), no backfill (existing orgs have no effects, OQ-128).
-- The previous image never selects or writes the column: its `insert (org_id)` gets the default and its
-- `update … set season` leaves it. Keys are checked against the season list in code at the API (src/lib/season.ts);
-- the check here is format only (each element like org_settings.season, at most 8, no NULL element), so a season that
-- reuses an effect kind needs no migration. The check reads the array's text form ({a,b}); keys of [a-z0-9-] are never
-- quoted there, so "", NULL, upper case, spaces, commas and nested arrays are refused (pinned in schema-check §28).
set local lock_timeout = '5s';

alter table org_settings
  add column effects text[] not null default '{}';

alter table org_settings
  add constraint org_settings_effects_check check (
    cardinality(effects) <= 8
    and array_position(effects, null) is null
    and effects::text ~ '^\{([a-z][a-z0-9-]{0,31}(,[a-z][a-z0-9-]{0,31})*)?\}$'
  );
```
- Column: `effects text[] not null default '{}'`. Constraint `org_settings_effects_check`. No index (pk reads only).
- The `add constraint` validates existing rows (all `{}` after the add): instant on this small table.
- Downgrade: none (forward-only, R2). The previous image ignores the column; if the feature is withdrawn a later
  migration drops it (contract step only after that release is live).
- The app stores a deduped list in `EFFECT_KEYS` order, always a subset of the chosen season's effects.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/org/settings` | — | `200 {season: Season \| null, effects: EffectKey[]}`, `Cache-Control: no-store`. `effects` = `effectiveEffects(season, stored)` (EFFECT_KEYS order; `[]` for None / no row / unlisted season). | 200, 401/403 (wrapper), 503 `unavailable` | tier `user` (unchanged) |
| PUT | `/api/org/settings` | `{season: string \| null}` or `{season: string \| null, effects: string[]}`. Any other key, missing `season`, non-string non-null `season`, `effects` not an array, a non-string element, or more than 8 elements → 400. | `200 {season, effects}` — what is now stored (same shape as GET). | 400 `invalid_request`; 422 `invalid_season` (unlisted season, unchanged); 422 `invalid_effect` (element not in `EFFECT_KEYS`, or not defined by the chosen season, incl. any non-empty list with `season: null`); 503 `unavailable` (after validation, as today); 401/403 only from the wrapper | tier `admin` (org_roles or D86) |
| GET / PATCH | `/api/me` | unchanged | adds `effects: EffectKey[]` next to `season`: effective effects; `[]` when the read fails (logs `org_season_read_failed`, as today) | unchanged | unchanged |

PUT semantics (server, in the transaction):
- `effects` missing → base = the stored list (parsed: known keys only); present → base = the validated list (deduped).
- New stored list = `effectiveEffects(newSeason, base)`: so a `{season}`-only Save keeps the stored effects the new
  season defines and drops the rest (OQ-128 "Saving None … clears"); `{season: "christmas"}` from an old tab with
  `snowfall` stored keeps `snowfall`.
- Duplicates in `effects` are deduped, not refused.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/season.test.ts` › "EFFECT_KEYS are unique and match EFFECT_KEY_RE; every SEASONS[].effects entry is an EFFECT_KEYS member; christmas defines snowfall and season-cursor" | Lib list (SHL-06 first bullet) |
| `src/lib/season.test.ts` › "migration check uses EFFECT_KEY_RE (drift guard)" | Reads the new migration; asserts it contains `'^\{(E(,E)*)?\}$'` where `E = EFFECT_KEY_RE.source.slice(1, -1)`, and `cardinality(effects) <= ${EFFECTS_MAX}` |
| `src/lib/season.test.ts` › "parseEffects: non-array -> []; unknown/non-string dropped; deduped; EFFECT_KEYS order" | `["season-cursor","snowfall","snowfall","x",1]` → `["snowfall","season-cursor"]`; `null`, `"snowfall"`, `{}` → `[]` |
| `src/lib/season.test.ts` › "effectiveEffects: listed season ∩ stored, canonical order" | `("christmas", ["season-cursor"])` → `["season-cursor"]`; `("christmas", ["season-cursor","snowfall"])` → both in canonical order |
| `src/lib/season.test.ts` › "effectiveEffects: None, unlisted season, garbage -> []" | `(null, [...])`, `("easter", ["snowfall"])`, `(undefined, undefined)`, `("christmas", "snowfall")` → `[]` |
| `src/lib/season.test.ts` › "seasonEffects: christmas -> both; null -> []" | Helper |
| `src/lib/validate/season.test.ts` › "accepts {season} and {season, effects}" | `{season:"christmas"}` → `{season:"christmas"}` with no `effects` key; `{season:"christmas", effects:["snowfall"]}`; `{season:null, effects:[]}`; dupes `["snowfall","snowfall"]` → `["snowfall"]`; `["season-cursor","snowfall"]` → canonical order |
| `src/lib/validate/season.test.ts` › "malformed bodies -> field body" | Existing list (keep `{season:"christmas", org:"x"}`) + `{effects:[]}` (no season), `{season:"christmas", effects:null}`, `effects:"snowfall"`, `effects:[1]`, `effects:[null]`, 9-element array, `{season, effects, x}` |
| `src/lib/validate/season.test.ts` › "unlisted season -> field season, checked before effects" | `{season:"easter", effects:["x"]}` → `season` |
| `src/lib/validate/season.test.ts` › "effects not offered -> field effects" | `["glitter"]`, `["Snowfall"]`, `[""]` with christmas; `{season:null, effects:["snowfall"]}` |
| `src/app/api/org/settings/route.test.ts` › "user -> 200 {season, effects}, no-store; read with scope o1" | GET shape |
| `src/app/api/org/settings/route.test.ts` › "user and manager -> 403 forbidden, setOrgSettings not called" (body with effects) | AC2, R7 |
| `src/app/api/org/settings/route.test.ts` › "admin PUT {season, effects} -> 200, scope o1, sub s1, effects passed" | AC2; asserts call args `[pool, {orgId:"o1"}, "s1", {season:"christmas", effects:["snowfall"]}]` |
| `src/app/api/org/settings/route.test.ts` › "admin PUT {season} only -> setOrgSettings gets no effects key" | AC3 (keep-on-missing reaches the server as "missing") |
| `src/app/api/org/settings/route.test.ts` › "unknown / undefined effect -> 422 invalid_effect, setOrgSettings not called" | AC3; includes `{season:null, effects:["snowfall"]}` |
| `src/app/api/org/settings/route.test.ts` › existing "unknown key -> 422 invalid_season", "malformed body -> 400", "D86 super-admin -> 200", "no pool -> 503 after validation" (ported; add a 422 `invalid_effect` case to the no-pool test) | Regression |
| `src/server/org-settings/org-settings.db.test.ts` › "no row -> {season:null, effects:[]}" | AC1 |
| `…db.test.ts` › "SIM-141 old-image insert (org_id, season) reads effects []" | AC1 previous image: raw `insert into org_settings (org_id, season) values ($1,'christmas')`, then `select effects` = `[]` and `getOrgSettings` → `{season:"christmas", effects:[]}` |
| `…db.test.ts` › "set effects then read them back" | AC2 |
| `…db.test.ts` › "{season}-only save keeps the stored effects" | AC3 |
| `…db.test.ts` › "saving None or effects [] clears; stored list is effective after save" | OQ-128: christmas+both → `{season:null}` → stored `{}`; christmas+both → `{season:"christmas", effects:[]}` → `{}` |
| `…db.test.ts` › "getOrgSettings returns effective effects (None, stale key, undefined key)" | AC5 via raw inserts: `(null, '{snowfall}')` → `[]`; `('easter','{snowfall}')` → `{season:null, effects:[]}`; `('christmas','{future-kind,snowfall}')` → `["snowfall"]` |
| `…db.test.ts` › "one audit row per save with from/to and effects_from/effects_to" | AC4: two saves → 2 rows, metas `{from:null,to:"christmas",effects_from:[],effects_to:["snowfall","season-cursor"]}`, then `{from:"christmas",to:"christmas",effects_from:[…both],effects_to:["snowfall"]}`; action `org_settings.season_set`, entity `org_settings`, entity_id null, actor_sub |
| `…db.test.ts` › ported SIM-136 cases: "set then clear …", "same value again still writes one audit row", "stored unlisted key … recorded as from", "org isolation" (B's effects write does not change A's effects), "a failed write leaves no row and no audit row", "two concurrent first writes: metas chain" | Regression with new meta keys |
| `src/app/api/me/route.test.ts` › "effects field" › "GET returns effects from getOrgSettings, read with scope o1" | AC5 wiring |
| `src/app/api/me/route.test.ts` › "effects field" › "getOrgSettings throws -> 200 season null, effects [], org_season_read_failed logged once" | Best effort |
| `src/app/api/me/route.test.ts` › "effects field" › "super-admin GET and PATCH carry effects"; "a getOrCreateMember refusal never reads settings" | Ported |
| `scripts/schema-check.mjs` §28 | 5 columns; a row inserted without `effects` reads `{}`; `effects = null` refused 23502; `'{}'`, `'{snowfall,season-cursor}'`, `'{future-kind}'` accepted; refused 23514 `org_settings_effects_check`: `{Snowfall}`, `{""}`, `{"a b"}`, `{"a,b"}`, `{NULL}`, `{snow_fall}`, `{9tet}`, a 33-char key, 9 elements, `{{snowfall}}`. §1: "later run applies org_settings_effects" |

Commands: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; with local Postgres
`pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db` (record outputs in impl-log).

## Approach
1. **Lib** (`src/lib/season.ts`, after line 4). Frozen names and shapes for SIM-142–144:
   ```ts
   export const EFFECT_KEYS = ["snowfall", "season-cursor"] as const;
   export type EffectKey = (typeof EFFECT_KEYS)[number];
   /** Format of an effect key; the same element expression is in org_settings_effects_check (drift guard). */
   export const EFFECT_KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;
   export const EFFECTS_MAX = 8;
   export const SEASONS = [
     { key: "christmas", name: "Christmas", effects: ["snowfall", "season-cursor"] },
   ] as const satisfies readonly { key: string; name: string; effects: readonly EffectKey[] }[];
   export function seasonEffects(season: Season | null): readonly EffectKey[];
   /** Known keys only, deduped, EFFECT_KEYS order; anything that is not an array → []. */
   export function parseEffects(v: unknown): EffectKey[];
   /** SHL-06 effective rule: parseSeason(season)'s effects ∩ parseEffects(stored), EFFECT_KEYS order; [] otherwise. */
   export function effectiveEffects(season: unknown, stored: unknown): EffectKey[];
   ```
   `Season`, `parseSeason`, `readSeasonSetting`, `SEASON_INIT_SCRIPT` stay as they are. Pure code (R1 lib → lib).
2. **Validator** (`src/lib/validate/season.ts`): `validateSeasonPut(body): Validated<{ season: Season | null; effects?: EffectKey[] }>`.
   Order: object check → keys ⊆ `{season, effects}` and `season` present → `season` null or string (else `body`) →
   `effects` absent, or an array of ≤ `EFFECTS_MAX` strings (else `body`) → `parseSeason` (unlisted → `season`) →
   every element ∈ `seasonEffects(season)` (else `effects`) → value with `effects` deduped in `EFFECT_KEYS` order; the
   `effects` key is omitted from `value` when absent in the body.
3. **Errors**: `invalid_effect` in `src/lib/api/error.ts` and `src/ui/copy/api.ts`.
4. **Migration + README + schema-check** as above (R2: reviewed, forward-only, expand-only).
5. **Server** (`src/server/org-settings/org-settings.ts`), all queries through `orgQuery(…, scope, …)` (R6), org never
   from the body:
   - `getOrgSettings(db, scope): Promise<{ season: Season | null; effects: EffectKey[] }>` — `select season, effects from org_settings where org_id = $1`; returns `{ season: parseSeason(row?.season), effects: effectiveEffects(row?.season, row?.effects) }`.
   - `setOrgSettings(pool, scope, actorSub, input: { season: Season | null; effects?: readonly EffectKey[] }): Promise<{ season: Season | null; effects: EffectKey[] }>` replaces `setOrgSeason`. Same `withTx` flow as today (lines 25–54): ensure row; `select season, effects … for update`; `next = effectiveEffects(input.season, input.effects ?? old.effects)`; one `update org_settings set season = $2, effects = $3::text[], updated_at = now(), updated_by = $4::uuid where org_id = $1 returning season, effects`; `writeAudit` with action `org_settings.season_set`, entity `org_settings`, entityId null, `meta { from: old.season ?? null, to: input.season, effects_from: old.effects ?? [], effects_to: next }`; returns `{ season: parseSeason(row.season), effects: effectiveEffects(row.season, row.effects) }`.
   - `getOrgSeason` stays unchanged (existing tests; no new callers).
6. **Routes**: `/api/org/settings` GET returns `getOrgSettings(...)` as is; PUT maps `field` `"body"` → 400
   `invalid_request`, `"season"` → 422 `invalid_season`, `"effects"` → 422 `invalid_effect`, all before `getPool()`
   and any write; then `setOrgSettings(pool, ctx.scope, ctx.sub, v.value)` and returns its result. R7: 401/403 only
   from `withAuth` (tier `admin`), domain refusals 422 come before any side effect. `/api/me`: `readSettings` wraps
   `getOrgSettings` in the same try/catch (log `{event:"org_season_read_failed"}`, no error detail; fallback
   `{season:null, effects:[]}`), used at the 3 call sites (lines 49, 59, 82); `body(ctx, member, settings)` spreads
   `season` and `effects`. R1: route handlers are the only importers of `src/server/**`.
7. Run the checks and the DB commands; record outputs in `impl-log.md`.

## Specialist input used
- database-optimizer: adopted the migration shape (`add column … default '{}'`, `lock_timeout`, header comment), the
  one-statement `::text` regex check with `cardinality <= 8` and the NULL-element guard, no index, the `for update`
  merge in one update, keeping action `org_settings.season_set` with `from`/`to` plus `effects_from`/`effects_to`,
  schema-check §28 cases, README entry, drift test, old-image insert test. Rejected "sorted" storage in favour of
  `EFFECT_KEYS` order (one canonical order shared with the API output). Rejected "audit only on change" (see Assumption 2).
- api-platform-engineer: adopted the allow-list validator (`{season}` or `{season, effects}`), validation order
  400 → `invalid_season` → `invalid_effect`, new code `invalid_effect` registered in `error.ts` + `copy/api.ts`,
  `parseEffects` / `effectiveEffects` in lib, the drop rule on a season change, `{season, effects}` PUT response, one
  best-effort read in `/api/me`. Deferred `flow.ts` / `Session` parsing of `effects` to SIM-142 (client side, its
  ticket scope). Rejected "GET returns stored filtered to known keys" in favour of the effective list (Assumption 3).

## Assumptions
1. **Keep-on-missing with a season change (DB Q1, API Q4)**: the stored list after any Save is
   `effectiveEffects(newSeason, given ?? stored)`. A `{season}`-only Save keeps the effects the new season defines and
   drops the others; `None` clears all. This is OQ-128's "Saving None or a season that does not define an effect clears
   that effect from the stored list" (D153) and still satisfies the ticket's "an old tab's `{season}`-only Save must not
   clear effects" for the same season.
2. **Audit on a no-op Save (DB Q2, API Q3)**: keep SIM-136's behaviour, one row per successful PUT, including a Save
   that changes nothing. The ticket asks to "keep the existing season audit behaviour compatible"; SHL-06 requires one
   row per changing Save and does not forbid a row for an unchanged Save; the SIM-136 test "same value again still
   writes one audit row" stays. So every changing Save writes exactly one row (AC4).
3. **GET `effects` (DB Q3, API Q1)**: GET returns the effective list (`effectiveEffects(season, stored)`), the same rule
   as `/api/me`. After Assumption 1 the stored list is always effective for saves made by this image; only rows
   written by the previous image (e.g. it saved None and left `snowfall`) differ, and those keys are invisible to
   members and dropped by the next Save. One rule for both endpoints is simpler for SIM-142: `effects` is always a
   subset of `seasonEffects(season)`.
4. **Audit action and meta (DB Q4)**: keep `org_settings.season_set`; meta `{from, to, effects_from, effects_to}`.
   `from`/`effects_from` are the raw stored values (an unlisted key is recorded as is, as SIM-136 does); `to`/
   `effects_to` are the values written. No audit reader consumes this action (grep: only `org-settings.ts` and its test).
5. **DB check (DB Q5, API Q5)**: format-only element check by regex on the array's text form, plus `cardinality <= 8`
   and no NULL element; duplicates are not checked in the DB (the API dedupes). No helper function (no extra object).
6. **Error code**: new 422 `invalid_effect`; `invalid_season` unchanged. Over-long `effects` (> 8 elements) is a 400
   (malformed body), checked before any lookup.
7. **Canonical order**: `EFFECT_KEYS` order (`snowfall`, `season-cursor`) everywhere (DB, GET, PUT, `/api/me`, audit
   `effects_to`).
8. **Client parsing out of scope**: `src/lib/identity/flow.ts`, `src/lib/session.ts`, `theme-api.ts` start reading
   `effects` in SIM-142 via `parseEffects`; this ticket only adds the field (additive, current readers ignore it).
   The SIM-136 Theme page keeps sending `{season}` and keeps working.
9. **Hotspots**: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. In this batch SIM-142 edits
   `src/lib/season.ts` after this ticket merges (it builds on the frozen names above); no rebase expected.
10. Migration timestamp `20261207090000` assumes no other migration lands with a later timestamp before this one; if one
    does, the implementer renames to sort last before merge.

## Blocking questions
None

## Split proposal
None (about 150 lines of product code and migration, the rest tests and schema-check cases).
