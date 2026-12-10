SIM-175 consult (read-only; API/contract view). The plan is feasible. One conflict between the ticket and R7 needs a decision before planning. All paths below are under /home/user/simap-wt175.

## Findings

1. **Existing route and tier.**
   - `src/app/api/wardrobe-items/[id]/route.ts:12-26` is the PATCH for name and hidden. It uses `withAuth(..., { tier: "admin" })`.
   - `with-auth.ts:81` returns 403 `forbidden` to a Manager or User.
   - The ticket (AC2) wants 422 `not_allowed` for them. R7 allows 401/403 only from the wrapper, before any side effect, and says domain refusals use 409/422.
   - The repo has a precedent for 422. `src/app/api/music/tracks/[id]/route.ts:12-17,28` uses `tier: "user"` plus `if (ctx.tier !== "admin") return apiError(422, "not_allowed")`.
   - If the price is set on the same PATCH, switching it to `tier: "user"` would change the existing 403 for name/hidden edits into 422. That is an observable behaviour change for a client that could already rely on 403. Check the tests in `wardrobe-items-routes.test.ts` before deciding.

2. **Validator.**
   - `src/lib/validate/wardrobe.ts:12-14` delegates to `validateOptionPatch`. That function (`src/lib/validate/character-options.ts:49-64`) accepts only `name` and `hidden`, rejects an empty body, and returns 400 `invalid_request`.
   - `OptionPatchValue` (`src/lib/character-options/types.ts:30`) is shared with colours and hair styles. Do not add `price` to it, because that would let colour routes accept it.
   - Define a wardrobe-specific patch type and validator instead.

3. **Server update.**
   - `src/server/wardrobe/edit.ts:17-59` locks the row with `for update`, computes the changed `fields`, returns the item unchanged on a no-op, updates `name` and `hidden`, and writes the audit entry `wardrobe_item.update`.
   - `meta` already uses a `{from, to}` shape for name (line 53). The price audit can follow it as `price: {from, to}`, with `null` meaning free.
   - The `update` statement at line 40 sets both columns unconditionally. A price needs a third parameter, and `null` must be distinguishable from "not sent".

4. **DTO.**
   - `src/server/wardrobe/wardrobe.ts:14-37` has `ItemRow`, `ITEM_COLS` and `itemToDto`.
   - `ITEM_COLS` is the only column list (also used at `edit.ts:28`), so one change covers every read.
   - `WardrobeItemDto` is in `src/lib/wardrobe/types.ts:29-39`. Adding `price: number | null` is additive and non-breaking.
   - `look-options.ts:46` has its own select that is separate from the DTO. It is not needed for this ticket and belongs to SIM-176.

5. **Schema.**
   - `20261204200000_wardrobe_items.sql` is the template. Its header comment says expand-only, and it ends in `set local lock_timeout = '5s'`.
   - `points_ledger` exists (`20261209120000_points_ledger.sql:12-33`). It has unique `(org_id, id)` (line 25) and a `purchase` source that must be negative (lines 30-33).
   - `wardrobe_items` has `unique (org_id, id)` (line 26) and `members` is referenced by `(org_id, id)` (as in line 27 of the ledger). The composite FKs for `wardrobe_unlocks` are therefore available.
   - There is no existing consumer of the new column or table.

6. **schema:check.**
   - `scripts/schema-check.mjs` is a numbered scenario list (for example scenario 26 at lines 2431-2525, with a `refuse26` helper for constraint violations).
   - A new numbered block is needed for the price check, the unlock unique constraint, the cross-org FK refusal, and the old image's inserts still working.

7. **Audit and error plumbing.** `src/server/character-options/pg-error.ts:12` lists known check-constraint names that are mapped to refusals. Add the price check name there only if a raw constraint violation could reach the response. The validator should catch bad prices first.

## Recommendations

- **Migration** `db/migrations/<ts>_wardrobe_shop.sql` (AC1, R2). The migration touches only new objects, so the previous image is unaffected.
  - `alter table wardrobe_items add column price integer null` with `check (price is null or price between 1 and 10000)`. A nullable column with no default is a metadata-only change, and old inserts leave it null.
  - `create table wardrobe_unlocks (id uuid pk default gen_random_uuid(), org_id uuid not null, member_id uuid not null, item_id uuid not null, ledger_id uuid not null, unlocked_at timestamptz not null default now(), unique (org_id, member_id, item_id), FK (org_id, member_id) to members, FK (org_id, item_id) to wardrobe_items, FK (org_id, ledger_id) to points_ledger)`.
  - Use `on delete no action` so that "kept forever" holds. Items are never deleted (D136), and the ledger is append-only.
  - Consider a unique `(org_id, ledger_id)` index so that one purchase row backs exactly one unlock.
  - Include a header comment with the rollback note, in the style of the existing migrations.
- **Request body** (AC2). Extend the PATCH body with `price`: an integer 1–10,000 sets it, and explicit `null` clears it.
  - Reject non-integers, strings, floats, `0`, negatives, `>10000`, and an absent key mixed with an empty body (400 `invalid_request`).
  - Use 400 for a type error, as `patch` does at line 50, and 422 `invalid_option` for an out-of-range number, consistent with `wardrobe.ts:6`.
  - Allow `price` together with `name` and `hidden` in one request.
  - Treat "key present" and "key absent" explicitly, because `null` means clear.
- **Server** (AC2, AC3). In `updateWardrobeItem`:
  - Add `price` to `fields` when it differs from `cur.price`, and write audit meta `price: {from, to}`.
  - A no-op (the same price) should write no audit entry, matching the existing no-op behaviour at `edit.ts:36`.
  - Make no change to `wardrobe_unlocks` (existing unlocks are unaffected).
  - The org-scoped `for update` select gives 404 for another org's item (R6) with no extra work. Add a db test for it.
- **Authorisation** (AC2). Decide the 403/422 conflict from Finding 1.
  - Preferred: keep the PATCH at `tier: "admin"` and add a route-level 422 `not_allowed` check only for `price`. That means `tier: "user"` plus a check that refuses a non-Admin who sends `price`.
  - Alternative: leave the existing 403 for name/hidden and add the 422 only on the price field.
  - Either way, the check must run in the handler before any write, and the refusal must be 422 (R7).
- **DTO.** Add `price` to `ItemRow`, `ITEM_COLS`, `itemToDto` and `WardrobeItemDto`. Update the fixtures and tests that build DTOs: `sheet.test.ts`, `wardrobe-items-routes.test.ts`, `wardrobe-sheet-routes.test.ts`, `wardrobe.test.ts` and the UI mocks. Also check the UI types for `WardrobeItemsDto`. `typecheck` will flag them.
- **Tests.**
  - Unit tests for the validator: boundaries 1, 10000, 0, 10001, 1.5, `"5"`, `null`, a combined body, and an unknown key.
  - Route tests for the Manager and User 422 `not_allowed` (the handler stub must prove no write happened), Admin success, a bad body, and a non-UUID id (404).
  - Db tests for set, clear, audit `{from, to}`, no-op without audit, 404 for another org's item, and existing unlocks surviving a price change.
  - A `schema:check` scenario for the column check and the unlock constraints.

## Risks

- **R7.** A wrapper 403 for a Manager contradicts AC2 (see Finding 1). A late 403 after a write is forbidden. Decide how to structure the check before coding.
- **Rollout skew.** The old image's PATCH ignores the price and, via its own `update`, leaves it untouched. The old image's builtin seed in `wardrobe_items_seed` leaves price null. Both are safe because the column is additive.
- **`ITEM_COLS` change.** Adding a column that does not exist on a database where the migration has not yet run would fail the read. This is the usual rule: migrate before deploying the new image. The migrator is forward-only and runs first (D3).
- **UI.** `src/ui/characters/wardrobe-api.ts:40` sends `OptionPatchValue`. It still compiles, because `price` is optional on a new type. SIM-177 adds the UI.
- **Spec/ticket drift.** The ticket's scope says "ledger row". The spec (line 168) says the unlock references the `purchase` row. Make `ledger_id` NOT NULL, because SIM-176 inserts both in one transaction. If a grant of free unlocks is ever wanted, this would be a contract change.

## Open questions

1. Is 403 for Manager/User on the existing name/hidden PATCH to stay, with 422 only for the price? Or should the whole route move to the music-style `tier: "user"` plus 422? (Recommend price-only 422 to avoid changing existing behaviour. The ticket does not say.)
2. Is a separate endpoint (for example `PUT /api/wardrobe-items/{id}/price`) preferred over extending PATCH? This is a design choice. Extending PATCH keeps the surface small and matches the existing audit action.
3. The audit action name. Reuse `wardrobe_item.update` with `fields: ["price"]`, or add `wardrobe_item.price`? Reuse is cheaper, but check whether the audit viewer or the audit copy file lists actions.
4. Should a hidden item or a built-in item be priceable? Spec PTS-09 says "any wardrobe item", so yes. Colours and hair styles are never priced, and this stays out of scope.
5. Do the unlocks need to be readable through any API in this ticket? The ticket says no (SIM-176), so keep the table write-less for now.
