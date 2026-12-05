## Findings

Existing path (all index form, `pixel_look` only):
- `src/app/api/me/pixel-look/route.ts` has GET, PUT and DELETE. They use `withAuth` tier `user`, `validatePixelLook` (`src/lib/validate/pixel-look.ts`, exactly 4 keys, extra keys rejected, 422 `invalid_look`), and `src/server/members/pixel-look.ts` (`getOwnPixelLook`, `setOwnPixelLook`).
- `setOwnPixelLook` uses `withTx`, locks the members row `for update`, writes `pixel_look`, and writes one audit row only when the value changes.
- Readers of `pixel_look`:
  - `src/server/layout/layout.ts:86` (`o.pixel_look`, then `occupantLook` at line 237, then `parsePixelLook` in `seat-view.ts` and `map-view.ts`)
  - `src/server/chat/sql.ts:8`, `chat.ts`, `mentionable.ts`
  - presence `whos-here.ts`
  - `PixelLook` is `{skin, hair, style 1|2|3, shirt}` indices. `isPixelLook` clamps style to 1..3, but the seeded hair styles are 1..7.
- UI: `src/ui/portal/{PixelLookPicker,pixel-look-state,pixel-look-api,usePixelLook,LookPreview,LookStage,pixel-look-preview}`, `ProfileTab`, `src/ui/checkin/useMyCharacter.ts`.
- `members.pixel_look_v2` already exists (jsonb, nullable, check = object only; `db/migrations/20261204180000_character_options.sql:57-59`). No further migration is needed. The check only enforces `object`, so all validation is in app code.
- Option tables:
  - `character_colours`: `id`, `kind` (skin, hair, shirt, pants), `builtin_key` (`skin.0`, `pants.0`, …), `hex`, `hidden`. Unique `(org_id, id)`.
  - `character_hair_styles`: `id`, `style_key` (unique per org), `hidden`.
  - `wardrobe_items`: `id`, `slot` (top, outfit, headwear, face), `builtin_key`, `hair_mode` (non-null only for headwear), `recolourable`, `hidden`, optional `image_drive_file_id` (VIS-07).
- Lock and seed helpers:
  - `inTx` (`src/server/character-options/edit.ts:53`) runs `wardrobe_items_seed(org)`, then `select … from character_option_catalogs where org_id=$1 for update`, then your fn. It maps `Abort` to a refusal.
  - `EditRefusal` is typed to `not_found | last_option | …`. It has no `not_allowed`, so extend the union or write a look-specific wrapper.
  - `seedIfMissing`, `listCharacterOptions` and `listWardrobeItems` seed an unseeded org and return hidden rows flagged. `src/app/api/character-options/route.ts` and `src/app/api/wardrobe-items/route.ts` are the existing member-readable list routes.
- `indexLookKeys(look)` (`src/lib/character-options/seed.ts:64`) maps an index look to `skin.N`, `hair.N`, `shirt.N`, `pants.0` and the style number. Pants and items are not in the v1 form.
- `CharacterLook` (`src/lib/sprites/character.ts`) wants resolved values, not refs: hex strings for skin and hair, `style` as a number, `top {item key|null, colour hex}`, `pants {item, colour}`, `face` as a builtin key, `headwear {item key, hairMode}`. `fromAvatarLook` is the v1 bridge. The renderer takes keys (`avatar.top.<builtin_key>`) and hex tints, not ids.

## Recommendations

**1. Stored v2 shape: ids, not slugs.** Store row ids (uuid strings):
```
{ "skin": uuid, "hair": uuid, "style": uuid, "shirt": uuid, "pants": uuid,
  "top"?: uuid | null, "headwear"?: uuid | null, "face"?: uuid | null }
```
- Spec VIS-06 says "references to the org's option and item rows". Ids are org-unique via `(org_id, id)`, and they survive Admin renames. `builtin_key` is nullable (null for custom colours and uploads) and style_key is not a row identity for items.
- One `top` key holds either a top or an outfit item (the slot comes from the row). Do not store a separate `outfit` key. The ticket lists "top/outfit" as a single key, so the known-key set is exactly: skin, hair, style, shirt, pants, top, headwear, face (8 keys).
- Required: skin, hair, style, shirt, pants. Optional: top, headwear, face, each absent or null.
- Do not store hair mode, hex or style_key. The server derives them from the row (GAME-017 note: hair mode comes from the item row).
- Add `src/lib/pixel-look-v2.ts`, pure and in `lib`: a type, `PIXEL_LOOK_V2_KEYS`, a `parseLookV2(unknown)` with a strict shape check (uuid regex, no extra keys, nulls allowed on the optional ones), and a size cap.

**2. Save contract.** Prefer a content-negotiated PUT on the existing `/api/me/pixel-look`, because the old client and tests use it and the old image's route stays as it is.
- Body detection: an object with only the 4 numeric keys goes to the legacy path (validated as now), but write `pixel_look_v2` as null and `pixel_look` as the indices. Otherwise parse v2.
- Cleaner alternative: add `PUT /api/me/look` (v2 only) and leave `/pixel-look` as is. Choose one in the plan.
- Response: the resolved DTO, not the raw refs: `{ look: LookDto | null }`. For v2 saves, keep writing `pixel_look` as null. Do not dual-write indices, because a custom colour has no index. Note that the old image then sees no `pixel_look` and falls back to the derived look for members who saved v2 (see Risks).
- DELETE (reset) sets both columns to null.
- Validation order (R7, all before any write):
  1. `readJson`, then 400 `invalid_request` if the body is not a JSON object (existing behaviour).
  2. Cap: reject a body over about 1 KB (the request is at most 8 uuids, about 330 bytes) with 400 `invalid_request`, or 422 `invalid_look`. Check the byte length before parsing, and use the shape check as the second line of defence.
  3. A malformed shape, an unknown key or a non-uuid value gives 422 `invalid_look` (existing code). Spec text says "(422 otherwise)" and the ticket says unknown or foreign refs give 422 `not_allowed`. A uuid-shaped ref that does not resolve gives 422 `not_allowed`. Do not use 404, so a foreign id cannot be distinguished from an unknown one.
  4. Then the DB step in one transaction.

**3. Server transaction and the `not_allowed` rules.** In `src/server/members/pixel-look.ts` (or a new `src/server/members/look.ts`):
- Run via `inTx(pool, scope, …)` so the lock order is: `wardrobe_items_seed` safety net, the `character_option_catalogs` row `for update`, then the members row `for update`, then option and item reads. This locks the catalog before any option row (the GAME-013 rule). Locking the catalog row also serialises against an Admin hiding the option mid-save, so check-then-write is race-free.
- Order inside `inTx`: members row first (404 `not_found`, 403 `member_deactivated`; both are domain results, not auth-wrapper codes, as today), then the stored `pixel_look_v2` of the member, which is the "already worn" set.
- Resolve with `orgQuery`, `org_id = $1 and id = any($2::uuid[])` per table, with the kind or slot constraint in SQL: e.g. skin ref must match `kind = 'skin'`, a pants ref `kind = 'pants'`, the `top` ref `slot in ('top','outfit')`, `headwear` ref `slot = 'headwear'`, `face` ref `slot = 'face'`. A wrong slot or kind gives 422 `not_allowed`.
- Acceptance rule per ref: row exists in this org AND (`hidden = false` OR the ref equals the member's currently worn ref in the same key). "Worn" means the same key's value in the stored v2 look, or, when the member has only a v1 look, the seeded row for `indexLookKeys(pixel_look)` (resolve by `builtin_key` or `style_key`; pants is the `pants.0` default, which a v1 member wears implicitly). Do not accept "worn anywhere", only the same key.
- Any failure throws `Abort` with 422 `not_allowed`. One refusal for foreign, unknown, wrong-kind and hidden-not-worn. Do not leak which.
- Write `pixel_look_v2 = $3::jsonb` (canonical key order, only known keys, optional nulls dropped), `pixel_look = null`? See Risks: decide whether to keep the old `pixel_look` untouched or null it. My advice is to leave `pixel_look` untouched on a v2 save (the old image still reads the member's last index look, which is the best available), and to set `pixel_look_v2` null on legacy writes (so the newer image sees the old image's write). The reads order below is consistent with this only if the newest write wins, see Risks.
- Audit once on change, with `meta { fields: ["pixelLook"], self: true, look: <the v2 refs> }` (ids only, never hex).
- Add `not_allowed` to the look result type; the 422 is a domain refusal and is returned after the lock but before any write, which respects R7.

**4. Reading: v2 else v1.**
- Server-side resolver in `src/server/character-options/` (new, e.g. `resolve-look.ts`; each file starts with `import "server-only"`): given `pixel_look_v2`, `pixel_look` and member id, return a `CharacterLook`-ready DTO. For v2: join the ids to the org rows (hidden rows still draw, per spec). An unknown id (row deleted or foreign) draws the base layer: drop an item slot, and for a colour, fall back to the seeded `kind.0` or the derived default (spec: "an unknown reference draws the base layer"). Never 500 on a bad stored value; do tolerant parsing as `parsePixelLook` does.
- For v1: map via `indexLookKeys` to the seeded rows, or simply to ramp hex values through the existing `lookFromChoice` + `fromAvatarLook` (no DB needed, identical pixels; this is safest for old looks and keeps "nothing changes on any map").
- Order: if `pixel_look_v2` parses, use it; else `pixel_look`; else derived.

**5. Derived look (OQ-96 default).** Derive at read/draw time from the org's visible options by member id: `fnv1a(seed:skin) % visibleSkin.length`, etc, with the visible list in display order (sort, name, id). Keep the same salts as `derivedChoice` so an unconfigured org (all seeded visible, sort in ramp order) gets the identical look as today. Style: `(fnv1a(seed:style) % visibleStyles.length)` over visible styles (today it is `% 3 + 1`; with 7 visible seeded styles this would change today's derived looks, so for the seeded default, derive from the first three, or document the change). **This conflicts with "nothing changes until they choose"**: flag it. Pants: the first visible pants (or `pants.0`). Items: none. Put the pure function in `src/lib/character-options/derive.ts` taking the visible lists, with unit tests (stable for fixed lists, changes when an option is hidden, equal to `derivedChoice` for the seeded set where possible).

**6. DTO for map and portal.** Do not make the map fetch the options per occupant.
- Layout response: replace the raw `occupantLook` with a resolved wire look, or add an additional `look` object. The layout reader (`readLayoutRows`) already runs on an open transaction `c`. Add `m.pixel_look_v2` to the select and the options join in the same transaction (one query for the org's colours, styles and items, because it is the same org for all seats), then resolve per occupant. Same for chat (`sql.ts`, `chat.ts`, `mentionable.ts`) and presence. Introduce one shared server function `resolveLooks(c, scope, rows)` so there is one place.
- Wire shape (new, in `src/lib/`): a resolved look the renderer takes directly, e.g.
```
{ skin: hex, hair: hex, style: number, top: {item: builtinKey|null, colour: hex}|null,
  pants: {item: null, colour: hex}|null, face: builtinKey|null,
  headwear: {item: builtinKey, hairMode}|null }
```
  which equals `CharacterLook` minus `hand`, so `resolveCharacter` consumes it as is. Items without `builtin_key` (VIS-07 uploads) are not drawable yet; map them to the base layer for now and note it.
- Outfit item: set `top` to the item and `pants` to the item (the `candidateKeys` use `avatar.top.<item>` / `avatar.pants.<item>`); this is why the server derives the slot from the row. Recolour: a recolourable item takes the member's shirt colour (OQ-98 default); a non-recolourable item has colour null or white (check what `resolveCharacter` tints with null).
- Portal: `GET /api/me/pixel-look` returns `{ look: v2 refs | null, resolved: …}`, and the picker reads `GET /api/character-options` and `GET /api/wardrobe-items` (existing, member-readable) and filters `hidden`, plus keeps the currently worn hidden option in the list, marked. The picker draft is refs; the preview calls `resolveCharacter` for 3 directions (s, e, n; w mirrored) by 4 poses (stand, walk, sit, type), e.g. a 3x4 grid from `pixel-look-preview.ts`/`LookPreview` using the draft's resolved look.
- Keep `PixelLook` for old paths so old tests and non-migrated surfaces keep working. Migrate the callers one by one, behind the shared resolver.

**7. Tests (R5).** Unit (lib): v2 parse (extra key, wrong type, null optionals, size), derive, v1 mapping. DB tests (`*.db.test.ts`, see `character-options.db.test.ts` and `wardrobe.db.test.ts`): visible accepted; hidden-not-worn 422; hidden-worn accepted; foreign-org id 422 even though the id exists; wrong slot or kind 422; unseeded org seeds then saves; deactivated member 403; audit written once and only on change; concurrent hide vs save (the lock order); legacy PUT still works and resets v2. Layout test: v2 member renders resolved; v1 member renders as before.

## Risks

- **Old image vs new image on one member.** The old image writes only `pixel_look` and reads only `pixel_look`. If the new image ignores `pixel_look` once `pixel_look_v2` is set, a change made through the old image during a rollout is invisible. Mitigation: the legacy PUT path of the new image sets `pixel_look_v2 = null` (newest write wins). The old image cannot null `pixel_look_v2`, so a stale `pixel_look_v2` can shadow a later old-image write. This is unavoidable in the expand phase; accept it and note it (rollout window only), or compare `updated_at`. Do not add a trigger or any schema change without a migration review (R2).
- **Derived-look change.** OQ-96 default re-derives members who never chose. For an unmodified org the result must be the same as today or maps change for everyone. Test it.
- **Lock order deadlock.** Any code that takes an option row lock before the catalog row (or the members row before the catalog) risks a deadlock against the Admin edit paths. Always use `inTx` first.
- **Info leak.** Distinct codes for "foreign" and "unknown" would leak existence of other orgs' ids. Use one 422 `not_allowed`.
- **Layout performance.** Adding an options query per layout request is small (one org-wide query, a few dozen rows), but it must run once per request, not per seat. Layout, chat and presence all consume looks; missing one leaves v2 members rendered as derived there.
- **Items without builtin_key** (VIS-07 uploads) have no sprite key yet, so they draw the base layer until VIS-07 lands.
- **Style range.** `isPixelLook` still caps `style` at 1..3; keep that for the legacy path only, and do not reuse it for v2 (styles go to 7+).
- **Audit meta** includes the look; v2 refs are ids, no secrets, fine.

## Open questions

1. One endpoint (content-negotiated `PUT /api/me/pixel-look`) or a new `PUT /api/me/look`? (I lean to the new route plus the old route kept for compatibility.)
2. Seeded-org derived style: derive over the 3 legacy styles or over all visible styles (this changes today's derived looks for the seeded set)? OQ-96's "stable while lists do not change" suggests all visible styles, but "existing members change nothing" says otherwise. Ask Ming or use a spec-conflict flag.
3. Should a v2 save also write an approximate index `pixel_look` so the old image shows something close, or leave it untouched? (I recommend leave untouched.)
4. Pants for v1 members: treat `pants.0` as worn (so a hidden `pants.0` is still acceptable until they change)? (I recommend yes.)
5. Should the picker's response include hidden-but-worn options? (Yes, recommended, flagged "worn".)

Relevant files: /home/user/simap/work/tickets/GAME-018/ticket.md, /home/user/simap/src/app/api/me/pixel-look/route.ts, /home/user/simap/src/server/members/pixel-look.ts, /home/user/simap/src/server/character-options/edit.ts, /home/user/simap/src/server/character-options/character-options.ts, /home/user/simap/src/server/wardrobe/wardrobe.ts, /home/user/simap/src/server/layout/layout.ts, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/sprites/pixel-look.ts, /home/user/simap/src/lib/character-options/seed.ts, /home/user/simap/src/lib/validate/pixel-look.ts, /home/user/simap/db/migrations/20261204180000_character_options.sql, /home/user/simap/db/migrations/20261204200000_wardrobe_items.sql, /home/user/simap/docs/spec-v1.md (POR-06 line 810, VIS-06 line 1352, OQ-96 line 1745).
