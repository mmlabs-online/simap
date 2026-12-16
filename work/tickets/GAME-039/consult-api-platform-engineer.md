# Consult — api-platform-engineer — GAME-039 (2026-12-16)

## Findings (consult for GAME-039; read-only)

**Already in place (GAME-036/037/038)**
- `parseStoredLookV2` (src/lib/character-look/refs.ts:18) iterates `LOOK_V2_KEYS`, so it ignores unknown keys. Adding `pet` to `LOOK_V2_KEYS` makes the new image parse it. An older image drops it.
- `WARDROBE_SLOTS` includes `pet`. `lookOptionsOf` already flattens pet rows into `LookOptions.items`.
- `rowOf` (refs.ts:61) has no `pet` case. Its `top`/`headwear`/`face` cases filter by slot, so pets cannot be smuggled into those keys today.
- The pet seed gives `builtinKey` = the pet id (cat_orange, cat_black, shiba, corgi) at price 500. The art keys are `pet.<id>.*`.
- `readLookShopState` (src/server/points/unlock.ts:171-194) loads every priced `wardrobe_items` row of the org. When points are on, pets are already in `prices`.
- That makes the server lock check only two edits: add `"pet"` to `ITEM_KEYS` (src/lib/points/shop.ts:4) and add `pet` to `LookV2Key`. `lockedLookKey` then returns `item_locked`, mapped to 422 in `saveOwnLook` (src/server/members/look.ts:110).
- `saveOwnLook` runs `refusedKey` before `lockedLookKey`, in one transaction, scoped by org. Another org's pet id does not resolve to a row, so it gives `not_allowed` (422). That satisfies R6/R7 with no extra code. Both refusals happen before the write.
- `validatePixelLookV2` (src/lib/validate/pixel-look-v2.ts) rejects unknown keys. Adding `pet` to the keys is enough, and `pet` must stay out of `LOOK_V2_REQUIRED`. A null `pet` is treated as absent.

**Gaps and traps**
1. `rowOf` needs `case "pet": items.find(i => i.id === id && i.slot === "pet")`. Without it, TypeScript's exhaustive switch errors or `pet` returns undefined and every pet is refused.
2. The `refusedKey` hidden rule (`row.hidden && worn[key] !== id`) and `withOwnedVisible` work for pets without changes.
3. `ITEM_KEYS` is typed `satisfies readonly LookV2Key[]`, so it compiles once `pet` is a key.
4. Several places derive their key lists from `LOOK_V2_KEYS`. `sameRefs`, `reconcileDraft` and the audit `meta.look` pick up `pet` automatically. `reconcileDraft` calls `isOptional(key)`, which uses `OPTIONAL_KEYS = ["top","headwear","face"]` in src/ui/portal/pixel-look-state.ts:21. `pet` must be added there, or an unoffered pet resets to the derived value and hits `derived[key]!`, which is undefined and wrong.
5. `Offered` is `Record<PixelLookKey, Offer[]>`, so `offered()` must add `pet`. The `item` helper's key type and slot list need widening, or a sibling for the `pet` slot. The pet group should list only items with art (`builtinKey !== null || imageVersion !== null`). The seeded pets satisfy that.
6. `pickerSheetRefs` takes `["top","outfit","headwear","face"]` and `isUploadSlot`. Pets are builtin and not uploadable, so leave them out. The preview needs the pet key from `petOfStored`.
7. `loadItems` in pixel-look-api.ts:83 validates only `UPLOAD_SLOTS`. The server (src/server/wardrobe/wardrobe.ts:66) initialises `pet: []`, so this works. For old-server/new-client skew, treat a missing `items.pet` as `[]` instead of failing.
8. `characterOfStored` / `fromRefs` (src/lib/character-look/resolve.ts) take the `PixelLookV2` shape. A `pet` key there is harmless because `fromRefs` reads the named keys. Do NOT add anything to `CharacterLook`. `parseCharacterLook` (resolve.ts:145) uses an exact `onlyKeys` check, so any new `CharacterLook` field would make old tabs reject the whole layout answer. That is why the ticket says `SeatView.pet` is a sibling field.
9. `petOfStored(v2, opts)` should return the pet draw key (`builtinKey`, or `pet.<key>`) or null. It must parse tolerantly. It must return null when the id is missing from the org's rows, is not a pet-slot row, or has no art. Decide whether hidden or unowned pets are drawn. Hidden pets should stay drawn for someone who already wears one, matching the `worn` rule. Use only org-scoped options.
10. Wiring: `src/server/layout/layout.ts:247-256` builds `SeatView` per seat, which is where `pet` gets set. `SeatView` is in src/lib/sprites/layout.ts:42. The fixtures and placement tests construct `SeatView` literals, so keep `pet` optional. `EMPTY_VIEW` is unaffected. Chat, mention and ranking call `characterOfStored` and need no change. Pets on those surfaces are out of scope.
11. Another-org leak check: the layout read already uses `readLookOptions(c, scope)`, so the pet key is resolved inside the viewer's org. No new cross-org surface.

**Old-tab / old-image compatibility (the prior notes)**
- Old tab against the new server: the old bundle's `parseStoredLookV2` drops `pet`, and its PUT body has no `pet`. The new server treats absent as "no pet" and silently clears the pet. The loss is small (the unlock persists, so the member re-equips for free) but it is silent.
- New tab against the old image (after a rollback): the old `validatePixelLookV2` rejects `pet` as an unknown key, so the save fails with a validation error. This is loud and safe, but the picker must show a generic failure notice, not crash. The old image's `getOwnLook` and `saveOwnLook` also drop `pet` on any later save, so the rolled-back image loses the pet at the next look edit. This is the rollback look-data loss.
- A cheap hardening option is explicit-null semantics for `pet` only. In the PUT body, `"pet": null` means no pet. An absent `pet` means keep the currently worn pet. The new picker always sends `pet` explicitly. This protects old tabs. It costs a small asymmetry: `validatePixelLookV2` currently drops nulls, so it must report whether `pet` was present. `saveOwnLook` must merge `worn.pet` when it is absent, and the audit and equality check should use the merged result. If the planner prefers symmetry, accept the silent clear and document it in the ticket's Notes.
- Do not rely on a deploy-order fix. Expand/contract (R2) is only partly applicable because there is no schema change. The key is additive inside `pixel_look_v2` jsonb, which fits expand. State in the plan that rollback loses pets on the next save.
- Keep `parseStoredLookV2` tolerant of a bad `pet`: a malformed `pet` string should not null the whole look. Today an invalid UUID in any listed key returns null for the whole look, so consider dropping only an invalid optional `pet`. That is safer than making an old stored value unreadable. Check this against the existing optional-key behaviour and tests before changing it.

## Recommendations
- AC1 (equip/none, survives reload): add `pet` to `LookV2Key`, `LOOK_V2_KEYS` (after `face`, keeping canonical order), `OPTIONAL_KEYS`, `rowOf`, and the validator. Add the sibling `SeatView.pet`. Test the save/GET round trip as a DB test and the picker `choose(s, "pet", null)` as a state test.
- AC2 (item_locked, unlock once): add `pet` to `ITEM_KEYS` and test `lockedLookKey` with a priced pet that is unowned, owned and worn. The unlock endpoint (`/api/wardrobe-items/{id}/unlock`) already uses `wardrobe_unlocks` and prices. Confirm it does not restrict by slot, and add a pet unlock test. The picker Unlock flow (WardrobeUnlockDialog, wardrobe-shop-state) should be reused for the Pet section with the pet price shown.
- AC3 (R6/R7): DB test with an org B pet id saved by an org A member returns 422 `not_allowed`. Also test a non-pet item id in `pet` (a `top` item) returns 422 `not_allowed`, and a pet id in `top` returns 422 `not_allowed`. Check the refusals precede the write (they already do, inside the lock). Verify the audit `member.update` row carries `pet` when it changes.
- AC4: leave `CharacterLook` and `parseCharacterLook` untouched, and add a test that `parseCharacterLook` still accepts today's shape. `SeatView.pet` is `pet?: string`, set only when an occupant wears a valid, drawable pet.
- Points off: `prices` is empty, so priced pets are equippable. The picker's `shop.on` handling already hides prices and locks in that case. Confirm this is the intended PTS-09 behaviour, since the pets are seeded at 500.
- UI: copy goes in `src/ui/copy/portal.ts` (the picker uses `portalCopy.profile.character`), not inline. The Pet section needs "No pet" first, then owned, then priced pets with price and Unlock. OQ-255 (where the name shows) is open, so show the name in the picker only and leave it out of map labels.
- Layers: the `lib` code (`petOfStored`, validator, shop) must stay pure. `check:layers` and `server-only` apply to look.ts.

## Risks
- Silent pet clear from old tabs (above). Low severity, user-visible, recoverable for free.
- Rollback loses the `pet` key at the next save, and new tabs fail against an old image.
- `isOptional` and `Record<PixelLookKey, Offer[]>` are compile-time traps, since many fixtures and tests build `Offered` or a full key map. Expect test fixture updates across `PixelLookPicker.test.tsx` and the state tests.
- Hidden or repriced pets: a pet the Admin hides after a member equips it must stay worn and drawn. A pet the Admin reprices upward leaves existing owners unaffected. Test both.
- A pet whose art key is missing from the atlas: `UploadSlot` excludes `pet`, so only builtin pets exist now. `petOfStored` should still return null when `builtinKey` is null.
- Security review: the audit `meta.look` stores the full look including the pet id. That is org data under R6 and is already the pattern.

## Open questions
1. Old-tab policy: explicit-null (`absent` = keep) for `pet`, or accept the silent clear? Recommended: explicit-null if the cost is small (planner decision).
2. Should an invalid `pet` value in a stored look drop only the pet or the whole look (current behaviour for other optional keys)?
3. When points are off, are pets free to equip (the current `prices` behaviour)? Confirm against PTS-09.
4. Should `SeatView.pet` carry the builtin key (`cat_orange`) or the full art key prefix (`pet.cat_orange`)? GAME-040/041 will consume it, so settle this now.
5. OQ-255: where does the pet name show (picker only, or also seat tooltip)? Out of scope here unless Ming answers.

Key files: src/lib/character-look/types.ts, src/lib/character-look/refs.ts, src/lib/character-look/resolve.ts, src/lib/validate/pixel-look-v2.ts, src/lib/points/shop.ts, src/server/members/look.ts, src/server/points/unlock.ts, src/server/layout/layout.ts, src/lib/sprites/layout.ts, src/ui/portal/pixel-look-state.ts, src/ui/portal/pixel-look-api.ts, src/ui/portal/PixelLookPicker.tsx.
