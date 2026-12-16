# Consult — frontend-developer — GAME-039 (2026-12-16)

GAME-039 consult (frontend/UI + look-key plumbing). Read-only; nothing changed.

## Findings

Where pets stand today
- `PixelLookV2` and `LOOK_V2_KEYS` (`src/lib/character-look/types.ts`) have no `pet`. `LOOK_V2_REQUIRED` is the five colour/style keys.
- `refs.ts`: `parseStoredLookV2` and `refusedKey` iterate `LOOK_V2_KEYS` and ignore unknown keys. `rowOf` has an exhaustive switch with no `pet` case, so adding `"pet"` to `LookV2Key` will fail typecheck until the case is added.
- `lookOptionsOf` already includes the pet slot, via `WARDROBE_SLOTS`.
- `validatePixelLookV2` derives its known-key list from `LOOK_V2_KEYS`. Adding `pet` there makes the validator accept it and reject a non-uuid, with no separate edit.
- `src/lib/points/shop.ts`: `ITEM_KEYS = ["top","headwear","face"]`, so a locked pet would currently pass `lockedLookKey`. Add `"pet"` here (the ticket scope lists it).
- `src/server/members/look.ts` `saveOwnLook` already runs `refusedKey` (422 `not_allowed`), then `lockedLookKey` (422 `item_locked`), then the audited update. Both checks run before the write, inside `withLookLock`, so R7 holds. `withOwnedVisible` also covers pets.
- Existing tests assert the old behaviour and will change:
  - `src/lib/character-look/refs.test.ts` lines 32 and 62 expect `pet` to be ignored as an unknown key.
  - `src/ui/portal/pixel-look-api.test.ts` line 97 sends `{...look, pet: look.skin}` and expects a result. Check what it expects, since a pet id that is a skin id is now a parse-valid pet key.
- `characterOfStored` / `fromRefs` (`resolve.ts`) build a `CharacterLook` only. `parseCharacterLook` is strict (`onlyKeys`, with no `pet`), so `CharacterLook` must stay unchanged. This is the acceptance criterion and is why the pet is a sibling field.
- `SeatView` (`src/lib/sprites/layout.ts` line 42) has an optional `character?`. Add a sibling `pet?: string` draw key (frame prefix such as `pet.shiba`), not inside the character.
- Pet frame keys (GAME-038) come from `itemKeyPrefix({id, slot:"pet"})`, which gives `pet.<id>`. Frames are `.walk.{s,e,n}.{0..3}`, `.sit.{s,e,n}` and `.sleep`, with `w` mirrored from `e`. The look stores the item row's uuid, while art uses the builtin slug. `petOfStored` must map uuid to row `builtinKey`, then to the `pet.<builtinKey>` prefix. Do not use the row id as the key segment; easy mistake because `previewItemKey` does `builtinKey ?? uploadedItemKey(...)`. Pets have no upload, so `builtinKey` is always set. `petOfStored` should return null if the row is missing, the slot is not `pet`, or `builtinKey` is null. It should also check that the frame exists in the manifest before drawing.

Picker (POR-06)
- `pixel-look-state.ts`:
  - `PixelLookKey = LookV2Key`. `Offered = Record<PixelLookKey, Offer[]>`, so it needs a `pet` list. `offered()` must build it with `item("pet", ["pet"])` and widen the `item()` key type.
  - `OPTIONAL_KEYS` must gain `"pet"`. This is what makes `choose(null)` ("No pet") and `reconcileDraft` (drop an unoffered or locked pet) work.
  - `pickerSheetRefs` should not change. Pets have no sheets and `isUploadSlot` excludes them.
  - `sameRefs` and `reconcileDraft` use `LOOK_V2_KEYS`, so they pick up `pet` automatically.
  - `pickerLook` and `pickerLookWith` return a `CharacterLook`. Add a parallel pure `pickerPet(s, draft?)` and `petWith(s, id|null)`. Do not put the pet in `CharacterLook`.
  - The `item()` filter requires `builtinKey !== null || imageVersion !== null`. Seeded pets have a `builtinKey`, so they pass. The `hidden` rule and the lock/owned/price logic carry over unchanged: priced and unowned and not worn gives `lock`. A stored pet that is worn stays selectable (kept-until-changed). Hidden-but-owned is listed.
- `PixelLookPicker.tsx`:
  - `CARD_GROUPS` and `group("...")` need `pet`. `cards()` already supports optional, `card(null)` shown as "None" (`copy.none`), owned subgroup, price line, Unlock button and `keepHint`. Rendering a pet group is mostly `cards("pet", p.groups.pet)` plus `copy.layers.pet`.
  - `Figure` renders `p.lookWith(key, o.id)` as a standing character. For pet cards this would show the character, not the pet. The card thumbnail needs a pet-only figure (e.g. `pet.<id>.sit.s` or `walk.s.0` through `PreviewCanvas`). Add a `petFigure` prop or a `Figure` variant. A pet card with no atlas frame should show just the name, which is how `Figure` already degrades.
  - The "None" card for the pet group should say "No pet". Make it a per-key label (`copy.none` is shared). The `aria-label` branches for lock/owned work as is.
  - `PixelLookPickerProps` needs a `petWith` (or per-card pet key) and the draft pet for the stage.
- Preview beside the character:
  - `LookStage` takes a `CharacterLook` and `PoseCell`. `PreviewCanvas` draws one `Boxed` from `atlas`. The pet should be a second box (own `posePreview`-like helper, e.g. `petBox(manifest, petPrefix, pose)`), drawn beside the character in the 4x and 1x previews, bottom-aligned.
  - Pose mapping: character `stand` or `walk` → pet `walk.<dir>.0`; `sit` or `type` → pet `sit.<dir>` for s, e and n; `sleep` has no direction (could be shown for a stationary pose, or left to maps).
  - The picker offers dirs s, e, n only, which matches pet art.
  - `LookGrid` (per-cell thumbs) can stay character-only. Say so in the plan to keep the diff small.
  - Add pure `petOps(manifest, prefix, pose)` in `pixel-look-preview.ts` and unit-test it. Return null if the frame is missing, and render nothing for the pet in that case. Do not fail the character preview.
  - Use `previewUnavailable` as the pattern for a missing pet frame (no hard failure).
- Unlock flow: nothing pet-specific is needed. The `Offer.price`/`lock` path, `unlockCheck`, `onUnlock(id)` and the confirm dialog from PTS-09 are keyed by item id. The server's `unlockItem` is already exercised for pets in `src/server/wardrobe/pets.db.test.ts`. Check that `usePixelLook` and `wardrobe-shop-state` do not filter by slot (not opened; a quick grep for `slot` or `top|headwear|face` there is worthwhile). The confirm and `unlocked` copy say "Unlocked X. It is under Owned." This works for pets, and the Owned subgroup renders from `offers.filter(o => o.owned)`.
- `failed()` reloads options on `not_allowed` or `item_locked`, which also works for pets.

Characters page preview (moved here by DM-3)
- `canPreviewItem` in `characters-state.ts` line 253 returns false for pets (comment says "no preview before GAME-039"). `lookWithItem` has `case "pet": return base`. `ItemList.tsx` line 136 shows the "can't preview" note and disables the button when not previewable.
- To enable it: make `canPreviewItem` true for pets, and have the sample preview (`buildSample` near line 217, `samplePreview`, `useWornPreview.ts`) carry a pet prefix beside the `CharacterLook` and draw it. `useWornPreview` uses `wornGrid(manifest, lookWithItem(...))`, a character-only grid. Either skip the grid for a pet and show a pet-only grid (walk 0 to 3 and sit in s/e/n plus sleep, 16 frames, matching `itemKeys`), or draw the pet beside the sample. Pick one in the plan.
- `canPreviewItem` has a `builtinKey` precondition for pets. `item-sheet-state.ts` line 9 returns null for builtin items, so no upload-sheet path is touched.
- `CharactersView.test.tsx` lines 283 and 348 currently assert "pet not previewable"; they need to be updated.
- `test-wardrobe.ts` and `test-look.ts` have `pet: []`; add fixture pets.

Copy (`src/ui/copy/portal.ts` `profile.character`, per D36)
- Add `layers.pet: "Pet"`, a pet-specific none label ("No pet") and a `noItems` variant for pets (the current one says "No items offered yet"; fine to reuse).
- Optionally a pet-specific pose note for the stage, such as "Your pet sits beside you".
- Reuse the existing `shop.*` strings. `src/ui/copy/characters.ts` already has `pet: "Pets"`.

## Recommendations (tied to acceptance criteria)

1. Equip and survive reload (AC1): add `"pet"` to `LOOK_V2_KEYS` and the optional `pet?: string` to `PixelLookV2`. Add the `rowOf` case `pet` with `i.slot === "pet"`. Also add `"pet"` to `OPTIONAL_KEYS` and to `offered()`. Update the `refs.test.ts` and `pixel-look-api.test.ts` expectations. Save and reload flow through `parseStoredLookV2` (handles the optional key with no change). `usePixelLook` / `pixel-look-api` parse the answer with `parseStoredLookV2`, so check that the client parser accepts `pet`.
2. Locked and paid (AC2): add `"pet"` to `ITEM_KEYS`. Add db tests for `item_locked` (priced and unowned), unlock once (balance deducted once, replay 200), a stored-then-worn pet staying saveable, and a hidden-owned pet.
3. R6 and R7 (AC3): `refusedKey` uses org-scoped `lookOptions` (`readLookOptions`), so another org's pet uuid gets `not_allowed`. A non-pet item id in the `pet` key (a top uuid) must be `not_allowed` via the `rowOf` slot check, and vice versa (a pet uuid in `top`, `headwear` or `face`). Both checks run before the write inside the transaction, so refusals stay 422. Add db tests for cross-org and wrong-slot.
4. CharacterLook unchanged (AC4): add `petOfStored(stored, opts): string | null` in `src/lib/character-look/resolve.ts` (or a sibling file) returning the `pet.<builtinKey>` prefix or null. Add `pet?: string` to `SeatView` in `layout.ts`. Do not touch `parseCharacterLook`. Keep `fromRefs` untouched and add a test that `characterOfStored` output has the same keys with and without a pet.
5. Picker UI: render a Pet fieldset after Face with a "No pet" card, owned and priced pets, and a pet-only card figure. Add the pet box beside the character in `LookStage` using a pure helper. Keep it behind the existing `optionsStatus` and atlas states.
6. Characters page: enable the preview for pets (see above), or explicitly keep it disabled and file a follow-up. DM-3 says this ticket owns it, so enabling it is the default.
7. Tests: unit tests for the validator, `rowOf`/`refusedKey`, `petOfStored`, `offered().pet`, `choose` null for pet, `reconcileDraft` dropping a locked pet, and the `petOps` pose mapping. Picker render tests for the No pet / owned / price / Unlock states. Also update the Characters preview tests.
8. R1 layers: `petOfStored` and the helpers go in `src/lib/**`, pet drawing helpers in `src/ui/portal/**`, and `pnpm check:layers` should pass unchanged.
9. Run `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm format:check`, `pnpm check:layers`.

## Risks
- Old tabs and old images: a stored `pet` key is ignored by an old image's `parseStoredLookV2` (unknown keys dropped). A save from an old tab would then silently drop the pet. Acceptable under expand-then-contract, but note it. The old image's `validatePixelLookV2` rejects unknown keys on PUT, so an old server refuses a new client's pet save with 422 `invalid_look`; the picker maps that to `copy.errors.invalidLook`. Deploy order matters (server first).
- `LOOK_V2_KEYS` order is the "canonical order", and stored JSON is compared with `is distinct from`. Appending `pet` last keeps old stored looks equal.
- The exhaustive `rowOf` switch and the `Record<PixelLookKey, Offer[]>` type will break many test fixtures at once (`test-look.ts`, `offered` consumers, `PixelLookPicker.test.tsx`). Expect a wide but mechanical diff.
- Pet frames missing from a stale atlas or an older cached `office.json` would make the pet preview return null. It must degrade silently, not break the character preview. Check that pet frames are in the atlas the picker loads (`loadAtlas`), since GAME-038 packed them.
- Unlock-card layout: `w-32` cards with a pet thumbnail may need a wider pet figure. Pet sprites are smaller than the character, so use a fixed box to avoid layout jumps.
- Accessibility: the pet preview is decorative (`decorative` on `PreviewCanvas`), but the stage label should mention the pet. The radio cards need names via the `aria-label` branches (already there for lock and owned). "No pet" must be distinct from "None" for screen readers.
- Profile-complete points (`grantProfileCompleteIfMet`) are not affected by a pet; confirm no per-key logic there.

## Open questions
1. Is the pet shown in the large 4x preview only, or also in the 1x preview and the 3x4 grid? Recommended: both previews and no grid change.
2. Pose mapping for stand/walk/type: which pet frame goes with which character pose (walk.0 for stand and walk, sit for sit and type)? Is the `sleep` frame used in the picker at all, or only on maps (GAME-040/041)?
3. Characters page preview: pet drawn beside the sample, or a 16-frame pet-only grid like the worn-item grid?
4. OQ-255 (where the pet's name shows): does the picker card name alone satisfy it, or must the stage also show the pet name?
5. Does `usePixelLook` or `wardrobe-shop-state` filter unlock/owned by slot? Not opened; the planner should confirm.
6. Should Reset ("Reset character") also clear the pet? `derivedRefs` has no pet, so a derived draft has no pet and Reset would drop it; the PUT-versus-DELETE logic (`lookSaveAction`) treats a draft equal to derived as a reset of a stored look. If only a pet is chosen on an otherwise derived look, the saved look is `derived + pet`, which is not equal to derived, so it saves as PUT. Confirm that is intended.

Key files: src/lib/character-look/types.ts, src/lib/character-look/refs.ts, src/lib/character-look/resolve.ts, src/lib/validate/pixel-look-v2.ts, src/lib/points/shop.ts, src/lib/sprites/layout.ts, src/lib/sprites/wardrobe.ts, src/server/members/look.ts, src/ui/portal/pixel-look-state.ts, src/ui/portal/PixelLookPicker.tsx, src/ui/portal/LookStage.tsx, src/ui/portal/pixel-look-preview.ts, src/ui/copy/portal.ts, src/ui/characters/characters-state.ts, src/ui/characters/ItemList.tsx, src/ui/characters/useWornPreview.ts.
