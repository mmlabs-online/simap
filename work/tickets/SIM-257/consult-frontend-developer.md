# SIM-257 consult — frontend-developer (2026-12-18)

(Read-only; nothing edited.)

## Findings
- **Pattern to copy.** `scripts/seasons/christmas-cursor.mjs` draws 32 character rows with a `PALETTE` map and exports `ROOT`, `HOTSPOT {x:2,y:2}`, `PALETTE`, `ROWS`, `render()` (returns `{x1, x2}`, `x2 = scaleNearest(x1, 2)`) and `contactSheet()`; uses `../sprites/png.mjs` and `../sprites/raster.mjs`. The CLI part (guarded by `import.meta.url === pathToFileURL(process.argv[1]).href`) writes `public/seasons/christmas/cursor.png` and `cursor@2x.png`; `--contact` also writes `.cache/seasons/christmas-cursor-contact.png` (git-ignored). The sheet shows 32 and 64 px at 4x on white, dark (`#1c1f26`) and red (`#c62839`), hotspot cell framed in magenta. No `package.json` script; it runs as `node scripts/seasons/christmas-cursor.mjs`.
- **Christmas art rules pinned by its test:** alpha only 0 or 255, at most 8 colours; every edge pixel is a white halo pixel (`h`) and every halo pixel touches an outline pixel (`o`, `#3b1219`); the tip at (2,2) is the only top-left-most opaque pixel (x+y = 4); the gold rim (`y`) runs down column 4 for y 5–21; the bow is in the bottom-right quadrant.
- **Christmas CSS** (`christmas.css` lines 24–105): `@layer base` with `@media (hover: hover) and (pointer: fine) and (not (forced-colors: active))` holding (1) `html[data-season="christmas"][data-season-cursor="on"]` + `:where(...) :where(a:any-link)` with a `url(...) 2 2, auto` fallback then `image-set(1x, 2x) 2 2, auto`; (2) a zero-specificity `cursor: text` reset for text inputs, textarea, contenteditable; (3) a zero-specificity `cursor: inherit` for button, select, summary and arrow-style inputs. `@layer utilities`, same media query, sets the cursor on `:where(html[...]) .cursor-pointer` and `.enabled\:cursor-pointer:enabled`, so `disabled:cursor-*` still wins.
- **`tet.css` today** has only the two token blocks; its header says the SIM-257 cursor block must live inside `@layer base` / `@layer utilities` so the token test can strip it.
- **Tokens test** (`src/lib/color/tokens.test.ts` line 251) strips with greedy `/@layer base \{[\s\S]*\n\}\n?/`: everything from `@layer base {` to the last column-0 `}`, including a following `@layer utilities`. So both layers must come after the token blocks, `@layer base {` first, nothing unlayered between or after (comments only). Christmas relies on the same.
- **Season list** already gives `tet` `["snowfall","season-cursor"]`; `EFFECT_ATTR["season-cursor"]` = `data-season-cursor`, `EFFECT_ATTR_ON` = `"on"`. No `src/lib` or server change.
- **Test SIM-257 breaks:** `christmas-cursor.test.ts` lines 229–239 ("other season files") assert no season file but `christmas.css` has `cursor:`.

## Recommendations
1. **`scripts/seasons/tet-cursor.mjs`** (SHL-07, D229, OQ-333): same exports/structure; output `public/seasons/tet/cursor.png` and `cursor@2x.png`, `--contact` to `.cache/seasons/tet-cursor-contact.png`.
   - Reuse the Christmas arrow silhouette and tip exactly (rows 2–21), keeping hotspot (2,2) valid; replace only the bow (x 15–28, y 13–28) with a small five-petal mai blossom.
   - Colours: red body from Tết tokens (`r` ≈ `#d62a1f`, `R` ≈ `#b3171f`); rim `y` gold `#e8b22e`, with shade `Y` and highlight `l` as before. Blossom: yellow petals (`#f6c445` + a shade), orange-brown centre (`#b3501a` or similar), same `#3b1219` outline.
   - Palette ≤ 8 colours (`o r R y Y l h` + petal `p` + centre `c` = 9): drop `Y` or reuse petal yellow as rim highlight/shade; if the cap goes to 9, say so in the plan.
   - Keep the white halo around the whole shape, blossom included.
   - Legibility: a five-petal flower ~12 px wide is hard to read; use a plus/X of 2×2 petal blocks around a 1 px centre, outlined; check on the contact sheet before locking rows.
2. **`src/styles/seasons/tet.css`:** after the token blocks, a copy of Christmas lines 24–105 with `christmas`→`tet` in every selector, `url()`s to `/seasons/tet/cursor.png` and `cursor@2x.png`; keep `2 2`/`auto`, the media query, the `:where` resets and the utilities hand block. Replace the "No cursor block yet" header note. `@layer base` first, `@layer utilities` last, nothing unlayered after.
3. **Tests.**
   - New `scripts/seasons/tet-cursor.test.ts` mirroring the Christmas art tests: sizes 32/64, alpha 0/255, colour cap, byte-exact 2x, hotspot (2,2) opaque and top-left-most, halo ring rule, committed PNGs equal `render()`; shape test: red body left, gold rim at x = 4, yellow blossom cluster (petal-yellow count over a threshold) bottom-right; contact sheet; CSS rules copied with `tet` and `/seasons/tet/` (scoping, `url` before `image-set`, hotspot equals `HOTSPOT`, both layers, four `cursor:` declarations, referenced files exist).
   - Update `christmas-cursor.test.ts` "other season files" into a cross-season guard: only `christmas.css` may reference `/seasons/christmas/`, only `tet.css` `/seasons/tet/`; drop the blanket no-`cursor:` check; every `cursor:` rule in `tet.css` is under `html[data-season="tet"]` and in `christmas.css` under `html[data-season="christmas"]`.
   - Optional: `tet.css` cursor section contains no `christmas`; `christmas.css` cursor block no `tet`.
   - `tokens.test.ts` needs no change; run it to confirm.
4. **`package.json` / CLAUDE.md:** no script (like Christmas); note the run command in the script header (`node scripts/seasons/tet-cursor.mjs [--contact]`).
5. **Review screenshot (OQ-339).** Cursors do not appear in Playwright screenshots, so use the contact sheet: copy `.cache/seasons/tet-cursor-contact.png` to `work/tickets/SIM-257/screenshots/tet-cursor-contact.png`; extend `contactSheet()` with real-size 1x and 2x cells on the Tết page colours (light page and `#ec4b32` dark brand); optionally a side-by-side with the Christmas cursor; link with `?raw=true`. In-page proof: a Playwright screenshot of a Tết page with the cursor PNG drawn as an overlay at a fixed position, stating the real OS cursor is not captured. Verify the CSS with a Playwright `getComputedStyle(link).cursor` check on a dev page with `data-season="tet" data-season-cursor="on"`, recorded in impl-log (not committed).

## Risks
- The 8-colour cap may force an art compromise, or the cap becomes 9; decide before coding.
- A mai blossom is unreadable at 12 px with single-pixel petals; hence the review sheet.
- The greedy token-test strip is fragile (an unlayered `}` after the layers would be eaten; a layer before the token blocks would eat the tokens).
- `image-set` with a numeric hotspot is fine in current Chrome, Edge, Safari, Firefox; the `url()` fallback covers the rest.
- Touch devices and forced colours get no custom cursor, as required.
- Copying the Christmas rows makes the tip identical (intended); the colours must differ enough.

## Open questions
- 9 colours acceptable, or keep the 8 cap? (Default: keep 8.)
- Arrow red from Tết tokens (`#d62a1f`) or Christmas crimson (`#c62839`)? (Default: Tết tokens.)
- A `package.json` script? (Default: no.)

Files: scripts/seasons/christmas-cursor.mjs (+ test), src/styles/seasons/christmas.css, tet.css, src/lib/color/tokens.test.ts, src/lib/season.ts.
