Status: READY

# Plan — SIM-136: Store the org season and serve it through the API

## Scope summary
- `docs/spec-v1.md` §6 SHL-04 (lines 1023-1026), **Season list in code**: "simap keeps a list of seasons in code. Each
  season has a stable key (e.g. `christmas`), an English display name and a light and a dark palette. Christmas is the
  only season in this scope. To add a season you add a list entry and its palette file, with no schema change and no
  migration. Only one season can be on for an org at a time." (Palettes are SIM-137; this ticket ships keys and names.)
- §6 SHL-04 (lines 1027-1034), **Org setting (Admin)**: "An org Admin (including the D86 super-admin grant, Admin in the
  token's `org` only) turns a season on (picks one from the list) or off for their org ... stored per org in the DB with
  `org_id`, read and written only for the verified token's `org` ... Managers and Users cannot change it (403 from the
  auth wrapper, R7). An unknown season key is refused with 422 at the API. A stored key that is no longer in the list
  counts as off. Every change writes one audit row (SYS-03) with the old and new key." "There is no automatic end date
  (OQ-103)."
- §6 SHL-04 (lines 1058-1061), **Change reaches members**: "Other members' open tabs pick it up the next time they read
  `GET /api/me` ... No realtime push." (This ticket adds the field to `/api/me`; the client refresh is SIM-137.)
- §4 OrgSeason (line 148): "org (one per org), season key (optional; empty = off), updated by, updated at ... The key is
  plain text checked against the season list in code at the API, not a DB enum, so adding a season needs no migration.
  No row, empty key or a key no longer in the list = no season. Not used for authorization."
- D146 (work/decisions.md): manual on/off only, no end date (OQ-103); members read the setting through `/api/me`, no
  realtime (OQ-105).
- CLAUDE.md R1, R2, R6, R7, R3 (nothing new), R5.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration only adds the new table (previous image keeps working); `pnpm migrate:smoke` and `pnpm schema:check` pass. | Read `db/migrations/20261206150000_org_settings.sql`: one `create table`, nothing else. Run `pnpm migrate:smoke` and `pnpm schema:check` (local Postgres); section `1` asserts the file is applied, new section `28` asserts columns, PK and the format check. |
| 2 | `PUT /api/org/settings` by an Admin sets a listed season or turns it off (`null`), returns the new value, and writes one audit row with old and new key in the same transaction. | `src/app/api/org/settings/route.test.ts` › "admin PUT christmas -> 200 {season}", "admin PUT null -> 200 {season:null}"; `org-settings.db.test.ts` › "set then clear: one row, one audit row per PUT with {from,to}", "a failed write leaves no row and no audit row". |
| 3 | Manager / User get 403 from the auth wrapper with no write; unknown key 422; malformed body the project's validation error. | route test › "user and manager PUT -> 403 forbidden, setOrgSeason not called", "unknown key -> 422 invalid_season", "malformed body -> 400 invalid_request"; `src/lib/validate/season.test.ts`. |
| 4 | `GET /api/org/settings` and `GET /api/me` return the season of the token's org only; no row, `null` or an unlisted stored key → `null`. | route tests (getOrgSeason called with scope org `o1`, result passed through); `me/route.test.ts` › "season field"; db test › "no row -> null", "stored unlisted key -> null", "org isolation". |
| 5 | A failure reading the season never fails `/api/me` (season `null`, error logged). | `me/route.test.ts` › "getOrgSeason throws -> 200 with season null and org_season_read_failed logged". |
| 6 | Org isolation: a write in org A is not visible in org B (DB integration test). | `org-settings.db.test.ts` › "org isolation: A's write is not visible in B and B's write does not change A" (`pnpm test:db`, CI). |

## Ming verification after merge
None (all criteria are verifiable locally; the manual curl set/clear against `pnpm dev` in the ticket's test plan is
optional for the implementer and recorded in impl-log.md).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261206150000_org_settings.sql` | create | New table `org_settings` (R2, expand-only). | **High** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | modify (append after line 176) | Schema doc bullet "Org settings (SIM-136, ...)" with rollback note, as every migration has (README.md:141-148 model). | no |
| `scripts/schema-check.mjs` | modify | Stage-1 assertion next to lines 240-243 and a new section `// 28 org settings (SIM-136)` after section 27 (ends ~line 2543, before `// extras`). | no |
| `src/lib/season.ts` | create | Season registry shared with SIM-137/139: `SEASONS`, `Season`, `SEASON_KEY_RE`, `parseSeason`. Pure lib. | no |
| `src/lib/season.test.ts` | create | Registry unit tests + drift guard against the migration regex. | no |
| `src/lib/validate/season.ts` | create | PUT body validator (`Validated<{ season: Season \| null }>`). | no |
| `src/lib/validate/season.test.ts` | create | Validator unit tests. | no |
| `src/lib/api/error.ts` | modify (lines 1-108) | Add `"invalid_season"` to `API_ERROR_CODES` (after `invalid_look`, line 71). | no |
| `src/ui/copy/api.ts` | modify (~line 81) | `errors` is `satisfies Record<ApiErrorCode, string>` (line 118): add `invalid_season: "Choose a season from the list."`, else typecheck fails. | no |
| `src/server/org-settings/org-settings.ts` | create | `import "server-only"`; `getOrgSeason`, `setOrgSeason` (R6 via `orgQuery`, tx + audit). | no |
| `src/server/org-settings/org-settings.db.test.ts` | create | DB integration tests (upsert, audit, isolation, rollback, race). | no |
| `src/app/api/org/settings/route.ts` | create | `GET` (tier user) and `PUT` (tier admin) via `withAuth`. | no |
| `src/app/api/org/settings/route.test.ts` | create | Route tests (fakeAuth pattern of `me/route.test.ts:22-45`). | no |
| `src/app/api/me/route.ts` | modify (lines 17-21, 23-39, 41-62) | `body()` gains `season`; best-effort read in GET (both branches) and PATCH. | no |
| `src/app/api/me/route.test.ts` | modify | Mock the new server module (lines 3-14); add `season: null` to the full-body `toEqual`s at lines 88, 204, 231; new cases. | no |
| `src/lib/identity/flow.ts` | modify (lines 1-5 imports, 50-54 type, 130-133 parse) | `MeResult.me.season?: Season \| null`, parsed with `parseSeason` in `readMeResult`. `viewForMe` unchanged. | no |
| `src/lib/identity/flow.test.ts` | modify | `readMeResult` season cases; update any existing `me` `toEqual` that now gains `season: null`. | no |

`src/app/api/routes-guarded.test.ts` needs no change (it scans every `route.ts` and will require `withAuth` on both new
exports).

## Data model / migration
`db/migrations/20261206150000_org_settings.sql` (later than the newest `20261206120000_map_items_more_floors.sql`):

```sql
-- SIM-136 (SHL-04, D146): one row per org with the org's seasonal colour theme. Expand-only: a new table; no existing
-- table, column or constraint changes. The previous image never reads it. No row or season null = no season; the key
-- is checked against the season list in code at the API (src/lib/season.ts), the check here is format only, so a new
-- season needs no migration. No seed, no backfill, no trigger.
set local lock_timeout = '5s';

create table org_settings (
  org_id uuid not null,
  season text null,
  updated_at timestamptz not null default now(),
  updated_by uuid null,
  constraint org_settings_pkey primary key (org_id),
  constraint org_settings_season_check check (season is null or season ~ '^[a-z][a-z0-9-]{0,31}$')
);
```

- `org_id` has no FK (orgs live in Identity, README.md:23). `updated_by` is the actor `sub`, plain uuid, no FK (precedent
  `rooms.disabled_by`; notifications avoid member FKs for lock order, README.md:133-136).
- No other index (the PK is the only access path). `schema:check` section 2 (R6 catalogue, lines 247-268) passes
  unchanged: `org_id not null`, no FK, no non-PK unique index.
- Downgrade: none (forward-only). Rollback = previous image, which ignores the table; if the feature is withdrawn, a
  later migration drops it. Written into the README bullet.

`schema-check.mjs` additions:
- Stage 1 (after line 243): `check("1 later run applies org_settings", later.some((l) => l.includes("org_settings")));`
- Section `// 28 org settings (SIM-136)` (same `tx` / `refused` / `rows` helpers as section 22, lines 1978-2039):
  columns = 4; `null` and `'christmas'` and `'new-year-2027'` accepted; `'Christmas'`, `''`, `' christmas'`,
  `'9tet'`, `'snow_day'` and a 33-character key refused with `23514 org_settings_season_check`; a duplicate `org_id`
  refused with `23505 org_settings_pkey`. Use fresh `randomUUID()` orgs inside rolled-back `tx` blocks so nothing leaks
  into `counts()` (do not add the table to `counts()`; `seed:dev` does not write it).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/org/settings` | — | `200 { season: string \| null }`, `Cache-Control: no-store` | 401/403 from wrapper; 503 `unavailable` (no pool); 500 `internal` (wrapper, on a thrown read) | `withAuth(..., { tier: "user" })`: any member |
| PUT | `/api/org/settings` | JSON `{ season: string \| null }`, exactly that one key | `200 { season: string \| null }` (the stored value), `no-store` | 400 `invalid_request` (unreadable JSON, not an object, missing `season`, extra key, `season` neither string nor null); 422 `invalid_season` (string not in `SEASONS`); 401/403 only from the wrapper; 503 `unavailable` | `withAuth(..., { tier: "admin" })`: Admin from `org_roles` or the D86 grant (handled in `accessFromToken`; the wrapper also writes the super-admin access audit for non-GET) |
| GET | `/api/me` | — | existing body plus `season: string \| null` (always present) | unchanged | unchanged |
| PATCH | `/api/me` | unchanged | existing body plus `season` (same `body()` helper) | unchanged | unchanged |

Clients must treat an unknown season string as "no season" (an older client with a newer server); `readMeResult` does
this via `parseSeason`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/season.test.ts` › "SEASONS has christmas with an English name; keys unique" | Registry (SHL-04 Season list) |
| `src/lib/season.test.ts` › "every key matches SEASON_KEY_RE" | Registry/DB drift (a listed key must pass the DB check, else PUT 500s) |
| `src/lib/season.test.ts` › "migration check uses SEASON_KEY_RE.source" (reads `db/migrations/20261206150000_org_settings.sql` with `node:fs`, expects it to contain `` `'${SEASON_KEY_RE.source}'` ``) | One regex in DB and lib (batch note) |
| `src/lib/season.test.ts` › "parseSeason: 'christmas' -> 'christmas'; null, undefined, '', 'Christmas', 'easter', 5, {} -> null" | AC4 (unlisted key = off) |
| `src/lib/validate/season.test.ts` › "{season:'christmas'} ok; {season:null} ok" | AC2 |
| `src/lib/validate/season.test.ts` › "non-object / array / null / {} / {season:1} / {season:true} / extra key -> field 'body'" | AC3 (400) |
| `src/lib/validate/season.test.ts` › "{season:'easter'}, {season:'Christmas'}, {season:''} -> field 'season'" | AC3 (422) |
| `src/app/api/org/settings/route.test.ts` › "GET as user -> 200 {season}, no-store; getOrgSeason called with scope org o1" | AC4 |
| route.test › "GET no pool -> 503 unavailable" | errors |
| route.test › "user and manager PUT -> 403 forbidden, setOrgSeason not called" | AC3, R7 |
| route.test › "admin PUT christmas -> 200 {season:'christmas'}; setOrgSeason(pool, scope o1, 's1', 'christmas')" | AC2, R6 (org from token) |
| route.test › "admin PUT null -> 200 {season:null}" | AC2 (turn off) |
| route.test › "unknown key 'easter' -> 422 invalid_season, setOrgSeason not called" | AC3 |
| route.test › "malformed body (not JSON, [], {}, {season:1}, {season:'christmas', org:'x'}) -> 400 invalid_request, setOrgSeason not called" | AC3 |
| route.test › "D86 super-admin PUT -> 200, accessAudit called" | D86 grant |
| route.test › "PUT no pool -> 503 after validation" | errors |
| `src/app/api/me/route.test.ts` › existing full-body cases now include `season: null` (mock default resolves `null`) | additive field |
| me/route.test › "GET returns season from getOrgSeason (christmas); called with scope o1" | AC4 |
| me/route.test › "getOrgSeason throws -> 200, season null, console.error once with {event:'org_season_read_failed'} and no error text" | AC5 |
| me/route.test › "super-admin GET carries season" | both branches |
| me/route.test › "getOrCreateMember refusal -> getOrgSeason not called" | read stays after the member path |
| me/route.test › "PATCH response carries season" | PATCH body shape |
| `src/lib/identity/flow.test.ts` › "readMeResult season: 'christmas' kept; missing, null, 'easter', 7 -> null" | client parse (batch note) |
| `src/server/org-settings/org-settings.db.test.ts` › "no row -> null" | AC4 |
| db › "set then clear: one row; audit rows {from:null,to:'christmas'} then {from:'christmas',to:null}, action org_settings.season_set, entity org_settings, entity_id null, actor_sub = SUB, org_id = A; updated_by = SUB" | AC2 |
| db › "same value again still writes one audit row {from:'christmas',to:'christmas'}" | decision: every PUT audits |
| db › "stored unlisted key ('easter', raw insert) -> getOrgSeason null" | AC4 |
| db › "org isolation: A set christmas -> B reads null; B set null -> A still christmas; audit rows only in their own org" | AC6, R6 |
| db › "a failed write (actor sub 'not-a-uuid') throws and leaves no org_settings row and no audit row" | AC2 same transaction |
| db › "two concurrent first writes on a fresh org: audit metas chain (second.from === first.to)" | race on the old value |

## Approach
1. **Registry** `src/lib/season.ts` (pure, no imports outside lib):
   ```ts
   export const SEASON_KEY_RE = /^[a-z][a-z0-9-]{0,31}$/;
   export const SEASONS = [{ key: "christmas", name: "Christmas" }] as const;
   export type Season = (typeof SEASONS)[number]["key"];
   export function parseSeason(v: unknown): Season | null; // listed key -> key, anything else -> null
   ```
   `name` is the English display name (D36: SIM-139 may still put page copy in `src/ui/copy/`). SIM-137 adds its
   init-script/controller helpers to this file later; keep this ticket's exports stable.
2. **Validator** `src/lib/validate/season.ts`: `validateSeasonPut(body: unknown): Validated<{ season: Season | null }>`
   (type from `./room`). Not a plain object, keys other than exactly `["season"]`, or `season` not string/null →
   `{ ok:false, field:"body" }`; a string where `parseSeason` is null → `{ ok:false, field:"season" }`.
3. **Error code**: add `invalid_season` to `API_ERROR_CODES` and its copy in `src/ui/copy/api.ts` (reason: `not_allowed`
   means a domain permission refusal here; `invalid_look` is the precedent).
4. **Migration + README + schema-check** as in "Data model". Run `pnpm migrate:smoke` and `pnpm schema:check` locally
   (R2: forward-only, expand-only, one `create table`).
5. **Server module** `src/server/org-settings/org-settings.ts` (`import "server-only"`; R6: every statement through
   `orgQuery` with `org_id = $1`, scope from `ctx.scope` only):
   - `getOrgSeason(db: { query }, scope): Promise<Season | null>`: `select season from org_settings where org_id = $1`;
     return `parseSeason(rows[0]?.season)`.
   - `setOrgSeason(pool: TxPool, scope, actorSub: string, season: Season | null): Promise<Season | null>` inside
     `withTx` (`@/server/db/tx`):
     1. Ensure the row: `insert into org_settings (org_id) select o.org_id from (select $1::uuid as org_id) o where
        o.org_id = $1::uuid on conflict (org_id) do nothing` (subselect form as in `audit/write.ts:22-24`, satisfies
        the guard). Under READ COMMITTED a concurrent first insert makes this wait until the other commits.
     2. Lock and read the old value: `select season from org_settings where org_id = $1 for update`. Keep the raw
        stored key for the audit (`from = rows[0].season`, not passed through `parseSeason`), so an old key that is no
        longer listed is still recorded.
     3. `update org_settings set season = $2, updated_at = now(), updated_by = $3::uuid where org_id = $1 returning
        season`.
     4. `writeAudit(c, scope, { actorSub, action: "org_settings.season_set", entity: "org_settings", entityId: null,
        meta: { from, to: season } })` (keys only, no secrets).
     Every PUT writes one audit row, also when the value is unchanged (AC "one audit row" per change; simplest and
     tested). This order gives a correct `from` under concurrency (rejects the consult's single-statement CTE, which
     still reads `null` twice on a racing first write).
6. **Route** `src/app/api/org/settings/route.ts`: `dynamic = "force-dynamic"`, `NO_STORE`, same shape as
   `me/look/route.ts:13-38`. PUT: `readJson(req)` → 400; `validateSeasonPut` → 400 / 422 `invalid_season`;
   `getPool()` → 503; `setOrgSeason(pool, ctx.scope, ctx.sub, v.value.season)`; `Response.json({ season })`. No role
   check in the handler: 401/403 come only from `withAuth` before any side effect (R7). Validation happens before any
   DB call.
7. **`/api/me`** (`src/app/api/me/route.ts`): `body(ctx, member, season)`. Local helper
   `readSeason(pool, scope)` wraps `getOrgSeason` in try/catch, logs
   `console.error(JSON.stringify({ event: "org_season_read_failed" }))` (no error text, R3/domain focus: no PII in
   logs) and returns `null`, following the `stampTier` precedent (lines 30-35). GET: super-admin branch reads the season
   after `getMember`; normal branch reads it after `getOrCreateMember` succeeds and after `stampTier` (sequential, one
   PK lookup on the gate's critical path; accepted). PATCH: read after `setOwnDisplayName` succeeds, so the PATCH body
   (which `AuthGate.tsx:557` feeds into `readMeResult`) keeps the same shape.
8. **Client parse** `src/lib/identity/flow.ts`: import `parseSeason`/`Season` from `@/lib/season` (lib → lib, R1);
   `me.season?: Season | null`; `readMeResult` sets `season: parseSeason(obj.season)` whenever it builds `me`.
   `viewForMe`, `GateView`, `MeView` unchanged (SIM-137 wires the season into the session/UI).
9. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; plus `pnpm test:db`,
   `pnpm migrate:smoke`, `pnpm schema:check` against the local compose Postgres.

Rules: R1 (lib pure; route is the only entry into server), R2 (one forward-only expand migration + README), R6 (org from
token, `orgQuery`, `org_id` PK, season never used for authorization), R7 (403 only from the wrapper; 422/400 before
any write), R3 (no new env), R5 (tests above).

## Specialist input used
- database-optimizer: adopted table shape (`org_settings`, `org_id` PK, `season text null` + named format check,
  `updated_at`, `updated_by uuid` without FK), timestamp `20261206150000`, no seed/trigger, README bullet, schema-check
  stage-1 line and constraint cases, `withTx` + `writeAudit` in the same tx, db test cases incl. rollback and isolation.
  Changed: key regex uses hyphen, not underscore (batch note `^[a-z][a-z0-9-]{0,31}$`, matches `builtin_key` style).
  Race: chose "ensure row, `for update`, update" instead of their recommended CTE (c), because (c) still records a
  wrong `from` when two first writes race; the race test covers it. Open questions answered: audit on every PUT, also
  no-op (yes); `entity_id` null (precedent `map_item.*` audits use null, `map-items-edit.db.test.ts:242`); action
  `org_settings.season_set`; `migrate:smoke` needs no change (it applies whatever files exist).
- api-platform-engineer: adopted paths/shapes, strict body (exactly `season`, missing key = 400), new 422
  `invalid_season` (not `not_allowed`), validator `field:"body"`/`field:"season"` split, `getPool()` after validation,
  wrapper-only 403, `readSeason` best-effort helper and log event name, read after the member path, mock in
  `me/route.test.ts`, `flow.ts` optional field. Answers: PATCH also returns the season (yes, because the gate parses the
  PATCH response with `readMeResult`); `flow.ts` uses `parseSeason` (unlike the consult's "do not validate in flow.ts")
  so an unknown key reaches the UI as `null`, matching spec line 148 for old clients; still pure lib. Their copy-map
  risk confirmed: `src/ui/copy/api.ts` must get the new code. No audit action list exists to update (action names are
  only in server code).
- Batch notes from the orchestrator: all adopted (regex, `SEASONS` with key + English name, `Season` type, `parseSeason`,
  `invalid_season`, `MeResult.me.season`). Name pinned for SIM-137/139: `Season` is the key union and the display field
  is `name`; SIM-137's architect consult guessed `SeasonKey`/`displayName`, so the SIM-137 plan should use `Season`/`name`.
  Extra export `SEASON_KEY_RE` (needed for the drift test).

## Assumptions
- Identity `sub` is a uuid for every caller, including the D86 super-admin (already required by
  `audit_log.actor_sub uuid not null`, which every audited write uses with `ctx.sub`).
- `GET /api/org/settings` lets a thrown DB error surface as the wrapper's 500 `internal`; only `/api/me` is best-effort.
- No `seed:dev` change (no demo season); out of scope.
- Hotspots: SIM-137 (same batch) also edits `src/lib/season.ts` and `src/lib/identity/flow.ts`; SIM-139 reads the
  route and registry. The batch builds tickets one at a time on the session branch, so SIM-137 starts from this
  ticket's merged files; no parallel conflict expected. SIM-135 (DONE, unmerged state possible) touched
  `db/migrations/` and may touch `db/migrations/README.md` / `scripts/schema-check.mjs`; expect a trivial rebase on
  those append points.
- Size: roughly 250 lines of product code plus about 350 lines of tests; one implement/review cycle, no split.

## Blocking questions
None.

## Split proposal
None.
