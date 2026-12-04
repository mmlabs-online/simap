# Consult: api-platform-engineer (GAME-014, 2026-12-04)

Consult report, GAME-014 (character options API). Read-only; I ran no checks. Template used: seat-sets (`src/app/api/seat-sets/**`, `src/server/seat-sets/{edit,seat-sets,pg-error}.ts`, `src/lib/validate/seat-sets.ts`, `seat-sets-routes.test.ts`, `seat-sets-edit.db.test.ts`). The `with-auth.ts` wrapper, `audit/write.ts`, `http/org-scope.ts` and `lib/api/error.ts` are the shared pieces.

## Findings

**GAME-013 gives us:**
- Tables `character_colours(id, org_id, kind skin|hair|shirt|pants, builtin_key, name<=40, hex lowercase, hidden, sort, ...)`, `character_hair_styles(id, org_id, style_key>=1, name<=40, hidden, sort)` and the marker `character_option_catalogs`.
- Uniqueness: colour names are unique per `(org_id, kind, device_type_key(name))`, via index `character_colours_org_kind_name_key`. Hair styles have no name-unique index by design (the VIS-06 uniqueness is stated for colours only).
- `sort` is not unique, and readers order by `sort, name, id`. There is no cap on rows per list.
- `src/lib/character-options/seed.ts` exports `COLOUR_KINDS`, `SEED_*` and `DEFAULT_PANTS_KEY`.
- The GAME-013 plan says hex is lowercase and "the GAME-014 API lowercases `#RRGGBB` input". The last_option 409 is app code, not DB.

**The seat-sets pattern to copy:**
- Layers: route handlers in `src/app/api/**` use `withAuth(handler, {tier:"user"|"admin"})`. `src/server/<x>/edit.ts` is a `withTx` module whose first line is `import "server-only"`; every query goes through `orgQuery`, with `org_id = $1` bound from `ctx.scope`.
- Domain refusals use a private `Abort` class thrown inside the tx and caught in `inTx`.
- A `pg-error.ts` maps the DB backstop (23505 on the unique index) to a domain code; the app also pre-checks the name.
- A no-op patch writes and audits nothing.
- Route tests mock `@/server/db/pool` and the service modules, and fake `globalThis.__simapAuth`.
- The DB test is a separate `*.db.test.ts`. It already covers "id of another org -> 404, its row unchanged".

**Spec conflicts and gaps I found:**
1. **pixel_look_v2 writes: GAME-018, not here.**
   - Evidence: the backlog title for GAME-018 is "Member look from org options" (api, ui; depends on GAME-014 and GAME-017). The existing `PUT /api/me/pixel-look` (`src/server/members/pixel-look.ts`) is member-side. The ticket's Scope lists no member route (R4). POR-06 line 822 puts the "visible option, or a hidden one the member already wears (422 `not_allowed`)" rule on the member write. VIS-06 line 1377 puts the other-org refusal on it too. D137 sets the column and the order of the work.
   - The GAME-013 security-review follow-up 1 says "GAME-014 ... when the API writes it". That wording is loose. Treat it as a hand-off to GAME-018 and copy it into GAME-018's ticket: confirm every referenced id belongs to the token org and is visible or already worn, allow only known keys, cap the JSON size.
   - GAME-014 should only provide what GAME-018 needs: an org-scoped lookup of options by id (see the server module below).
2. **Status code convention.** The AC says "validation refusals are 409/422". Seat-sets answers a malformed or unknown-key body with 400 `invalid_request` and field or domain failures with 422. R7 restricts only 401/403 codes, so 400 is allowed. Recommendation: 400 `invalid_request` for non-JSON, a non-object body, unknown keys or a wrong type (as in seat-sets, via `readJson` and the validator). Use 422 for field-level domain refusals (below). The AC then holds, because the validators return 422 codes.
3. **VIS-06 has no recolour.** It lists "add, rename, reorder, hide, show" and no hex edit. A hex edit would silently recolour every map and every member wearing the option. Recommend PATCH accepts only `name` and `hidden` for colours, and unknown keys (including `hex` and `kind`) are refused. See the open questions.

## Recommendations

### 1. Endpoint shapes
Every response sets `Cache-Control: no-store`, `export const dynamic = "force-dynamic"`, and returns 503 `unavailable` when `getPool()` is null.

| Method and path | Tier | Body to response |
|---|---|---|
| `GET /api/character-options` | user | none to `200 { colours: { skin: ColourDto[], hair: [], shirt: [], pants: [] }, hairStyles: HairStyleDto[] }` |
| `POST /api/character-options/colours` | admin | `{ kind, name, hex }` to `201 ColourDto` |
| `PATCH /api/character-options/colours/[id]` | admin | non-empty partial `{ name?, hidden? }` to `200 ColourDto` |
| `PUT /api/character-options/colours/order` | admin | `{ kind, ids: uuid[] }` to `200 { colours: ColourDto[] }` (the kind's list) |
| `PATCH /api/character-options/hair-styles/[id]` | admin | `{ name?, hidden? }` to `200 HairStyleDto` |
| `PUT /api/character-options/hair-styles/order` | admin | `{ ids: uuid[] }` to `200 { hairStyles: HairStyleDto[] }` |

No DELETE (hidden, never deleted). No POST for hair styles (not uploaded). No `last_option` risk on show.

- **GET includes hidden rows**, each with `hidden: boolean`, in order `sort, name, id`. Maps must keep drawing a hidden option, and the picker filters on the client (same as `listSeatSets`). Members are not told anything an Admin hides that they do not already see. GAME-018 re-checks visibility on write.
- **DTOs**:
  - `ColourDto = { id, kind, name, hex, tones: {light, base, dark}, hidden, sort, builtin: boolean }`.
  - `HairStyleDto = { id, styleKey, name, hidden, sort }`.
  - Do not expose `org_id`. Expose `builtinKey` only if GAME-018 needs it for the index-look mapping; if so, as a nullable string.
- **Hide and show** is `PATCH { hidden: true|false }`. A request that changes nothing returns 200 with the current row and writes no audit row (as seat-sets does).
- **Reorder** is a full-list `PUT` of ids:
  - The simplest correct form: one tx, lock the list rows, require `ids` to be exactly the set of that list's ids (hidden included), then set `sort = position` (0..n-1) in one `UPDATE ... FROM unnest($2::uuid[]) with ordinality`.
  - Per-row `sort` PATCH is racy and needs gap handling.
  - Reject duplicates, unknown ids and ids from another org with the same 422 `invalid_order`; do not distinguish them. A set mismatch caused by a concurrent add is also 409 `order_stale` or the same 422. Pick one (I suggest 409 `list_changed`, so the client reloads).
  - Add a body byte cap (cf. `SEAT_SET_LIMITS.bodyBytes`) and a per-list row cap constant in `src/lib/character-options/types.ts`.
- **Cap per list**, e.g. 100 per colour kind, via `option_limit` 409 on POST (the DB has no cap; seat-sets uses 200 plus 409 `seat_set_limit`). Please confirm the number.
- **Routing**: the static `order` segment sits next to `[id]`; with `isCanonicalUuid(id)` on `[id]` (404 `not_found` otherwise) there is no clash, and the methods differ anyway. Place files at `src/app/api/character-options/route.ts`, `colours/route.ts`, `colours/[id]/route.ts`, `colours/order/route.ts`, `hair-styles/[id]/route.ts`, `hair-styles/order/route.ts`.
- **Server module**: `src/server/character-options/{character-options.ts (list, COLS, toDto), edit.ts, pg-error.ts}`. Also export an org-scoped `getOptionsByIds(db, scope, ids)` for GAME-018.
- **Layers (R1)**: validators in `src/lib/validate/character-options.ts` (reuse `text` from `./map-item`, `isCanonicalUuid`, `Validated` from `./room`), types and limits in `src/lib/character-options/types.ts`, tone derivation in `src/lib/color/`.

### 2. Error codes (R7)
- 401/403 come only from `withAuth` (`tier:"admin"` on every write route), before the handler runs. The handler never returns 401/403, and no write happens before the wrapper decides.
- Add to `API_ERROR_CODES` in `src/lib/api/error.ts`. There is a test or typing keyed on this list, so check how it is consumed:
  - 409 `last_option`
  - 409 `option_name_taken` (existing codes are `name_taken` for device types and `seat_set_name_taken`; a feature-specific code keeps copy mapping unambiguous. Reusing `name_taken` is acceptable if you prefer fewer codes.)
  - 409 `option_limit`
  - 422 `invalid_option` (bad name: blank, over 40 code points, control chars; bad hex: not `#rrggbb` after trim, case-insensitive; bad kind)
  - 422 `invalid_order`
  - 404 `not_found` for an id that does not exist in the token's org (the other-org case is the same code; no leak).
- Hex and name rules: `text(name, 40)` collapses whitespace, NFC and trims. For the unique check, use the DB's `device_type_key(name)` on both sides (pre-check, as `checkNameFree` does) and map 23505 on `character_colours_org_kind_name_key` in `pg-error.ts` (race backstop); also map 23514 on `character_colours_hex_check` / `_name_check` / `_kind_check` to 422 `invalid_option`. Lowercase the hex in the validator before insert, as the GAME-013 plan promised.
- Rename on hair styles: no uniqueness, so no name_taken there. Say so in the validator comment so the reviewer does not flag the asymmetry.

### 3. Concurrency for `last_option`
The race: two Admins each hide a different option of a list with two visible options; each tx sees the other still visible, both commit, and the list has zero visible. The DB has no constraint for this.
- Fix: inside the hide tx, lock the whole list before counting. `select id, hidden from character_colours where org_id = $1 and kind = $2 order by id for update` (or `character_hair_styles where org_id = $1 order by id for update`), then compute visible-after in code, and refuse with 409 `last_option` if the target is currently visible, the request sets it hidden, and it is the only visible row.
- Why this over the marker row or an advisory lock: it needs no marker (an org whose seed has not run still locks nothing, harmlessly, then `last_option` sees zero rows and returns `not_found`), the lock order is deterministic (`order by id`), and it serialises hide/show/reorder/rename within one list only. The marker-row lock (`character_option_catalogs ... for update`) is the alternative; it serialises across all lists of the org, which is acceptable at this scale, but the list-row lock matches the seat-sets approach.
- Use the same list lock for reorder (so a hide and a reorder do not interleave) and for POST (name pre-check plus `max(sort)+1`; the unique index stays the backstop).
- Re-hiding an already hidden option is a no-op (no audit, 200). Showing is always allowed. Renaming the last visible option is allowed.
- Do not lock `members`; the member write in GAME-018 is allowed to re-use a hidden option the member already wears, so a hide that races a member save leaves a valid state.
- Test with two pool clients and a barrier (see tests).

### 4. Audit rows (SYS-03, `writeAudit` inside the tx, `meta` = codes, field names, counts; no secrets)
Follow the seat-sets format (`seat_set.create`/`seat_set.update`, `meta.fields` plus `{from,to}` and a bare boolean for `hidden`):
- `action: "character_colour.create"`, `entity: "character_colour"`, `entityId: dto.id`, `meta: { kind, name, hex }`
- `character_colour.update`, `entityId: id`, `meta: { kind, fields: ["name"|"hidden"], name: {from,to}, hidden: true|false }`
- `character_colour.reorder`, `entityId: null`, `meta: { kind, count, order: [ids] }` (ids are uuids, bounded by the list cap)
- `character_hair_style.update` and `character_hair_style.reorder` with the same shapes, with `styleKey` in `meta` and no `kind`.
- Pass `actorSub: ctx.sub`. A super-admin write also gets the wrapper's `access.super_admin` row; this module writes its own row only. Check that nothing keys on a fixed action list (a grep found `seat_set` only in `edit.ts`, its db test and the migration, so there is no allow-list to extend).
- Refusals (409/422/404) write no audit row; the tx rolls back.

### 5. Tones derived from a free `#rrggbb`
- Where: pure code in `src/lib/color/tones.ts` (lib to lib; `src/lib/color/contrast.ts` already exists there). Export `parseHex(hex): {r,g,b}|null`, `normaliseHex(input): string|null` (lowercase, `#rrggbb` only; no `#rgb`, no alpha), and `deriveTones(hex): { light: string; base: string; dark: string }`. Add `tones.test.ts`.
- Do not store tones: GAME-013's table has only `hex`. Tones are computed at response time in `toDto`. That means the formula can change without a migration, but it also changes the drawn colours; fix the formula by test.
- Response: `tones: {light, base, dark}`, all `#rrggbb`, with `base === hex`. GAME-015 (preview) and the layered avatar drawing in GAME-018 should import the same function, so there is one formula.
- Open: how the existing three-tone ramps are built (the style-guide §8b ramp rules, and what avatar.ts does today with `SKIN_RAMP` etc., where the layers use fixed ramps). The formula must reproduce a sensible light/dark for the seeded values. Check the palette tooling (`pnpm sprites:palette`) and the VIS-03 art ramps before fixing it. Suggested start: shift lightness in HSL (about +12% light, -15% dark, clamped) or mix toward white/black; tests: black, white, grey, saturated, determinism, round trip of lowercase.
- No contrast rule (OQ-96 / D137).

### 6. Tests
**Unit (Vitest, lib):**
- `src/lib/validate/character-options.test.ts`: create (kind in the four, name, hex), patch (non-empty, only `name`/`hidden`, unknown key such as `hex`/`kind`/`sort` refused), order (uuids, no duplicates, size cap), name edge cases (blank, 40 ok, 41 refused, whitespace collapse, control chars), hex edge cases (`#FFFFFF` lowercased, `#fff`, `ffffff`, `#gggggg`, 8-digit, non-string).
- `src/lib/color/tones.test.ts`.

**Route tests** (`src/app/api/character-options/*-routes.test.ts`, as `seat-sets-routes.test.ts`): GET as user 200 and no-store; every write as user -> 403 `forbidden` with the service not called (AC 1); no/invalid token -> 401; `withAuth` mark on every export (look at how other route tests prove `WITH_AUTH_MARK`); bad body -> 400; bad uuid -> 404; each domain code maps to its status; `member_deactivated` -> 403; 503 when the pool is null; super_admin write path.

**DB tests** (`src/server/character-options/character-options-edit.db.test.ts`, next to the GAME-013 `character-options.db.test.ts`; use `newOrg`, `addMember`, `refusedWith` from that file or the fixtures):
- create: row, sort = max+1, tones in the DTO, one audit row, kind-scoped name uniqueness (same name allowed in another kind and another org; `" red "` vs `"RED"` refused with 409).
- rename to own name in another case is fine; rename to a taken name -> 409; no audit on refusal.
- hide/show: no-op writes no audit; hidden row is still returned by GET.
- `last_option`: hiding the last visible of each kind and of hair styles -> 409, row unchanged, no audit; with a hidden sibling still refused; show then hide works.
- Concurrency: two clients hide the final two visible options of a list at once, held with the barrier; exactly one 200 and one 409, and at least one row visible after.
- reorder: valid full list, hidden rows included; missing, extra or duplicate ids -> 422 `invalid_order`; ordering is then reflected in GET.
- **Org isolation with ids from another org**: org B's colour id and hair-style id used in `PATCH`, in an order list (alone and mixed into a valid list for A) -> 404 / 422, B's rows (name, hidden, sort) unchanged, no audit row in A or B; org A's GET never returns B's ids; `getOptionsByIds` with B's id returns nothing; `POST` takes no org input. Also a user from org A with a forged `orgId` in the body is ignored (unknown key -> 400).
- list cap -> 409 `option_limit`.
- Statement-level check that every query text contains `org_id = $1` is already enforced by `orgQuery`.
- Run `pnpm test`, `pnpm test:db`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`.

## Risks
- The `last_option` race (above) is the main correctness risk; it must be tested with real concurrency, not only sequentially.
- A client sending a hex edit would be 400 here; if Ming wants recolour, the member-wearing semantic (maps change) needs a decision first.
- Free `#rrggbb` with no contrast rule means Admins can make a skin or hair colour invisible against the floor; accepted by OQ-96 / D137. Do not add a rule here.
- `API_ERROR_CODES` additions are a shared file: check for tests that pin the list, and the client copy map (`src/ui/copy/`) is GAME-015's.
- Tones in the DTO are derived: if GAME-015 duplicates the formula client-side, they will drift; require the import from `@/lib/color/tones`.
- The members' `pixel_look_v2` org check is not enforced by anything in GAME-014; GAME-018's ticket must carry the security follow-up (it is currently only in GAME-013's review).
- No row cap in the DB; the cap lives in app code only.

## Open questions
1. Confirm hex is NOT editable after creation (my recommendation), or should an Admin be able to recolour?
2. Validation status: 400 `invalid_request` for malformed bodies plus 422 for field rules (my recommendation, matches seat-sets), or 422 for everything including shape?
3. Error code names: `option_name_taken` vs reusing `name_taken`; `list_changed` (409) vs `invalid_order` (422) for a set mismatch.
4. Per-list cap number (100 suggested) and `bodyBytes` limit.
5. Tone formula: HSL shift or mix? Check the VIS-03 art and style guide ramp rules so seeded options derive plausible tones.
6. Do GET responses expose `builtinKey`? GAME-018 needs it for index-look mapping if it maps client-side.
7. Add a note to GAME-018's ticket that the `pixel_look_v2` validation (org, visibility, allowed keys, size cap, 422 `not_allowed`) lands there.

Files referenced (absolute): /home/user/simap/work/tickets/GAME-014/ticket.md, /home/user/simap/work/tickets/GAME-013/plan.md, /home/user/simap/work/tickets/GAME-013/security-review.md, /home/user/simap/src/app/api/seat-sets/route.ts, /home/user/simap/src/app/api/seat-sets/[id]/route.ts, /home/user/simap/src/server/seat-sets/edit.ts, /home/user/simap/src/server/seat-sets/pg-error.ts, /home/user/simap/src/server/seat-sets/seat-sets.ts, /home/user/simap/src/lib/validate/seat-sets.ts, /home/user/simap/src/lib/validate/map-item.ts, /home/user/simap/src/server/audit/write.ts, /home/user/simap/src/server/http/with-auth.ts, /home/user/simap/src/server/http/org-scope.ts, /home/user/simap/src/lib/api/error.ts, /home/user/simap/src/server/members/pixel-look.ts, /home/user/simap/src/lib/character-options/seed.ts, /home/user/simap/src/server/character-options/character-options.db.test.ts, /home/user/simap/docs/spec-v1.md (VIS-06 1352-1381, POR-06 810-823, OQ-96 1750).
