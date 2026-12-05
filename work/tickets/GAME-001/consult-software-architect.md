# Consult: software-architect (GAME-001, 2026-12-03)

## Findings
1. **The tint is spread across many files.** The frame op is `{type:"frame"; layer; key; tint: string|null} & Rect` (`src/lib/sprites/placement.ts:28`). `{key,tint}` comes from `avatarFrames`/`avatarWalkFrames` (`src/lib/sprites/avatar.ts:64,89`). It is used in `placement.ts:506-511`, `walk.ts:243-273` (`walkerOps`, which has its own walk→seated fallback), `small-world-scenes.ts:172`, `src/ui/portal/pixel-look-preview.ts:16`, and in `tintedFrame` called directly by `src/ui/checkin/PixelHead.tsx:27` and `src/ui/portal/LookPreview.tsx:34`, which bypass `drawFrameOp`. `idle.ts` only re-types `FrameOp`.
2. **Today's colouring.** `tintedFrame` (`src/ui/roomlayout/paint.ts:15-46`) multiplies a grey frame by one colour and caches per atlas in a `WeakMap<HTMLImageElement, Map>` keyed `key|hex`. The placeholder avatar art uses only greys `#e6e6e6`, `#bdbdbd` and `#8f8f8f` (`scripts/sprites/placeholders.mjs:94-126`).
3. **Every registry key is required.** `validateSpriteManifest` (`src/lib/validate/sprite-manifest.ts:46-53`) and `selfCheck` in `scripts/sprites/pack.mjs:191` reject a manifest that is missing any key in `keys.json`. So keys added to `keys.json` never reach the runtime fallback, and a `w` override or an optional cell can't exist today.
4. **Head anchor needs a new frame field.** `FRAME_FIELDS` (`sprite-manifest.ts:11`) refuses unknown frame fields. In `pack.mjs`, only the sprite-map path (`mapAnchor`, line 29/131) has a per-frame source; exported art has none.
5. **Layer alignment and the stored look.** All avatar layers today are full 32×32 cells drawn at the same origin, so "no head anchor" = `[0,0]` reproduces current output. `PixelLook`/`AvatarLook` have only skin, hair, shirt and style, and changing them would need a DB change, which is out of scope.

## Recommendations
- **R1 boundaries.**
  - New pure lib modules:
    - `src/lib/sprites/character.ts`: `characterOps` plus the fallback resolver.
    - `src/lib/sprites/palette.ts`: `rampFor(hex) → [light, mid, dark]` and `remapRgba(data: Uint8ClampedArray, index, ramp)`. This works on plain arrays with no canvas, which serves the "palette remap on an RGBA array" unit test.
  - Only `paint.ts` (ui) calls `getImageData`/`putImageData`. `pnpm check:layers` stays green.
- **Types.**
  - In `character.ts`:
    - `type Anim = "stand" | "walk" | "sit"`; GAME-002 widens it.
    - `type Pose = { anim: Anim; dir: Direction; frame: number }`.
    - `type CharacterLook = { skin; hair; style; top: {item, colour}|null; pants|null; face|null; headwear: {item, hairMode}|null; hand|null }` plus `fromAvatarLook(AvatarLook)`. No `PixelLook` change, no DB change.
  - `characterOps(look, pose, manifest)` returns `{slot, key, dx, dy, w, h, flip, tint}[]` relative to the character cell (the body frame `anchor` is already applied). Callers add the tile position, as `walkerOps` does now.
- **Frame op, additive only.** Add `flip?: boolean` to the frame `DrawOp`. Keep `tint: string|null` but redefine it as "the chosen colour; paint remaps the three index colours to `rampFor(tint)`". No caller breaks. `tintedFrame` keeps its signature with a new body, so `PixelHead` and `LookPreview` pick it up for free. The `.tint`-key branch (`paint.ts:140`) stays as it is.
  - Flip in `drawFrameOp`: compute `d = screenRect(...)` first, then `translate(d.left + d.width, d.top)`, `scale(-1, 1)`, draw at `0,0,d.width,d.height` inside `save`/`restore`. These are whole integers, so pixels stay crisp at every zoom.
- **No visual regression.** Make the three index colours exactly the placeholder greys, and define `rampFor(c)` as `c × grey/255`. With that ramp, a remapped placeholder is byte-identical to today's multiply. Real art can tune the ramp later in one function.
- **Head anchors.**
  - `sprite-map.json` gets `head?: [dx, dy]` in source pixels.
  - `pack.mjs` scales it by `m.scale` and writes it on the frame. Update `selfCheck`.
  - `SpriteFrame.head?: [number, number]` in `types.ts`.
  - The validator adds `"head"` to `FRAME_FIELDS`, checks it with `isPair(…, false)`, and allows it only on `avatar.body.*`.
  - Semantics: offset from the body frame's top-left to the head frame's top-left. Mirrored: `dx' = body.w − dx − head.w`; unit-test this. When absent, use `[0,0]`.
- **Optional keys.** Add `optional?: boolean` to `RegistryEntry`/`keys.json`. Missing-key checks skip optional keys, in both the TS validator and `pack.mjs`. `w` overrides and the new keys are optional, so the fallback chain is real. Keep the old `front`/`back` keys required; removing them is a later contract step. The resolver tries `sit.s`, then `front`.
- **Cache.** One `WeakMap<HTMLImageElement, Map<string, HTMLCanvasElement>>` keyed `key|tint`. Flip is not in the key; it is applied at draw time.
  - Wrap `getImageData` in try/catch. On a `SecurityError`, fall back to the multiply path so drawing never throws.
  - Add a simple size cap (e.g. 512 entries, clear when exceeded) for future free colours.
- **One PR.** Keep `avatarFrames`/`avatarWalkFrames`/`walkerOps` returning the same shapes as thin wrappers over `characterOps`. Unit tests use small fixture manifests, not `keys.json`. Placeholders only for direction-only head/hair keys plus `stand`/`sit` `n`/`e`/`s` body keys.

## Risks
- Requiring new keys without `optional` turns every missing art cell into a validator or pack failure, and the fallback can't be tested against a real manifest.
- Mirroring the body `anchor` x for frames narrower than 32 px needs the same mirror maths as the head; if not, mirrored `w` characters are offset by 1 px.
- A remap that is not exact-match (e.g. near-colour tolerance) will recolour outlines; use an exact RGB match and keep alpha.
- `tint` now means something else for avatar frames. Furniture frames with `tint: null` are unaffected, but this must be documented in the `DrawOp` JSDoc.
- Scope creep into the GAME-002 animation set: `type`/`blink` keys and timing, 4-step walk, seated draw order, reduced motion. Also defer hand props (SIM-089), wardrobe items and real shadow/face/headwear art (GAME-005 to GAME-007).

## Open questions
1. When the chain is exhausted for the body slot, should the "placeholder" be a `placeholder` `DrawOp` (grey square), or nothing? For other slots I suggest drawing nothing.
2. Should the head anchor be a point (e.g. neck centre, which needs a head-frame pivot) or a top-left offset as proposed? This affects GAME-005 art authoring.
3. Is the multiply-equivalent `rampFor` acceptable as the phase-1 "ramp derived from the chosen colour", with an HSL ramp deferred to the art tickets?
4. Should the old `front`/`back` registry keys and the 2-step walk keys remain required until GAME-002/005? I recommend yes.
