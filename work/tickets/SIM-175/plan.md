Status: BLOCKED

# Plan — SIM-175: Wardrobe shop schema and Admin price API

Planned in batch 2026-12-10-2. SIM-176 (unlock API, look enforcement) and SIM-177 (UI) build on this schema and DTO in a
later batch. The plan below is written for the defaults of the blocking questions. If Ming accepts them, only the status
line changes to `READY`. If Ming picks another option, the deltas are listed under each question.

## Scope summary
- Spec `docs/spec-v1.md:2287-2288` (PTS-09 bullet 1): "On Configurations → Characters (VIS-06) an Admin sets or clears a
  price on any wardrobe item (whole points 1–10,000; empty = free). Price changes are audited and never affect existing
  unlocks."
- Spec `docs/spec-v1.md:168` (§4): "WardrobeUnlock (PTS-09) | org, member, wardrobe item, ledger row (the `purchase` row),
  unlocked at | Unique (org, member, item). Kept forever, also when the item is hidden or its price changes."
- Spec `docs/spec-v1.md:2120`: "Colours and hair styles are never priced."
- Spec `docs/spec-v1.md:2300-2301` (PTS-10): "No points data … in an audit `meta` beyond ids and amounts."
- Ticket scope: "Forward-only migration: `wardrobe_items.price` (optional whole points 1–10,000) and `wardrobe_unlocks`
  (org, member, item, ledger row, unlocked at; unique (org, member, item); kept forever)." "Admin set or clear a price on
  any wardrobe item; audited `{from, to}`; existing unlocks unaffected." "Wardrobe item DTOs carry the price."
- Decisions: D136 (items are never deleted, cited at `src/server/wardrobe/edit.ts:16`); D168 (purchases carry a request id
  as the ledger `ref`; this is relevant to SIM-176, not here); CLAUDE.md R2, R6 and R7.
- Out of scope (ticket): unlocking and look enforcement (SIM-176), and UI (SIM-177).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The migration is expand-only and the previous image keeps working. | Read `db/migrations/20261210160000_wardrobe_shop.sql`: it adds one nullable column with no default, one CHECK, and one new table plus its index. It has no drop, rename or type change. Its header comment states that the previous image ignores both. `pnpm schema:check` › "38 old-image insert without price leaves price null" (an insert with the GAME-017 column list succeeds). `pnpm test:db` is green, which covers the existing wardrobe db tests. |
| 2 | An Admin sets and clears prices within 1–10,000. A Manager or User is refused. Each change is audited. | **Refusal code depends on Q1** (default: 403 `forbidden` from the wrapper, as today). Route tests in `wardrobe-items-routes.test.ts`: Admin `{price: 1}`, `{price: 10000}` and `{price: null}` reach the service with that value. Manager and User get the Q1 code and nothing is called. Validator tests: 0, 10001, 1.5, -1 → 422 `invalid_option`; `"5"`, `true` → 400 `invalid_request`. DB tests in `wardrobe-edit.db.test.ts`: set, change and clear each write one `wardrobe_item.update` audit row with `fields` containing `"price"` and `meta.price = {from, to}`. Setting the same price again writes no audit row. |
| 3 | Another org's item answers 404 (R6). | `wardrobe-edit.db.test.ts` › "price on another org's item → 404 not_found; row and audit unchanged". |
| 4 | `schema:check` passes. | `pnpm schema:check` against the local compose DB is green, including the new section 38 and the "1 later run applies wardrobe_shop" check. The implementer records the output in impl-log.md. |
| 5 | Existing unlocks are unaffected by price changes (scope). | `wardrobe-edit.db.test.ts` › "a price change leaves an existing unlock row untouched". |
| 6 | DTOs carry the price (scope). | `wardrobe-edit.db.test.ts` list test: the item DTO `toEqual` includes `price: null`. After a set, `listWardrobeItems` returns `price: 250`. `pnpm typecheck` is green. |

## Ming verification after merge
None. The new column and table can only be seen through the API and `schema:check`, and SIM-177 adds the UI.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261210160000_wardrobe_shop.sql` | New: `wardrobe_items.price` plus its CHECK, the `wardrobe_unlocks` table, and an index | AC1, scope | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `scripts/schema-check.mjs` | Add a "1 later run applies wardrobe_shop" check after line 271. Add a new section `// 38 wardrobe shop (SIM-175)` after section 37 (line ~4025 onward) | AC1, AC4 | No |
| `src/lib/wardrobe/types.ts` | Add `price: number \| null` to `WardrobeItemDto` (lines 29-39). Add `WARDROBE_LIMITS.priceMin = 1` / `priceMax = 10000`. Add `export type WardrobeItemPatchValue = OptionPatchValue & { price?: number \| null }` | AC2, AC6 | No |
| `src/lib/validate/wardrobe.ts` | `validateWardrobeItemPatch` (lines 11-14) gets its own body check. Keys allowed: `name`, `hidden`, `price`. It must not edit the shared `patch` in `character-options.ts:49-64`, because colours and hair styles are never priced (spec:2120) | AC2 | No |
| `src/lib/validate/wardrobe.test.ts` | Add price cases | AC2, R5 | No |
| `src/lib/validate/character-options.test.ts` | Add one case: a colour or hair-style patch with `price` → 400 | Spec:2120 (the shared validator must not accept a price) | No |
| `src/server/wardrobe/wardrobe.ts` | Add `price: number \| null` to `ItemRow`, add `price` to `ITEM_COLS`, and map it in `itemToDto` (lines 14-37) | AC6 | No |
| `src/server/wardrobe/edit.ts` | `updateWardrobeItem` (lines 17-59) takes `WardrobeItemPatchValue`. It diffs the price and updates and audits it | AC2, AC3, AC5 | No |
| `src/server/wardrobe/wardrobe-edit.db.test.ts` | Add price db tests. Add `price: null` to the DTO `toEqual` at lines 73-82. Widen the `upd` helper type at line 34 | AC2, AC3, AC5, AC6 | No |
| `src/app/api/wardrobe-items/[id]/route.ts` | Default Q1 (a): **no change** (the validator import already covers price). Only under Q1 (b) or (c) does this change, see Q1 | AC2 | No |
| `src/app/api/wardrobe-items/wardrobe-items-routes.test.ts` | Add tests that price bodies reach the service and that Manager and User sending `{price}` are refused. The existing 403 test at lines 85-95 stays as it is under the default | AC2 | No |
| `src/ui/characters/test-wardrobe.ts` (line ~24), `src/ui/portal/test-look.ts` (line ~42), `src/ui/characters/wardrobe-upload.ts` (line ~171) | Add `price: null` where a `WardrobeItemDto` literal is built (typecheck) | AC6 (type ripple only) | No |
| `src/ui/characters/characters-state.test.ts` (line ~421), and any other DTO literal that `pnpm typecheck` flags | Add `price: null` | Type ripple only | No |

`src/server/wardrobe/sheet.ts` (lines 131-157 and 253-277) reads through `ITEM_COLS` and `itemToDto`, so it needs no edit
and picks up `price` automatically. `src/server/character-options/look-options.ts:46-61` has its own look-option select. It
is left alone and belongs to SIM-176.

## Data model / migration
`db/migrations/20261210160000_wardrobe_shop.sql`. This timestamp comes after the latest one on the branch,
`20261210150000_mission_claim_notifications.sql`. The file follows the header style of `20261204200000_wardrobe_items.sql:1-6`
and `20261209120000_points_ledger.sql:1-10`.

```sql
-- SIM-175 (PTS-09, D160): wardrobe shop price and unlocks. Expand-only: one nullable column with a CHECK on
-- wardrobe_items, one new table and one index. The previous image ignores both: its wardrobe inserts and selects name
-- explicit columns, so price stays null (= free) and the table is never read.
-- Unlocks are kept forever: no cascade on any foreign key; items are never deleted (D136) and the ledger is
-- append-only. A future org purge must delete wardrobe_unlocks before points_ledger, members and wardrobe_items.
-- Rollback: forward-only; to undo, a later migration drops wardrobe_unlocks and then the column (nothing else
-- references them).
set local lock_timeout = '5s';

alter table wardrobe_items add column price integer null;
alter table wardrobe_items add constraint wardrobe_items_price_check
  check (price is null or price between 1 and 10000);

create table wardrobe_unlocks (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  member_id uuid not null,
  item_id uuid not null,
  ledger_id uuid not null,
  unlocked_at timestamptz not null default now(),
  constraint wardrobe_unlocks_pkey primary key (id),
  constraint wardrobe_unlocks_org_id_key unique (org_id, id),
  constraint wardrobe_unlocks_org_member_item_key unique (org_id, member_id, item_id),
  constraint wardrobe_unlocks_org_ledger_key unique (org_id, ledger_id),
  constraint wardrobe_unlocks_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint wardrobe_unlocks_item_fkey foreign key (org_id, item_id) references wardrobe_items (org_id, id),
  constraint wardrobe_unlocks_ledger_fkey foreign key (org_id, ledger_id) references points_ledger (org_id, id)
);

create index wardrobe_unlocks_org_item_idx on wardrobe_unlocks (org_id, item_id);
```

- The CHECK on a new all-null column validates instantly and needs no table rewrite. A nullable column with no default
  is a metadata-only change.
- The member FK is covered by `org_member_item_key` and the ledger FK by `org_ledger_key`. The item FK gets
  `org_item_idx`.
- The composite FKs keep every reference inside one org (R6). Their targets exist: `members (org_id, id)` is used at
  `points_ledger.sql:27`, `wardrobe_items_org_id_key` is at `wardrobe_items.sql:26`, and `points_ledger_org_id_key` is at
  `points_ledger.sql:25`.
- Downgrade: none (forward-only, R2). The header comment gives the rollback path.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PATCH | `/api/wardrobe-items/{id}` (existing) | `{ name?: string, hidden?: boolean, price?: integer 1..10000 \| null }`, at least one key, no other keys. `price: null` clears it (free). An absent `price` leaves it unchanged | 200 `WardrobeItemDto` (now with `price: number \| null`), `Cache-Control: no-store` | 400 `invalid_request` (bad JSON, unknown key, empty body, wrong type such as `"5"`, `true` or `{}`); 422 `invalid_option` (a number that is not a whole number in 1..10000: 0, -1, 1.5, 10001; or a bad name); 404 `not_found` (non-UUID id, or an id not in the token's org); 503 `unavailable`; 401 or 403 from the wrapper | Admin (incl. the D86 super-admin grant). Non-Admin: **Q1**, default 403 `forbidden` from `withAuth` before any side effect |
| GET | `/api/wardrobe-items` (existing, unchanged route) | — | Every `WardrobeItemDto` gains `price` | unchanged | unchanged (User+) |
| POST / PUT | wardrobe upload and sheet replace (existing) | unchanged | The returned DTO gains `price` (always `null` on create) | unchanged | unchanged |

The price is visible to every member on GET because spec PTS-09 bullet 2 shows the price in the picker. It is an amount,
not a personal value.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/wardrobe.test.ts` › "price 1 and 10000 accepted; null accepted as clear" | AC2 bounds |
| `src/lib/validate/wardrobe.test.ts` › "price 0, -1, 10001, 1.5 → 422 invalid_option" | AC2 |
| `src/lib/validate/wardrobe.test.ts` › "price \"5\", true, {} , [] → 400 invalid_request" | AC2, empty/null fields (Domain focus) |
| `src/lib/validate/wardrobe.test.ts` › "price combined with name and hidden returns all three; unknown key and empty body → 400" | contract |
| `src/lib/validate/wardrobe.test.ts` › "absent price is absent in the value (not null)" | null vs undefined |
| `src/lib/validate/character-options.test.ts` (existing). Add one case: "colour/hair-style patch with price → 400" | spec:2120, so price does not leak into the shared validator |
| `wardrobe-items-routes.test.ts` › "admin PATCH {price: 250} / {price: null} → 200, service gets the value" | AC2 |
| `wardrobe-items-routes.test.ts` › "PATCH {price} as simap:user and simap:manager → <Q1 code>; nothing called" | AC2, R7 |
| `wardrobe-items-routes.test.ts` › "PATCH {price: 0} / {price: \"5\"} as admin → 422 / 400; service not called" | AC2 |
| `wardrobe-edit.db.test.ts` › "set price: DTO and list carry it; one wardrobe_item.update audit row, fields [price], meta.price {from: null, to: 250}" | AC2, AC6 |
| `wardrobe-edit.db.test.ts` › "change then clear: audit meta.price {from: 250, to: 10} then {from: 10, to: null}; DB price null" | AC2 |
| `wardrobe-edit.db.test.ts` › "same price again → unchanged DTO, no new audit row, updated_at unchanged" | no-op |
| `wardrobe-edit.db.test.ts` › "name + price in one PATCH: fields [name, price], both in meta" | contract |
| `wardrobe-edit.db.test.ts` › "rename leaves price as it is; price on a hidden item allowed" | undefined ≠ null, spec "any item" |
| `wardrobe-edit.db.test.ts` › "price on another org's item → 404 not_found; row and audit unchanged" | AC3, R6 |
| `wardrobe-edit.db.test.ts` › "a price change leaves an existing unlock row untouched" (insert a `purchase` ledger row, amount −250, and a `wardrobe_unlocks` row with raw SQL, then set and clear the price, and assert that the unlock row is identical) | AC5 |
| `scripts/schema-check.mjs` › "1 later run applies wardrobe_shop" | AC1, AC4 |
| `scripts/schema-check.mjs` › section 38: `price` column integer nullable with no default; 1, 10000 and null accepted; 0 and 10001 → 23514 `wardrobe_items_price_check`; old-image insert without price leaves price null; all seven `wardrobe_unlocks_*` constraint names exist, plus `wardrobe_unlocks_org_item_idx`; duplicate (org, member, item) → 23505 `wardrobe_unlocks_org_member_item_key`; second unlock on the same ledger row → 23505 `wardrobe_unlocks_org_ledger_key`; another org's member, item or ledger row → 23503 on the matching fkey; deleting an unlocked item → 23503 `wardrobe_unlocks_item_fkey` (kept forever) | AC1, AC4, R6 |

## Approach
1. **Migration** (R2, High path). Write the SQL above. Run `pnpm migrate` on the local compose DB, then `pnpm schema:check`.
2. **schema-check**. Add the "later run applies" check in the style of lines 268-271. Add section 38 in the style of
   section 33's `refusedPl` helper (around lines 3432-3466) and section 26's `refuse26` (line 2516). Seed one org's member
   plus a `purchase` ledger row through the existing seed helpers in that file (`seedRows`), and a second org for the
   cross-org refusals.
3. **Types** (`src/lib/wardrobe/types.ts`). Add the DTO field, `WARDROBE_LIMITS.priceMin/priceMax`, and
   `WardrobeItemPatchValue`. Lib stays pure (R1).
4. **Validator** (`src/lib/validate/wardrobe.ts`). The body must be a plain object whose keys are a subset of
   `name, hidden, price`, with at least one key. Otherwise → 400.
   - Run `name` and `hidden` through the existing `validateOptionPatch` on `{name?, hidden?}`, so their rules stay
     identical.
   - `price`: `null` → clear. A `typeof !== "number"` → 400. `!Number.isInteger(p) || p < priceMin || p > priceMax` → 422
     `invalid_option`.
   - Only set `value.price` when the key is present.
   - Do not touch `character-options.ts`.
5. **Server read** (`wardrobe.ts`). Add `price` to `ItemRow`, `ITEM_COLS` and `itemToDto`. This flows to list, edit,
   upload create and sheet replace.
6. **Server update** (`edit.ts`). Change the signature to `WardrobeItemPatchValue`.
   - Add `if (v.price !== undefined && v.price !== cur.price) fields.push("price")`.
   - Change the update to `set name = $3, hidden = $4, price = $5, updated_at = now()` with
     `v.price !== undefined ? v.price : cur.price`. **Do not use `??`**: it would turn an explicit `null` (clear) into
     the current price.
   - Audit meta adds `...(fields.includes("price") && { price: { from: cur.price, to: v.price } })`. This stays in the
     same transaction, after the `for update` lock, and contains amounts only (PTS-10).
   - The update path never references `wardrobe_unlocks` (AC5).
   - Update the doc comment at line 16.
7. **Route**. Under the Q1 default there is no code change. The route already validates, then calls the service. Add the
   route tests.
8. **Ripple**. Run `pnpm typecheck` and add `price: null` to every flagged `WardrobeItemDto` literal (fixtures and
   `wardrobe-upload.ts:171`). Do not touch `wardrobe-api.ts`: its `patchItem` body type stays `OptionPatchValue` until
   SIM-177.
9. **Checks**. Run `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm test:db` and
   `pnpm schema:check`.

Rules:
- R1: lib only imports lib. The server imports lib types. The route is the only entry to the server.
- R2: one forward-only, expand-only migration.
- R6: every query stays `orgQuery`-scoped (`org_id = $1`). The composite FKs stop cross-org rows. Roles are unchanged.
- R7: the refusal comes before any side effect (see Q1).
- R3: no config.
- R5: the tests are listed above.

## Specialist input used
- consult-database-optimizer:
  - **Adopted**: price CHECK on a nullable column; composite FKs with no cascade; unique ledger per org; item index;
    header with the purge and rollback note; a wardrobe-specific validator and type instead of widening
    `OptionPatchValue`; the `undefined`/`null` distinction; audit `meta.price {from, to}`; recommendation (a) for 403/422
    as the Q1 default.
  - **Corrected**: the new schema-check section is **38**, not 27 (27 is GAME-020's pixel look copy at line 2571; the
    last section is 37 at line 4025).
  - **Rejected**: the composite primary key `(org_id, member_id, item_id)`. A `uuid id` primary key plus
    `unique (org_id, id)` is used instead, which matches every other org table (for example `wardrobe_items.sql:25-26`
    and `points_ledger.sql:24-25`), with the triple as a named unique key.
  - **Deferred**: the purchase-row guard trigger, see Assumptions A3.
- consult-api-platform-engineer:
  - **Adopted**: the music precedent `src/app/api/music/tracks/[id]/route.ts:12-17` as Q1 option (b); the boundary list for
    the validator; DTO ripple via `ITEM_COLS`; no `pg-error.ts` mapping (the validator catches bad prices first); leaving
    `look-options.ts` to SIM-176.
  - **Not adopted as the default**: a price-only 422 on the same PATCH. With the wrapper at `tier: "user"`, a Manager
    sending `name` or `hidden` could no longer get 403 from the handler, because R7 allows 401/403 only from the wrapper.
    So "403 for name/hidden, 422 for price" on one route is not possible. That leaves (b) the whole route at 422, or
    (c) a separate endpoint.

## Assumptions
- A1: Reuse audit action `wardrobe_item.update` with `"price"` in `meta.fields`, and do not add a new action. No audit
  copy lists wardrobe actions (`src/ui/copy/audit.ts` has no wardrobe entry).
- A2: An Admin may price any item, including hidden and builtin items, and while points are off (spec "any wardrobe
  item"). OQ-143 makes items free to wear while points are off; that is enforced in SIM-176.
- A3: No DB trigger ties `ledger_id` to a `purchase` row of the same member and amount, and none blocks update or delete
  on `wardrobe_unlocks`. SIM-176 writes both rows in one transaction. "Kept forever" is held by the absence of any delete
  path and by the no-cascade FKs. If Ming wants DB-level guards, they can be added as a later expand migration. This
  does not block, because SIM-176 can enforce the rule in code.
- A4: `wardrobe_unlocks` has no `price paid` column. The linked ledger row's `amount` records it.
- A5: There is no read or write API for `wardrobe_unlocks` in this ticket (SIM-176).
- A6: The spec `ref = item id` (spec:2290) versus D168 `ref = request id` for purchases is SIM-176's concern. It has no
  effect on this schema.
- A7, the deploy order: the migrator runs before the new image (D3), so `ITEM_COLS` containing `price` never runs against
  an unmigrated DB.
- A8, hotspots:
  - `scripts/schema-check.mjs` (the "later run applies" block around lines 268-271, and the end-of-file section number)
    and `db/migrations/` are also edited by **SIM-171** (kudos schema, PLANNING in the same planning round). Expect a
    rebase: whichever lands second renumbers its section (38 → 39) and picks a later migration timestamp if needed.
  - SIM-179 (DONE) is already in this worktree as section 36, so it causes no conflict.
  - **SIM-176** will edit `src/server/wardrobe/*` and `look-options.ts` after this ticket merges.

## Blocking questions
1. **Refusal code for a Manager or User setting a price.**
   - The ticket says 422 `not_allowed` (ticket.md:34).
   - The existing route is `withAuth(..., { tier: "admin" })` (`src/app/api/wardrobe-items/[id]/route.ts:26`). It
     answers 403 `forbidden` from the wrapper (`src/server/http/with-auth.ts:81`), and the existing test asserts this
     (`wardrobe-items-routes.test.ts:85-95`).
   - R7 allows 401/403 only from the wrapper, so a handler cannot return 403 for price and keep 403 for name/hidden on
     the same route at a lower wrapper tier.
   - Spec PTS-09 names no refusal code.
   - Options:
     - **(a) Default.** Keep `tier: "admin"`: Manager and User get **403 `forbidden`** for every PATCH, including price.
       AC2 is reworded to "refused (403 `forbidden` from the auth wrapper)". This needs no route change, keeps the
       existing security gate and tests, and matches every other Admin-only Configurations write.
     - (b) Follow the music precedent (`music/tracks/[id]/route.ts:12-17`): `tier: "user"` plus
       `if (ctx.tier !== "admin") return apiError(422, "not_allowed")` as the first statement after the id check, before
       the pool, body read or any write. This applies to the **whole** PATCH, so name/hidden refusals also change from 403
       to 422. The delta: edit `route.ts` (+ R7 comment), and change the test at lines 85-95 so PATCH expects 422
       `not_allowed` and order PUT stays 403. The deactivated-member and 401 tests are unchanged. Clients see no
       difference, because the UI hides these actions from non-Admins.
     - (c) Add a separate `PUT /api/wardrobe-items/{id}/price` at `tier: "user"` with the same 422 check, and leave the
       PATCH as it is. The delta: a new route file and a new route-test block, and `price` leaves the PATCH validator.
       This adds API surface for one field.
2. **AC wording to record.** If (a) is chosen, should the orchestrator amend ticket.md AC2 to "403 `forbidden`" and log a
   decision row in `work/decisions.md`? Default: yes. Add a one-line decision: "SIM-175: Admin-only wardrobe writes keep the
   wrapper 403; 422 `not_allowed` is used only where a lower tier is let in (music, devices bulk)."

## Split proposal
None. The estimate is about 250-350 changed lines: migration ~30, schema-check ~120, lib + validator + tests ~90,
server + db tests ~110, and fixture ripple ~10.
