# Consult: frontend-developer (GAME-001, 2026-12-03)

## Findings

- Tint path today: `tintedFrame` in `/home/user/simap/src/ui/roomlayout/paint.ts` does multiply, then `destination-in`, cached in a `WeakMap<HTMLImageElement, Map<"key|hex", canvas>>`. The cache is uncapped and never invalidated. It is keyed by atlas image, so an atlas reload drops it.
- `drawFrameOp` draws `screenRect(...)` boxes. These are whole-pixel (`Math.round` edges, `/home/user/simap/src/lib/sprites/zoom.ts:43`), so scaling is nearest-neighbour and tiles share edges. The `.tint` keys are special-cased with `TINT_ALPHA`; leave that branch alone.
- Other users of tints:
  - `/home/user/simap/src/ui/checkin/PixelHead.tsx` calls `tintedFrame` directly.
  - `/home/user/simap/src/ui/portal/pixel-look-preview.ts` and `/home/user/simap/src/lib/sprites/small-world-scenes.ts:172-182` copy `f.tint` into ops.
  - `/home/user/simap/src/lib/sprites/walk.ts:243-270` (`walkerOps`) does the same, and falls back per layer to the seated frame when a walk key is missing.
  - `/home/user/simap/src/lib/sprites/placement.ts:506-511` emits ops from `avatarFrames`.
- Tests that will break and need updating:
  - `paint.test.ts:289` asserts the composite sequence `multiply`, `destination-in`, `source-over`.
  - `avatar.test.ts:72,96` and `walk.test.ts:346-366` assert the `{key, tint}` shape and key order.
- The frame op is `{layer, key, tint, x, y, w, h}` (`placement.ts:28`). `x` and `y` come from tile*TILE plus `frame.anchor`.

## Recommendations

1. Flip, pixel-aligned (AC4).
   - Compute `d = screenRect(...)` as today.
   - Draw the flip inside that box: `ctx.save(); ctx.translate(d.left + d.width, d.top); ctx.scale(-1, 1); drawImage(src, 0, 0, w, h, 0, 0, d.width, d.height); ctx.restore()`.
   - The translate is an integer and the scale is exactly -1, so no sub-pixel resampling is introduced. Never flip in room space and then round.
   - Mirror the op position and the head anchor (`dx` becomes `-dx`, or `w - dx`) in `character.ts`, not in paint. Pick one pivot and unit-test it.
   - Add `flip?: boolean` to the frame op. Defaulting to false keeps existing op snapshots equal.
2. Palette remap (AC3).
   - Replace multiply with `getImageData` on the frame rect only, copied to a scratch canvas. Do not read the whole atlas.
   - Remap the exact RGB of the three index colours (alpha > 0) to a ramp (dark, base, light) derived from the chosen hex. Leave all other pixels untouched.
   - Put the pure `remapPixels(data: Uint8ClampedArray, idx, ramp)` and `rampFor(hex)` in `src/lib/sprites/`. Keep the canvas I/O in `paint.ts`.
   - Cache key: `${frameKey}|${ramp hexes}`, per atlas image. Keying on the ramp lets equal ramps share an entry.
   - Cap with an LRU (a `Map` re-inserted on hit), for example 512 entries or about 8 MB (w*h*4).
   - Invalidation is automatic through the WeakMap on the image.
   - Same-origin: `/sprites/office.png` is same-origin, so no `crossOrigin` is needed. Wrap `getImageData` in try/catch and fall back to the unremapped frame, so it never throws (AC5). Use `willReadFrequently: true` on the scratch context.
   - Export one shared remapped-frame function and move `PixelHead` onto it.
3. Visual parity (AC6).
   - Redraw the placeholders in `scripts/sprites/placeholders.mjs` with exactly the three index colours.
   - Choose the ramp so that base maps to the chosen hex and the dark and light entries reproduce the old multiply shades.
   - Compare one placeholder frame against the old multiply output within a small tolerance.
   - Keep the old `avatar.body.front` and similar keys, or alias them to `sit.s`/`sit.n`, and keep `keys.json` and `walkFrameKeys` consistent.
   - Keep `avatarFrames` returning the same keys and order, with `tint` retained as a compatibility field.
4. Wrappers: `avatarFrames`/`avatarWalkFrames` call `characterOps` and map back to `{key, tint}`. Keep the `walkerOps` per-layer fallback, or fold it into the fallback chain.
5. Types and validator: add `head?: [number, number]` to `SpriteFrame` in `src/lib/sprites/types.ts`. Validate it as two finite integers in `src/lib/validate/sprite-manifest.ts`. Make `scripts/sprites/pack.mjs` copy it.

## Testable in Vitest without a real canvas
- Layer order, anchors, mirroring (including the `w` override), fallback chain, hair mode and alias keys are pure functions in `character.ts`.
- `remapPixels` and `rampFor` run on a plain `Uint8ClampedArray`.
- LRU logic runs with an injected `createCanvas` and fake context.
- The existing ctx-call-recording style in `paint.test.ts` can assert `translate(d.left+d.width, d.top)` and `scale(-1,1)` with integer arguments at zooms 1.0, 1.3 and 2.5.
- Validator and pack output (`head`) can be checked on plain objects.

## Risks
- A wrong mirror pivot shifts the `w` figure by a pixel or more relative to `e`. Mitigate with a test on op `x`.
- `getImageData` forces a readback. A cold cache stalls the first paint, so the cap must exceed the on-screen working set.
- A tainted canvas or restricted browser mode must degrade quietly.
- Exact-match index colours break if the atlas is ever resampled or colour-managed. Keep the pack lossless and smoothing off.
- Changing the op shape or wrappers breaks the existing tint-string tests listed above.

## Open questions
- Flip pivot: the frame's own box centre or the tile centre? Anchors must be defined symmetrically.
- What is the ramp derivation formula, and do skin, hair and top share it?
- Should the multiply fallback remain when `getImageData` fails?
- Is the LRU cap per atlas or global?
