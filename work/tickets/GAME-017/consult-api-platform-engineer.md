Consult report for GAME-017, `/api/wardrobe-items/**`. I read the ticket, the VIS-06/OQ-98/D137/D143 text, the GAME-014 precedent, `wardrobe.ts`, the GAME-013 migration, and the GAME-018 and GAME-022 tickets. I ran no checks and changed no files.

## Findings

1. **GAME-014 is a direct template.**
   - Read route: `src/app/api/character-options/route.ts` is `withAuth({tier:"user"})`, `no-store`, with 503 `unavailable` when there is no pool.
   - Write routes: all `tier:"admin"` in `colours/[id]/route.ts` and `colours/order/route.ts`. Handlers return only 400, 404, 409, 422 and 503. The uuid check (404) comes before `getPool`, and `readJson(req, cap)` gives a 400.
   - Server code: `src/server/character-options/edit.ts` uses an `inTx` helper. It runs the seed safety net `character_options_seed`, then locks the marker row (`select … from character_option_catalogs where org_id=$1 for update`), then does the work. It throws `Abort(refuse(status, code))`, and `characterOptionConflict` in `pg-error.ts` maps unique-index races to a 409.
   - Rule: PATCH diffs against the locked row, and a no-op writes no audit row.
   - Audit rows: `character_colour.update` and `.reorder`, written inside the tx with `fields` and `{from,to}` meta. The reorder audit stores the full id list.
   - Validators: `src/lib/validate/character-options.ts` uses `onlyKeys`, so unknown keys and `orgId` are refused. Reorder uses a `sameSet` check, giving 422 `invalid_order`.
   - Error codes: `src/lib/api/error.ts` lists `API_ERROR_CODES`, mirrored in `src/ui/copy/api.ts` with a `satisfies Record<ApiErrorCode,string>`.

2. **The GAME-014 reviews left notes that apply here.**
   - Security note: `invalid_request` returns 400, while the ticket says "409/422". Keep 400 for malformed bodies and say so in the plan.
   - Security note: ticket text and spec disagreed on name uniqueness, and the spec won. For items, VIS-06 only says "renames". D137/VIS-07 are silent on uniqueness.
   - Review follow-up: the GET does not run the seed safety net, so an org with no catalog gets empty lists. Apply the fix here, because GAME-018 depends on non-empty lists.
   - Reorder audit stores up to 100 ids (~4 KB). Consider storing `count` plus the moved ids only.

3. **The GAME-016 metadata is thinner than the ticket's table.**
   - `src/lib/sprites/wardrobe.ts` `BUNDLED_ITEMS` has 7 items: outfits `uniform-red`, `uniform-orange` and `casual`; headwear `peaked-cap` and `baseball-cap`; face `glasses` and `sunglasses`. There are no standalone tops.
   - `recolourable` is true only for `casual`.
   - `hairMode` is set only on headwear (`trim`). It is a type of `"full"|"trim"|"hidden"` in `src/lib/sprites/character.ts:23`.
   - Frame keys come from `itemKeyPrefix(slot, id)`: top and outfit both use `avatar.top.<id>`, headwear uses `avatar.headwear.<id>`, and face uses `avatar.face.<id>`.
   - The id is a permanent slug. The `source` field (metrocity / in-house) is for licence tracking and is not user-facing.

4. **Pants recolour for an outfit has no source in the current data.** `BUNDLED_ITEMS` has no "recolours pants" flag. OQ-98 says "an outfit's pants part takes their pants colour". This can be derived from slot (outfit is top plus pants) or stored per item. The art must actually have a pants-index region, which GAME-016 art defines.

5. **Existing seeding pattern.** `character_options_seed(p_org)` is seed-once, guarded by the marker row. It runs from the `members` insert trigger, and the original migration backfilled existing orgs. A new items table needs the same seed-once guarantee, and the marker table cannot tell you whether items were seeded.

## Recommendations

**Migration (High path, R2).**
- Expand-only: `create table wardrobe_items`. It needs `id uuid`, `org_id`, `slot` (check in top/outfit/headwear/face), `builtin_key text null`, `sheet_ref`/`art_version` left for GAME-022, `hair_mode` (check in full/trim/hidden, required only for headwear), `recolourable bool`, `hidden`, `sort`, `name` (check ≤ 40, as the colours table), `created_at`, `updated_at`, and a unique `(org_id,id)`.
- Constraints: add `check (recolourable = false or slot in ('top','outfit'))`, which is the OQ-98 rule at the DB level. Add `check (hair_mode is null or slot='headwear')` and `check (slot <> 'headwear' or hair_mode is not null)`. Add a unique partial index `(org_id, builtin_key) where builtin_key is not null`. Use the `character_colours_builtin_key_check` approach with `^<slot-prefix>\.[a-z0-9-]+$` so the bundled id and slot are tied.
- Do not enforce unique names for items in the DB unless the plan decides it. If you choose unique names, use the same `device_type_key(name)` index and the same 409 as colours (`item_name_taken` already exists in `API_ERROR_CODES` for map items, so use a new code like `option_name_taken`, which is reusable here). Recommended: unique per `(org, slot)`, since members read a picker with names.
- Seed: do it in SQL (a function `wardrobe_items_seed(p_org)`) so it covers new orgs, and call it from the existing `character_options_seed` path or from the same members trigger. Do not re-seed on the existing marker: add a separate marker (for example `wardrobe_item_catalogs`) or a `wardrobe_seeded_at` column on `character_option_catalogs`. A column is an expand-only change, and one marker row then serialises all character and wardrobe writes with one lock. Recommended: add `wardrobe_seeded_at timestamptz null` to `character_option_catalogs`, because it keeps the single lock order (marker before rows) that GAME-018 was told about.
- Backfill: re-use the org union query from GAME-013. Because the GAME-013 backfill already seeded org markers, the new seed must be callable for orgs whose marker exists (that is the point of the new column).
- The seed list duplicates `BUNDLED_ITEMS`. Add a unit test that asserts the SQL seed ids match `BUNDLED_ITEMS` (parse the migration text or compare to a DB test). Otherwise the atlas keys and the DB drift.
- No default sort collision: seed `sort` per slot (0..n).

**Endpoints** (suggested, mirrors GAME-014; the id is the item `uuid`).
- `GET /api/wardrobe-items`, `tier:"user"`, `Cache-Control: no-store`.
  - Returns all items of the org, hidden included and flagged, like GAME-014. Pickers filter. Rationale: GAME-018 must accept "a hidden item the member already wears", and the map must draw a hidden item. Hiding must never remove art from the map.
  - Do not add an Admin-only variant. Keep one shape.
- `PATCH /api/wardrobe-items/[id]`, `tier:"admin"`, body `{name?, hidden?}` only, `onlyKeys`.
- `PUT /api/wardrobe-items/order`, `tier:"admin"`, body `{slot, ids}`, returns the full item list for that slot. Order is per slot, as the ticket says.
- No POST or DELETE. Uploads create rows in GAME-022 (`POST /api/wardrobe-items` or `…/[id]/sheet`). The GAME-022 ticket already assumes `src/app/api/wardrobe-items/[id]/sheet/**`, so keep `[id]` as the item id and don't use `order` as an id (reserve it, as colours do).
- The route file order matters: a static `order` segment next to `[id]`. The `[id]` handler already 404s a non-uuid, so no clash.

**DTO.**
```
WardrobeItemDto = {
  id: string; slot: "top"|"outfit"|"headwear"|"face";
  builtinKey: string | null;      // slug for bundled, null for uploads (GAME-022)
  name: string;
  hairMode: "full"|"trim"|"hidden" | null;   // headwear only
  recolourable: boolean;
  recolour: { shirt: boolean; pants: boolean } | null; // see below
  hidden: boolean;
  artVersion: number | null;       // null = bundled atlas art; GAME-022 sets it for uploads
  frameKeys prefix: framePrefix: string | null;  // see below
}
WardrobeItemsDto = { items: WardrobeItemDto[] }  // or { top:[], outfit:[], headwear:[], face:[] } keyed by slot like colours
```
- Tones and recolour info:
  - The member's colours do not belong in the item DTO. The item only says how it is recoloured; the client takes the shirt and pants tones from the member's chosen colour rows (`ColourDto.tones`, already derived by `colourTones` in `src/lib/character-options/tones.ts`). Do not duplicate tone maths for items.
  - Return `recolour: null` for non-recolourable items and headwear/face. For top, `{shirt:true,pants:false}`; for an outfit, `{shirt:true,pants:true}`, derived from slot at read time (OQ-98 default). This keeps the contract stable if an Admin-chosen colour per item (OQ-98 alternative) is ever adopted: add a field, do not change one. A single boolean `recolourable` plus a slot-derived rule is enough for now, so decide between the two; `recolour` is optional sugar. Recommended: ship `recolourable` plus `slot`, and document the rule in the types file comment, to avoid a second source of truth.
  - Not recolourable means "drawn as uploaded" (VIS-06 / OQ-98).
- Use camelCase, as GAME-014 does. Do not return `org_id`, `source`, licence or Drive ids. Do not return hex values of items.
- Art addressing: for bundled items give clients a way to build frame keys from `itemKeyPrefix`. Either return `{slot,builtinKey}` and let the client call `itemKeyPrefix`, or return `keyPrefix`. For uploaded items (GAME-022) the art is not in the atlas, so the DTO needs a stable place to add `sheetUrl`/`artVersion`. Reserve `artVersion: number | null` now (null = bundled) so GAME-022 is purely additive.
- Bundled `source` and licence: keep out of the member DTO. GAME-022 will store licence confirmation fields; surface them only to Admins later, as an additive field behind the admin tier if ever needed.

**Server module** `src/server/wardrobe/` with `wardrobe.ts` (list, row to DTO, `ITEM_COLS`), `edit.ts` (patch, reorder, `inTx` reuse), `pg-error.ts` if a unique name index is added. Reuse GAME-014's `inTx` rather than copying it: export it from a shared place (or import from `@/server/character-options/edit`). Cross-importing server modules is allowed by R1. Copying would let two lock paths drift; the lock order must stay marker then rows.

**Auth and errors.**
- Writes: `withAuth(..., {tier:"admin"})` (403 only from the wrapper, R7). Tests as in GAME-014's route test: user and manager get 403, no token 401, deactivated 403, "nothing called".
- Refusals: 404 `not_found` (bad uuid, unknown or foreign id, same body so it cannot be probed); 422 `invalid_order` (reuse; set differs, scoped by slot); 422 `invalid_option` (reuse, for bad name or unknown key shape); 409 `option_name_taken` (only if unique names are chosen); 400 `invalid_request` (malformed body); 503 `unavailable`.
- New domain codes to consider: none needed for hide. Do the hide rules need `last_option`? Items are optional (a member may wear none), so no minimum is required, and a "last visible item" rule would be wrong for items. Say this explicitly in the plan, since the 014 pattern would copy it by reflex. A `slot` mismatch in reorder is `invalid_order` (422).
- If new codes are added, add them to `API_ERROR_CODES` and `src/ui/copy/api.ts` together (the `satisfies` check will fail the typecheck otherwise).

**Audit.** In the same tx, `writeAudit` with `action: "wardrobe_item.update"` (meta: `slot`, `builtinKey`, `fields`, `name {from,to}`, `hidden`) and `wardrobe_item.reorder` (meta: `slot`, `count`, and the order or only moved ids). No audit for a no-op. The meta holds no secrets. Use `entity: "wardrobe_item"`. Check SYS-03 that action names are registered anywhere (an allow-list or UI copy for audit actions). I did not check this; grep `character_colour.update` outside the server code to find the registry.

**Limits.** `CHARACTER_OPTION_LIMITS` style: name ≤ 40 (the same `text()` normalisation); body 1024 bytes for PATCH; order body 8192 bytes; a per-slot item cap (the 100 of colours is reasonable) enforced in the later create path (GAME-022) under the marker lock, so reserve it as a constant now (for example `WARDROBE_LIMITS.perSlot`).

**Seed safety net on GET.** Call `character_options_seed` (and the new wardrobe seed) in the read path, or make the read return the seeded set lazily. Without it, an org with no marker gets empty lists. This is the carried follow-up from the GAME-014 review.

**Tests (R5).** Validators (unit); route tests for the guard matrix and refusal mapping; DB tests (`pnpm test:db`) for seed per org (every org seeded, counts match `BUNDLED_ITEMS`, all visible per OQ-100), seed-once (a second call does not unhide), hide and show, rename audit, reorder per slot (a foreign slot id gives 422), org isolation (other org id gives 404 on PATCH, 422 in reorder, nothing changes, no audit rows), no-op writes no audit row, check constraints (a recolourable headwear is refused by the DB), and concurrency if a unique name index is used.

## Risks

- **Seed drift.** The SQL seed, `BUNDLED_ITEMS` and the atlas keys are three copies of the same list. Mitigate with a DB test that compares the seeded builtin keys with `BUNDLED_ITEMS`.
- **Marker semantics.** Reusing `character_option_catalogs` for a second seed needs a new column. Using the existing `seeded_at` would leave existing orgs without items (the guard `if found` would skip them). This is the most likely migration bug; test it with an org seeded before the migration.
- **Two lock paths.** If wardrobe writes use a different lock from character options, GAME-018's save (which locks the marker) and the item writes can deadlock or race. Use the one marker row.
- **Hidden items still render.** The map must draw a hidden item a member wears. Never delete rows (matches the SeatSet precedent, "never deleted"). GAME-022 replacing a sheet must keep the id stable.
- **Rollout.** The previous image ignores the table, so expand-only holds. Old images creating new orgs get the seed through the members trigger only if the trigger calls the wardrobe seed too. Add it to `character_options_seed` or to the trigger function, and test it.
- **High path.** The migration needs Ming's plan approval (gate: plan-approval).

## What GAME-018 and GAME-022 need (so the contract does not break)

- **GAME-018** (`pixel_look_v2` save):
  - It must validate item ids against the org (`org_id = $1`) with the rule "visible, or hidden but already worn". It needs a server function `getItemsById(db, scope, ids)` returning slot, hidden, hairMode and recolourable. Export one from `src/server/wardrobe/wardrobe.ts` so GAME-018 does not write its own SQL.
  - Slot checking: a look's `top`/`outfit` slot must match the item's slot. The server derives `hairMode` from the item row, not from the client (the current `CharacterLook.headwear` carries `hairMode` from the client, and `hairModeOf` in `wardrobe.ts` is bundled-only). The stored look should reference the item uuid only.
  - Both `top` and `outfit` share one body slot (`avatar.top.<id>`), so a look holds one of them. Make sure the DTO's `slot` lets the picker enforce "top or outfit, not both".
  - The derived look (OQ-96) reads visible items; the read endpoint's `hidden` flag supports that. Item ids must be permanent, so stored looks stay valid.
- **GAME-022:**
  - It will add `POST /api/wardrobe-items` (create from a sheet) and `PUT /api/wardrobe-items/[id]/sheet`. These only need additive columns (`art_version`, a Drive file ref, licence who and when) and an `artVersion` or `sheetUrl` field in the DTO. Build the table now with `builtin_key` nullable, and with a check that exactly one of `builtin_key` and (later) the sheet ref is set, added by GAME-022 as its own expand step.
  - `slot` and `hairMode` must be immutable in PATCH (the PATCH is `{name, hidden}` only), because the sheet is validated against a slot template.
  - The create path needs the per-slot cap and the marker lock. `inTx` reuse covers it.
  - Licence confirmation is audited in GAME-022, so the audit `entity: "wardrobe_item"` naming must already be settled here.

## Open questions

1. Unique item names per slot (409), or none (the spec says only "renames")? Recommended: unique per slot and case/space-insensitive, as colours and SeatSets.
2. One marker (new column on `character_option_catalogs`) or a separate `wardrobe_item_catalogs` table? Recommended: new column, one lock.
3. Should the DTO expose `recolour: {shirt,pants}`, or only `recolourable` plus slot? Recommended: `recolourable` plus slot, documented rule.
4. Do tops exist in the starter set? `BUNDLED_ITEMS` has no `top`-slot item, only outfits. The slot is valid in the table, but the seeded set has no tops until uploads. Confirm that is intended.
5. Is `casual` really the only recolourable bundled item (the uniforms are not)? That is what the metadata says, so GAME-018's preview will only show recolouring for one item.
6. Is the audit-action list registered anywhere (SYS-03 UI copy)? I did not check.
7. 400 for malformed bodies, against "409/422" in the ticket's acceptance line. Recommend keeping 400 for shape, consistent with GAME-014; say so in the plan.

Files referenced: /home/user/simap/work/tickets/GAME-017/ticket.md, /home/user/simap/src/lib/sprites/wardrobe.ts, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/api/error.ts, /home/user/simap/src/app/api/character-options/route.ts, /home/user/simap/src/app/api/character-options/colours/[id]/route.ts, /home/user/simap/src/app/api/character-options/colours/order/route.ts, /home/user/simap/src/server/character-options/edit.ts, /home/user/simap/src/server/character-options/character-options.ts, /home/user/simap/src/lib/character-options/types.ts, /home/user/simap/src/lib/validate/character-options.ts, /home/user/simap/db/migrations/20261204180000_character_options.sql, /home/user/simap/work/tickets/GAME-014/review.md, /home/user/simap/work/tickets/GAME-014/security-review.md, /home/user/simap/work/tickets/GAME-018/ticket.md, /home/user/simap/work/tickets/GAME-022/ticket.md.
