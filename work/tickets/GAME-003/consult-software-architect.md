# Consult: software-architect (GAME-003, 2026-12-03)

## Findings
1. **Exports carry no head anchor.** `resolveSources` in `/home/user/simap/scripts/sprites/pack.mjs` (lines 120–125) gives an `assets/art/export/<key>.png` only an anchor, and the anchor comes from `exportAnchor` (lines 34–46). Avatar keys have `tiles: null` (`src/lib/sprites/keys.json`), so their canvas is at most 32×32 and drawn bottom-centred. A `head` value only comes through a sprite-map entry (lines 130–137). So if derive writes `avatar.body.*` as export PNGs, the head anchor from GAME-002 is lost, and `character.ts` then places head, face, hair and headwear by their own anchors.
2. **Some sheets can be missing.** If a sprite-map source sheet is missing, pack only warns and draws a placeholder (lines 94–96). Any intermediate sheet must be committed, or CI packs placeholders.
3. **`committed-atlas.test.ts` checks every sprite-map key is a "map" frame.** An export for the same key would override the map and fail that test.
4. **Tinting lives in TS, not in the scripts.** `INDEX_COLOURS`, `rampFor` and `remapRgba` are in `src/lib/sprites/palette.ts`, which has no imports. `character.ts` has only `import type` lines. `avatar.ts` has a value import without a file extension (`./character`), so Node type-stripping cannot load it.
5. **What the existing helpers give.** `raster.mjs` has crop, blit (skips transparent pixels), scaleNearest and fillRect. There is no flip, no recolour and no text drawing. `encodePng` uses deflate level 9, so output is byte-stable for a given zlib. `check-layers.mjs` scans only `src/`, so scripts are outside R1. CI pins Node 22.
6. **The proposal (§5.3) works through a sprite map.** Draw on the template, then `sprite-map.json` cuts the sheet. An intermediate sheet that the sprite map cuts fits this.

## Recommendations
- **`scripts/sprites/template.mjs`** (Spec VIS-03, AC1)
  - Build the cells from `keys.json` by prefix: body, shirt/top, pants, head, hair.<n>, face, headwear, shadow.
  - Order: anim stand → walk → sit → type → blink; direction s, e, n, w; then frame number.
  - Cell pitch: 32×32 cell with a 1 px border and an 8 px label strip above it (labels outside the cells).
  - Labels: a tiny 3×5 bitmap font in `scripts/sprites/font.mjs` covering `[a-z0-9.-]`.
  - Put the head-anchor and feet guides (feet = bottom-centre) as tick marks in the gutter, not inside the cells. Drawn cells then need no cleanup.
  - Mark required cells with a gutter colour. Required = not `optional` and direction is not `w` (spec lines 1384–1387).
  - Outputs: `assets/art/templates/<kind>.png`, plus a `<kind>.json` sidecar mapping key → `[x, y, 32, 32]` so sprite-map entries can be written mechanically.
  - Test: generate twice, compare bytes, and check a few cell rects and pixels.
- **Derive files, `assets/art/derive/<name>.json`** (AC2):
  ```json
  { "out": { "sheet": "assets/art/derived/body.png", "size": [w, h] },
    "cells": [ { "at": [x, y], "src": "<path>", "rect": [x, y, w, h],
      "steps": [ {"clear": [x, y, w, h]}, {"keepRects": [[...]]}, {"dropColours": ["#rrggbb"]},
                 {"map": {"#aabbcc": "light", "#...": "mid", "#...": "dark"}, "strict": true},
                 {"shift": {"rect": [x, y, w, h], "dx": 0, "dy": 3}} ] } ] }
  ```
  - `out` can instead be `{ "export": "<key>" }`.
  - Steps run in order and use integers only. Out-of-bounds rects are an error. `strict` makes any unmapped opaque colour an error.
  - Mirror the index colours in `scripts/sprites/derive.mjs`, with a Vitest parity test against `palette.ts` (same pattern as `selfCheck`).
- **Where derive output goes (pack stays unchanged):**
  - Body and any key that needs `head`: write an intermediate sheet under `assets/art/derived/`, committed. Cut it with a new `derived` source in `sprite-map.json` that carries `head`.
  - Other layers may use `export: <key>` with a full 32×32 canvas.
  - Derive refuses an export key that is also in the sprite map.
  - Test: derive a fixture into a temp root, then `pack({ root, registry })` and assert the source and pixels.
- **`scripts/sprites/palette.mjs`** (AC3)
  - Pure `listColours(img, rect?)`, sorted by count (high first), then hex. Shows alpha and marks the three index colours.
  - CLI options: `--rect`, `--cell 32` (one listing per row or frame).
- **`scripts/sprites/contact-sheet.mjs`** (AC4)
  - Pure `composite(atlas, manifest, ops, scale)`: crop the frame, then remap if tinted, flip, blit, and scale ×4. Add a small `flipX` to `raster.mjs`.
  - The CLI imports `src/lib/sprites/character.ts` and `palette.ts` directly through `node --experimental-strip-types` in the package script. Both load cleanly, so the rules are not copied, and R1 holds because the lib does not import scripts.
  - Sample looks are local, with hair styles found from manifest keys; do not import `avatar.ts`.
  - Output goes to `--out`, default `.cache/sprites/contact.png` (gitignored).
  - A Vitest test feeds `resolveCharacter` ops into `composite` with a tiny fixture manifest.
- **package.json:** add `sprites:template`, `sprites:derive`, `sprites:palette` and `sprites:contact`. Update `.claude/loop.config.md` Checks only if a CI step is added. Update style guide §8b with the derive format and the `derived` source.
- **Keep it one PR:** no real MetroCity cuts (GAME-005) and no committed derived art. Fixtures are 4–8 px PNGs built in the tests with `encodePng`.

## Risks
- `tsc` with `allowJs` (no `checkJs`) should accept an `.mjs` that imports a `.ts` file. Confirm with `pnpm typecheck`. If it fails, use a dynamic `import()` with a computed path.
- On Node versions below 22.6 the type-strip flag does not exist. CI uses the latest 22.x. Expect an ExperimentalWarning on stderr.
- Byte-exact template tests depend on the zlib version. Compare decoded pixels for anything committed.
- The bitmap font and the gutter layout are where the effort can grow. Keep the font to the characters that appear in keys.

## Open questions
1. What is the head-anchor guide position per kind: one constant (for example y = 6 from the cell top), or taken from the current sprite-map `head` values?
2. Should templates be committed under `assets/art/templates/` (and later reused by GAME-021), or only generated?
3. Should derive also have a `--check` mode that fails when committed derived sheets are stale (a CI check)?
4. Should "required" follow the spec's P1 set (stand, walk, sit, type for s/e/n), or the registry's `optional` flag, if the two disagree?
