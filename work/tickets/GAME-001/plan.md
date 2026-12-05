Status: READY

# Plan — GAME-001: Character renderer core: layers, head anchors, palette remap, mirroring, fallback

Track GAME (D142): branch `ticket/GAME-001` from `origin/feature/change-game-ui`; diff base and PR base
`origin/feature/change-game-ui` (not `main`). No High path is touched (gate `none`).

## Scope summary
Spec `docs/spec-v1.md` VIS-01 (lines 1267-1286), quoted:
- "A character is drawn from layers, bottom to top: shadow → body (skin) → pants and shoes → top / outfit → head
  (skin) → face → hair → headwear → hand prop. An empty slot draws nothing."
- "Head split: body frames exist per pose (skin arms and hands); head, face, hair and headwear exist per direction
  only. Each body frame declares a head anchor `(dx, dy)` in the manifest; the renderer attaches the head layers there."
- "Three-tone colouring: a recolourable layer is drawn in three index colours (light, mid, dark), which the renderer
  remaps to a ramp derived from the chosen colour. Pixels in any other colour (outline, fixed details) keep their
  colour. This replaces today's flat tints."
- "Mirroring: a `w` frame is the mirrored `e` frame unless the manifest has a `w` override for that frame (D134)."
- "Fallback: a layer or item with no frame for an animation or direction draws the base layer's frame for it, so
  adding an animation later never breaks an item; a missing base frame falls back to `stand`, then to the placeholder."
- "Headwear sets the hair mode `full | trim | hidden`. `trim` draws the hair style's trim variant (top rows cut); a
  style with no trim variant draws as `hidden`."
- "Keys follow today's pattern (`avatar.body.sit.e`, `avatar.body.walk.e.0`, `avatar.body.type.s.1`, `avatar.head.e`,
  `avatar.hair.<style>.e`); the old `front`/`back` keys alias `sit.s`/`sit.n`. Swapping art stays atlas + manifest
  only. No DB change in phases 1–3."
- "Unit tests cover layer order, anchor maths, palette remap, mirroring and fallback (pure lib code)."
- VIS constraints (line 1257): "Canvas 2D in `src/lib/sprites` and `src/ui/roomlayout`; no game engine or new
  rendering library (D41)."

Decisions: D134 ("the west view is the mirrored east view by default, with a per-frame override in the manifest");
D143 / OQ-98 ("top/outfit take the member's shirt and pants colours; headwear and face not recolourable"); D142 (track).

Ticket scope (ticket.md "Scope"): `characterOps(look, pose, manifest)` in slot order; optional `head: [dx, dy]` in
`sprite-map.json` copied by the pack, accepted by `SpriteFrame` and the validator; frame op gains `flip` and a
palette-remap paint; fallback chain "item pose key → item base pose → base layer → `stand` → placeholder", `w` = mirrored
`e` unless a `w` key exists; hair mode; `avatarFrames`/`avatarWalkFrames` become thin wrappers, `front`/`back` alias
`sit.s`/`sit.n`, placeholders for the new keys.

Out of this plan (VIS-02 / GAME-002): `type`/`blink`, 4-frame walk, timing, seat pose per chair direction, seated draw
order, reduced motion. Real art (GAME-005 to GAME-007), hand props (SIM-089), DB/look changes.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Layers draw in the VIS-01 order; an empty slot draws nothing. | `pnpm test`: `src/lib/sprites/character.test.ts › draws slots in VIS-01 order` and `› an empty slot or a slot with no frame draws nothing` |
| 2 | Head, face, hair and headwear are placed at the body frame's head anchor. | `character.test.ts › head layers sit at body top-left + head anchor`, `› no head anchor keeps each layer's own anchor (today's full-cell art)`; validator/pack tests for `head` (`sprite-manifest.test.ts`, `pack.test.ts`) |
| 3 | A recolourable layer's three index colours are remapped to a ramp derived from the chosen colour; other colours are unchanged. | `src/lib/sprites/palette.test.ts › remapRgba ...` (RGBA array, outline and alpha kept), `› rampFor ...`; `src/ui/roomlayout/paint.test.ts › tintedFrame remaps via getImageData/putImageData` and fallback tests; `character.test.ts › tints: skin/hair/shirt on recolourable slots, null on face/headwear/shadow/hand` |
| 4 | A `w` frame is the mirrored `e` frame unless a `w` override exists, and stays pixel-aligned at every zoom. | `character.test.ts › w mirrors e (flip, x = 32 − x − w)`, `› a w override wins`, `› mirrored head anchor`; `paint.test.ts › a flipped op draws inside its whole-pixel screenRect at 1, 1.3 and 2.5` (integer `translate`, `scale(-1, 1)`, dest `0,0,d.width,d.height`, save/restore balanced) |
| 5 | A missing frame follows the fallback chain and never throws. | `character.test.ts › fallback chain ...` cases (item pose → item base pose → base pose → alias → base stand → legacy view → nothing + `missing`), `› an empty manifest returns no ops and never throws`; `paint.test.ts › getImageData throwing falls back to multiply without throwing` |
| 6 | Existing maps render as before with placeholder art (no visual regression in `/dev/roommap`). | `character.test.ts › with the committed manifest the wrappers return today's keys, tints and positions` (every view, every walk dir/step, every style, no flip); existing `placement.test.ts`, `walk.test.ts`, `small-world-scenes.test.ts`, `pixel-look-preview.test.ts`, `LookStage.test.tsx`, `PixelLookPicker.test.tsx`, `paint.test.ts` stay green (only the signature/expectation updates listed below); `palette.test.ts › rampFor equals the old multiply on the placeholder greys`; `git diff --stat origin/feature/change-game-ui -- public/sprites` is empty. Manual local run: `pnpm dev`, open `/dev/roommap` and the check-in map, compare with the base branch (see Assumption A2 on the outline tone). |

All checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- Open `/dev/roommap` and the check-in map in a real browser on `feature/change-game-ui`: characters (seated, walking
  in all four directions, previews in the look picker and the check-in head) look as before. The one intended change is
  the 1 px outline of avatar layers: it now keeps its fixed colour `#2a3140` instead of being multiplied by the
  skin/hair/shirt colour (VIS-01 "Pixels in any other colour (outline, fixed details) keep their colour"). Confirm this
  is acceptable (Assumption A2).
- Optional, not needed for this ticket: on the machine that has the git-ignored Imersa sheets, `pnpm sprites:pack` now
  also packs placeholders for the new optional keys (identical pixels to the legacy keys). GAME-005 repacks anyway.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/character.ts` | new: types `Slot`, `Anim`, `Pose`, `HairMode`, `CharacterLook`, `CharacterOp`; `fromAvatarLook`, `viewPose`, `candidateKeys` (fallback resolver), `resolveCharacter`, `characterOps`, `toFrameOps` | the renderer core (AC1-AC5) | no |
| `src/lib/sprites/character.test.ts` | new: unit tests below | R5 | no |
| `src/lib/sprites/palette.ts` | new: `INDEX_COLOURS`, `parseHex`, `rampFor`, `remapRgba` (pure, no canvas) | AC3 | no |
| `src/lib/sprites/palette.test.ts` | new | R5 | no |
| `src/lib/sprites/avatar.ts` | `avatarFrames(look, view, manifest)` and `avatarWalkFrames(look, pose, manifest)` become wrappers over `characterOps` (lines 63-99) | ticket scope "thin wrappers" | no |
| `src/lib/sprites/avatar.test.ts` | lines 70-97: pass the committed manifest, compare `{key, tint}` of the result | signature change | no |
| `src/lib/sprites/placement.ts` | `DrawOp` frame member gains `flip?: boolean` + JSDoc for `tint` (line 28); seated avatar loop (lines 499-516) uses `avatarFrames(..., manifest)` + `toFrameOps` | AC4, AC6 | no |
| `src/lib/sprites/placement.test.ts` | only if a key/shape expectation changes (expected: none, keys stay legacy with the committed atlas) | — | no |
| `src/lib/sprites/walk.ts` | `walkerOps` (lines 242-273) uses `characterOps` (its own walk→seated fallback is now the chain's legacy step) | ticket scope | no |
| `src/lib/sprites/walk.test.ts` | lines 345-368: pass the manifest to `avatarFrames`/`avatarWalkFrames`; expectations unchanged | signature change | no |
| `src/lib/sprites/small-world-scenes.ts` | `standingAvatarOps` (lines 163-190) uses the wrapper; `missing` from `resolveCharacter` | wrapper change | no |
| `src/lib/sprites/small-world-scenes.test.ts` | lines 135-139: delete every `avatar.shirt.*` frame the chain could use; expect `unknown` = `["avatar.shirt.sit.s"]` | fallback chain now finds aliases | no |
| `src/lib/sprites/types.ts` | `SpriteFrame.head?: [number, number]` (JSDoc: offset from the body frame's top-left to the head layers' top-left, `avatar.body.*` only); `RegistryEntry.optional?: boolean` | AC2, optional keys | no |
| `src/lib/sprites/registry.ts` | add `REQUIRED_FRAME_KEYS` (registry keys without `optional`), keep `FRAME_KEYS` = all keys | optional keys | no |
| `src/lib/sprites/keys.json` | add 21 optional keys (`dir: null`, `layer: "avatar"`, `group: "avatar"`, `tiles: null`, `blocks: false`, `shadow: false`, `optional: true`): `avatar.body.{sit,stand}.{n,e,s}`, `avatar.shirt.{sit,stand}.{n,e,s}`, `avatar.hair.{1,2,3}.{n,e,s}` | ticket "placeholders for the new keys" | no |
| `src/lib/validate/sprite-manifest.ts` | `FRAME_FIELDS` + `"head"` (line 11); require only `REQUIRED_FRAME_KEYS` (lines 46-53); `head` must be a pair of integers and only on `avatar.body.*` keys | AC2, optional keys | no |
| `src/lib/validate/sprite-manifest.test.ts` | new cases below | R5 | no |
| `scripts/sprites/pack.mjs` | `Entry` typedef + `optional`; map items carry `head` scaled by `m.scale` (line 131); `buildManifest` writes `head` only when present (after `anchor`, lines 169-177); `selfCheck` (lines 189-200) skips optional keys for "missing" and applies the `head` rule | AC2 | no |
| `scripts/sprites/placeholders.mjs` | avatar drawer (lines 417-451) handles the new keys with exactly the legacy pixels (see Approach 7) | placeholders for the new keys | no |
| `scripts/sprites/pack.test.ts` | new cases below | R5 | no |
| `scripts/sprites/committed-atlas.test.ts` | line 17-19: "every required key present, every key in the registry" instead of "keys equal the registry" | committed atlas has no optional keys | no |
| `scripts/sprites/registry.test.ts` | new case: optional keys are exactly the 21 listed, all `dir: null`, `layer: "avatar"` | guard the key set | no |
| `assets/art/sprite-map.json` | one `_doc` line describing `head` (source px, offset from the body rect's top-left; `avatar.body.*` only) | document the new field | no |
| `src/ui/roomlayout/paint.ts` | `tintedFrame(atlas, key, hex: string \| null, createCanvas)` keeps its name, new body: remap via `getImageData`/`putImageData` with `rampFor`, multiply fallback, plain copy for `null`, LRU cap; `drawFrameOp` draws `flip` ops | AC3, AC4 | no |
| `src/ui/roomlayout/paint.test.ts` | new cases below; the existing `tintedFrame` test (lines 281-295) stays as is (the fake `getImageData` returns `undefined`, so it exercises the multiply fallback) | R5 | no |
| `src/ui/portal/pixel-look-preview.ts` | `previewOps` uses `avatarFrames(..., manifest)`; box from `dx/dy`; `PreviewOp.tint: string \| null`; returns null when `missing` is non-empty | wrapper change | no |

Not touched: `PixelHead.tsx`, `LookPreview.tsx` (they call `tintedFrame`, whose signature only widens), `idle.ts`,
`public/sprites/office.png|json` (see Approach 9), any DB/API file.

## Data model / migration
None. `AvatarLook`/`PixelLook` and `members.pixel_look` are unchanged (VIS-01 "No DB change in phases 1–3").

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `character.test.ts › draws slots in VIS-01 order` (fixture manifest with a frame for every slot, look with every slot set → slots `shadow, body, pants, top, head, face, hair, headwear, hand`) | AC1 |
| `character.test.ts › an empty slot or a slot with no frame draws nothing` (pants/face/headwear/hand null → no op; head with no `avatar.head.*` frame → no op, not in `missing`) | AC1 |
| `character.test.ts › head layers sit at body top-left + head anchor` (body `avatar.body.sit.s` anchor `[2,1]`, w 24, `head: [5,-3]`; head/face/hair/headwear ops all at `dx 7, dy -2`, their own anchors ignored) | AC2 |
| `character.test.ts › no head anchor keeps each layer's own anchor (today's full-cell art)` | AC2, AC6 |
| `character.test.ts › w mirrors e (flip, x = 32 − x − w)` (only `.e` frames; pose `walk w 1` → key `walk.e.1`, `flip: true`, body anchor `[2,2]` w 24 → `dx 6`) | AC4 |
| `character.test.ts › mirrored head anchor` (same body, `head: [6,1]`, hair e w 12 → e: hair `dx 8`; w: body `dx 6`, hair `dx 12`, both flipped) | AC2, AC4 |
| `character.test.ts › a w override wins` (body `walk.w.1` present → no `flip`; hair `.e` only → hair flipped and placed at the w body's `anchor + head`) | AC4 |
| `character.test.ts › fallback chain: item pose → item base pose → base pose → base stand` (top item `avatar.top.tee.*`, frames removed one by one) | AC5 |
| `character.test.ts › sit.s/sit.n alias front/back; new key wins when present` | AC5, AC6 |
| `character.test.ts › walk key missing falls back to stand, then to today's seated view (front, back for n)` | AC5, AC6 |
| `character.test.ts › direction-only hair: dir key → legacy walk key → front/back` | AC5, AC6 |
| `character.test.ts › exhausted body chain: no body op, missing = ["avatar.body.sit.s"], no throw` | AC5 |
| `character.test.ts › an empty manifest returns no ops and never throws` | AC5 |
| `character.test.ts › hair mode: full draws hair, trim draws the trim key, trim without a trim key draws no hair (not missing), hidden draws no hair` | ticket hair mode |
| `character.test.ts › tints: skin on body/head, hair on hair, shirt on top, pants colour on pants; null on shadow/face/headwear/hand` | AC3 |
| `character.test.ts › with the committed manifest the wrappers return today's keys, tints and positions` (reads `public/sprites/office.json`; for views front/back, every `WALK_DIRS` × `WALK_STEPS`, every `HAIR_STYLES`: keys equal the legacy strings `avatar.body.<v>`, `avatar.shirt.<v>`, `avatar.hair.<s>.<v>` / `...walk.<d>.<k>`, `dx/dy` = frame anchor, no `flip`) | AC6 |
| `palette.test.ts › rampFor("#ffffff") is the index colours; rampFor("#000000") is black; invalid hex → null` | AC3 |
| `palette.test.ts › rampFor equals the old multiply on the placeholder greys` (for every `SKIN_RAMP`, `HAIR_RAMP`, `SHIRT_RAMP` colour: `round(c × g / 255)` per channel, g in `e6, bd, 8f`) | AC3, AC6 |
| `palette.test.ts › remapRgba remaps exact index RGB only, keeps alpha, leaves outline/other colours and transparent pixels` | AC3 |
| `paint.test.ts › tintedFrame remaps via getImageData/putImageData` (fake ctx returns `{ data }` with index + outline pixels; `putImageData` gets remapped data; no `multiply` composite; context requested with `willReadFrequently: true`) | AC3 |
| `paint.test.ts › getImageData throwing falls back to multiply without throwing` | AC3, AC5 |
| `paint.test.ts › a null tint returns the plain frame, no getImageData, no composite` | AC3 |
| `paint.test.ts › the recolour cache is per atlas and capped (LRU, TINT_CACHE_CAP)` (cap+1 distinct hexes evicts the oldest; a hit refreshes recency) | risk: unbounded cache |
| `paint.test.ts › a flipped op draws inside its whole-pixel screenRect at 1, 1.3 and 2.5` | AC4 |
| `sprite-manifest.test.ts › optional keys may be absent or present` | optional keys |
| `sprite-manifest.test.ts › head is accepted on avatar.body.*, refused elsewhere and when not a pair of integers` | AC2 |
| `pack.test.ts › a sprite-map head is scaled by m.scale and written on the frame; frames without head have no head field` | AC2 |
| `pack.test.ts › placeholders for the new optional keys equal the legacy pixels` (pack a temp root with no sheets; crop and compare: `body.sit.s`≡`body.front`, `body.sit.n`≡`body.back`, `shirt.sit.s`≡`shirt.front`, `hair.<s>.s`≡`hair.<s>.front`, `hair.<s>.n`≡`hair.<s>.back`, `hair.<s>.e`≡`hair.<s>.walk.e.0`) | AC6, placeholders |
| `pack.test.ts › packs placeholders only when sheets are missing` (existing, line 139-153: expected keys stay `FRAME_KEYS`, since the pack draws every key) | regression |
| `committed-atlas.test.ts › committed manifest has every required key and only registry keys` | optional keys |
| `registry.test.ts › optional keys are exactly the 21 VIS-01 keys, dir null, layer avatar` | key set |

No bug ticket; no regression test required beyond the AC6 tests.

## Approach
1. **`palette.ts` (lib, pure).** `INDEX_COLOURS` = light `#e6e6e6`, mid `#bdbdbd`, dark `#8f8f8f` (exactly the
   placeholder greys, `placeholders.mjs:94-126, 425-449`). `type Rgb = [number, number, number]`. `parseHex` accepts
   `#rrggbb` (case-insensitive) only. `rampFor(hex): [Rgb, Rgb, Rgb] | null` = each index grey `g`, per channel
   `Math.round(c × g / 255)` (the multiply-equivalent ramp, Assumption A3). `remapRgba(data, from, to): number`: for
   each pixel with alpha > 0 whose RGB exactly equals `from[i]`, write `to[i]` RGB, keep alpha; returns the count.
2. **`character.ts` (lib, pure).** Types:
   - `Slot = "shadow" | "body" | "pants" | "top" | "head" | "face" | "hair" | "headwear" | "hand"`, `SLOTS` in VIS-01
     order. `Anim = "stand" | "walk" | "sit"` (GAME-002 widens). `Pose = { anim; dir: Direction; frame: number }`.
     `HairMode = "full" | "trim" | "hidden"`.
   - `CharacterLook = { skin; hair; style: number; top: { item: string | null; colour: string } | null; pants: { item:
     string | null; colour: string } | null; face: string | null; headwear: { item: string; hairMode: HairMode } | null;
     hand: string | null }`. `fromAvatarLook(l)` → `top: { item: null, colour: l.shirt }`, everything else null.
   - `CharacterOp = { slot; key; dx; dy; w; h; flip: boolean; tint: string | null }` relative to the 32 px cell
     (`manifest.tile`; do not import `TILE` from `placement.ts`, which would make a runtime import cycle).
   - `viewPose(view)`: `front` → `{ anim: "sit", dir: "s", frame: 0 }`, `back` → `sit n`.
   Key builders: pose suffix = `walk.<dir>.<frame>` for `walk`, else `<anim>.<dir>`. Base pose of `walk` and `sit` is
   `stand.<dir>`; `stand` has none.
   Candidate order per slot (each entry with dir `w` expands to `[w key, e key + flip]`; first key in the manifest wins):
   - Pose slots body / pants / top / hand (prefix: item `avatar.top.<item>`, `avatar.pants.<item>`,
     `avatar.hand.<item>`; base `avatar.body`, `avatar.shirt` for top, `avatar.pants`; hand has no base):
     item pose key → item base pose → base pose key → alias (`sit.s` → `<base>.front`, `sit.n` → `<base>.back`) →
     base `stand.<dir>` → legacy view `<base>.back` if dir is `n`, else `<base>.front` (today's `walkerOps` fallback,
     `walk.ts:257-258`) → nothing.
   - Direction-only slots: head `avatar.head.<dir>`; face `avatar.face.<item>.<dir>`; headwear
     `avatar.headwear.<item>.<dir>`; hair `avatar.hair.<style>.<dir>` → legacy pose key `avatar.hair.<style>.walk.<dir>.<frame>`
     (walk only) → legacy view `.front`/`.back`. Hair mode `trim` uses only `avatar.hair.<style>.trim.<dir>` (no
     legacy steps); none found → no hair (= `hidden`, not missing); `hidden` → no hair op.
   - Shadow: `avatar.shadow` only (no keys exist yet → nothing).
   Placement: pose slots and shadow at their own `anchor` (`dx = flip ? tile − anchor.x − w : anchor.x`). Head-group slots
   (head, face, hair, headwear): when the drawn body frame has `head`, top-left = body top-left + `head`, their own
   anchor ignored; when the body is flipped, `dx = tile − (bodyAnchorX_e + head.x) − layer.w` (mirror of the e
   position; equals architect's `body.w − dx − head.w` relative to the body); when the body has no `head` (or no body),
   they use their own anchor like pose slots (today's full-cell art, Assumption A4).
   Tints: body/head `skin`; hair `hair`; top `top.colour`; pants `pants.colour`; shadow/face/headwear/hand `null`.
   `resolveCharacter(look, pose, manifest) → { ops, missing }`: `missing` holds the first candidate key of each
   requested slot that resolved to nothing (body always; top/pants/face/headwear/hand when set; hair unless hidden or
   trim). `characterOps = resolveCharacter(...).ops`. Never throws (a manifest without `frames` → empty result).
   `toFrameOps(ops, px, py)` → `Extract<DrawOp, {type:"frame"}>[]` with `layer: "avatar"`, `x = px + dx`, `y = py + dy`,
   and `flip: true` only when flipped (omitted otherwise, so existing `toEqual` op snapshots hold). Type-only import of
   `DrawOp` from `./placement`.
3. **Wrappers.** `avatarFrames(look, view, manifest)` = `characterOps(fromAvatarLook(look), viewPose(view), manifest)`;
   `avatarWalkFrames(look, pose, manifest)` with `{ anim: "walk", dir: pose.dir, frame: pose.step }`.
   `walkFrameKeys`, `avatarView`, `facingView`, `walkDir`, ramps unchanged. Seats facing `e`/`w` keep the `front` view
   (pose `sit s`): seat poses per chair direction are GAME-002.
4. **Callers.** `placement.ts:499-516`: build ops with `toFrameOps(avatarFrames(look, avatar, manifest), s.chairX *
   TILE, s.chairY * TILE)`, emit them or push them to `idleOps` (keep the `bounds` union). `walk.ts walkerOps`:
   `toFrameOps(characterOps(fromAvatarLook(look), walk ? walkPose : viewPose(view), manifest), Math.round(x * TILE),
   Math.round(y * TILE) - bob)`. `small-world-scenes.ts standingAvatarOps` and `pixel-look-preview.ts previewOps` use
   `resolveCharacter` so `missing` keeps its meaning. `DrawOp` frame JSDoc: `tint` = the chosen colour, paint remaps the
   three index colours to `rampFor(tint)`; `flip` = draw mirrored inside the op box.
5. **`paint.ts` (ui).** `tintedFrame(atlas, key, hex: string | null, createCanvas)`: per-atlas `WeakMap` cache keyed
   `key|hex` (`""` for null), LRU via delete + re-set on hit, evict the oldest beyond exported `TINT_CACHE_CAP = 512`.
   New canvas `frame.w × frame.h`, `getContext("2d", { willReadFrequently: true })`, smoothing off, draw the frame; if
   `hex` and `rampFor(hex)`: `try { const img = ctx.getImageData(0, 0, w, h); if (!img?.data) throw …; remapRgba(img.data,
   INDEX, ramp); ctx.putImageData(img, 0, 0) } catch { multiply + destination-in + source-over as today }`. `null` or an
   invalid hex → plain copy. Only `paint.ts` touches `getImageData` (R1). `drawFrameOp`: after `d = screenRect(...)`,
   if `op.flip`: `save(); translate(d.left + d.width, d.top); scale(-1, 1); drawImage(src, sx, sy, sw, sh, 0, 0,
   d.width, d.height); restore()`, else today's call; the `.tint` key branch (lines 140-154) is unchanged.
6. **Manifest, registry, validator.** `SpriteFrame.head?`; `RegistryEntry.optional?`; `REQUIRED_FRAME_KEYS`. Validator:
   missing-key loop over `REQUIRED_FRAME_KEYS`; `head` present → `isPair(head, false)` else error
   `must be a pair of integers`; key not starting with `avatar.body.` → error `head is only allowed on avatar.body.*`.
7. **Pack + placeholders.** `pack.mjs`: map items get `head: m.head ? [m.head[0] * m.scale, m.head[1] * m.scale] :
   undefined`; `buildManifest` spreads `head` only when defined; `selfCheck` skips `entry.optional` keys for "missing"
   and checks the `head` rule; the pack still draws a placeholder for every registry key (so a fresh pack contains the
   new keys). `placeholders.mjs` avatar drawer maps a new key to the legacy drawing it must equal: `<layer>.sit.s` →
   `<layer>.front`, `<layer>.sit.n` → `<layer>.back`, `<layer>.sit.e` and `<layer>.stand.<d>` → `walkRects` of
   `<layer>.walk.<d>.0`; `avatar.hair.<s>.s` → `.front`, `.n` → `.back`, `.e` → `walkRects("avatar.hair.<s>.walk.e.0")`
   (hair rects do not depend on the step). No `w` keys are registered, so `w` always mirrors `e` unless a future ticket
   registers an override.
8. **Tests and test updates** as listed above. Test fixtures are small inline manifests, not `keys.json` (architect).
9. **Do not run `pnpm sprites:pack` and do not commit `public/sprites/*`.** The Imersa sheets are git-ignored and absent
   in this environment, so the pack's guard (`pack.mjs:203-220`) would refuse, and `--force` would replace 80 map frames
   with placeholders. The new keys are optional, so the committed atlas stays valid and unchanged; the browser
   validator (`loadAtlas`) keeps accepting it.
10. Run all Checks; then the manual `/dev/roommap` comparison if a browser is available, else record in impl-log that it
    is left to Ming.

Rules: R1 — `character.ts`/`palette.ts` are lib (lib → lib only), canvas I/O stays in `src/ui/roomlayout/paint.ts`
(ui → lib); `pnpm check:layers` stays green. R2/R6/R7 — no schema, query or route change. R3 — no config. R4 — only the
files above; anything else goes to follow-ups. R5 — new logic has the tests above. D41 — Canvas 2D only, no new
dependency.

## Specialist input used
software-architect (`consult-software-architect.md`):
- Adopted: separate pure `palette.ts` with `rampFor`/`remapRgba`; only `paint.ts` reads pixels; additive `flip?` on the
  frame op and `tint` redefined (documented in JSDoc); `tintedFrame` keeps its name so `PixelHead`/`LookPreview` need no
  change; flip via `translate(d.left + d.width, d.top)` + `scale(-1, 1)`; multiply-equivalent ramp so placeholders keep
  their fill colours; `head` in `sprite-map.json` scaled by the pack, on `SpriteFrame`, validator only on `avatar.body.*`;
  top-left head offset with the mirror formula; `optional` registry flag; old `front`/`back` and walk keys stay
  required; cache `key|tint` per atlas with a 512 cap and `SecurityError` → multiply fallback; `fromAvatarLook` with no
  `PixelLook`/DB change; fixture manifests in unit tests.
- Adapted: the new keys are optional *and* drawn by the pack (not "optional, no placeholder"), because the committed
  atlas cannot be repacked here (Imersa sheets absent) and a fresh pack should still carry placeholders; `w` keys are not
  registered at all in this ticket. Exhausted body chain: no placeholder op (Assumption A1). The head anchor applies
  only when the body frame has `head` (Assumption A4).
- Deferred as the architect advised: GAME-002 animation set/timing, seated draw order, reduced motion; hand props;
  wardrobe and real art.

frontend-developer (`consult-frontend-developer.md`):
- Adopted: flip inside the whole-pixel box, never in room space; mirror maths in `character.ts`; read only the frame
  rect into a scratch canvas with `willReadFrequently`; exact RGB match, alpha kept; try/catch around `getImageData`
  with a quiet fallback; LRU with re-insert on hit; tests with recorded ctx calls at 1, 1.3, 2.5; wrappers keep key
  order; `walkerOps` per-layer fallback folded into the chain (same result).
- Rejected: "base maps to the chosen hex" ramp — it would change today's colours (fill of the mid grey would become the
  raw hex); the multiply-equivalent ramp keeps them (A3). Cache keyed by ramp hexes — keying by `hex` is equivalent while
  the ramp is a pure function of the hex, and cheaper.
- Answers to their open questions: pivot = the 32 px cell centre (A5); ramp shared by skin, hair and top (A3); multiply
  fallback kept on `getImageData` failure; LRU cap per atlas (A6).

## Assumptions
- **A1 Placeholder on an exhausted chain.** The "placeholder" level of VIS-01 is the pack's code-drawn placeholder: the
  pack draws one for every registry key and the validator requires the legacy body keys, so at runtime a body chain can
  only run out on a malformed or fixture manifest. Then nothing is drawn and the key is reported in `missing` (today's
  behaviour: `placement.ts:165-166`, `walk.ts:259-260`, `small-world-scenes.ts:173-176`); no grey `placeholder` DrawOp,
  which would also widen the walker/idle op types. Other slots draw nothing.
- **A2 Outline tone.** Byte-identical output is not possible under VIS-01: today the multiply also darkens the avatar
  outline `#2a3140` (`placeholders.mjs:482`, `raster.mjs:74-88`); after the remap it keeps its colour, as the spec
  requires. Fill pixels match the old multiply within ±1 per channel (browser multiply rounding). Silhouettes,
  positions, keys and layer order are identical. Listed for Ming's visual check; not blocking because the spec decides it.
- **A3 Ramp.** Phase-1 `rampFor` is the multiply-equivalent ramp (`c × grey / 255` for the three index greys), shared
  by skin, hair, top and pants. An HSL-style ramp belongs to the art tickets (GAME-003/005) and changes one function.
- **A4 Head anchor.** `head` is a top-left offset (not a neck point) from the body frame's top-left to the head layers'
  top-left, in atlas px; head-group frames share one head box per direction and their own `anchor` is ignored when
  `head` is present. A body frame without `head` keeps today's full-cell placement. GAME-003/005 author art to this.
- **A5 Mirror pivot.** The 32 px cell's vertical centre: `x' = 32 − x − w` for every flipped op.
- **A6 Cache.** LRU, 512 entries per atlas image (the `WeakMap` drops it on atlas reload). The key includes the hex, not
  the flip (flip is applied at draw time).
- **A7 Keys.** Old `front`/`back` and the 2-step walk keys stay required (contract step later). New keys are
  `optional: true`, `dir: null` (like every avatar key today, so `registry.test.ts`'s n/e/s/w rule and the layout sprite
  table are unaffected). No `w` override, `head`, `face`, `headwear`, `pants`, `shadow`, `hand` or hair `trim` keys are
  registered here; the renderer supports them and the tests use fixtures; the art tickets register them.
- **A8 Slot prefixes.** The top slot's base layer is today's `avatar.shirt.*` (rename, if any, comes with GAME-005);
  items use `avatar.<slot>.<item>.*`. An outfit taking both shirt and pants colours (OQ-98) needs more index colours and
  is left to the wardrobe tickets; phase 1 tints the top with the shirt colour.
- **A9 Size.** About 500 changed lines of product code plus tests and 21 `keys.json` entries; over the ~400 guide, kept
  as one PR as the ticket (Size M) and the orchestrator ask.
- **A10 Hotspots.** No other GAME ticket is `IN_PROGRESS`/`REVIEW`/`DONE`. SIM-107 (`DONE`, on `main`) is about the seat
  sets page; no file overlap expected. GAME-002 and GAME-003 depend on this ticket and will edit `character.ts`,
  `avatar.ts`, `walk.ts`, `placement.ts`, `keys.json` after it merges.

## Blocking questions
None.

## Split proposal
None. (If the reviewer finds the diff too large, the natural cut is: slice 1 = `palette.ts` + `paint.ts` remap/flip +
`character.ts` + wrappers; slice 2 = `head` field in types/validator/pack + optional keys + placeholders.)
