Status: READY

# Plan — SIM-144: Christmas stocking cursor

## Scope summary
Spec `docs/spec-v1.md` SHL-06 *Season cursor* (line 1181):
"On a device with a fine pointer that can hover, the season's cursor (for Christmas a stocking) replaces only the
default arrow cursor. Every other cursor stays the browser's normal one: the hand on links and buttons, the I-beam in
text fields (OQ-133), grab and grabbing on the map, not-allowed, resize, move, wait or progress, crosshair, and any
cursor a page sets on purpose. Touch and coarse-pointer devices are unaffected. The art is original pixel art made for
simap (no third-party art, no AI generator, D138): a 32 × 32 image with a transparent background and a 64 × 64 variant
for high-density screens where the browser supports it, with an outline that reads on light and dark pages. The click
lands on the hotspot pixel the art points with (OQ-132). If the image cannot load, or the browser does not support
custom cursors, the normal arrow shows."

- OQ-132 (D153): "the stocking is drawn tilted so its toe points up-left like an arrow; the hotspot is the toe tip pixel
  (about (2, 2) at 32 × 32, (4, 4) at 64 × 64); a test checks the declared hotspot matches an opaque pixel at the tip.
  Ming reviews the art before merge."
- OQ-133 (D153): "the I-beam stays in text fields, text areas, the chat input and other editable text; over plain page
  text (labels, table cells, paragraphs) the stocking shows".
- OQ-134 (D153): "with `forced-colors: active` … the normal arrow shows, since the art ignores the user's chosen
  colours."
- D138 (art): original art, Ming reviews it; no AI generator, no third-party art (`docs/art/style-guide.md` line 299:
  "Ming reviews every sheet before it ships (D138)").
- Ticket scope: art under `public/seasons/christmas/`, CSS in `src/styles/seasons/christmas.css`, hotspot test.

Out of scope: snow (SIM-143), other seasons' cursors, any change to the effect switches or attribute plumbing
(SIM-141/SIM-142).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With Season cursor on, the default arrow is the stocking on desktop pages, the sign-in screen and the map background where no other cursor applies. | `stocking-cursor.test.ts › "css: html[data-season-cursor="on"] sets the stocking inside the fine-pointer media query"`; the selector is the SIM-142 contract attribute (`› "css selector uses EFFECT_ATTR['season-cursor'] and EFFECT_ATTR_ON"`), set by `SEASON_INIT_SCRIPT` on every route incl. sign-in. Local run: `pnpm dev`, in devtools set `document.documentElement.dataset.season="christmas"; …dataset.seasonCursor="on"` on `/` and on the sign-in page, hover plain text, a card, the map background. |
| 2 | Links and buttons with a hand, text fields (I-beam), map grab/grabbing and editor cursors are unchanged. | `› "css: reset rules are in @layer base so Tailwind cursor-* utilities win"`, `› "css: text-field reset uses :where (zero specificity) and cursor: text"`, `› "css: no rule sets cursor on a, [role=button], or a cursor-* class"`. Local run: hover a link, `cursor-pointer` button, an `<input>`/`<textarea>`, the room map (grab, grabbing while dragging), the layout editor (crosshair, `cursor-grab`), `PanelSplitter` (`col-resize`), a disabled button (`not-allowed`), `SeatOverlay` pending (`wait`). |
| 3 | The click lands on the toe tip (hotspot test against the art). | `› "hotspot (2,2) is in bounds, opaque, and the top-left-most opaque pixel of cursor.png"`; `› "2x hotspot (4,4) is opaque in cursor@2x.png"`; `› "css hotspot numbers equal HOTSPOT"`. |
| 4 | Touch devices, forced colours, or a failed image show the normal arrow. | `› "css: every stocking rule is inside @media (hover:hover) and (pointer:fine) and not (forced-colors: active)"`; `› "css: every cursor value ends with the auto fallback"`; `› "css: url fallback declaration precedes image-set declaration"`; `› "css: referenced files exist in public/"`. Local run: devtools device toolbar (touch) and "Emulate CSS media feature forced-colors: active" show the normal arrow; renaming the PNG shows the arrow. |
| 5 | Ming approved the art (recorded in the ticket). | Merge condition, not a reviewer check: see `## Ming verification after merge`. The reviewer confirms the contact sheet is in the PR and the art test passes. |

Art-quality tests (D138 / "reads on light and dark"): `› "cursor.png is 32x32, cursor@2x.png is 64x64, alpha only 0 or 255, at most 8 colours"`, `› "cursor@2x.png is the nearest-neighbour 2x of cursor.png"`, `› "every opaque pixel that touches transparency is the light halo colour; every halo pixel touches a dark outline pixel"`, `› "committed PNGs equal the generator output"`.

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` (outputs in impl-log). After
`pnpm build`, grep `.next/static/css/*.css` for `/seasons/christmas/cursor.png` to confirm the root-relative URL is
emitted untouched (no hashing or rewriting).

## Ming verification after merge
- **Art review (merge condition, before merge):** Ming views `.cache/seasons/stocking-contact.png` (pasted in the PR:
  32 px and 64 px art, nearest-neighbour, over a white, a dark and a red page background, hotspot pixel marked) and
  approves or asks for changes; the approval is recorded in `ticket.md` Handoff. The PR is not merged without it.
- On the deployed app with Season cursor on, in Chrome, Safari, Firefox and Windows Chrome/Edge, light and dark: the
  stocking replaces the arrow; a click on a small control lands where the toe tip is; link/button hand, I-beam in
  inputs, map grab, editor crosshair stay; on a Retina screen the 64 px art is used and the hotspot is still the toe
  tip (hotspot units with `image-set` differ between browsers; see Assumption 6); Windows high contrast shows the plain
  arrow; a phone or tablet shows no change.
- Turn Season cursor off on the Theme page, Save: the normal arrow is back at once (attribute removed by SIM-142).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/seasons/stocking-cursor.mjs` | New. Hand-authored 32×32 pixel data as character rows plus a palette, `HOTSPOT = { x: 2, y: 2 }`, `render()` → `{ x1: Img, x2: Img }` (x2 = `scaleNearest(x1, 2)` from `scripts/sprites/raster.mjs`), a contact-sheet helper, and a CLI (guarded by `import.meta.url === pathToFileURL(process.argv[1]).href`) that writes `public/seasons/christmas/cursor.png`, `cursor@2x.png` with `encodePng` from `scripts/sprites/png.mjs`, and with `--contact` writes `.cache/seasons/stocking-contact.png`. | D138 original art by script, reproducible, reviewable; reuses the repo's own PNG encoder (no new dependency). | No |
| `scripts/seasons/stocking-cursor.test.ts` | New. Art, hotspot, determinism and CSS-structure tests (list below). Vitest already includes `scripts/**/*.test.ts` (`vitest.config.ts:19`). | R5. | No |
| `public/seasons/christmas/cursor.png` | New, generated (32×32 RGBA). | Ticket scope. | No |
| `public/seasons/christmas/cursor@2x.png` | New, generated (64×64 RGBA). | Ticket scope. | No |
| `src/styles/seasons/christmas.css` | Append the cursor block (below). Existing token rules (lines 3 to 21) untouched. Update the header comment to mention the cursor. | Ticket scope. | No |

`src/app/globals.css` is not edited: it already imports `christmas.css` after Tailwind (line 3). No `package.json` or
`CLAUDE.md` change (run the script with `node scripts/seasons/stocking-cursor.mjs`; its header says so). Cursor rules
do not touch `src/lib/season.ts` (SIM-141/142 own it); the test reads the attribute names from it.

## Data model / migration
None.

## API contract
None.

## Tests to write
All in `scripts/seasons/stocking-cursor.test.ts` unless noted. PNGs are decoded with `decodePng` from
`scripts/sprites/png.mjs`; CSS is read with `node:fs`.

| Test (file › name) | Covers |
|---|---|
| "cursor.png is 32x32, cursor@2x.png is 64x64, alpha only 0 or 255, at most 8 colours" | Size, crisp pixel art, limited palette |
| "cursor@2x.png is the nearest-neighbour 2x of cursor.png" | 64 px variant is faithful |
| "hotspot (2,2) is in bounds, opaque, and the top-left-most opaque pixel of cursor.png" | AC3, OQ-132: minimum of x+y over opaque pixels is at the hotspot; among ties the hotspot is the one chosen |
| "2x hotspot (4,4) is opaque in cursor@2x.png" | AC3 at 64 px |
| "outer ring: every opaque pixel that touches transparency is the light halo colour; every halo pixel touches a dark outline pixel" | Reads on light and dark pages |
| "committed PNGs equal the generator output byte for byte" | The art in git is what the script draws; stops hand-edited drift |
| "art is tilted: toe tip is the top-left-most pixel and the cuff is the bottom-right-most region" | Matches the ticket's "toe pointing up-left" |
| "css: html[data-season-cursor="on"] sets the stocking inside @media (hover:hover) and (pointer:fine) and (not (forced-colors: active))" | AC1, AC4 |
| "css selector uses EFFECT_ATTR['season-cursor'] and EFFECT_ATTR_ON" | Frozen SIM-142 contract (imports `@/lib/season`) |
| "css: url() fallback declaration precedes the image-set declaration, both end with `, auto`, hotspot numbers equal HOTSPOT" | AC3, AC4, older-browser fallback |
| "css: reset rules are in @layer base so Tailwind cursor-* utilities win" | AC2: every `cursor-*` class in `src/ui` (pointer, grab, grabbing, crosshair, not-allowed, col-resize, wait) is a utility, so it beats base rules |
| "css: text-field reset uses :where (zero specificity) and cursor: text; covers input (text-like types), textarea, contenteditable" | AC2, OQ-133 |
| "css: arrow-by-default controls (button, select, summary, checkbox/radio/range/button-type inputs) inherit the stocking via :where(...) { cursor: inherit }" | AC1: UA `cursor: default` on controls becomes the stocking where no author cursor is set |
| "css: no stocking rule exists outside the media query; no rule targets a, [role=button] or sets cursor on anything but html and :where resets" | AC2, AC4 |
| "css: referenced image files exist under public/seasons/christmas" | Failed-image safety (path typos) |
| "contact sheet: render at 32 and 64 over white, dark and red with the hotspot marked produces a PNG" | Ming's art review tooling |

## Approach
1. **Art script** (`scripts/seasons/stocking-cursor.mjs`). Hand-author a 32×32 grid as 32 strings of 32 characters, one
   character per pixel, with a legend, so the pixel data is readable in review:
   - `.` transparent; `o` dark outline `#3b1219`; `r` red body `#c62839` (the Christmas brand red,
     `christmas.css:4`); `R` red shade `#a6192e` (`:6`); `w` white cuff and heel/toe patch `#f5f1e6`;
     `g` cuff shade `#cfc8b5`; `h` light halo `#ffffff` (the outer ring, so the cursor reads on dark pages; the dark
     outline reads on light pages). At most 8 colours.
   - Shape: a stocking tilted about 45 degrees; toe tip at the top-left, leg and white fur cuff running to the
     bottom-right; body about 22 × 22 px inside the 32 × 32 canvas, 1 px dark outline, then 1 px halo, a 2 px margin
     so the halo is not clipped. Draw so that the top-left-most opaque pixel of the whole image (halo included) is
     the toe tip at (2, 2), i.e. the halo is drawn so it does not extend above-left of the tip. The implementer fixes
     the exact rows when drawing; the tests above define the constraints (tip = top-left-most opaque pixel =
     `HOTSPOT`; halo wraps the outline; alpha 0 or 255 only).
   - `render()` returns the 32 px `Img` and `scaleNearest(img, 2)`; `HOTSPOT` is `{x: 2, y: 2}`; the 2x hotspot is
     `HOTSPOT * 2`.
   - CLI writes the two PNGs; `--contact` writes the review sheet (32 and 64 px, `scaleNearest` x4 for visibility,
     over `#ffffff`, `#1c1f26` and `#c62839`, hotspot pixel marked with a 1 px magenta frame) to
     `.cache/seasons/stocking-contact.png` (`.cache/` is already the art-tooling output folder, CLAUDE.md). The PR
     description embeds or attaches it for Ming.
   - No third-party art, no generator, no font/emoji glyph; the pixel rows are written for simap (D138). The impl-log
     states how it was drawn.
2. **CSS** (`src/styles/seasons/christmas.css`), appended. Rules go in `@layer base` so Tailwind utilities (layer
   `utilities`, every `cursor-*` in `src/ui`) always win; unlayered rules would beat the utilities and break the map
   and buttons. `christmas.css` is imported after `tailwindcss` (`globals.css:1-3`), so `@layer base` extends the
   same layer.
   ```css
   @layer base {
     @media (hover: hover) and (pointer: fine) and (not (forced-colors: active)) {
       html[data-season-cursor="on"] {
         cursor: url("/seasons/christmas/cursor.png") 2 2, auto;
         cursor: image-set(url("/seasons/christmas/cursor.png") 1x, url("/seasons/christmas/cursor@2x.png") 2x) 2 2, auto;
       }
       /* Zero specificity: keep the I-beam in editable text (OQ-133). */
       :where(html[data-season-cursor="on"]) :where(input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="file"], [type="image"]), textarea, [contenteditable]:not([contenteditable="false"])) { cursor: text; }
       /* Controls the browser draws with the arrow take the stocking; author cursor-* classes still win. */
       :where(html[data-season-cursor="on"]) :where(button, select, summary, input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"], input[type="reset"], input[type="range"], input[type="color"], input[type="file"], input[type="image"]) { cursor: inherit; }
     }
   }
   ```
   (The implementer may tidy selector formatting with `oxfmt`; the tests assert structure, not whitespace.) Notes:
   - `cursor` is inherited, so setting it on `html` shows the stocking over plain text, labels, table cells, the map
     background and the sign-in page (OQ-133) and every element with `cursor: auto` (the default). Elements whose UA
     cursor is not `auto` (links `pointer`, text fields `text`) or that carry a `cursor-*` utility keep it.
   - The `forced-colors` exclusion lives in the media query, so forced-colors never receives the rule. The same holds
     for `hover: none` / `pointer: coarse` devices. A browser that cannot parse `image-set` in `cursor` drops that
     declaration and keeps the `url()` one; one that cannot load the image falls back to `auto`.
   - Value is the contract value `"on"` (SIM-142 Assumption 2); the selector does not read `data-season`, because
     SIM-142 guarantees the attribute never exists without it. If SIM-142's merged code differs, follow the merged
     attribute and record it.
   - Do not add `canvas` or map-specific rules: the map uses `cursor-grab` / `cursor-grabbing` utilities on its wrappers
     (`RoomMap.tsx:276`, `EditorCanvas.tsx:269,280`), where the area without a cursor utility inherits the stocking
     ("the map background where no other cursor applies").
3. **Generate and commit** the two PNGs by running the script; run `--contact`; the test "committed PNGs equal the
   generator output" keeps them in sync.
4. **Tests** as listed; CSS tests read `src/styles/seasons/christmas.css` as text (no CSS parser dependency: use a small
   brace-aware splitter inside the test, or regexes on the exact blocks).
5. **Rules:** R1 untouched (no `src` TS code; the test imports `@/lib/season`, lib, from a script test, as other tests do),
   R3 (no config), R4 (cursor only, no snow, no new effect plumbing), R5 (tests above, `pnpm test` green), D36 (no UI
   copy), D138 (original art, Ming reviews).

## Specialist input used
None (fast lane, no consult).

## Assumptions
1. **SIM-141 and SIM-142 are planned, not built.** This plan uses SIM-142's frozen contract exactly (`work/tickets/SIM-142/plan.md`
   Assumption 2 and Approach 1): `<html data-season-cursor="on">` (dataset `seasonCursor`), exported as
   `EFFECT_ATTR["season-cursor"]`, `EFFECT_DATASET`, `EFFECT_ATTR_ON = "on"` from `src/lib/season.ts`; present only
   together with `data-season` (invariant in `applySeasonStateToRoot`); set before paint by `SEASON_INIT_SCRIPT` in the
   root layout `<head>` on every route, sign-in, sign-up, password-reset and org-picker screens included (account's last
   org, else `simap.season.last`); at runtime only through `applySeasonStateToRoot`. SIM-144 only reads the attribute in
   CSS; it needs no JavaScript. SIM-144 builds after SIM-142 merges (ticket `Depends on: SIM-142`); if the merged names
   differ, the implementer follows the merged code and records it in impl-log. The CSS test imports the names, so a
   drift fails the test.
2. **Batch 2026-12-07-1; SIM-143 (snow) in parallel.** SIM-143 owns the snow layer and may edit `src/app/layout.tsx`,
   `src/lib/season.ts` and possibly `christmas.css` (flake colours). Hotspot: `src/styles/seasons/christmas.css`. If
   SIM-143 also appends there, expect a rebase; this ticket only appends a separate, clearly commented block at the end
   of the file and does not reorder existing rules. No ticket in `IN_PROGRESS`, `REVIEW` or `DONE` edits these files now.
3. **Art by script.** The hand-authored character grid in `scripts/seasons/stocking-cursor.mjs` is the source of truth;
   the PNGs are generated and committed. This is original art made for simap with no external asset or generator
   (D138). Because the plan cannot show the drawing, Ming's visual review is the real gate (merge condition).
4. **Palette:** brand red from the Christmas tokens (`#c62839` / `#a6192e`), dark outline and a white halo so the art
   reads on light and dark; no new design tokens (art is not a UI colour).
5. **Layering decision:** the cursor rules sit in `@layer base`, not unlayered like the season token block above them,
   because Tailwind v4 utilities (all current `cursor-*` classes) are layered and an unlayered rule would override
   them regardless of specificity. A style-guide or `check-tokens` rule about CSS layers, if any, is followed by the
   implementer (`scripts/check-tokens.mjs` is run by `pnpm test`; confirm it ignores `url()` and `cursor`).
6. **Hotspot with `image-set`:** the declared hotspot `2 2` is in the 1x image's pixels; Chrome and Firefox scale it
   for the 2x image, Safari behaviour is a known risk (ticket Technical notes). The art tests guarantee the pixel is
   right in both PNGs; the browser behaviour is a manual check in `## Ming verification after merge`. If a browser
   misplaces it, the fallback is a `-webkit-image-set` declaration or dropping the 2x image for that browser, as a
   follow-up, not in this slice.
7. **Size 32 px** (not larger) so Chrome does not refuse the cursor near window edges (ticket risk).
8. **Controls with UA `cursor: default`** (buttons, selects, checkboxes) show the stocking unless an author utility
   (`cursor-pointer`, `cursor-not-allowed`, …) applies. This follows "replaces only the default arrow" in SHL-06. If
   Ming prefers those controls keep the arrow, delete the second `:where` rule; flagged in the PR.
9. **Print and `prefers-reduced-motion`:** no effect (a cursor is neither motion nor printed). Service worker
   (`public/sw.js`): not edited; the PNGs are plain static assets fetched by the browser, no precache change needed.
10. **Size:** about 120 lines of script (pixel rows), 30 lines CSS, 150 lines tests; well under one cycle.

## Blocking questions
None

## Split proposal
None
