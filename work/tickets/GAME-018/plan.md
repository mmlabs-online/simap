Status: READY

# Plan — GAME-018: Member look from org options (slice A: server, save rules, maps)

**High paths:** none. No migration (`members.pixel_look_v2` exists, `db/migrations/20261204180000_character_options.sql:57-59`); no file
under `src/server/http/**`, `src/server/identity/**`, `**/auth*`, `**/config.*` or `.env.example` is touched. Gate `none` stands.
(The security review trigger still fires on `src/server/**`.)

**Split:** the full ticket is about 1,200 lines of product code. This plan covers **slice A** (save API and its security
rules, v2/v1/derived read, maps). The portal picker and the 3 × 4 preview become **slice B** (see `## Split proposal`).

## Scope summary
- POR-06 (amended), `docs/spec-v1.md:814-823`: "Once VIS-06 ships, the choices are the options the org's Admin set up:
  skin, hair colour, hair style, shirt colour, pants and shoes colour, and optional top or outfit, headwear and face
  items." … "A member without a stored look keeps the derived look, so existing members change nothing until they
  choose. … with VIS-06, only the org's visible options and items, or a hidden one the member already wears (422
  otherwise)." … "Open maps show the new look at the next layout load. Every change is audited (SYS-03)."
- VIS-06 Seed, `:1365-1367`: "Existing stored looks map to the seeded rows; nothing changes on any map and no Admin
  action is needed."
- VIS-06 Hidden, `:1368-1369`: "members who already wear it keep it until they change their look, and maps keep drawing it."
- VIS-06 Look storage (D137), `:1372-1379`: "references to the org's option and item rows for skin, hair colour, hair
  style, shirt, pants and shoes, and the optional item slots `top`/`outfit`, `headwear` and `face`. `members.pixel_look`
  (index form) and its check stay untouched, so the previous image keeps reading and writing it (R2 expand). Reads use
  `pixel_look_v2` when set, else map the index form to the seeded rows. … A reference to another org's row is refused
  (422 `not_allowed`, R6, R7); a reference to a hidden row still draws; an unknown reference draws the base layer."
- OQ-95 (D137), `:1745-1749`: "the id picks from the org's **visible** options at draw time, so an Admin's lists apply to
  everyone who never chose; the look is stable while the lists do not change, and hiding an option re-derives the
  members who never chose."
- OQ-97 (D137), `:1754-1756`: "a recolourable top or outfit takes the member's shirt colour (and an outfit's pants part
  their pants colour); headwear and face items are not recolourable in this feature (drawn as uploaded)."
- Ticket Technical notes + Handoff (binding): org-scoped refs via `orgQuery` `org_id = $1`, visible or already worn, known
  keys only, refuse extra fields, cap JSON size, 422 `not_allowed`; lock order `wardrobe_items_seed` → the
  `character_option_catalogs` row `for update` (reuse `inTx` logic from `src/server/character-options/edit.ts`) → option,
  item, member rows; item refs checked for slot; hair mode from the item row.

Ticket scope items in this slice: "Save writes `pixel_look_v2`; accepts visible refs or a hidden ref the member already
wears; foreign or unknown refs → 422 `not_allowed`", "Reads use `pixel_look_v2`, else map `pixel_look` indices",
"Derived look (no stored look) picks from the org's visible options". Deferred to slice B: "POR-06 picker lists visible
options and items; preview in 3 directions × 4 poses".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A User cannot save an option outside the org's visible set (except one already worn). | `src/server/members/look.db.test.ts` (hidden-not-worn, foreign-org id, unknown id, wrong kind/slot → 422 `not_allowed`, nothing written, no audit; hidden-worn accepted; worn via v1 accepted); `src/lib/character-look/refs.test.ts › refusedKey …`; legacy path: `src/server/members/pixel-look.db.test.ts › legacy save refuses a hidden seeded colour not worn`; route codes: `src/app/api/me/look/route.test.ts`. `pnpm test` + `pnpm test:db` (CI). |
| 2 | Maps render `pixel_look_v2` looks; old index looks still render. | `src/server/layout/layout.db.test.ts › v2 occupant gets a resolved character` and `› v1 occupant character equals today's look`; `src/lib/character-look/resolve.test.ts › v1 looks draw the same ops as today (real atlas)`; `src/lib/sprites/placement.test.ts › seated character uses view.character`; `src/lib/sprites/walk.test.ts › walkerOps uses who.character`; `src/lib/sprites/map-view.test.ts › character parsed / bad character dropped`. Local run: `pnpm seed:dev`, `PUT /api/me/look` with visible ids (curl with the dev token), reload the room map: the member wears the chosen item. |
| 3 | Derived looks follow the visible options. | `resolve.test.ts › derived follows visible lists` (hiding a skin removes it from every derived look; style pool rules; stable for an unchanged list) and `› derived ops equal today's for the seeded org (real atlas)`; `layout.db.test.ts › derived occupant follows visible options`. |
| 4 | Preview shows every pose and direction. | **Slice B** (not in this plan). |

## Ming verification after merge
- Open a room map of a real org on the preview/hosted build: existing members (stored index looks and derived looks)
  look exactly as before this PR.
- The look picker on My Portal is still the old index picker in this slice; picking a colour an Admin hid now shows
  "That choice is no longer offered…" instead of saving.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/character-look/types.ts` (new) | `PixelLookV2` type (`skin, hair, style, shirt, pants` required uuid strings; `top?, headwear?, face?` uuid), `LOOK_V2_KEYS` (8, canonical order), `LOOK_V2_REQUIRED`, `LOOK_V2_LIMITS = { bodyBytes: 1024 }`, `LookOptions` = `{ colours: Record<ColourKind, {id, builtinKey, hex, hidden}[]>, hairStyles: {id, styleKey, hidden}[], items: {id, slot, builtinKey, hairMode, recolourable, hidden}[] }` (structural subset of `ColourDto`/`HairStyleDto`/`WardrobeItemDto`, so slice B can pass the DTOs) | one shared contract for server and (slice B) UI; pure lib (R1) | no |
| `src/lib/character-look/refs.ts` (new) | `parseStoredLookV2(unknown)` (tolerant, null on any defect), `v1Refs(PixelLook, LookOptions)` (via `indexLookKeys`, `src/lib/character-options/seed.ts:64-72`; null if a row is missing), `wornRefs(storedV2, storedV1, opts)`, `refusedKey(refs, worn, opts, keys)` → first refused key or null | pure, unit-testable ref resolution (ticket test plan "Unit: ref resolution (v2, v1 mapping, hidden, foreign)") | no |
| `src/lib/character-look/resolve.ts` (new) | `derivedCharacter(seed, opts)`, `characterOfStored({ v2, v1, seed }, opts)` → `CharacterLook`, `parseCharacterLook(unknown)` (tolerant wire check), `characterOfView({ look, character }, seed)` = `character ?? fromAvatarLook(resolveLook(look, seed))` | one resolver for v2 → v1 → derived (VIS-06, OQ-95, OQ-97) | no |
| `src/lib/validate/pixel-look-v2.ts` (new) | `validatePixelLookV2(body): Validated<PixelLookV2>` (pattern of `src/lib/validate/pixel-look.ts`; `isCanonicalUuid` from `src/lib/validate/uuid.ts`) | known keys only, refuse extras (ticket note c) | no |
| `src/server/character-options/look-options.ts` (new) | `readLookOptions(db, scope): Promise<LookOptions>`: three `orgQuery` selects (`org_id = $1`), hidden rows included, display order (`kind, sort, name, id` / `sort, name, id` / `slot, sort, name, id`); **no seeding** (runs inside the read-only layout snapshot) | org-scoped option rows for the check and the maps (R6) | no |
| `src/server/character-options/edit.ts` | Extract lines 62-73 into exported `lockOptionCatalog(c, scope)`; `inTx` calls it (no behaviour change) | single source of the lock order for the look save (Handoff note) | no |
| `src/server/members/look.ts` (new) | `getOwnLook`, `saveOwnLook`, `resetOwnLook`, internal `withLookLock` + `LookAbort` | v2 save with the security rules; reset clears both columns | no |
| `src/server/members/pixel-look.ts` | `LookResult` adds `{422, "not_allowed"}`; `setOwnPixelLook(non-null)` runs through `withLookLock`, checks the 4 index keys (skin, hair, style, shirt) as visible-or-worn, writes `pixel_look = $3, pixel_look_v2 = null`; `setOwnPixelLook(null)` delegates to `resetOwnLook` | the legacy route of the new image must not bypass AC 1; newest write wins | no |
| `src/app/api/me/look/route.ts` (new) | GET / PUT / DELETE, `withAuth` tier `user` | v2 contract (see API) | no |
| `src/app/api/me/pixel-look/route.ts` | no code change expected (it already maps `r.status`/`r.code`); touch only if typing needs it | legacy route stays for old cached clients | no |
| `src/server/layout/layout.ts` | line 86: also select `o.pixel_look_v2`; after the seat rows, if any seat has an occupant, `readLookOptions(c, scope)` **once**; lines 230-239: for occupied seats add `character: characterOfStored({ v2: s.pixel_look_v2, v1: s.pixel_look, seed: s.occupant_id }, opts)` to the view (key absent for empty seats) | maps render v2 and derived-from-visible (AC 2, 3) | no |
| `src/lib/sprites/layout.ts` | `SeatView` (lines 36-42) gains optional `character?: CharacterLook` | wire field | no |
| `src/lib/sprites/map-view.ts` | `toSeatView` (lines 101-109): `character` from `parseCharacterLook(raw.character)`, set only when valid | tolerant client parse | no |
| `src/lib/sprites/placement.ts` | line 545: `const look = characterOfView(view, view.avatarSeed)` | maps draw the resolved character | no |
| `src/lib/sprites/walk.ts` | `Who` (line 27) gains `character?: CharacterLook`; `present()` (line 75) passes `views[seat].character`; `walkerOps` (line 274) uses `characterOfView(who, who.seed)` | walkers match the seated character | no |
| `src/ui/portal/pixel-look-state.ts` | `pickerErrorMessage` (lines 77-79): `not_allowed` → `copy.errors.notOffered` | the legacy picker can now get `not_allowed` | no |
| `src/ui/copy/portal.ts` | `profile.character.errors.notOffered: "That choice is no longer offered. Pick another."` (D36) | copy for the above | no |
| Tests: `src/lib/character-look/refs.test.ts`, `src/lib/character-look/resolve.test.ts`, `src/lib/validate/pixel-look-v2.test.ts`, `src/server/members/look.db.test.ts`, `src/app/api/me/look/route.test.ts` (new); `src/server/members/pixel-look.db.test.ts`, `src/server/layout/layout.db.test.ts`, `src/lib/sprites/map-view.test.ts`, `src/lib/sprites/placement.test.ts`, `src/lib/sprites/walk.test.ts`, `src/ui/portal/pixel-look-state.test.ts`, `src/app/api/me/pixel-look/route.test.ts` (modify) | see `## Tests to write` | R5 | no |

Expected product code: about 600–650 lines.

## Data model / migration
None. Uses `members.pixel_look_v2 jsonb null` (check: object only) as is. Stored shape (canonical key order, optional
nulls dropped):
```
{ "skin": uuid, "hair": uuid, "style": uuid, "shirt": uuid, "pants": uuid,
  "top"?: uuid, "headwear"?: uuid, "face"?: uuid }
```
`top` holds a `top` **or** `outfit` item (slot taken from the row). Ids are `character_colours.id` (skin/hair/shirt/pants
by `kind`), `character_hair_styles.id` (style), `wardrobe_items.id` (top/headwear/face). No hex, style key or hair mode is
stored.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me/look` | — | `{ look: PixelLookV2 \| null }`: stored v2 if it parses; else the index look mapped to seeded row ids (`v1Refs`; null if a row is missing); else null (= derived). `Cache-Control: no-store` | 200, 404 `not_found` (no member row), 503 `unavailable` | User+ (`withAuth` tier `user`) |
| PUT | `/api/me/look` | `PixelLookV2` JSON, ≤ 1024 bytes | `{ look: PixelLookV2 }` (canonical) | 200; 400 `invalid_request` (not JSON / wrong content type / over 1024 bytes / not an object); 422 `invalid_look` (unknown key, missing required key, non-canonical-uuid value, non-null non-uuid optional); 422 `not_allowed` (ref not in the token's org, unknown, wrong kind/slot, hidden and not worn in the same key); 404 `not_found`; 403 `member_deactivated` (domain backstop as today, transaction rolled back); 503 | User+ |
| DELETE | `/api/me/look` | — | `{ look: null }` | 200, 404, 403 `member_deactivated`, 503 | User+ |
| PUT | `/api/me/pixel-look` (legacy, kept) | index look (unchanged) | unchanged | adds 422 `not_allowed` when a chosen skin/hair/style/shirt maps to a hidden seeded row the member does not wear; on success `pixel_look_v2` is set null | User+ |
| DELETE | `/api/me/pixel-look` (legacy) | — | unchanged | clears both columns | User+ |

Auth codes 401/403 (`unauthenticated`, `forbidden`, `org_required`, `member_deactivated` from the gate) come only from
`withAuth` before any work (R7). Every refusal inside the save throws `LookAbort`, so the transaction (including the
seed safety net) rolls back: no side effect precedes any 4xx.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/pixel-look-v2.test.ts › accepts the 5 required ids; optional ids absent or null; output in canonical key order without nulls` | shape |
| `… › non-object / array / null → field "body"` | 400 mapping |
| `… › an extra key (incl. "outfit", "hairMode", "__proto__") → field = that key` | known keys only (note c) |
| `… › missing required key, uppercase or non-canonical uuid, number, empty string → field = that key` | strict values |
| `src/lib/character-look/refs.test.ts › parseStoredLookV2: valid → value; extra key, bad uuid, array, > 8 keys → null` | tolerant read |
| `… › v1Refs maps a seeded index look to row ids incl. pants.0; null when a row is missing` | v1 mapping |
| `… › wornRefs: stored v2 wins; v1 mapped when v2 is null or malformed; none → {}` | worn set |
| `… › refusedKey: visible refs → null` | accept |
| `… › hidden ref not worn → that key; hidden ref worn in the same key → null` | hidden rule (note b) |
| `… › hidden id worn under another key is still refused` | same-key rule |
| `… › id absent from the org options (foreign or unknown) → refused` | note a (pure part) |
| `… › wrong kind (hair id as skin, pants id as shirt) and wrong slot (headwear item as top, face as headwear) → refused; top accepts slot top and outfit` | kind/slot check |
| `src/lib/character-look/resolve.test.ts › derived for the seeded, unmodified options equals avatarFor (500 seeds; pants = pants.0 hex)` | "nothing changes" |
| `… › derived ops equal today's ops for the seeded org (real atlas, poses sit s, stand e, walk n 1, type s 1, 100 seeds)` | pixel-identical maps |
| `… › v1 looks draw the same ops as today (real atlas, all 4×6×3×7 index looks, sit s)` | AC 2 "old index looks still render" |
| `… › derived follows visible lists: hiding skin.0 removes it from every derived look; adding a colour re-derives; same lists → same look` | AC 3, OQ-95 |
| `… › derived style: pool is visible styles 1–3; hiding style 2 picks from 1 and 3; hiding 1–3 picks from the visible others` | style rule (Assumption 4) |
| `… › no options (unseeded org) → fromAvatarLook(avatarFor(seed))` | fallback |
| `… › v2 resolves hex, style key, pants colour; hidden rows still draw` | VIS-06 |
| `… › unknown colour/style ref → the member's derived value for that key; unknown pants/item → base layer` | "unknown reference draws the base layer" |
| `… › outfit → top and pants item key; recolourable takes shirt/pants hex; non-recolourable → "#ffffff"; headwear hairMode from the row; item without builtinKey → base layer` | OQ-97, Handoff (hair mode from row) |
| `… › parseCharacterLook: valid round trip; bad hex, bad item key, bad hairMode, non-null hand, extra key → null` | wire safety |
| `… › characterOfView: character wins; else look, else seed` | client fallback |
| `src/server/members/look.db.test.ts › save visible refs: v2 stored canonical, pixel_look untouched, one member.update audit with meta {fields:["pixelLook"], self:true, look:<ids>}` | write + SYS-03 |
| `… › same look again: no audit row` | audit only on change |
| `… › hidden not worn → 422 not_allowed; column and audit unchanged` | AC 1 |
| `… › hidden already worn (stored v2, same key) → accepted` | worn rule |
| `… › hidden worn through a v1 index look (Admin hid the member's skin.N) → accepted` | worn via v1 |
| `… › an id of another org's row (exists there) → 422 not_allowed; a random uuid → 422 not_allowed` | note a, R6, no leak |
| `… › wrong kind and wrong slot → 422 not_allowed` | Handoff (slot check) |
| `… › deactivated member → 403 member_deactivated, nothing written; unknown sub → 404` | as today |
| `… › reset clears both columns, one audit with look null; reset again writes none` | DELETE |
| `… › org isolation: the same sub in another org is untouched` | R6 |
| `… › save waits while another transaction holds the catalog row; that transaction hides the chosen colour and commits; the save then returns 422 not_allowed` | lock order (catalog before member and option reads), race-free check |
| `… › unseeded org: save of unknown ids → 422, no 500` | seed safety net |
| `… › getOwnLook: v2 → refs; v1 → mapped refs; none → null` | GET |
| `src/server/members/pixel-look.db.test.ts › legacy save writes pixel_look and sets pixel_look_v2 null` | newest write wins |
| `… › legacy save refuses a hidden seeded colour not worn (422 not_allowed); accepts it when worn` | AC 1 via the legacy route |
| `src/app/api/me/look/route.test.ts › no token → 401 and the server fn is not called` | R7 |
| `… › wrong content type / invalid JSON / body over 1024 bytes → 400 invalid_request, saveOwnLook not called` | size cap (note d) |
| `… › extra key, missing key, bad uuid → 422 invalid_look, saveOwnLook not called` | note c |
| `… › saveOwnLook refusals pass through (422 not_allowed, 403 member_deactivated, 404 not_found); ok → 200 {look}, no-store` | contract |
| `… › GET and DELETE call getOwnLook / resetOwnLook; no pool → 503` | contract |
| `src/app/api/me/pixel-look/route.test.ts › 422 not_allowed from setOwnPixelLook passes through` | legacy contract |
| `src/server/layout/layout.db.test.ts › v2 occupant gets a resolved character (item key, hex)` | AC 2 |
| `… › v1 occupant character equals today's look (+ pants.0)` | AC 2 |
| `… › derived occupant follows visible options (hide all skins but one → that hex)` | AC 3 |
| `… › empty seat has no character key; one options read per layout` | shape, perf |
| `src/lib/sprites/map-view.test.ts › character parsed; bad character dropped, look kept` | tolerant parse |
| `src/lib/sprites/placement.test.ts › seated character uses view.character (top item key in the ops)` | map draw |
| `src/lib/sprites/walk.test.ts › walkerOps uses who.character; present() carries it` | walkers |
| `src/ui/portal/pixel-look-state.test.ts › pickerErrorMessage("not_allowed") → notOffered copy` | legacy picker |

## Approach
1. **Lib contract** (`types.ts`, `validate/pixel-look-v2.ts`, `refs.ts`): pure, tests first. `refusedKey` rule per key:
   the id must be in `opts` **for this org** (the options come from `org_id = $1` reads only), the row's `kind`
   (colours) / list (styles) / `slot` (items: `top` → `top|outfit`, `headwear`, `face`) must match the key, and
   `hidden === false || worn[key] === id`. One code for every failure; never say which.
2. **Resolver** (`resolve.ts`):
   - `derivedCharacter(seed, opts)`: if any of skin/hair/shirt/style has no visible row, return
     `{ ...fromAvatarLook(avatarFor(seed)) }` (unseeded org = today). Else skin/hair/shirt = visible rows in display
     order `[fnv1a(`${seed}:<key>`) % n]` (salts of `avatarFor`, `src/lib/sprites/avatar.ts:43-50`); style = visible
     styles with `styleKey` 1–3 (or all visible styles if none of those is visible) `[fnv1a(`${seed}:style`) % n]`;
     pants = first visible pants row (`{ item: null, colour: hex }`); no items; `hand: null`.
   - v2 → `CharacterLook`: colours/style by id with matching kind (hidden rows draw); unknown colour/style → the derived
     value for that key; unknown pants → `pants: null`; items need a matching slot and a `builtinKey` else base layer;
     outfit → `top` and `pants` both `{ item: builtinKey, colour }`; recolourable → shirt (top) / pants (outfit pants
     part) hex, else `"#ffffff"` (`rampFor("#ffffff")` equals the index greys, so the remap is the identity,
     `src/lib/sprites/palette.ts:17-26`); headwear `hairMode` from the row.
   - v1 → `v1Refs` → the v2 path; if `v1Refs` is null, `fromAvatarLook(lookFromChoice(v1))`.
   - Order: parsed v2, else parsed v1, else derived.
3. **Lock helper**: extract `lockOptionCatalog` in `edit.ts` (`wardrobe_items_seed`, then `select … from
   character_option_catalogs where org_id = $1 for update`); `inTx` calls it.
4. **`src/server/members/look.ts`**: `withLookLock(pool, scope, sub, fn)` = `withTx` → `lockOptionCatalog` → `select id,
   status, pixel_look, pixel_look_v2 from members where org_id = $1 and sub = $2 for update` (404 / 403 via `LookAbort`)
   → `readLookOptions(c, scope)` → `wornRefs(...)` → `fn`; catches `LookAbort` outside `withTx` (rollback first).
   `saveOwnLook`: `refusedKey(v, worn, opts, LOOK_V2_KEYS)` → `LookAbort(422, not_allowed)`; then
   `update members set pixel_look_v2 = $3::jsonb, updated_at = now() where org_id = $1 and sub = $2 and pixel_look_v2 is
   distinct from $3::jsonb returning id`; audit once on change (ids only). `pixel_look` is not touched.
   `resetOwnLook`: `withTx`, member row `for update` (no catalog lock needed: it reads no option rows), `set pixel_look
   = null, pixel_look_v2 = null … where (pixel_look is not null or pixel_look_v2 is not null)`, audit on change.
   `getOwnLook`: plain org-scoped read + `readLookOptions` for the v1 mapping. Every file starts with
   `import "server-only"` (R1).
5. **Legacy path** (`pixel-look.ts`): `setOwnPixelLook(look)` with a look → `withLookLock`; `v1Refs(look, opts)` (null →
   `not_allowed`); `refusedKey(refs, worn, opts, ["skin","hair","style","shirt"])`; write `pixel_look = $3,
   pixel_look_v2 = null` where either differs; existing audit meta. Null → `resetOwnLook`.
6. **Route** `src/app/api/me/look/route.ts`: copy the `pixel-look/route.ts` structure; `readJson(req,
   LOOK_V2_LIMITS.bodyBytes)`; validator `field === "body"` → 400, else 422 `invalid_look`; then the server call.
7. **Maps**: `layout.ts` changes as listed; `seat-view.ts` is unchanged (character added in `layout.ts`). Client:
   `map-view.ts`, `placement.ts`, `walk.ts` via `characterOfView`.
8. **UI copy** for `not_allowed` in the legacy picker.
9. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   locally with `compose.dev.yml` if possible (CI runs it).

Rules: R1 (lib pure; route is the only entry to `src/server/**`; `check:layers`), R2 (no schema change), R3 (no config),
R4 (slice A only; chat/presence/check-in avatars are follow-ups), R5 (tests above), R6 (every option read
`org_id = $1` via `orgQuery`; no read by id alone), R7 (401/403 only from `withAuth`; domain 422 `not_allowed`; 400 for
malformed bodies; refusals roll back the transaction).

## Specialist input used
- api-platform-engineer 1 (ids, not slugs; one `top` key; 8 known keys): **adopted**.
- api-platform-engineer 2 (content-negotiated PUT vs new route): **new route `/api/me/look`** adopted (their lean); the
  legacy route is kept but hardened, because a legacy PUT on the new image would otherwise bypass AC 1.
- api-platform-engineer 2 (size cap, `not_allowed` for any unresolvable uuid, no 404): **adopted**; the cap is enforced
  by `readJson(req, 1024)` → 400 `invalid_request`.
- api-platform-engineer 3 (lock order via `inTx`, worn = same key, v1 implicit `pants.0`): **adopted** with a lock
  helper extracted from `inTx` (its `EditRefusal` type has no 403/`not_allowed`). The per-table `any($2::uuid[])` query is
  replaced by one org-scoped read of all option rows + a pure check (same org guarantee, unit-testable, at most ~500 rows).
- api-platform-engineer 3 / frontend 2 (v2 save: leave `pixel_look` untouched vs dual write): **leave untouched**, no
  dual write (custom colours have no index).
- api-platform-engineer 4 / frontend 7 (server-side resolution once per request, `character` on `SeatView`): **adopted**.
- api-platform-engineer 5 (derived over visible lists with the same salts; style conflict flagged): **adopted** with the
  style sub-pool rule (Assumption 4).
- frontend 3–6, 8–10 (picker, `LookGrid` 3 × 4, loading, copy, accessibility): **deferred to slice B**; only the
  `not_allowed` copy is taken now.
- frontend 7 non-recolourable colour "null or white": white (`#ffffff`) chosen, no type change.
- Both: chat, presence, check-in avatars: **follow-up** (ticket says maps).

## Assumptions
Non-blocking; listed for Ming.
1. **Endpoint:** new `GET/PUT/DELETE /api/me/look` for the reference form; `/api/me/pixel-look` stays for old cached
   clients, now with the same visible-or-worn check (skin, hair, style, shirt; pants is not chosen there) and it sets
   `pixel_look_v2 = null` on save.
2. **Stored refs:** row ids (uuid), keys `skin, hair, style, shirt, pants, top, headwear, face`; `top` holds a top or an
   outfit item; no separate `outfit` key (it is refused as an unknown key).
3. **Old image compatibility:** a v2 save writes only `pixel_look_v2` (`pixel_look` keeps the last index look, so the
   old image and the not-yet-migrated chat/presence avatars show that). On read, `pixel_look_v2` wins when it parses.
   A legacy write through the new image clears `pixel_look_v2`. During a rollout an old-image write after a v2 save is
   shadowed by the stale v2 until the member saves again: accepted for the expand window (a timestamp would need a
   migration, R2). GAME-020 (contract) removes it.
4. **Derived look:** skin, hair and shirt pick from the visible rows with today's salts; the hair style picks from the
   visible styles 1–3 (the three that stored styles map to, VIS-03), or from all visible styles when none of 1–3 is
   visible; pants = the first visible pants row; no items. Result: **for an org whose lists are unchanged, every derived
   look is identical to today** (tested against the real atlas). The style rule is my reading of OQ-95 ("picks from the
   org's visible options") together with POR-06 ("existing members change nothing until they choose"); picking over all
   7 visible styles would change about half of today's derived hair styles at deploy. Admin changes (hide, add,
   reorder) re-derive members who never chose, as OQ-95 says.
5. **Index looks** map to the seeded rows (`indexLookKeys`, pants `pants.0` = today's jeans colour). The atlas has no
   `avatar.pants*` frames today, so adding the pants layer draws nothing; the ops tests pin this, so a future pants art
   ticket sees the change explicitly.
6. **Unknown references:** a colour or style ref that no longer resolves uses the member's derived value for that key;
   pants and items fall back to the base layer. A malformed stored `pixel_look_v2` is ignored (falls back to v1, then
   derived). Never a 500.
7. **Items without art:** an Admin-uploaded item (`builtin_key` null, VIS-07) can be saved but draws the base layer
   until GAME-022 provides art keys. Non-recolourable items get tint `#ffffff` (identity remap).
8. **Scope of avatars:** only room maps (layout, seated and walking characters) use the new resolver. Chat avatar
   fallback, Online cards, welcome card, `useMyCharacter` and `whos-here` keep reading `pixel_look` → follow-up ticket.
9. **`member_deactivated` 403 inside the save** stays as today's domain backstop (the gate already refuses deactivated
   members); it is returned only after a rollback, so no side effect precedes it.
10. **Hotspots:** no other GAME ticket is open (`IN_PROGRESS`/`REVIEW`/`DONE`); `edit.ts`, `layout.ts`, `placement.ts`,
    `walk.ts` are shared with merged work only.

Follow-ups to record: slice B (below); chat/presence/check-in/welcome avatars on the shared resolver; outfit pants-part
recolour needs split outfit art (today an outfit is one `avatar.top.<id>` layer tinted with the shirt colour);
optional best-effort index dual write if Ming wants old-image rollbacks to keep v2 looks.

## Blocking questions
None.

## Split proposal
- **Slice A (this plan, GAME-018):** v2 contract and validator, `/api/me/look` save/read/reset with the org-scoped
  visible-or-worn rules and lock order, legacy route hardening, shared resolver (v2 → v1 → derived from visible
  options), maps (layout, placement, walk). ACs 1–3. About 600–650 lines of product code.
- **Slice B (new ticket, e.g. GAME-024 "Look picker from org options", areas ui, ux, depends on GAME-018):** rework
  `src/ui/portal/{pixel-look-state,usePixelLook,pixel-look-api,PixelLookPicker,LookStage}` to use `GET /api/me/look`,
  `GET /api/character-options`, `GET /api/wardrobe-items`: visible options plus the hidden one worn (marked), pants
  and item groups with "None", org names as accessible names, Reset to `derivedCharacter`, `not_allowed` reloads the
  lists; `previewOpsOfPose` + a 3 directions (s, e, n) × 4 poses (stand, walk, sit, type) grid with labelled cells and
  a fallback per cell; copy in `src/ui/copy/portal.ts`. Carries AC 4 and the picker part of the ticket scope
  (frontend consult items 3–10).
