## Findings

1. **AC conflict on the refusal code.** The ticket says a Manager or User is refused with "422 `not_allowed`" (ticket.md:34). The existing wardrobe PATCH route is `withAuth(..., { tier: "admin" })` (`src/app/api/wardrobe-items/[id]/route.ts:26`).
   - `withAuth` answers 403 `forbidden` for any caller below the tier (`src/server/http/with-auth.ts:81`).
   - The existing route test asserts that 403 for Manager and User on every wardrobe write (`wardrobe-items-routes.test.ts:85-91`).
   - CLAUDE.md R7 allows 401/403 auth codes only from the auth wrapper, before any side effect. It reserves 422 for domain refusals.
   - The 422 `not_allowed` pattern exists only where a route lets a lower tier in and then checks the tier itself (`devices/bulk/*/route.ts`, `devices/import/route.ts`; for example `canBulk(ctx.tier)` then `apiError(422, "not_allowed")`).
   - Setting a price through the current Admin-tier PATCH therefore gives 403, not 422.
2. **Where the price lives.**
   - `PATCH /api/wardrobe-items/[id]` takes `validateWardrobeItemPatch`, which just calls `validateOptionPatch` (`src/lib/validate/wardrobe.ts:12-14`).
   - That validator accepts only `name` and `hidden` (`character-options.ts:50`, `onlyKeys`) and returns `OptionPatchValue = {name?, hidden?}` (`character-options/types.ts:30`).
   - `OptionPatchValue` is shared with colours and hair styles, which are never priced (spec:2120). Do not add `price` to it. Add a wardrobe-specific patch type and validator.
3. **Update code** (`src/server/wardrobe/edit.ts:17-59`).
   - It locks the row with `for update` inside `inTx`.
   - It computes `fields` for name and hidden only, returns the unchanged DTO when nothing changed, and always writes `name` and `hidden` in the `update`.
   - The audit action is `wardrobe_item.update`, with `meta.fields` plus `name: {from, to}`.
   - Another org's id gives 404 through `orgQuery` scoping (`org_id = $1`, lines 25-32), so the R6 acceptance criterion is already met by the pattern. A test is still needed.
4. **DTO and columns.**
   - `ItemRow`, `ITEM_COLS` and `itemToDto` are in `src/server/wardrobe/wardrobe.ts:14-37`.
   - `WardrobeItemDto` is in `src/lib/wardrobe/types.ts:29-39`.
   - `ITEM_COLS` is also used by `listSlotItems`, `listWardrobeItems` and `edit.ts`, so adding `price` there covers all DTO paths.
   - Check `src/server/wardrobe/sheet.ts` and the upload-create path. The earlier grep listed `sheet.ts`, `look-options.ts` and `character-options.ts`, which may build their own `ItemRow` or DTO. Also check UI fixtures that construct `WardrobeItemDto` (typecheck will find them).
5. **Migration patterns to follow.**
   - `20261204200000_wardrobe_items.sql` has a header comment with the expand-only and rollback note, `set local lock_timeout = '5s'`, and `(org_id, id)` unique keys.
   - `20261209120000_points_ledger.sql:12-26` shows the ledger shape: `unique (org_id, id)` at line 25 and a composite fkey `(org_id, member_id)` at line 27. `purchase` is already an allowed source with `amount < 0` (lines 30-34).
   - A migration after 20261209120000 is needed, for example `20261210xxxxxx_wardrobe_shop.sql`. SIM-145 is in the repo, so the dependency is met.
6. **`schema:check`** (`scripts/schema-check.mjs`) has numbered sections per migration (the wardrobe one is `26`, around lines 2415-2549). The "later run applies ..." assertions are at lines 203 and 257. A new section is needed for the new migration, in the same style as `refuse26` for constraint names and codes.

## Recommendations

- **Migration** (expand-only):
  - `alter table wardrobe_items add column price integer null`, plus `constraint wardrobe_items_price_check check (price is null or price between 1 and 10000)`. Adding the CHECK on a new nullable column needs no table rewrite and is safe.
  - Create `wardrobe_unlocks (org_id, member_id, item_id, ledger_id, unlocked_at)`. Use primary key `(org_id, member_id, item_id)`, which gives the unique key the ticket asks for.
  - Add composite fkeys `(org_id, member_id)` to `members (org_id, id)`, `(org_id, item_id)` to `wardrobe_items (org_id, id)`, and `(org_id, ledger_id)` to `points_ledger (org_id, id)`. Use no `on delete cascade`, because unlocks are kept forever.
  - Make `ledger_id` unique per org, so a ledger row backs at most one unlock.
  - Index the item and ledger fkeys, because `(org_id, member_id, item_id)` already covers the member side. Without them, deletes and joins on the other fkeys scan the table.
  - Optionally add a guard trigger that rejects a `ledger_id` whose row is not a `purchase` for that member (a composite check cannot express this). This could instead be left to SIM-176 code.
  - The previous image ignores the new column and table, because its inserts omit them and its selects name explicit columns. Say so in the header comment, along with the rollback note.
- **Resolve the 422/403 conflict before planning is approved.** Two options:
  - (a) Keep `tier: "admin"` and accept 403 `forbidden`. This matches the existing tests and R7, and the AC wording must be amended with Ming's agreement.
  - (b) Allow Manager in the wrapper (`tier: "manager"`), then return 422 `not_allowed` in the handler or server code when `price` is in the body and `ctx.tier` is not admin. This follows the devices pattern. The tier check must run before any write, and Users would still get 403.
  - My recommendation is (a), unless Ming wants the AC kept literally. Spec PTS-09 says only "an Admin sets", with no 422 code. If (b), keep name and hidden edits Admin-only (so a Manager sending them gets the existing 403 or 422 consistently) and test every tier.
- **Validator** (`src/lib/validate/wardrobe.ts`):
  - Add `price` to the PATCH body as `integer 1..10000 | null`. `null` clears it. Reject strings, floats, NaN, 0, negatives and 10001. Use `Number.isSafeInteger`.
  - Decide whether a body of `{}` or a mix of price and name is allowed. The simplest design is an optional `price` key alongside `name` and `hidden`, still requiring at least one key.
  - Return 400 `invalid_request` for wrong types, and 422 `invalid_option` for an out-of-range integer, as the existing validators do.
  - Add a `WardrobePatchValue` type in `lib/wardrobe/types.ts`.
  - Update `src/lib/validate/wardrobe.test.ts`, and the `patchItem` types in `src/ui/characters/wardrobe-api.ts:40`.
- **Server** (`edit.ts`):
  - Generalise the fields diff, distinguishing `undefined` (leave alone) from `null` (clear).
  - Keep the no-op short circuit, and write `price` in the update.
  - Audit the price change inside the same transaction as `meta.price = {from, to}`, where `from` and `to` are integers or null. PTS-10 allows ids and amounts only, so no names beyond what is already audited.
  - Do not touch `wardrobe_unlocks`. Existing unlocks are unaffected, because nothing in the update path references them.
  - Pass `price` to the DTO through `ITEM_COLS`, `ItemRow` and `itemToDto` (`price: number | null`).
- **Tests**:
  - Validator unit tests.
  - Route tests, extending `wardrobe-items-routes.test.ts` for the tier results and the body validation.
  - A db test in `wardrobe-edit.db.test.ts`: set, clear, no-op, audit `{from, to}`, cross-org 404, and an unlock row surviving a price change.
  - Section 27 in `schema-check.mjs` for the column and CHECK, the table constraints and fkeys, and a duplicate (org, member, item) refused with 23505. Also add the "later run applies wardrobe_shop" assertion.

## Risks

- The 422/403 conflict above. Following the AC literally while keeping `withAuth tier: "admin"` is impossible, and changing the wrapper tier loosens an existing security gate.
- `ledger_id` as a hard FK ties unlocks to the append-only ledger. An org purge would need to drop unlocks first. Note this in the migration header, as the ledger migration does for its own purge.
- A DTO field addition breaks the strict `WardrobeItemDto` type for every fixture, such as UI tests and `test-options.ts`. It is a typecheck-visible change only.
- The `for update` row lock plus audit write already serialises price edits, so there is no concurrency risk beyond the existing pattern.
- This is a High-path candidate, since the work touches db migrations and security. Plan approval is a gate (ticket.md:9).

## Open questions

1. Is the 422 `not_allowed` for a Manager or User an intended deviation from the 403 convention? If yes, which route shape: a wrapper at Manager tier with an in-handler check, or a separate price endpoint?
2. Should price go in the existing PATCH, or in a dedicated `PUT /api/wardrobe-items/[id]/price`? This affects audit action naming (`wardrobe_item.update` with `fields: ["price"]`, versus a new `wardrobe_item.price`).
3. May one PATCH combine price with name or hidden, and is a price on a hidden item allowed? (I assume yes.)
4. Should `wardrobe_unlocks.ledger_id` be enforced as a `purchase` row of the same member in the DB (trigger), or left to SIM-176?
5. Does the `wardrobe_unlocks` table need a `price paid` column? The ledger amount already records it, so I assume not.

Files read:
- /home/user/simap-wt175/work/tickets/SIM-175/ticket.md
- /home/user/simap-wt175/src/app/api/wardrobe-items/[id]/route.ts
- /home/user/simap-wt175/src/server/wardrobe/edit.ts
- /home/user/simap-wt175/src/server/wardrobe/wardrobe.ts
- /home/user/simap-wt175/src/lib/validate/wardrobe.ts
- /home/user/simap-wt175/src/lib/validate/character-options.ts
- /home/user/simap-wt175/src/lib/wardrobe/types.ts
- /home/user/simap-wt175/db/migrations/20261204200000_wardrobe_items.sql
- /home/user/simap-wt175/db/migrations/20261209120000_points_ledger.sql
- /home/user/simap-wt175/src/server/http/with-auth.ts
- /home/user/simap-wt175/docs/spec-v1.md (PTS-09 at 2286-2297, WardrobeUnlock row at 168)
- /home/user/simap-wt175/scripts/schema-check.mjs
