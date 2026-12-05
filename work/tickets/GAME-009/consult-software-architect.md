# Consult: software-architect (GAME-009, data and module design)

## Findings

1. **Two of the four visual goals already ship.**
   - **Monitor glow.** `placement.ts:136-160, 600-603` emits a `screen` op for each of a present seat's monitor rects. It is a flat `SCREEN_FILL` rect, and the code comments call it "tunable until dedicated monitor-on art exists". The signal is `art.presence[seatId] === "present"`, which comes from `RoomMap` → `drawPresence(presence, hidden)`. A character that is still walking in counts as away, so the glow starts when it sits down. No server call is needed, and nothing is recorded, so D78 holds. AC2 is already met in a flat form.
   - **Contact shadows.** These exist too, which corrects the frontend consult's claim that every entry has `shadow:false`. 40 `keys.json` entries have `shadow:true`, including `plant.*` and `chair.*`. For those, `placement.ts:535-544` emits a 4 px `shadow` op on the shadow layer filled with `rgba(32,42,58,.18)`, which is exactly style guide §4 (`#202a3a` at 18%, 3–4 px band). Characters also have `avatar.shadow`. So shadows need an audit at most (missing keys, maybe 1 px rounded ends), not new art.
2. **The manifest schema is strict in both places.**
   - `validateSpriteManifest` rejects unknown top-level fields, unknown frame fields (`FRAME_FIELDS`) and unknown keys (anything not in `keys.json`).
   - `pack.mjs` `buildManifest` writes only fixed fields, and `selfCheck` mirrors the validator.
   - `committed-atlas.test.ts` requires that `pack --keep-atlas` reproduces the committed atlas byte for byte. It also asserts that every non-sprite-map key is `placeholder` or `export`.
3. **`pack.mjs` puts a placeholder into the atlas for every registry key that has no art, including `optional` ones** (`resolveSources` line 178). If animation frames become plain optional keys, every missing frame turns into a grey box in the atlas and could end up animated.
4. **New registry keys leak into five places that list keys:**
   - `layout-editor/palette.ts:24`
   - `map-items/library.ts:25`
   - `sprites/device-sprites.ts:7` (device families)
   - `validate/layout.ts:79-83` (`spriteInfo`, which decides which sprites a stored layout may use)
   - `ui/mapItems/map-item-art.ts:54` (`spriteChoices`)

   For example, a key `device.monitor.s.on` would become a pickable device family and a valid layout fixture sprite. Directional handling (`key.slice(0,-2)` when `dir !== null`) would also break on suffixed keys.
5. **Art on hand:**
   - **Imersa:** none of the sheets are present here (`assets/art/sources/imersa-office/` is missing). Only the committed atlas crops exist: one monitor frame per direction, `plant.small`/`plant.large`, and `prop.mug`. Whether Imersa ships monitor on/off pairs cannot be checked here. The sprite-map note says `office_plant` ships "4 near-identical views", but those are rotations, not sway frames, and they also need the sheet.
   - **2dPig (CC0, committed):** has lit PC screens in a different style and scale. I see no on/off pairs, plant frames or steam.
   - **MetroCity:** characters only.
   - **Result:** every animation frame (plant sway, steam, a glow pulse) has to be made. The only Imersa pixels available here are inside `public/sprites/office.png`.
6. **Deriving new frames from the atlas is a trap.** `derive.mjs` will accept `src: public/sprites/office.png`, but those rects move on every repack because shelf packing changes once keys are added. `runDerive()` with no arguments re-runs every derive file, so a later run silently crops the wrong pixels. Committing Imersa-derived single-sprite PNGs under `assets/art/export|derived` also comes close to the "do not commit the asset files" rule in `sprite-map.json` `_doc`.
7. **Per-item millisecond phases break the 8 fps cap.** With `floor((now + phaseMs)/ms)`, ten plants on 125 ms each have their own boundaries, so the overlay could repaint about 80 times a second. That violates AC3 even though each item is under 8 fps.

## Recommendations

**R-A: data model (AC1)**
- **Declare in `keys.json` on the base entry**, which is the reviewed contract both pack and runtime already read:
  - `"states": { "on": "<variant key>" }`. Off is always the base key.
  - `"anim": { "mode": "replace" | "over", "frames": [<keys>], "ms": <int> }`.
- **Variant frames are registry entries with `"variantOf": "<base>"`** plus `optional: true`, the same `tiles`/`layer`, and `dir: null`. Names: `device.monitor.s.on`, `plant.large.sway.1`, `fx.steam.0..2` (the steam frames are variants of `prop.mug`).
- **Add one helper in `registry.ts`** (`isPlaceableKey` / `PLACEABLE_ENTRIES`) and use it at all five call sites in finding 4. Add a test that no variant key appears in the palette, library, device families, `spriteInfo` or `spriteChoices`.
- **Pack:**
  - Skip variant keys that have no art (no placeholders).
  - Copy `states`/`anim` into `office.json` `frames[base]` only when every referenced frame resolved to `map` or `export`.
  - Missing art therefore means the key draws as today, decided at pack time. This meets the spec wording "manifest entries may declare".
- **Types and validator** (`types.ts`: `SpriteFrame.states?`, `SpriteFrame.anim?`). Validator rules:
  - Referenced keys exist in `frames` and are variants of this base. Frame 0 of a `replace` anim may be the base itself.
  - No `states`/`anim` on variants (no nesting) or on `avatar.*`.
  - `frames.length` is 2..8.
  - `ms` is an integer, a multiple of 125, and at most 10000.
  - Mirror every rule in `selfCheck`.
  - A manifest without these fields must validate unchanged. Add a test that `buildDrawList` output is deep-equal to today's on the existing fixtures.

**R-B: pure frame picker in `src/lib/sprites/ambient.ts`, lib layer (AC3, AC4)**
- `AMBIENT_TICK_MS = 125`.
- `ambientIndex(n, ms, now, seed) = floor((floor(now/125) + seed % (n*k)) / k) % n`, where `k = ms/125`.
- The phase is a whole number of ticks taken from `fnv1a(item.id)`; seat monitors use `seatId` plus the device index. Every boundary then falls on one global 125 ms grid, so ambient causes at most 8 repaints a second however many items there are, and plants still sway out of sync.
- Also provide `ambientFrameKey(items, now)`, which changes only on a boundary (like `idleFrameKey`), and `ambientOn({ presenceView, reduced, failed })`, a copy of `idleOn`.
- Ambient runs only on the check-in (presence) view. Spec VIS-05 line 1339 says "On the check-in view map", which answers the frontend consult's open question.
- Make it an explicit opt-in `ambient` option on `buildDrawList`. The editor, thumbnails, sign-in scene and small world then stay static by construction (AC5).

**R-C: rendering split (consistent with the existing idle pattern)**
- **`states`:** handled in the static layer only. A presence change already rebuilds the list. If `frames[base].states.on` exists, emit that frame instead of the base and skip the `screen` rect; otherwise keep today's `screen` rect as the fallback. Reduced motion keeps the on state (it is a state, not motion).
- **`anim.mode: "over"`** (steam, glow pulse): the base stays in the static layer and the overlay draws the extra frame at the base's anchor. Nothing has to be erased.
- **`anim.mode: "replace"`** (plant sway): when ambient is on, the item moves out of the static list onto the overlay, as `idle: true` already does for seated characters. Under reduced motion or overlay failure it stays static at its base frame.
- Draw ambient before the idle characters and walkers. Walkers already draw over all static furniture, so this adds no new z-order problem.

**R-D: minimal art set, and a split proposal**
- **Ship the mechanism plus art made without Imersa pixels:**
  - Steam: `fx.steam.0..2`, about 8×10, painted in the palette with the derive `paint` step. Crop any committed sheet, apply `clear`, then `paint`, and export.
  - Monitor on: keep the `screen` rect, and test the `states.on` path with fixture manifests.
- **Plant sway:** either
  - (a) make it a pack-time variant: a sprite-map `variants` section `{ "plant.large.sway.1": { "from": "plant.large", "steps": [{ "shift": … }] } }` that pack applies to the resolved base pixels (sheet or kept atlas). That needs no committed Imersa crops and nothing goes stale. Move `applyStep` into `scripts/sprites/steps.mjs` first, because `derive.mjs` already imports `pack.mjs`, so pack importing derive would create a cycle. Or
  - (b) leave plant sway as a follow-up ticket.

  Option (a) also requires updating `committed-atlas.test.ts`, either with a new `meta.sources` value or by treating variant keys as `map`.
- **Proposed split:** the mechanism plus steam is enough for this ticket. Plants via (a) fit if the M budget allows; otherwise use (b).

## Risks
- **Deploy skew:** an old client's strict validator rejects new keys and fields in a freshly fetched `office.json`. Earlier GAME tickets that added keys had the same exposure; accept it and note it in the plan.
- **Atlas churn:** new frames repack every coordinate, which makes the `office.png`/`office.json` diff large. Reviewers should check that the `--keep-atlas` byte-for-byte test still passes after the recommit.
- **Variant keys:** if the `isPlaceableKey` filter misses a call site, frame keys become storable layout sprites (persisted data that depends on frame names). This is High-impact; test every enumerator.
- **Admin art overrides and custom art:** ambient must follow the resolved frame key (`setMapItemArt` may remap `plant.large` → `plant.small`). Custom image and placeholder art must never animate.
- **Combined repaint rate:** idle blink (150 ms) and typing (250 ms) are off the 125 ms grid, so the overlay's total repaint rate can exceed 8 a second even when ambient alone does not.
- **CPU:** this is dominated by the full overlay clear at high zoom, not by sprite count. Measure with 8 walkers; a dirty bounding box is optional.

## Open questions (for Ming)
1. Is the 8 fps cap only for ambient, or for the whole overlay including blink and typing? I recommend ambient only, and putting idle on the 125 ms grid later.
2. Licence: may Imersa-derived variant pixels live only inside the atlas, as option (a) does? Or should all animation art be original paint?
3. Plant sway in this ticket (pack-time shift) or a follow-up?
4. Under reduced motion, should steam disappear or show frame 0? I recommend disappear; the monitor on state stays.
5. Contact shadows: keep today's rects as they are (my recommendation), or refine their shape?

Files: /home/user/simap/src/lib/sprites/keys.json, /home/user/simap/src/lib/sprites/registry.ts, /home/user/simap/src/lib/sprites/types.ts, /home/user/simap/src/lib/validate/sprite-manifest.ts, /home/user/simap/scripts/sprites/pack.mjs (lines 135-179, 214-260), /home/user/simap/scripts/sprites/derive.mjs, /home/user/simap/scripts/sprites/committed-atlas.test.ts, /home/user/simap/src/lib/sprites/placement.ts (136-160, 504-604), /home/user/simap/src/lib/layout-editor/palette.ts, /home/user/simap/src/lib/map-items/library.ts, /home/user/simap/src/lib/sprites/device-sprites.ts, /home/user/simap/src/lib/validate/layout.ts, /home/user/simap/src/ui/mapItems/map-item-art.ts, /home/user/simap/assets/art/sprite-map.json, /home/user/simap/docs/spec-v1.md (VIS-05, lines 1336-1347), /home/user/simap/work/tickets/GAME-009/consult-frontend-developer.md
