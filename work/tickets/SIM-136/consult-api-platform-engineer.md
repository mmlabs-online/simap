## Findings

**Existing conventions (all in /home/user/simap)**
- There is no `src/app/api/org/**` yet. Admin config routes use plural nouns (`map-items`, `seat-sets`, `character-options`). `/api/org/settings` is still reasonable, and the ticket already names it. The `me/*` routes (`me/look/route.ts:13-49`) show the closest GET/PUT pair: they use `NO_STORE`, `dynamic = "force-dynamic"` and `withAuth(..., { tier })`.
- The `withAuth` wrapper (`src/server/http/with-auth.ts:47-128`) does these things in this order:
  1. 503 if config is bad.
  2. 401 `unauthenticated`.
  3. 403 `org_required`.
  4. 403 `forbidden` when `!atLeast(granted.tier, opts.tier)` (line 81).
  5. The member gate, which gives 403 `member_deactivated` or 503.
  6. For super-admin non-GET requests it writes the access audit, or returns 503.
  7. The handler.
- All 401/403 codes come from the wrapper, before the handler runs, so a PUT with `{ tier: "admin" }` meets R7 for free. The D86 super-admin grant is already handled inside `accessFromToken`, which gives Admin to a super-admin, so the PUT needs no extra code. Use `{ tier: "admin" }` for PUT and `{ tier: "user" }` for GET (as `src/app/api/map-items/[key]/route.ts:37` and `me/route.ts:38` do).
- Error shape: `apiError(status, code)` returns `{ error: { code } }`. Codes are a closed list in `src/lib/api/error.ts:1-108`, and `ApiErrorCode` is typed from it. Any new code must be added to that list. Existing codes: `invalid_request` (400), `not_allowed`, `invalid_look` (422), `unavailable` (503).
- Validation pattern (`me/look/route.ts:26-30`, `map-items/[key]/route.ts:28-31`):
  1. `readJson(req, limitBytes)` fails: 400 `invalid_request`.
  2. The validator returns `{ ok:false, field }`. Shape or body problems give 400 `invalid_request`. A well-formed but semantically bad value gives 422 with a specific code (`invalid_look`).
  3. Then `getPool()`; if it is null, 503 `unavailable`.
- Transaction and audit pattern: `src/server/map-items/edit.ts:37-53` has an `Abort` class and an `inTx` helper built on `withTx` (`@/server/db/tx`). It returns `{ ok:false, status, code }` refusals, and the route maps them with `apiError(r.status, r.code)`. `writeAudit(c, scope, {actorSub, action, entity, entityId, meta})` (`src/server/audit/write.ts:7-33`) must be called inside the tx. `entityId` is `uuid | null`. The season is keyed by org, so use `entityId: null` or the org id. Put `{from, to}` in `meta` (keys only, no secrets).
- Table pattern: other singleton-per-org tables use `org_id uuid primary key` (`db/migrations/20261125200000_map_items.sql:53`, `20261130120000_member_sync.sql:8`, `20261124160000_device_types.sql:33`). Follow `member_sync` for the new `org_settings`.
- `GET /api/me` (`src/app/api/me/route.ts:17-38`):
  - The `body()` helper builds `{sub,email,org,tier,access,member}`.
  - The best-effort precedent is the `stampTier` try/catch that logs `console.error(JSON.stringify({event:"member_tier_stamp_failed"}))` (lines 30-35).
  - There are two return paths: the super_admin branch (line 27) and the normal branch (line 36). Both go through `body()`, so adding the season there covers both.
  - `me/route.test.ts` mocks `@/server/db/pool` and `@/server/members/members` and fakes auth through `globalThis.__simapAuth` (lines 3-71). The new server module needs a `vi.mock` here, or existing `/api/me` tests will hit an unmocked pool object `{}`.
  - The PATCH also returns `body()` (line 59). Decide whether it carries the season. The additive change is harmless either way.
- Client read: `readMeResult` (`src/lib/identity/flow.ts:108-139`) hand-parses the body defensively and builds `me = {tier,email,member}`. The `MeResult.me` type is at lines 50-54. Unknown extra fields are ignored today, so adding `season` to the server response breaks nothing. To expose it, add an optional `season?: string | null` to `MeResult.me` and parse `typeof obj.season === "string" ? obj.season : null`. Do not validate the key against the registry in flow.ts, which stays pure. The parse and apply step belongs to `parseSeason` in `src/lib/season.ts` (SIM-137). `viewForMe` (lines 66-88) maps only `tier/email`, so the `ready` view would need the season added later. Keep that out of this ticket unless a field is wanted now. Tests are in `src/lib/identity/flow.test.ts`. Other consumers of `readMeResult`: `src/ui/auth/AuthGate.tsx`, `DevGate.tsx`, `src/lib/identity/dev-flow.ts`.

## Recommendations
1. **Path and shapes** (the ticket's AC)
   - `GET /api/org/settings` returns `200 { season: string | null }`.
   - `PUT /api/org/settings` with body `{ season: string | null }` returns `200 { season }`, the new value.
   - Both send `NO_STORE`.
   - Make the PUT strict: the body must be an object with exactly the key `season`, and `season` must be a string or `null`. If the key is missing, reject it, because a missing key is not "turn off".
2. **Errors**
   - Wrong body shape, wrong type, or `season` not string/null: 400 `invalid_request`.
   - Well-formed string that is not in the registry: 422 with a new code. Add `invalid_season` to `API_ERROR_CODES`, mirroring `invalid_look`. Prefer it over the generic `not_allowed`, which in this codebase means a domain permission refusal. Say so in the plan.
   - Do the registry check in the validator in `src/lib/validate/season.ts`, returning `field: "body"` for 400 and `field: "season"` for 422, following `validatePixelLookV2`. `src/lib/validate` may import `src/lib/season.ts` because both are lib.
   - Non-admin: 403 `forbidden` from the wrapper only. Do not add role checks in the handler.
   - Call `getPool()` after validation, as the look route does.
3. **Server module** `src/server/org-settings/` (`import "server-only"`)
   - `getOrgSeason(db, scope)`: select by `org_id`, then run the stored value through `parseSeason`, so an unknown or removed key becomes `null`. Use `orgQuery`.
   - `setOrgSeason(pool, scope, actorSub, season)`: use `withTx`. Inside it:
     1. Lock or read the old row with `select ... for update`, or do `insert ... on conflict (org_id) do update ... returning` and read the old value from a prior select in the same tx.
     2. Upsert with `updated_at = now()` and `updated_by`.
     3. Call `writeAudit` with `action` like `org.season.set`, `entity: "org_settings"`, and `meta: {from, to}`.
   - Decide whether setting the same value (a no-op) writes an audit row. AC says "one audit row"; keep it simple and always write.
   - `updated_by`: the sub is a uuid. Check the other tables for whether it should be a plain uuid with no FK, as the member tables do.
4. **`/api/me`**
   - Add `season` to `body()` as a new parameter.
   - Read it in a helper `readSeasonBestEffort(pool, ctx.scope)` that wraps `getOrgSeason` in try/catch, logs `{event:"org_season_read_failed"}` (no error text or secrets), and returns `null`. Call it in both branches.
   - The read must not delay or fail the member path. Run it after the member lookup, and do not put it before `getOrCreateMember`.
   - Consider running it in parallel with `stampTier` (`Promise.all` with each caught separately). If the plan keeps it sequential, note the extra query on the gate's critical path (one PK lookup).
   - The response stays additive: `season` is a new key, always present as a string or `null`. Document that clients must tolerate unknown season keys (an old client with a newer registry).
5. **Tests**
   - Route tests copy `me/route.test.ts`'s `fakeAuth` stub and `vi.mock("@/server/org-settings/...")`. Cases:
     - 403 for the user and manager tiers, with the mock not called.
     - 422 for an unknown key.
     - 400 for a bad body.
     - 200 for set and for clear.
     - A D86 super-admin PUT succeeds, and the access-audit stub is called.
     - `/api/me` returns `season: null` when the read throws.
   - Add the same `vi.mock` for the new server module to the existing `me/route.test.ts` (default: resolves `null`).
   - Add `flow.test.ts` cases for a missing, null and string `season` in `readMeResult`.
   - The layers guard (`pnpm check:layers`) allows api → server and lib. `src/lib/season.ts` must stay pure.
   - A `WITH_AUTH_MARK` test probably scans routes, so wrap both exports with `withAuth`.
6. **Migration** (High path): create only `org_settings`, with `org_id uuid primary key`, `season text null check (season ~ '^[a-z][a-z0-9_-]{0,31}$')` (or similar), `updated_at timestamptz not null default now()` and `updated_by uuid`. No backfill, and no change to other tables. The "no row means null" reading is already in AC. Update `pnpm schema:check` expectations if it lists tables.

## Risks
- `/api/me` is the auth gate's critical path (`readMeResult` and `viewForMe` fail closed). A thrown read, an unmocked pool in tests, or a slow query would hurt it. The try/catch and the null fallback are essential.
- A 401/403 after the write would break R7 (`apiFetch` re-sends once on 401/403). Keep all tier checks in the wrapper. Do not return `forbidden` from the server module.
- Adding a code to `API_ERROR_CODES` may have a UI-side map (check `src/ui/copy` for exhaustive handling of `ApiErrorCode`), which would break `pnpm typecheck` until it is filled in.
- If the audit action name is filtered or listed somewhere (e.g. `src/server/audit/audit.ts` and `/api/audit/facets`), a new action may need an entry there. I did not verify this, so check it in the plan.
- The `check` on the season format must not hard-code the list. Otherwise each new season needs a migration (this is the ticket's design intent).

## Open questions
1. 422 code: new `invalid_season` (recommended), or reuse `not_allowed`?
2. Should `PATCH /api/me` also return the season? It changes nothing today and is cheap, but it adds a second read.
3. Should a PUT of the same value write an audit row?
4. Should `MeResult.me.season` be added in `flow.ts` in this ticket? The ticket's technical notes list `flow.ts`, so I assume yes, as an optional field only, with `viewForMe` unchanged.
5. Is `entity_id` for the audit row null or the org id? Check how existing org-level audits (e.g. map-items) do it before choosing.
