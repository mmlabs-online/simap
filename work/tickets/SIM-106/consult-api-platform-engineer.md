# Consult — api-platform-engineer (SIM-106)

## Findings

SIM-106 consult. I only read code; I ran no checks.

**What exists**
- `src/server/seat-sets/seat-sets.ts` has only `listSeatSets(db, scope)`. It uses `orgQuery` and returns hidden sets too. There is no write path yet.
- `src/lib/seat-sets/types.ts` has `SEAT_SET_MODES`, `SEAT_SET_LIMITS {name:60, list:200}` and `SeatSetDto`.
- No `src/lib/validate/seat-sets.ts` and no `src/app/api/seat-sets/**` yet.
- DB (`db/migrations/20261203120000_seat_sets.sql`), constraints that matter for the API:
  - `seat_sets_name_check`: `btrim(name) <> ''` and ≤ 60 characters.
  - `seat_sets_mode_check` and `seat_sets_keys_check`: desk_key is set unless the mode is `chair`, and chair_key is set unless the mode is `desk`.
  - `seat_sets_default_not_hidden_check`: the default set cannot be hidden.
  - Unique index `seat_sets_org_name_key` on `(org_id, device_type_key(name))`. This is the case- and space-insensitive name rule.
  - Unique partial index `seat_sets_org_default_key`, so there is at most one default per org.
  - `seat_sets_desk_fkey` and `seat_sets_chair_fkey`: composite `(org_id, key)` → `map_items (org_id, builtin_key)`, `on delete restrict`.
  - `seats_seat_set_fkey` points at the set, `on delete restrict`.
- Missing in the DB:
  - Nothing stops `is_default` from being flipped to false, and nothing stops the default row from being deleted.
  - `seat_sets_seed` uses `on conflict do nothing` with no conflict target. It runs on every member insert, so it silently re-creates "Standard" if the org has no default. If a non-default set is named "Standard", the seed is silently skipped. This is security-review finding 2.
- Pattern to copy:
  - `src/app/api/map-items/route.ts`: `withAuth(..., {tier:"user"})`, `getPool()` returning 503 `unavailable`, and `Cache-Control: no-store`.
  - `src/app/api/map-items/[key]/route.ts`: `tier:"admin"`, `readJson(req, bodyBytes)`, a validator returning `Validated<T>` (`{ok:false, field}` maps to 400 `invalid_request`), and a custom 409 `item_in_use` body with `rooms`.
  - `src/server/map-items/edit.ts`:
    - `withTx` plus an `Abort` class that carries a refusal.
    - A locked read (`for update` or `for no key update`).
    - A no-change request writes and audits nothing.
    - `writeAudit(c, scope, {actorSub, action, entity, entityId, meta})`.
    - `src/server/map-items/pg-error.ts` maps 23505 on a named constraint to a domain code.
  - The `text()` helper in `src/lib/validate/map-item.ts` does NFC, collapses whitespace runs, trims, and rejects control and format characters. Reuse it, by exporting it or moving it to a shared file. The code point limit is 60.
  - `ApiErrorBody` in `@/lib/api/error` is the error body type.

## Recommendations

1. **Validators**, `src/lib/validate/seat-sets.ts` (AC 2), with unit tests:
   - `validateSeatSetCreate`: `{name, mode, deskKey?, chairKey?, hidden?}`.
   - `validateSeatSetPatch`: a non-empty partial of name, mode, deskKey, chairKey, hidden. Reject unknown keys (400 `invalid_request`), like `validateMapItemPatch`.
   - Keys must pass `isMapItemKey`. No `isDefault` field is accepted from clients.
   - Require-by-mode (422): `desk_chair` needs desk and chair, `desk` needs desk, `chair` needs chair.
   - The server nulls the key the mode does not use. A key that conflicts with the mode should be rejected with 422, not silently dropped. Pick one rule and test it.
   - Where the 400 and 422 line sits: treat a bad shape or type as 400. Treat a missing required item for the mode (AC 2 says 422), a wrong group or size, and an unknown item as 422. This has to be decided in the validator or the service layer, because the current `Validated` type only yields 400.
2. **Server**, `src/server/seat-sets/` (new `edit.ts`, or extend `seat-sets.ts`):
   - `createSeatSet` and `updateSeatSet(db, scope, actorSub, id, patch)` in one transaction.
   - Create: read the desk and chair rows from `map_items` scoped by org and check them (item 3). Insert with `is_default=false`. Audit `seat_set.create`, with meta carrying the name, mode and keys.
   - Update: `select ... from seat_sets where org_id=$1 and id=$2 for update`; not found → 404 `not_found`. The id path segment must pass `validate/uuid.ts`, otherwise 404.
   - If mode or desk_key changes, count the distinct rooms where `seats.org_id=$1 and seat_set_id=$2`. If the count is above 0, refuse with 409 `item_in_use` and `rooms`. Reuse the same response shape as map-items (`{error:{code:"item_in_use", rooms}}`).
   - Allowed while in use: rename, chair swap, hide and show. Per the spec, a chair swap is also allowed when the mode stays the same. Check the case where the mode changes from `desk_chair` to `desk` with chair_key set to null. It is a mode change, so refuse it.
   - No-op patch: write nothing and audit nothing (the map-items rule). Otherwise write one audit row (`seat_set.update`) with `fields` and from/to values, like `map_item.update`. This satisfies "each change writes one audit row".
   - There is no delete endpoint. Never delete.
3. **Item checks (AC 2)**, org-scoped read of `map_items`:
   - Desk: the item's library group is `desk` and it is 2 × 1.
   - Chair: the item's library group is `chair`. The spec says 1 × 1.
   - Use `libraryItem(key)` for the group, because an Admin can edit `map_items.group_name` (PATCH accepts `group`). Check the w and h from the org row or the library. For non-fixture kinds they are fixed (`fixedSize` is true when the kind is not "fixture"), so the library is the safe source.
   - Hidden items: the spec says nothing about picking a hidden desk. Chairs cannot be hidden. I suggest allowing it, or ask Ming (open question 1).
   - A missing row or an unknown key → 422 (a distinct code such as `item_not_found`, or reuse `not_allowed`).
4. **Default set rule (AC 4):**
   - Hiding the default → 422 `not_allowed`. The DB check already backstops it with 23514.
   - Also refuse any attempt to change `is_default` (the API never accepts it).
5. **DB hardening migration** (forward-only, R2; security-review follow-up 2):
   - A trigger, or a check plus a `before update or delete` trigger, that refuses delete of an `is_default` row and refuses `is_default true → false`.
   - Change `seat_sets_seed` to insert only when the org has no seat_sets rows at all, or only when the org has never had a default. That keeps "a deleted row stays deleted". Add a conflict target on `seat_sets_org_default_key`, so a name clash with "Standard" is not hidden.
   - Document the behaviour in the migrations README.
   - This is a schema change, so check whether `db/migrations/**` is a High path in `.claude/loop.config.md` (the ticket says Gate: none). The security follow-up lists it under SIM-106, so it is in scope.
   - The DB needs it even though the API never un-defaults, since app bugs and manual SQL can still do it. If you want to stay smaller, ask Ming whether the API-only guard is enough.
6. **Constraint mapping (security follow-up 3).** Add `seat-sets/pg-error.ts`, the same pattern as `mapItemConflict`:
   - 23505 on `seat_sets_org_name_key` → 409 `seat_set_name_taken`. Also pre-check in the transaction, so the common case is a clean 409. The unique index is the race backstop.
   - 23503 on `seat_sets_desk_fkey` or `seat_sets_chair_fkey` → 422 (`item_not_found`). This happens on a bad or missing key under a race.
   - 23514 on `seat_sets_default_not_hidden_check` or `seat_sets_keys_check` → 422.
   - Do not map unknown errors. Rethrow them.
   - R7: domain refusals are 409/422, never 401/403, and all of them come after the auth wrapper.
7. **Routes** (AC 1):
   - `GET /api/seat-sets` with `tier:"user"` returns `{sets}` including hidden sets (the map needs them). Admins and users get the same list, since sets are not secret. The ticket says "any member lists the org's sets".
   - `POST /api/seat-sets` with `tier:"admin"` returns 201 with the DTO. Body limit via `readJson`; add `SEAT_SET_LIMITS.bodyBytes`.
   - `PATCH /api/seat-sets/[id]` with `tier:"admin"` returns the updated DTO.
   - Always send `Cache-Control: no-store` and `export const dynamic = "force-dynamic"`.
   - The D86 super-admin grant is handled by `withAuth` tier admin, so check that nothing special is needed. Add a test that proves it.
8. **Tests** (AC, test plan):
   - Unit: the validators (name normalization, 60 code points, mode and key combinations, unknown keys).
   - Route tests like `map-items-admin-routes.test.ts`: 403 for a non-admin on POST and PATCH, 200 on GET for a member, 400, 404, 409 and 422 bodies, the super_admin grant.
   - DB tests (`pnpm test:db`):
     - Case- and space-insensitive name uniqueness.
     - Desk with the wrong group or size is refused.
     - Mode/desk change on a used set → 409 with the right room count (a set used in 2 rooms returns 2).
     - Rename, chair swap, hide and show on a used set pass.
     - Hiding the default → 422.
     - Cross-org isolation (id of another org → 404, key of another org → 422).
     - Exactly one audit row per change, none for a no-op.
     - The hardening migration: delete and un-default of the default fail, and the seed no longer re-creates it.
     - Add checks to `scripts/schema-check.mjs` for the new trigger.
   - Manual: confirm a Standard room is unchanged.
9. **Docs:**
   - Add the new audit actions wherever audit actions or SYS-03 are enumerated (I did not find an action registry outside `edit.ts`, so check the audit page copy and filters).
   - Add the API to the spec §4 or API list if one exists.

## Risks

- Race on mode/desk change vs. a seat save that uses the set. The `for update` lock on the set row only helps if the layout save also locks or reads the set row. Check the layout-save code (SIM-108/109 likely). A seat inserted with `seat_set_id` takes only a `FOR KEY SHARE` lock on the set row, which conflicts with `for update` but not with `for no key update`. Use `for update` on the set row when mode or desk may change, so a concurrent seat insert (FK check) waits. This matches the `mayResize` pattern.
- Seat rows that point at a set of another org are impossible (composite FK), but the count query must still filter `org_id`.
- A missing default org (data drift) leaves new seats with `seat_set_id` null until the seed re-creates it. That is why the hardening and reseed rule must be decided together.
- The default can be renamed. That is fine, but "Standard" name clashes: the seed's silent skip. Fix with item 5.
- If an Admin edits `map_items.group_name` of the desk item to something else after the set exists, the set keeps working. Only validate at write time.
- The seed trigger change is a High-risk schema path if listed in `.github/risk-tiers.yml`. Check the tier before choosing the gate.

## Open questions

1. May a set use a hidden desk or chair item? Default proposal: allow, since hidden catalog items still draw. Confirm with Ming, or refuse with 422.
2. Should a mode change be refused when the set is unused but the mode change would leave stale `chair_key`/`desk_key`? Proposal: the server nulls the unused key, since the mode check requires it.
3. Should the default set be changeable (another set made default)? D107 says nothing, so out of scope: no `isDefault` in the API.
4. Do you want the hardening migration inside SIM-106, or an API-only guard plus a follow-up? Security review assigns it to SIM-106; I recommend doing it here.
5. 400 vs 422 for missing required item per mode. The ticket says 422. Confirm the validator should return a field-level 422 with a code, not the generic 400 `invalid_request`.
6. A 201 body for create: the plain `SeatSetDto`, as map-items returns the DTO directly. Assumed yes.

Files read: /home/user/simap/work/tickets/SIM-106/ticket.md, /home/user/simap/work/tickets/SIM-104/security-review.md, /home/user/simap/db/migrations/20261203120000_seat_sets.sql, /home/user/simap/src/server/seat-sets/seat-sets.ts, /home/user/simap/src/lib/seat-sets/types.ts, /home/user/simap/src/server/map-items/edit.ts, /home/user/simap/src/server/map-items/pg-error.ts, /home/user/simap/src/app/api/map-items/route.ts, /home/user/simap/src/app/api/map-items/[key]/route.ts, /home/user/simap/src/lib/validate/map-item.ts, /home/user/simap/docs/spec-v1.md (lines 640-668).
