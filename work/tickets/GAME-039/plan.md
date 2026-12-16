Status: READY

# Plan — GAME-039: Equip a pet: look key, shop unlock and picker Pet section

## Scope summary
Spec `docs/spec-v1.md`:
- VIS-08 *Equipping* (l. 2550): "One pet at a time, stored under the optional key `pet` of `members.pixel_look_v2`
  (VIS-06 look storage; empty = no pet). The look save checks it like any item: the org's own `pet`-slot item, visible
  or already worn (else 422 `not_allowed`), unlocked when priced while points are on (else 422 `item_locked`). Domain
  refusals only (R7); audited as a look change (SYS-03). Open maps show the new pet at the next layout load (POR-06)."
- VIS-08 *Buying* (l. 2547): "A priced pet is unlocked through the existing PTS-09 Unlock flow (a `purchase` ledger row
  and a WardrobeUnlock in one transaction, the same refusals, final, owned forever, kept under "Owned" when hidden or
  repriced). While points are off every visible pet is free to wear (OQ-143). A member may own many pets."
- VIS-08 *Picker and shop* (l. 2579): "The POR-06 picker has a **Pet** section: "No pet" plus every visible pet with
  its name, price and Unlock action (PTS-09), and owned pets under "Owned". The preview shows the pet beside the
  character in `s`, `e` and `n` (`walk`, `sit`, `sleep`). The Characters page Items section lists pets in their own
  slot group with a preview (no recolour)."
- POR-06 (l. 1192): "The picker has a **Pet** section ("No pet" or one pet; priced pets use the PTS-09 Unlock) and the
  preview shows the equipped pet beside the character. Pets are never recoloured or named by the member."
- PTS-09 (l. 2792): "Pets are wardrobe items in slot `pet` and go through this shop unchanged … No other shop rule
  changes."
- VIS-08 tests (l. 2584): "the look validation of `pet` (another org's item, wrong slot, locked priced pet, hidden but
  worn)".
- OQ-255 default (l. 4474): "The pet's name (the item name) shows only in the picker, the shop and the Characters page;
  no name tag on the map."
- GAME-037 plan DM-3: "The pet-beside-character preview [on the Characters page] moves to GAME-039."
- D208 (pets), D36 (UI copy in `src/ui/copy/`), R1, R6, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A member equips one pet or No pet; the choice survives reload (test). | `look.db.test.ts › own look, pets (db) › save with a visible free pet, getOwnLook returns it; save without pet clears it`; `pixel-look-state.test.ts › choose pet / choose(pet, null)`; `PixelLookPicker.test.tsx › Pet section`. Manual: equip, reload My Portal → Profile, the Pet card stays checked. |
| 2 | A priced pet not unlocked cannot be saved (422 `item_locked`); Unlock deducts the price once (PTS-09 rules). | `shop.test.ts › lockedLookKey covers pet`; `look.db.test.ts › own look, pets (db) › priced pet not unlocked (points on) -> 422 item_locked; after unlock -> saved; balance down once`. Existing `pets.db.test.ts › a member unlocks a pet` covers one purchase row. |
| 3 | Another org's pet id is refused (R6 db test); refusals are 422, never 401/403 after a write (R7). | `look.db.test.ts › own look, pets (db) › org B's pet id -> 422 not_allowed; a top id in pet and a pet id in top/headwear/face -> 422 not_allowed; column and audit unchanged`. Code read: refusals are thrown in `saveOwnLook` before the `update` (`src/server/members/look.ts:107-110`), no change there. |
| 4 | `CharacterLook` is unchanged; `SeatView.pet` is a separate optional field. | `git diff` shows no change to `CharacterLook` (`src/lib/sprites/character.ts`) or `parseCharacterLook` (`src/lib/character-look/resolve.ts:142-165`); `resolve.test.ts › characterOfStored is the same with and without a pet`; `layout.db.test.ts › occupant with a pet: seat view has pet "pet.cat_orange", character unchanged`; `map-view.test.ts › toSeatView keeps a valid pet key, drops a bad one`. |
| 5 | (DM-3, spec *Picker and shop*) Picker preview and the Characters page show the pet beside the character. | `pixel-look-preview.test.ts › petOps / besidePet`; `LookStage.test.tsx › draws one canvas box with the pet beside the character`; `characters-state.test.ts › canPreviewItem true for a builtin pet; sampleLook returns the pet key`. Manual: Characters → Items → Pets → Preview shows the sample with the pet. |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db` (CI).

## Ming verification after merge
- In a real org with points on: as a member, Unlock "Shiba" (500 cookies, balance drops once), equip it, Save, reload: the Pet card stays checked and the preview shows the Shiba beside the character in Front/Side/Back for Stand, Walk, Sit, Type.
- Choose "No pet", Save, reload: no pet.
- Configurations → Characters → Items → Pets → Preview on a pet: the sample sits with the pet beside it.
- Maps do not draw pets yet (GAME-040/041); the layout answer carries `pet` (DevTools) for a seated member with a pet.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/character-look/types.ts` | `PixelLookV2.pet?: string`; append `"pet"` to `LOOK_V2_KEYS` after `face` (canonical order; existing stored looks stay byte-equal). Not in `LOOK_V2_REQUIRED`. | AC1 | no |
| `src/lib/character-look/refs.ts` | `rowOf` (l. 61-76): `case "pet": return opts.items.find((i) => i.id === id && i.slot === "pet");`. Update the `parseStoredLookV2` doc (pet now known). No change to the invalid-value rule (DM-5). | AC1, AC3 (wrong slot) | no |
| `src/lib/character-look/resolve.ts` | New pure `petOfStored(v2: unknown, opts: LookOptions): string \| null` = `pet.<builtinKey>` via `itemKeyPrefix({ id: builtinKey, slot: "pet" })` for a parsed look whose `pet` names a `slot === "pet"` row with a non-null `builtinKey` (hidden rows still drawn: they are worn); else null. New `isPetDrawKey(v): v is string` (`/^pet\.[a-z0-9][a-z0-9_-]{0,63}$/`, same segment rule as `ITEM_KEY` l. 125). `fromRefs`, `CharacterLook` and `parseCharacterLook` untouched. | AC4, DM-2 | no |
| `src/lib/validate/pixel-look-v2.ts` | No code change expected (keys come from `LOOK_V2_KEYS`); doc comment says pet is optional. | AC1 | no |
| `src/lib/points/shop.ts` | `ITEM_KEYS` (l. 4) gains `"pet"`; `lockedLookKey` doc "top / headwear / face / pet". | AC2 | no |
| `src/lib/sprites/layout.ts` | `SeatView` (l. 42-49) gains `pet?: string` with a doc line: pet frame prefix `pet.<key>`, set by the server for an occupant who wears a drawable pet; sibling of `character`, never inside it. | AC4 | no |
| `src/lib/sprites/map-view.ts` | `toSeatView` (l. 129-139): `...(isPetDrawKey(raw.pet) ? { pet: raw.pet } : {})`. | AC4 (value reaches GAME-040 consumers) | no |
| `src/server/layout/layout.ts` | Seat view build (l. 247-256): `const pet = petOfStored(s.pixel_look_v2, lookOpts);` and spread `...(pet ? { pet } : {})` beside `character`. Org-scoped `lookOpts` only (R6). | AC4 | no (security review triggers: `src/server/`) |
| `src/ui/portal/pixel-look-state.ts` | `OPTIONAL_KEYS` (l. 21) gains `"pet"`; `offered()` (l. 109-142): widen `item()` key/slot types, add `pet: item("pet", ["pet"])`; new `export type PickerPet = { key: string; name: string }`, `pickerPet(s, draft = s.draft): PickerPet \| null` (via `petOfStored` + the row name from `s.dtos.items.items.pet`) and `pickerPetWith(s, id \| null)` (mirror of `pickerLookWith`). `pickerSheetRefs` unchanged (pets are not uploadable). | AC1, AC5 | no |
| `src/ui/portal/pixel-look-preview.ts` | `PreviewOp.slot: Slot \| "pet"`. New pure `petFrameKey(prefix, cell: { anim: PreviewAnim; dir: PreviewDir })` (DM-3 mapping), `petOps(manifest, prefix, cell): Boxed \| null` (null when the frame is missing), `besidePet(character: Boxed, pet: Boxed \| null, gap = 2): Boxed` (pet right of the character, bottom-aligned; the character box unchanged when pet is null). | AC5 | no |
| `src/ui/portal/LookStage.tsx` | Optional prop `pet: PickerPet \| null`; the 4x and 1x previews draw `besidePet(characterBox, petOps(...))`; label uses `copy.previewWithPet` when a pet is drawn. `LookGrid` unchanged (character only). A missing pet frame draws the character alone. | AC5 | no |
| `src/ui/portal/PixelLookPicker.tsx` | `CARD_GROUPS` gains `"pet"`; props `pet: PickerPet \| null` and `petWith: (id: string) => PickerPet \| null`; pet cards use a `PetFigure` (pet `sit.s` at scale 2, decorative) instead of `Figure`; the None card says `copy.noPet`; empty list says `copy.noPets`; `{group("pet", cards("pet", p.groups.pet))}` after Face; pass `pet` to `LookStage`. Price line, Unlock, Owned subgroup and aria labels reused unchanged. | AC1, AC2, AC5 | no |
| `src/ui/portal/ProfileTab.tsx` | Pass `pet={pickerPet(look.state)}` and `petWith={(id) => pickerPetWith(look.state, id)}` (l. 213-235). | AC1, AC5 | no |
| `src/ui/copy/portal.ts` | `profile.character`: `layers.pet: "Pet"`, `noPet: "No pet"`, `noPets: "No pets offered yet"`, `previewWithPet: (view, scale, pet) => \`Preview, ${view}, ${scale}x, with ${pet}\``. | D36 | no |
| `src/ui/characters/characters-state.ts` | `canPreviewItem` (l. 253-255): a pet is previewable when `builtinKey !== null` (doc updated). `sampleLook` returns `{ look, parts, pet: string \| null }` (`pet.<builtinKey>` for a picked pet, else null). `samplePreview(manifest, look, view, pet = null)` wraps the result with `besidePet(..., petOps(manifest, pet, { anim: "sit", dir: view === "back" ? "n" : "s" }))`. `lookWithItem` keeps `case "pet": return base`. | AC5 (DM-3) | no |
| `src/ui/characters/CharactersPage.tsx` | `samplePreview(merged.manifest, sample.look, view, sample.pet)` (l. 165-169). | AC5 | no |
| `src/ui/portal/test-look.ts`, `src/ui/characters/test-wardrobe.ts` | Fixture pets: one free builtin pet, one priced builtin pet (and a hidden one in test-look). | tests | no |
| Tests listed below (`refs.test.ts`, `resolve.test.ts`, `pixel-look-v2.test.ts`, `shop.test.ts`, `map-view.test.ts`, `pixel-look-state.test.ts`, `pixel-look-preview.test.ts`, `pixel-look-api.test.ts`, `LookStage.test.tsx`, `PixelLookPicker.test.tsx`, `characters-state.test.ts`, `CharactersView.test.tsx`, `look.db.test.ts`, `layout.db.test.ts`) | New and updated cases. | R5 | no |

Not changed (checked): `src/server/members/look.ts` (`refusedKey` over `LOOK_V2_KEYS`, then `lockedLookKey`, both before the write; audit `meta.look` carries `pet` automatically), `src/app/api/me/look/route.ts` (1024-byte body fits 9 uuids), `src/server/points/unlock.ts` and `src/ui/portal/wardrobe-shop-state.ts` / `usePixelLook.ts` (no slot filter, grep confirmed), `src/ui/characters/ItemList.tsx` (reads `canPreviewItem`), `src/ui/characters/useWornPreview.ts` (upload-only; pets are not uploadable), `src/ui/portal/LookGrid.tsx`, `src/server/points/auto.ts` (`pixel_look_v2 is not null` only).

**High paths: none.** No file matches `.claude/loop.config.md` → High paths. `src/server/layout/layout.ts` triggers the security review (Areas include security anyway).

## Data model / migration
None. `pet` is an additive key inside the existing `members.pixel_look_v2` jsonb (expand only, R2); GAME-036 already
made the live image ignore unknown look keys, and GAME-037 shipped the `pet` slot and seed.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/me/look` | look refs + optional `pet` (uuid or null/absent = no pet) | `{ look }` incl. `pet` when set | 200; 400 `invalid_request`; 422 `invalid_look` (bad uuid), `not_allowed` (other org's, wrong slot, hidden not worn), `item_locked` (priced, not owned, not worn, points on) | user (unchanged) |
| GET | `/api/me/look` | — | `{ look }` incl. `pet` when stored | unchanged | user |
| GET | layout answer (existing room layout route) | — | `seatViews[id].pet?: "pet.<key>"` beside `character` | unchanged | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/pixel-look-v2.test.ts › pet: uuid kept; null or absent = no pet; non-uuid gives field pet; not required` | AC1 |
| `src/lib/character-look/refs.test.ts` › update l. 32 and l. 62 to use an unknown key (`wings`) so "unknown keys ignored" stays covered; new `parseStoredLookV2 keeps pet last in canonical order`; `refusedKey: pet id ok; top id in pet, pet id in top/headwear/face -> refused; hidden pet worn -> ok, not worn -> refused` | AC1, AC3 |
| `src/lib/character-look/resolve.test.ts › petOfStored: pet.<builtinKey> for a pet row; null for no pet, unknown id, non-pet row, null builtinKey, malformed look; hidden worn pet still drawn` ; `› characterOfStored is the same with and without a pet`; `› parseCharacterLook rejects an extra pet key (shape unchanged)`; `› isPetDrawKey` | AC4 |
| `src/lib/points/shop.test.ts › lockedLookKey: priced unowned pet -> "pet"; owned or worn now -> null; points off -> null` | AC2 |
| `src/lib/sprites/map-view.test.ts › toSeatView keeps pet "pet.shiba", drops a non-string or malformed pet, character parse unaffected` | AC4 |
| `src/ui/portal/pixel-look-state.test.ts › offered().pet lists visible art pets, owned hidden, worn hidden marked notOffered, priced locked; choose(pet, id) and choose(pet, null); reconcileDraft drops a locked or unoffered pet; pickerPet / pickerPetWith; lookSaveAction: derived + pet is "save", Reset draft drops the pet` | AC1, AC2 |
| `src/ui/portal/pixel-look-preview.test.ts › petFrameKey mapping (stand->walk.d.0, walk->walk.d.1, sit->sit.d, type->sleep); petOps null on a missing frame; besidePet bottom-aligns and keeps the character box when pet is null` | AC5 |
| `src/ui/portal/pixel-look-api.test.ts` › update l. 97 (unknown key, not `pet`); new `get keeps a pet ref` | AC1 |
| `src/ui/portal/LookStage.test.tsx › with a pet the preview label names the pet; without a pet or a missing frame the label is unchanged` | AC5 |
| `src/ui/portal/PixelLookPicker.test.tsx › Pet section: legend Pet, "No pet" first and checked when none, owned pets under Owned, priced pet with price and Unlock, locked radio disabled; no pets -> "No pets offered yet"` | AC1, AC2 |
| `src/ui/characters/characters-state.test.ts` › replace l. 357 case: `canPreviewItem is true for a builtin pet, false for a pet with no builtinKey; sampleLook(pet) keeps the base look and returns pet "pet.<key>" and the pet name in parts; samplePreview with a pet is wider than without` | AC5 |
| `src/ui/characters/CharactersView.test.tsx` › update l. 283 / l. 346 expectations: the pet Preview button is enabled | AC5 |
| `src/server/members/look.db.test.ts › describe "own look, pets (db)"`: free pet saved and read back; save without pet clears it; priced pet not unlocked (points on) -> 422 `item_locked`, column and audit unchanged; unlock then save -> saved, spend down 500 once; points off -> priced visible pet saved; org B pet id -> 422 `not_allowed`; top id in `pet` and pet id in `top` -> 422 `not_allowed`; hidden pet worn -> saved, hidden not worn and not owned -> `not_allowed`; audit `meta.look.pet` set on change | AC1-AC3, R6, R7 |
| `src/server/layout/layout.db.test.ts › occupant with a pet: seat view pet "pet.cat_orange", character identical to the no-pet case; occupant without a pet or with an unknown pet id has no pet key` | AC4 |

## Approach
1. Lib keys: `types.ts` (`pet` last), `refs.ts` `rowOf` case, `shop.ts` `ITEM_KEYS`. Run `pnpm typecheck` to find every
   `Record<PixelLookKey, …>` / fixture that now needs `pet` (expected: `offered`, `copy.layers`, test fixtures).
2. `petOfStored` + `isPetDrawKey` in `resolve.ts`; `SeatView.pet`; `toSeatView`; server `layout.ts` wiring.
3. Picker state: `OPTIONAL_KEYS`, `offered().pet`, `pickerPet`, `pickerPetWith`.
4. Preview helpers (`petFrameKey`, `petOps`, `besidePet`), then `LookStage`, `PixelLookPicker`, `ProfileTab`, copy.
5. Characters page: `canPreviewItem`, `sampleLook`, `samplePreview`, `CharactersPage`.
6. Tests, then all Checks.

Rules: R1 (pure helpers in `src/lib/**`; drawing helpers in `src/ui/portal/**`; `layout.ts` is server and keeps
`import "server-only"`; `check:layers` unchanged). R6 (all pet resolution uses `readLookOptions(c, scope)` rows; another
org's id never resolves). R7 (no new auth path; refusals stay 422 before the write in `saveOwnLook`). R2 (no schema
change). D36 (copy in `src/ui/copy/portal.ts`). R4 (no map drawing; GAME-040/041).

## Specialist input used
- api-platform-engineer: adopted the minimal server change (`ITEM_KEYS`, `rowOf`, keys) and "no change to look.ts";
  adopted R6/R7 db tests incl. wrong-slot both ways, hidden-worn and audit; adopted "keep `pet` optional on SeatView";
  adopted "pet name in picker only" (OQ-255 default). Rejected explicit-null `pet` semantics (DM-1). Q2 → DM-5, Q3
  answered by the spec (VIS-08 *Buying*: free while points are off), Q4 → DM-2.
- frontend-developer: adopted `OPTIONAL_KEYS`, `offered().pet`, sibling `pickerPet`/`pickerPetWith` (no pet in
  `CharacterLook`), pet-only card figure, "No pet" label, pure `petOps` with silent degrade, `LookGrid` unchanged,
  `pet.<builtinKey>` (not the row uuid) as the draw key, Characters preview enabled (DM-3 of GAME-037). Q1 → both
  previews, no grid (DM-3); Q2 pose mapping → DM-3; Q3 → pet beside the sample (DM-4); Q6 Reset → DM-6. Q5 checked:
  no slot filter in the shop code.

## Decisions for Ming
Recommended defaults; the plan implements them unless Ming says otherwise.
| # | Question | Default (planned) | Why |
|---|---|---|---|
| DM-1 | Old tab (opened before this release) saves a look: the body has no `pet`. | Accept: absent `pet` = no pet, so that save clears the pet silently. Documented in the ticket Notes and release notes. No explicit-null special case. | Needs a pet equipped in a new tab and then a save from a pre-release tab; recoverable for free (the unlock is kept). Explicit-null would add a permanent asymmetry to the API (only `pet` keeps when absent). |
| DM-2 | `SeatView.pet` value format. | The frame prefix `pet.<builtinKey>` (e.g. `pet.cat_orange`); frames are `<prefix>.walk.<d>.<n>`, `.sit.<d>`, `.sleep`. Absent when no drawable pet. | Matches `itemKeyPrefix` and the GAME-038 atlas; GAME-040/041 append the frame suffix. |
| DM-3 | Picker preview poses. | Pet shown in the 4x and 1x previews (not in the 3 x 4 grid): Stand → `walk.<d>.0`, Walk → `walk.<d>.1`, Sit → `sit.<d>`, Type → `sleep` (unmirrored). | Spec asks for `walk`, `sit`, `sleep` in `s`, `e`, `n`; the picker has no sleep pose, and a pet napping while its owner types matches the maps. Grid unchanged keeps the diff small. |
| DM-4 | Characters page pet preview shape. | Pet drawn beside the seated sample (front → `sit.s`, back → `sit.n`), not a 16-frame pet-only grid. | Same helper as the picker; the worn-item grid is upload-only. |
| DM-5 | A stored look with a malformed `pet` value. | Unchanged rule: an invalid optional value makes the whole stored look unreadable (derived look drawn), as for `top`/`headwear`/`face` today. | Only the validator writes `pet`; changing the rule for one key adds asymmetry for a case that cannot occur through the API. |
| DM-6 | Reset and pets. | Reset goes back to the derived look, which has no pet, so Reset also removes the pet (the unlock is kept). | POR-06: "Reset goes back to the look derived from the member id". |
| DM-7 | Points off. | Every visible pet is free to wear, prices and Unlock hidden (existing `shop.on` behaviour). | Spec VIS-08 *Buying* / PTS-09 (OQ-143) say so; listed only for visibility. |
| DM-8 | Where the pet name shows (OQ-255). | Picker card and the preview's accessible label only; nothing on maps. | OQ-255 default. |

## Assumptions
- Rollout: no deploy order needed for the server (pet is additive and GAME-036 is live). Rollback to the GAME-038 image
  keeps stored pets readable (ignored) but the next look save there drops `pet`; a new tab against an old image gets
  422 `invalid_look` on a save with a pet (shown as the existing `errors.invalidLook` notice). Accepted; note in the
  release notes.
- Seeded pets have `builtinKey` = the pet id (`db/migrations/20261216120000_wardrobe_pets.sql:27`) and every frame is in
  `public/sprites/office.json` (16 x 16, anchor [8, 16]); the preview still degrades silently on a missing frame.
- `PreviewCanvas` needs no change (it draws any `Boxed`).
- Hotspots: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board checked); GAME-040/041 will consume
  `SeatView.pet` after this merges.
- Diff estimate: ~300 product lines plus tests. If it grows past one review cycle, the Characters page preview (step 5)
  is the slice to move to a follow-up.

## Blocking questions
None.

## Split proposal
None.
