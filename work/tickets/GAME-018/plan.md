Status: READY

# Plan — GAME-018: Member look from org options (server, save rules, maps, portal picker with 3 × 4 preview)

**High paths:** none. No migration (`members.pixel_look_v2` exists, `db/migrations/20261204180000_character_options.sql:57-59`); no file
under `src/server/http/**`, `src/server/identity/**`, `**/auth*`, `**/config.*` or `.env.example` is touched. The UI part
touches only `src/ui/**`, `src/lib/**` and tests. Gate `none` stands. (The security review trigger still fires on
`src/server/**`.)

**One PR (Ming, 2026-12-04, ticket *Notes / answers from Ming*):** "do not split; implement the whole ticket (server,
save rules, maps and the member picker with the 3 directions × 4 poses preview) in one PR." This plan covers the whole
ticket, about 1,200 lines of product code (above the ~400-line guide; accepted by Ming's decision). The implementer
should commit in the order of `## Approach` (lib → server → maps → UI) so the reviewer can read it in parts.

## Scope summary
- POR-06 (amended), `docs/spec-v1.md:814-823`: "Once VIS-06 ships, the choices are the options the org's Admin set up:
  skin, hair colour, hair style, shirt colour, pants and shoes colour, and optional top or outfit, headwear and face
  items. Users and Managers only pick from those" … "A live preview shows the character front and back at 1× and 2×
  before saving; with the VIS art, it shows `s`, `e` and `n` (`w` mirrored) in `stand`, `walk`, `sit` and `type`.
  "Reset" goes back to the look derived from the member id (OQ-95)." … "A member without a stored look keeps the
  derived look, so existing members change nothing until they choose. … with VIS-06, only the org's visible options
  and items, or a hidden one the member already wears (422 otherwise)." … "Open maps show the new look at the next
  layout load. Every change is audited (SYS-03)."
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

All four ticket scope items are in this plan: "POR-06 picker lists visible options and items; preview in 3 directions
× 4 poses", "Save writes `pixel_look_v2`; accepts visible refs or a hidden ref the member already wears; foreign or
unknown refs → 422 `not_allowed`", "Reads use `pixel_look_v2`, else map `pixel_look` indices", "Derived look (no
stored look) picks from the org's visible options". Out of scope (ticket): Admin pages.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A User cannot save an option outside the org's visible set (except one already worn). | Server: `src/server/members/look.db.test.ts` (hidden-not-worn, foreign-org id, unknown id, wrong kind/slot → 422 `not_allowed`, nothing written, no audit; hidden-worn accepted; worn via v1 accepted); `src/lib/character-look/refs.test.ts › refusedKey …`; legacy path: `src/server/members/pixel-look.db.test.ts › legacy save refuses a hidden seeded colour not worn`; route codes: `src/app/api/me/look/route.test.ts`. UI: `src/ui/portal/pixel-look-state.test.ts › offered lists visible rows plus the worn hidden one only`, `› choose ignores ids outside the offered set`, `› not_allowed → notOffered message and options reload`; `src/ui/portal/PixelLookPicker.test.tsx › hidden rows not worn are not rendered; the worn hidden one is, with its caption`. `pnpm test` + `pnpm test:db` (CI). |
| 2 | Maps render `pixel_look_v2` looks; old index looks still render. | `src/server/layout/layout.db.test.ts › v2 occupant gets a resolved character` and `› v1 occupant character equals today's look`; `src/lib/character-look/resolve.test.ts › v1 looks draw the same ops as today (real atlas)`; `src/lib/sprites/placement.test.ts › seated character uses view.character`; `src/lib/sprites/walk.test.ts › walkerOps uses who.character`; `src/lib/sprites/map-view.test.ts › character parsed / bad character dropped`. Local run: `pnpm seed:dev`, `pnpm dev`, My Portal → Profile: pick a visible hat and a top, Save; open the room map: the member wears them. |
| 3 | Derived looks follow the visible options. | `resolve.test.ts › derived follows visible lists` (hiding a skin removes it from every derived look; style pool rules; stable for an unchanged list) and `› derived ops equal today's for the seeded org (real atlas)`; `layout.db.test.ts › derived occupant follows visible options`; `pixel-look-state.test.ts › a member without a stored look starts on derivedRefs; Reset returns to it` (picker and map use the same `derivedRefs`). |
| 4 | Preview shows every pose and direction. | `src/ui/portal/LookGrid.test.tsx › 12 labelled cells (3 directions × 4 poses), one per (dir, pose)` and `› null atlas → 12 placeholders, aria-busy`, `› a cell without art shows the "no preview" text`; `src/ui/portal/pixel-look-preview.test.ts › previewOpsOfPose: stand/walk 0/sit/type 1 for s, e, n` and `› real atlas: every one of the 12 cells has a box for a seeded look with a top, headwear and face item`. Local run: My Portal → Profile shows 12 figures; clicking a cell shows it large at 4× and at 1×. |

## Ming verification after merge
- Open a room map of a real org on the preview/hosted build: existing members (stored index looks and derived looks)
  look exactly as before this PR.
- On My Portal → Profile in that org: the picker lists only what the Admin made visible (hide a colour on the
  Characters page, reload the portal: it is gone for members who do not wear it, and shown as "No longer offered" for
  one who does); the 3 × 4 preview looks right on a phone and a desktop.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/character-look/types.ts` (new) | `PixelLookV2` type (`skin, hair, style, shirt, pants` required uuid strings; `top?, headwear?, face?` uuid), `LOOK_V2_KEYS` (8, canonical order), `LOOK_V2_REQUIRED`, `LookV2Key`, `LOOK_V2_LIMITS = { bodyBytes: 1024 }`, `LookOptions` = `{ colours: Record<ColourKind, {id, builtinKey, hex, hidden}[]>, hairStyles: {id, styleKey, hidden}[], items: {id, slot, builtinKey, hairMode, recolourable, hidden}[] }` (structural subset of `ColourDto`/`HairStyleDto`/`WardrobeItemDto`) | one shared contract for server and UI; pure lib (R1) | no |
| `src/lib/character-look/refs.ts` (new) | `parseStoredLookV2(unknown)` (tolerant, null on any defect), `v1Refs(PixelLook, LookOptions)` (via `indexLookKeys`, `src/lib/character-options/seed.ts:64-72`; null if a row is missing), `wornRefs(storedV2, storedV1, opts)`, `refusedKey(refs, worn, opts, keys)` → first refused key or null, `lookOptionsOf(CharacterOptionsDto, WardrobeItemsDto): LookOptions` (flattens `items` over `WARDROBE_SLOTS`, `src/lib/wardrobe/types.ts:7`) | pure, unit-testable ref resolution (ticket test plan "Unit: ref resolution (v2, v1 mapping, hidden, foreign)"); the UI builds `LookOptions` from the two member-readable DTOs | no |
| `src/lib/character-look/resolve.ts` (new) | `derivedRefs(seed, opts): PixelLookV2 \| null`, `derivedCharacter(seed, opts)`, `characterOfStored({ v2, v1, seed }, opts)` → `CharacterLook`, `parseCharacterLook(unknown)` (tolerant wire check), `characterOfView({ look, character }, seed)` = `character ?? fromAvatarLook(resolveLook(look, seed))` | one resolver for v2 → v1 → derived (VIS-06, OQ-95, OQ-97), shared by maps and the picker so Reset and the map agree | no |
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
| `src/ui/portal/pixel-look-api.ts` | Rewrite (lines 17-69): `get` / `save(PixelLookV2)` / `reset` on `/api/me/look` (reply parsed with `parseStoredLookV2`; a non-null reply that does not parse → `internal`); add `loadOptions()` (`GET /api/character-options`, shape check as `src/ui/characters/characters-api.ts:35-42`) and `loadItems()` (`GET /api/wardrobe-items`, check `items` is an object of arrays per slot). Keep the never-throws `call` and `errorCode`; the path becomes a parameter | picker reads the v2 look and the org's lists (frontend consult 2, 4); no import of `src/ui/characters/**` internals | no |
| `src/ui/portal/pixel-look-state.ts` | Rework (whole file, lines 1-133): id-based `PickerState` (see Approach 10); `offered(dtos, worn)`, `pickerLook(s)`, `loaded`, `optionsLoaded`, `choose(key, id \| null)`, `afterSave` / `afterReset`, `lookDirty`, `lookSaveAction`, `resetDraft`, `discard`, `canReset`, `isDerived`, `needsOptionsReload`; `pickerErrorMessage` adds `not_allowed` → `copy.errors.notOffered` | picker lists visible options + worn hidden (scope item 1, AC 1), Reset to derived (POR-06) | no |
| `src/ui/portal/usePixelLook.ts` | Load own look, options and items in parallel (generation counter as stale-response guard, pattern of `src/ui/characters/useCharacterOptions.ts`); `retryOptions()`; after a save that fails with `not_allowed`, reload options and items; `choose(key, id \| null)` | loading/error states, `not_allowed` refresh (frontend consult 4, 8) | no |
| `src/ui/portal/PixelLookPicker.tsx` | Rewrite the groups (lines 39-106, 143-164): Skin, Hair colour, Hair style, Shirt, Pants and shoes (swatches; org name as accessible name), then Top or outfit, Headwear, Face (item cards with a "None" option, a small decorative figure and the name; outfit items tagged "Outfit"); worn hidden rows first with the "No longer offered" caption; empty item group → "None" plus "No items offered yet"; options loading → `aria-busy` + disabled inputs; options failed → message + Retry button, no groups; replaces `LookStage` props (`look` → `character`) | POR-06 picker (frontend consult 5, 10) | no |
| `src/ui/portal/LookStage.tsx` | Keep the dotted stage, label and `mapsCaption`; replace the Front/Back `FilterChips` (lines 10-13, 47-52) by `LookGrid`; the large 4× and the 1× figure show the selected cell (default sit `s`, today's front view); props `character: CharacterLook`, `pose: PoseCell`, `onPoseChange` | 1×/2× and the 3 × 4 preview (POR-06) | no |
| `src/ui/portal/LookGrid.tsx` (new) | Pure view: rows `s`, `e`, `n` × columns stand, walk (frame 0), sit, type (frame 1); each cell a toggle `<button aria-pressed aria-label={cell(dir, pose)}>` with a decorative `PreviewCanvas` at scale 2; the 12 boxes in one `useMemo([atlas, character])`; a cell whose box is null shows `copy.cellUnavailable`; `<section aria-label={copy.gridLabel}>` with visible column and row headers | AC 4 (frontend consult 6) | no |
| `src/ui/portal/pixel-look-preview.ts` | Add `previewOpsOfPose(manifest, look, pose)` and `posePreview(manifest, look, pose)` (fallback without pants, like `samplePreview`, `src/ui/characters/characters-state.ts:212-222`); `previewOpsOfLook` (lines 60-67) becomes a wrapper over `viewPose`; export `PREVIEW_DIRS = ["s","e","n"]`, `PREVIEW_POSES` (`stand` 0, `walk` 0, `sit` 0, `type` 1) | per-pose preview, pure and testable | no |
| `src/ui/portal/ProfileTab.tsx` | Lines 178, 200-213: pass the new picker props (`groups`, `draft`, `character`, statuses, `onRetry`); `locked` also while options load | wiring | no |
| `src/ui/copy/portal.ts` | `profile.character` (lines 123-144): add layers `pants` "Pants and shoes", `top` "Top or outfit", `headwear` "Headwear", `face` "Face"; `none` "None"; `outfitTag` "Outfit"; `notOffered` "No longer offered"; `noItems` "No items offered yet"; `dirs` {s "Front", e "Side", n "Back"}; `poses` {stand "Standing", walk "Walking", sit "Sitting", type "Typing"}; `cell(dir, pose)`; `gridLabel` "Poses and directions"; `cellUnavailable` "No preview"; `optionsFailed` "Could not load the choices your organisation offers."; `retry` "Try again"; `errors.notOffered` "That choice is no longer offered. Pick another."; `previewLabel(view, scale)` kept; drop `option`, `styleName`, `views`, `viewToggleLabel` once unused (D36) | UI copy (frontend consult 8) | no |
| Tests (new): `src/lib/character-look/refs.test.ts`, `src/lib/character-look/resolve.test.ts`, `src/lib/validate/pixel-look-v2.test.ts`, `src/server/members/look.db.test.ts`, `src/app/api/me/look/route.test.ts`, `src/ui/portal/LookGrid.test.tsx`, `src/ui/portal/test-look.ts` (DTO + stub-atlas fixtures, reusing `src/ui/characters/test-options.ts`) | see `## Tests to write` | R5 | no |
| Tests (modify): `src/server/members/pixel-look.db.test.ts`, `src/server/layout/layout.db.test.ts`, `src/lib/sprites/map-view.test.ts`, `src/lib/sprites/placement.test.ts`, `src/lib/sprites/walk.test.ts`, `src/app/api/me/pixel-look/route.test.ts`, `src/ui/portal/pixel-look-preview.test.ts`; rewrite: `src/ui/portal/pixel-look-state.test.ts`, `src/ui/portal/pixel-look-api.test.ts`, `src/ui/portal/PixelLookPicker.test.tsx`, `src/ui/portal/LookStage.test.tsx`; `src/ui/screen-tokens.test.ts` (lines 104-106, 252: add `LookGrid.tsx` to the migrated list and the pixel-token check) | see `## Tests to write` | R5 | no |

Not touched: `src/ui/portal/LookPreview.tsx` (index looks; still used by `src/ui/checkin/CheckinPage.tsx:324` and
`RequestSeatCardContainer.tsx:44`), `src/ui/portal/PreviewCanvas.tsx` (already takes `Boxed | null`), `src/ui/characters/**`.

Expected product code: about 600–650 lines (server, lib, maps) + about 550–600 lines (UI) ≈ 1,200.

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
| GET | `/api/character-options`, `/api/wardrobe-items` (existing, unchanged) | — | `CharacterOptionsDto` / `WardrobeItemsDto` incl. hidden rows | as today | User+ (already tier `user`, `src/app/api/wardrobe-items/route.ts:16`) |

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
| `… › lookOptionsOf flattens items of every slot and keeps hidden rows` | DTO bridge |
| `src/lib/character-look/resolve.test.ts › derived for the seeded, unmodified options equals avatarFor (500 seeds; pants = pants.0 hex)` | "nothing changes" |
| `… › derived ops equal today's ops for the seeded org (real atlas, poses sit s, stand e, walk n 1, type s 1, 100 seeds)` | pixel-identical maps |
| `… › v1 looks draw the same ops as today (real atlas, all 4×6×3×7 index looks, sit s)` | AC 2 "old index looks still render" |
| `… › derived follows visible lists: hiding skin.0 removes it from every derived look; adding a colour re-derives; same lists → same look` | AC 3, OQ-95 |
| `… › derived style: pool is visible styles 1–3; hiding style 2 picks from 1 and 3; hiding 1–3 picks from the visible others` | style rule (Assumption 4) |
| `… › derivedRefs: ids of the rows derivedCharacter draws, no item keys; null when a required list has no visible row` | picker/map agreement |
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
| `src/ui/portal/pixel-look-api.test.ts` (rewrite) `› get/save/reset call /api/me/look with GET/PUT/DELETE; PUT body is the canonical v2 JSON` | client contract |
| `… › get: {look:null} → null; a valid v2 → value; a malformed look → internal; network error → unavailable; ApiAccessError signed_out → unauthenticated` | never throws |
| `… › save: error body code passed through (not_allowed); a null reply → internal` | codes |
| `… › loadOptions / loadItems call the two GET routes; wrong shapes → internal` | lists |
| `src/ui/portal/pixel-look-state.test.ts` (rewrite) `› offered lists visible rows in order plus the worn hidden one only (first, marked); a hidden row not worn is absent` | AC 1 (UI), consult 3 |
| `… › offered: items without builtinKey are left out unless worn; top group = slot top + outfit` | Assumptions 11, 12 |
| `… › a member without a stored look starts on derivedRefs; isDerived true; lookSaveAction null` | AC 3 (UI), POR-06 |
| `… › choose ignores ids outside the offered set and any call while busy; choose(optional, null) clears the slot` | AC 1 (UI) |
| `… › choose picks an outfit into "top"; picking a top replaces it` | one combined group |
| `… › lookDirty / lookSaveAction: changed draft → save; draft equal to derivedRefs with a stored look → reset; unchanged → null` | Save/Reset |
| `… › resetDraft → derivedRefs (no items); discard → saved or derived` | Assumption 13 |
| `… › loaded: look failure keeps the picker usable (loadFailed notice, draft derived); options failure → optionsStatus failed, draft null, lookDirty false` | loading/error states |
| `… › afterSave not_allowed → notOffered message and needsOptionsReload true; optionsLoaded then replaces draft ids no longer offered (required → derived value, optional → null)` | `not_allowed` handling |
| `… › pickerErrorMessage: invalid_look/invalid_request → invalidLook; not_allowed → notOffered; unavailable → retry` | copy mapping |
| `… › pickerLook(s) resolves the draft with characterOfStored (outfit, recolourable top takes the shirt hex)` | preview input |
| `src/ui/portal/PixelLookPicker.test.tsx` (rewrite) `› renders 8 fieldsets with legends in order; swatches named by the org's names (aria-label), not "Option n of m"` | accessibility |
| `… › hidden rows not worn are not rendered; the worn hidden one is, with its caption, and is checked` | AC 1 (UI) |
| `… › item groups have "None" (checked when the slot is empty); an empty group shows only "None" and "No items offered yet"; outfit items carry the "Outfit" tag` | groups |
| `… › options loading: aria-busy and every radio disabled; locked disables radios and Reset` | loading |
| `… › options failed: the message and a Retry button, no option groups` | error state |
| `… › the selected option carries the check icon (not colour alone); radios share a name per group` | WCAG 1.4.1 |
| `src/ui/portal/LookGrid.test.tsx › 12 labelled cells (3 directions × 4 poses), one per (dir, pose), column and row headers visible` | AC 4 |
| `… › selected cell has aria-pressed="true", the others "false"` | selection |
| `… › null atlas → 12 placeholders and aria-busy` | loading |
| `… › a cell without art shows the "no preview" text, not an empty box` | fallback |
| `src/ui/portal/LookStage.test.tsx` (rewrite) `› large 4x and 1x canvases labelled with the selected cell; the grid is rendered; atlasFailed shows previewUnavailable and no canvases` | 1×/2× (POR-06) |
| `src/ui/portal/pixel-look-preview.test.ts › previewOpsOfPose: stand/walk 0/sit/type 1 for s, e, n (stub manifest); previewOpsOfLook still equals previewOpsOfPose(viewPose(view))` | pure preview |
| `… › posePreview draws without pants when the pants frame is missing (pantsDrawn false); null when the body is missing` | fallback |
| `… › real atlas: all 12 cells have a box for a seeded look with a top, headwear and face item` | AC 4 with the shipped art |
| `src/ui/screen-tokens.test.ts › portal character picker uses pixel tokens` (extended to `LookGrid`) | tokens |

## Approach
1. **Lib contract** (`types.ts`, `validate/pixel-look-v2.ts`, `refs.ts`): pure, tests first. `refusedKey` rule per key:
   the id must be in `opts` **for this org** (the options come from `org_id = $1` reads only), the row's `kind`
   (colours) / list (styles) / `slot` (items: `top` → `top|outfit`, `headwear`, `face`) must match the key, and
   `hidden === false || worn[key] === id`. One code for every failure; never say which.
2. **Resolver** (`resolve.ts`):
   - `derivedRefs(seed, opts)`: null if any of skin/hair/shirt/pants/style has no visible row. Else skin/hair/shirt =
     visible rows in display order `[fnv1a(`${seed}:<key>`) % n]` (salts of `avatarFor`,
     `src/lib/sprites/avatar.ts:43-50`); style = visible styles with `styleKey` 1–3 (or all visible styles if none of
     those is visible) `[fnv1a(`${seed}:style`) % n]`; pants = first visible pants row; no items.
   - `derivedCharacter(seed, opts)`: if any of skin/hair/shirt/style has no visible row, `fromAvatarLook(avatarFor(seed))`
     (unseeded org = today); else resolve `derivedRefs` through the v2 path (`hand: null`).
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
8. **Preview helpers** (`pixel-look-preview.ts`): `previewOpsOfPose` = `resolveCharacter(look, pose, manifest)` →
   null on `missing`, else `boxOf`; `posePreview` retries without pants (the atlas has no `avatar.pants*` frames yet, so
   a look with pants would otherwise give null everywhere); `w` is never requested (mirrored art, POR-06). The atlas has
   every needed frame today: `avatar.body.{stand,sit}.<dir>`, `walk.<dir>.0`, `type.<dir>.1`, hair styles 1–7
   (`public/sprites/office.json`).
9. **API client** (`pixel-look-api.ts`): as listed. `save` sends the draft with optional keys omitted when null.
10. **Picker state** (`pixel-look-state.ts`):
    ```
    PickerState = { memberId, lookStatus: "loading"|"ready"|"failed", optionsStatus: "loading"|"ready"|"failed",
      dtos: { options: CharacterOptionsDto, items: WardrobeItemsDto } | null, saved: PixelLookV2 | null,
      draft: PixelLookV2 | null, busy: "save"|"reset"|null, notice, reloadOptions: boolean }
    ```
    `draft` is set once both loads settle: `saved ?? derivedRefs(memberId, lookOptionsOf(dtos))` (a look failure counts
    as settled with `saved = null` and the `loadFailed` notice, as today). If options fail, or `derivedRefs` is null,
    `optionsStatus = "failed"` and `draft` stays null (no fallback to index ramps: index picks would be refused).
    `offered(dtos, worn = saved)` → per group (`skin, hair, style, shirt, pants, top, headwear, face`) the visible rows
    in display order, items only with a `builtinKey`, plus the worn row of that key when it is hidden or has no
    `builtinKey`, placed first with `mark: "notOffered"`; `top` lists slot `top` then `outfit`. `choose(key, id)`
    accepts only ids in `offered(...)[key]` (or `null` for `top/headwear/face`). `lookDirty`/`lookSaveAction`/
    `canReset`/`isDerived` compare against `saved ?? derivedRefs` with a key-wise `sameRefs`. `pickerLook(s)` =
    `characterOfStored({ v2: draft, v1: null, seed: memberId }, lookOptionsOf(dtos))`. `afterSave` with `not_allowed`
    sets `reloadOptions = true`; `optionsLoaded(s, r)` replaces `dtos`, keeps the draft, and replaces any draft id no
    longer offered (required key → that key of `derivedRefs`, optional → null).
11. **Hook** (`usePixelLook.ts`): `Promise.all`-free independent loads (`api.get`, `api.loadOptions`, `api.loadItems`)
    each dispatching into the state; an options generation ref ignores stale replies; `retryOptions()` and the
    `reloadOptions` flag (effect) re-run the two list loads. `persist()` unchanged in shape (save → PUT, reset →
    DELETE).
12. **Views**: `PixelLookPicker` (groups as listed; swatch `aria-label` = row name, plus ", " + `copy.notOffered` when
    marked; item and style cards: visible name text + a decorative scale-1 figure of `pickerLook` with that choice
    applied, drawn with `previewOpsOfPose(stand, s)`; "None" card without a figure; keep the `sr-only` radio +
    `has-[:checked]` ring + check icon + `min-h-control` targets and the `pixel-*` tokens), `LookStage` (selected cell
    state lives in the picker: `useState<PoseCell>({ dir: "s", anim: "sit" })`), `LookGrid` (pure). Save and load
    errors keep surfacing through the profile footer (`ProfileTab.tsx:167-176`, `role="alert"`); the options failure is
    shown in the picker, not in the footer.
13. **Copy** in `src/ui/copy/portal.ts` (D36) as listed; remove the keys no longer referenced.
14. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
    locally with `compose.dev.yml` if possible (CI runs it).

Rules: R1 (lib pure; UI imports only `@/lib/**` and `../`; route is the only entry to `src/server/**`;
`check:layers`), R2 (no schema change), R3 (no config), R4 (whole ticket per Ming; chat/presence/check-in avatars are
follow-ups), R5 (tests above), R6 (every option read `org_id = $1` via `orgQuery`; no read by id alone; the UI only
shows lists the org-scoped GET routes return), R7 (401/403 only from `withAuth`; domain 422 `not_allowed`; 400 for
malformed bodies; refusals roll back the transaction).

## Specialist input used
- api-platform-engineer 1 (ids, not slugs; one `top` key; 8 known keys): **adopted**.
- api-platform-engineer 2 (content-negotiated PUT vs new route): **new route `/api/me/look`** adopted (their lean); the
  legacy route is kept but hardened, because a legacy PUT on the new image would otherwise bypass AC 1. (Frontend 2
  preferred keeping `/api/me/pixel-look`; its "server maps v1 so the client sees one shape" part is adopted in GET.)
- api-platform-engineer 2 (size cap, `not_allowed` for any unresolvable uuid, no 404): **adopted**; the cap is enforced
  by `readJson(req, 1024)` → 400 `invalid_request`.
- api-platform-engineer 3 (lock order via `inTx`, worn = same key, v1 implicit `pants.0`): **adopted** with a lock
  helper extracted from `inTx` (its `EditRefusal` type has no 403/`not_allowed`). The per-table `any($2::uuid[])` query is
  replaced by one org-scoped read of all option rows + a pure check (same org guarantee, unit-testable, at most ~500 rows).
- api-platform-engineer 3 / frontend 2 (v2 save: leave `pixel_look` untouched vs dual write): **leave untouched**, no
  dual write (custom colours have no index).
- api-platform-engineer 4 / frontend 7 (server-side resolution once per request, `character` on `SeatView`): **adopted**.
- api-platform-engineer 5 / frontend 3 (derived over visible lists with the same salts, shared by picker and map;
  style conflict flagged): **adopted** as `derivedRefs`/`derivedCharacter` in `src/lib/character-look/resolve.ts` with the
  style sub-pool rule (Assumption 4).
- frontend 3 (id-based draft, `offered()`, `choose` checks the offered set, `sameLook` over the new keys): **adopted**.
- frontend 4 (three parallel loads, `aria-busy`, no index fallback on options failure, look failure keeps choose and
  save): **adopted**; a member-side fetcher in `pixel-look-api.ts` instead of importing `src/ui/characters/**`.
- frontend 5 (groups, org names as accessible names, worn hidden first with a caption, "None", empty item groups,
  check icon): **adopted**; open question 4 → one combined Top-or-outfit group (Assumption 11).
- frontend 6 (`previewOpsOfPose`, `LookGrid` 3 × 4, frame choices walk 0 / type 1, one memo for 12 boxes, labelled
  cells, per-cell fallback, keep 1×/2×): **adopted**; walk is static (no animation, so no reduced-motion handling
  needed); cells are toggle buttons that pick the pose shown large (4×) and at 1×, the grid itself is the 2× view.
- frontend 7 non-recolourable colour "null or white": white (`#ffffff`) chosen, no type change.
- frontend 8 (copy, `not_allowed` message, options refresh like `settleOption`): **adopted**.
- frontend 9 (node tests with `renderToStaticMarkup`, pure preview tests, rewrites of the four picker tests):
  **adopted**; plus `screen-tokens.test.ts` for the new file.
- frontend 10 (fieldset/legend, native radios, check icon, `role="img"`-equivalent labels, polite notices): **adopted**;
  the notice stays in the existing footer status (`role="alert"` / `role="status"`), cells carry `aria-label`.
- frontend open question 6 (uploaded items without `builtinKey`): hidden from the picker (Assumption 12); 7 (Reset):
  clears everything (Assumption 13); 5 (show `w`?): no, POR-06 names `s`, `e`, `n`.
- Both: chat, presence, check-in avatars: **follow-up** (ticket says maps).

## Assumptions
Non-blocking; listed for Ming.
1. **Endpoint:** new `GET/PUT/DELETE /api/me/look` for the reference form; `/api/me/pixel-look` stays for old cached
   clients, now with the same visible-or-worn check (skin, hair, style, shirt; pants is not chosen there) and it sets
   `pixel_look_v2 = null` on save. The new picker uses only `/api/me/look`.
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
   ticket sees the change explicitly. The picker still offers the pants colour (POR-06 lists it); the preview draws
   without the pants layer until art exists.
6. **Unknown references:** a colour or style ref that no longer resolves uses the member's derived value for that key;
   pants and items fall back to the base layer. A malformed stored `pixel_look_v2` is ignored (falls back to v1, then
   derived). Never a 500.
7. **Items without art:** an Admin-uploaded item (`builtin_key` null, VIS-07) can be saved through the API but draws the
   base layer until GAME-022 provides art keys. Non-recolourable items get tint `#ffffff` (identity remap).
8. **Scope of avatars:** only room maps (layout, seated and walking characters) and the portal picker use the new
   resolver. Chat avatar fallback, Online cards, welcome card, check-in `LookPreview`, `useMyCharacter` and `whos-here`
   keep reading `pixel_look` → follow-up ticket.
9. **`member_deactivated` 403 inside the save** stays as today's domain backstop (the gate already refuses deactivated
   members); it is returned only after a rollback, so no side effect precedes it.
10. **Hotspots:** no other GAME ticket is open (`IN_PROGRESS`/`REVIEW`/`DONE`; only GAME-018 is `PLANNING` on the
    board); `edit.ts`, `layout.ts`, `placement.ts`, `walk.ts`, `src/ui/portal/*` are shared with merged work only.
11. **Top or outfit (UI):** one combined radio group "Top or outfit" listing top items, then outfit items (tagged
    "Outfit"), plus "None"; an outfit replaces the top and the pants layer, so two groups would allow an invalid pair.
    Headwear and Face are separate groups with "None".
12. **Uploaded items in the picker:** items without a `builtinKey` (VIS-07 uploads, no art until GAME-022) are not
    listed, because they would preview as nothing; one the member already wears (reachable only through the API) is
    listed first with the "No longer offered" mark so the radio state is truthful.
13. **Reset clears everything:** Reset sets the draft to `derivedRefs` (derived colours and style, pants = first
    visible, no top, headwear or face); Save then sends DELETE, which clears both columns, so the member follows the
    org's visible lists again (OQ-95).
14. **Hidden but worn (UI):** shown first in its group with "No longer offered", selectable and checked; once the member
    picks another option and saves, it disappears from the list (the server would refuse it again, AC 1).
15. **Preview layout:** a 3 × 4 grid at 2× (rows Front `s`, Side `e`, Back `n`; columns Standing, Walking frame 0,
    Sitting, Typing frame 1), no walk animation; clicking a cell shows that pose large at 4× and at 1×, default Front
    sitting (today's front view), which keeps POR-06's "1× and 2×". `w` is not shown (mirrored `e`).
16. **Options load failure:** the picker shows "Could not load the choices your organisation offers." with Try again
    and no groups; it never falls back to the index ramps. A failed look load alone keeps today's behaviour (choose and
    save from the derived look).
17. **`not_allowed` on save:** the footer shows "That choice is no longer offered. Pick another."; the lists reload
    and any draft choice no longer offered switches to the derived value (required) or None (optional); the member
    saves again.

Follow-ups to record: chat/presence/check-in/welcome avatars on the shared resolver; outfit pants-part recolour needs
split outfit art (today an outfit is one `avatar.top.<id>` layer tinted with the shirt colour); pants art (so the pants
colour shows); optional walk animation in the preview (with reduced-motion); optional best-effort index dual write if
Ming wants old-image rollbacks to keep v2 looks.

## Blocking questions
None.

## Split proposal
None. Ming decided on 2026-12-04 not to split: the whole ticket (server, save rules, maps, picker and the 3 × 4 preview)
ships in one PR (ticket *Notes / answers from Ming*). The earlier slice B is folded into this plan.
