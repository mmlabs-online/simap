# Consult — software-architect (GAME-024)

## GAME-024 consult (software architect, read-only)

### Findings
1. **Uploaded items don't reach the wire at all today.** `fromRefs` in `/home/user/simap/src/lib/character-look/resolve.ts:66-90` builds `CharacterLook` from `builtinKey` alone. For an uploaded row (`builtinKey === null`) it sets `top.item = null` (base shirt), `face = null` and `headwear = null`, and an uploaded outfit is not treated as an outfit (`isOutfit` needs `topKey !== null`). So the layout `character`, chat authors, the @ list, the welcome card and the picker draft all carry nothing for uploaded items. The client has nothing to load until this changes.
2. **This is a single change point in lib.** Every producer goes through `characterOfStored` → `fromRefs`: server `layout.ts:248`, `chat.ts:75`, `mentionable.ts:51`, and client `useMyCharacter.ts:46` and `pixel-look-state.ts:234`. The DB guarantees `num_nonnulls(builtin_key, image_drive_file_id) = 1` (`/home/user/simap/db/migrations/20261204200000_wardrobe_items.sql:35`), so `builtinKey === null` means an uploaded sheet. That makes it safe to emit an uploaded key there.
3. **The wire parser is strict.** `parseCharacterLook` (`resolve.ts:139-162`) uses `onlyKeys`, and the map (`map-view.ts:104`) and chat (`characterOfWire`) use it.
   - Adding a new field such as `sheet: {id, version}` would make old clients (stale JS during a deploy) reject the whole character and fall back to the seed look.
   - Putting the reference inside the existing item key string is backward compatible. `ITEM_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/` accepts `u-<uuid>-<version>` (at most 49 chars). An old client simply misses the frame and falls back to the base layer.
4. **The picker hides uploaded items on purpose today.** `offered()` filters on `i.builtinKey !== null` (`/home/user/simap/src/ui/portal/pixel-look-state.ts:84`), so a worn uploaded item only appears marked `notOffered`. The brief says "members can already pick uploaded items". That holds for the API, not for the picker UI. AC 2 needs this filter changed.
5. **Version is not available anywhere on the client.**
   - `readLookOptions` (`/home/user/simap/src/server/character-options/look-options.ts:45`) does not select `image_version`.
   - `WardrobeItemDto` / `ITEM_COLS` (`src/lib/wardrobe/types.ts:29`, `src/server/wardrobe/wardrobe.ts:24`) do not have it either.
   - The column already exists, so no migration is needed. The sheet route is `tier: "user"`, works for hidden items (D-H), answers 304 before Drive, and sends `private, no-cache`.
6. **The renderer draws everything from one image.** `paint.ts` `drawFrameOp` and `tintedFrame` read `atlas.image` together with `atlas.manifest.frames[key]` (`/home/user/simap/src/ui/roomlayout/paint.ts:31-51,162-185`). `PixelHead.tsx` and `PreviewCanvas.tsx` go through `tintedFrame`. `resolveCharacter` only needs a manifest, so a merged manifest is enough for it.
7. **Fallback is free on the map but not in previews and heads.**
   - On the map, a missing `avatar.top.<k>.*` falls back to `avatar.shirt.*` through `candidateKeys`. Face and headwear just draw nothing.
   - In previews and heads it is different: `previewOpsOfPose` and `headOpsOf` return `null` when anything is `missing` (`pixel-look-preview.ts:95-97,119-126`). So while a sheet loads, or after it fails, picker cards would show a grey placeholder and chat heads would be empty instead of the base look. That breaks AC 3.
8. **There is a precedent to copy.** `useCatalogImages` + `catalog-images.ts` (`/home/user/simap/src/ui/roomlayout/`) is a React-free store with injected `load/decode/create/revoke`. It does one fetch per `{id, imageVersion}`, uses a version-gated `source()` and an `onChange` counter, and is disposed on unmount. Device and map-item image versions already travel in the layout payload, so the map side already works this way.
9. **The GAME-023.1 consult** (`/home/user/simap/work/tickets/GAME-023.1/consult-frontend-developer.md:75-104`) already proposes `uploadedItemKey(id)` = `u-<uuid>`, a shared per-id sheet cache, and a `frameSource(atlas, overlays, key)` helper in `src/ui/roomlayout/`. It also flags the ordering hazard: never publish merged frames before their image has decoded.
10. **Template geometry is the same for `top` and `outfit`** (`BODY_ROWS`, `wardrobe-template.ts:21-26`). The client can therefore choose the sheet geometry from the layer (top/face/headwear) and does not need the slot on the wire.

### Recommendations
- **R-1, item key with the version in it (AC 1, AC 3, R6).**
  - Add a lib helper next to `itemKeyPrefix`: `uploadedItemKey(id, version)` → `u-<uuid>-<version>`, plus `parseUploadedItemKey`.
  - `fromRefs` uses `builtinKey ?? uploadedItemKey(id, imageVersion)` for top, outfit (pants as well), face and headwear (headwear still needs `hairMode`).
  - Add `imageVersion: number | null` to `LookOptions.items` and to `WardrobeItemDto`. On the server that means one extra column in `readLookOptions` and in `ITEM_COLS`. Both reads are already org-scoped (R6).
  - Why put the version in the key: the client never needs a request to find out it is stale, and "open maps show it at the next layout load" (VIS-07) comes free. A replaced sheet gets a new key, so tint caches are never stale.
  - Add a test that no builtin or seed key matches the `u-…` pattern.
  - Ask 023.1 to call the same helper. For a local draft it can pass `version = 0`, or keep `u-<uuid>`, as long as both tickets use one helper.
- **R-2, sheet loading layer (R1).**
  - In ui, a store `src/ui/roomlayout/wardrobe-sheets.ts`, React-free on the `catalog-images` pattern: keyed by `{id, version}`, one request in flight per key, at most 4 concurrent, `onChange` batched.
  - A hook `useWardrobeSheets(baseAtlas, looks)`. It gathers uploaded keys from the given looks with a pure lib `uploadedKeysOf(looks)`, loads them, and returns one merged `Atlas`.
  - Fetch through `useApiFetch` with a `getSheet(id)` added to a shared api module, not `ui/characters/wardrobe-api.ts`, which is admin-scoped.
  - Decode the blob into an image, check that its size equals `wardrobeTemplate(slot)`, read which cells are present from pixels, then call `sheetFrames(...)`.
  - Publish frames and image together, never one without the other.
  - Pure helpers stay in `src/lib/`: key, collect, merge, and the strip helper from R-4.
- **R-3, multi-atlas renderer without breaking paint tests.**
  - Recommended: the hook returns `Atlas & { sources?: ReadonlyMap<string, CanvasImageSource> }`. The manifest is base frames merged with the loaded sheet frames, and `sources` maps each overlay key to its sheet image.
  - Add one helper `frameSource(atlas, key) → { frame, image } | null` (base image when the key is not in `sources`). `tintedFrame` and `drawFrameOp` use it, and the tint WeakMap is keyed by the resolved image.
  - An atlas without `sources` behaves exactly as today, so existing paint, PixelHead and PreviewCanvas tests stay green.
  - Ask 023.1 to build its `PreviewCanvas` overlay on this helper rather than on a single-overlay prop, so there is one mechanism.
  - Rejected alternatives: a composite canvas (copies the whole `office.png` on every arrival and invalidates every tint), and an `overlays` prop on each painter (four copies of the same logic).
- **R-4, explicit fallback (AC 3).**
  - Add a pure lib `withLoadedItems(look, has: (key) => boolean)`. It sets an unloaded uploaded `top`/`pants` item to `null` (base layer) and an unloaded `face`/`headwear` to `null`. Apply it before `resolveCharacter`, `posePreview` and `headOpsOf` on every surface.
  - This turns "loading" and "failed" into the base look instead of a placeholder, an empty head or `missing` noise.
  - A failed `{id, version}` stays failed for the lifetime of the store (page mount). It is retried only for a new version or on the next page mount, never on a repaint or a poll.
- **R-5, wiring (AC 1, AC 2).**
  - Map: wrap `useAtlas` in `RoomMap` (room and `WalkLayer`) with the looks of the layout seats and walkers.
  - Check-in: in `CheckinPage`, wrap once with the looks of map, chat and mentions, so `PixelHead`, `ChatAvatar`, `MentionList` and the welcome card get the merged atlas through the props they already take.
  - Picker: `usePixelLook` wraps with the draft plus every offered uploaded item, and `offered()` also accepts rows with `imageVersion !== null`.
- **R-6, number of fetches.**
  - Per map load: the distinct uploaded `{id, version}` worn by occupants and walkers that the store does not hold yet. That is 0 on reloads and polls, and at most the org's uploaded item count, which is capped by `WARDROBE_LIMITS.perSlot` × 4.
  - Picker: up to all visible uploaded items, each one at most 64 KB.
  - Crossing pages is cheap: the browser revalidates with the ETag and gets a 304 without touching Drive.
- **R-7, tests (R5).**
  - Key encode and parse.
  - `fromRefs` emitting uploaded keys: top, outfit, face, and headwear with `hairMode`.
  - `withLoadedItems`.
  - The store: dedupe, version gate, failure stays failed, size mismatch counts as a failure, atomic publish.
  - `frameSource` choosing the right image.
  - `offered()` including uploaded rows.
  - A `readLookOptions` DB test for `imageVersion`.

### Risks
- **Server and DTO change:** about 10 source lines in `src/server/character-options/look-options.ts` and `src/server/wardrobe/wardrobe.ts`. That triggers the security reviewer (`src/server/`), and the tier stays Medium. No migration, no new route, no auth change. The version is a non-secret counter, already visible in the ETag.
- **Ordering hazard:** if merged frames are exposed before the image has decoded, sheet coordinates get cropped out of `office.png`. R-2 covers this with an atomic publish.
- **Fallback colour:** a non-recolourable uploaded top resolves with `colour = WHITE`, so while it loads the fallback base shirt is drawn white rather than in the member's shirt colour. This is minor, and I would accept it unless Ming objects.
- **Outfit pants (OQ-98):** an uploaded outfit is one sheet. If `sheetFrames` emits only `avatar.top.<k>.*`, the pants layer falls back to base `avatar.pants` in the pants colour, drawn underneath. The outfit then takes only the shirt tint, so its pants part does not take the pants colour.
- **Old-client window during a deploy:** a client on the old bundle draws uploaded items as base shirt or no face/headwear, and old previews and heads show a placeholder. This lasts only until reload.
- **Re-render churn:** each new merged atlas identity re-runs placement and paint. Batch `onChange`.
- **Dependency on 023.1:** if 023.1 ships the overlay as a single-overlay `PreviewCanvas` prop, or keeps sheet caching inside `ui/characters`, GAME-024 has to refactor it. That costs scope and creates a rebase hotspot.

### Open questions
1. **Server change or not.** Default: accept the small server and DTO change (R-1, version in the key). The lib-only alternative is a key `u-<uuid>` with ETag revalidation per layout load. It avoids the server touch, but needs a revalidation throttle because layout and chat reload on signals, and it gives up the `catalog-images` precedent.
2. **Heads have no acceptance criterion.** The Goal names chat and presence heads, but none of the ACs do. Default: add "Chat, @ list and welcome heads draw worn uploaded headwear and face" as AC 4. It is cheap once the check-in page wraps the atlas.
3. **Uploaded outfit pants recolour (OQ-98):** pants-colour part, or shirt tint only? Default: shirt tint only, with base pants underneath. The answer depends on what 023.1's `sheetFrames` emits for outfits.
4. **Should 023.1 adopt `frameSource`, the shared sheet store location and `uploadedItemKey(id, version)` now?** Default: yes. Pass this to the 023.1 planner in the same batch.

### Size
M is realistic only if 023.1 delivers four things: `sheetFrames`, cell-present detection, a shared `getSheet` and cache, and the generic `frameSource`.

Rough estimate: about 400 source lines (lib about 120, server about 10, store and hook about 170, paint about 30, wiring about 80) plus about 400 test lines. If 023.1 lands without those pieces, this is L.

**Default: one ticket, Size M**, maps + heads + picker, with a split line agreed in advance. If the plan estimate goes over about 600 source lines, split into:
- **GAME-024:** key, server column, lib helpers, store, `frameSource`, maps and check-in heads;
- **GAME-024.1:** the picker (`offered()` and previews). It only reuses the 024 layer.

Do not split heads away from maps: they share the check-in page wrapper.
