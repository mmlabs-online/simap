Status: READY

# Plan — GAME-003: Character template sheets and art tooling (derive, palette, contact sheet)

Track GAME (D142): branch `ticket/GAME-003` from `origin/feature/change-game-ui` (contains GAME-001 and GAME-002); diff
base and PR base `origin/feature/change-game-ui`. No High path is touched (gate `none`). Do **not** run `pnpm sprites:pack`
against the real atlas, do not change `public/sprites/*`, do not commit any derive file with real MetroCity cuts, any
derived sheet or any export PNG (GAME-005). `public/sprites/office.png/json` are only **read** (contact sheet).

## Scope summary
Spec `docs/spec-v1.md` VIS-03 (lines 1323-1325):
> Template sheet: a script generates one PNG per layer kind with the 32 × 32 grid, head-anchor and feet guides and one
> labelled cell per frame (labels outside the cells). Claude draws on it; Admin uploads reuse it (VIS-07).

(The same bullet's last sentence, "style guide §5 and §7 are updated to this frame set", belongs to GAME-005 per its
ticket scope.)

Spec VIS-07 (lines 1384-1387), the reuse contract for the template:
> The Admin downloads a PNG template for the slot (VIS-03 template: grid, head-anchor guides, one cell per frame,
> required cells marked). Required: headwear and face, one frame per direction `s`, `e`, `n` (`w` mirrored), plus the
> headwear's hair mode; top and outfit, every P1 body pose (stand, walk steps, sit, type) for `s`, `e`, `n`. Optional:
> `w` overrides and P2 frames.

Spec VIS-03 (lines 1310-1314), what the derive step must support later: "the head is cut out of the body sheet; outfits
are split into top and pants ... Each layer's colours are mapped to the three index colours." and "`sit` ... `s`/`n` from
the stand frame with the legs cut and the body lowered 3–4 px".

VIS-02 P1 frame set (D135): `stand` ×4 dirs, `walk` 4 frames ×4, `sit` ×4, `type` 2 frames (frame 0 = `sit`) ×4,
`blink` (head layer) ×4.

Decisions: D138 ("Claude draws the missing frames ... with pixel grids in code ... Ming reviews every sheet"); D143 ("The
template ticket also delivers the art tooling (derive/recut and palette-map, palette listing, contact sheet)"); D142
(track).

Ticket scope: `template.mjs`, `derive.mjs` + `assets/art/derive/*.json`, `palette.mjs`, `contact-sheet.mjs`, package.json
scripts, Node built-ins only (reuse `png.mjs`/`raster.mjs`), style guide §8b. Out of scope: real MetroCity cuts
(GAME-005), Admin template download (GAME-021).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `pnpm sprites:template` writes the template PNGs deterministically. | `pnpm test`: `template.test.ts › writes one PNG + JSON per kind (9 kinds) and a second run gives identical bytes`, `› cell rects follow the pitch formula and never overlap`, `› labels are drawn outside the cells; every cell interior is transparent`, `› required cells have the required ring colour, w/trim cells the optional colour`, `› head and feet guide ticks are in the gutter at the configured positions`. Local run: `pnpm sprites:template --out /tmp/x` prints 9 kinds; running twice gives the same `sha256sum`. |
| 2 | A derive file can crop, mask, palette-map and shift; the pack picks up its output. | `pnpm test`: `derive.test.ts` step cases (crop, clear, keepRects, keepColours/dropColours, map, strict, shift, errors) and `› a derived sheet cut by a sprite-map "derived" source is packed as source "map" with its head`, `› an export output is packed as source "export"`. |
| 3 | `pnpm sprites:palette <png>` lists colours with counts. | `pnpm test`: `palette.test.ts › listColours counts …`, `› --cell / --row group per frame / per row`. Local run: `pnpm sprites:palette "assets/art/sources/metrocity/v1/CharacterModel/Shadow.png"` prints `#rrggbbaa  count` lines sorted by count. |
| 4 | `pnpm sprites:contact` renders a review sheet from the current atlas. | `pnpm test`: `contact-sheet.test.ts › composite …` cases and `› CLI renders the committed atlas into --out` (spawns the package-script command line). Local run: `pnpm sprites:contact` writes `.cache/sprites/contact.png`; open it. |
| 5 | No new runtime dependency. | `git diff origin/feature/change-game-ui -- package.json pnpm-lock.yaml`: only four `scripts` lines; lockfile unchanged. New modules import only `node:*` and repo files. |

All checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- Open one template (e.g. `pnpm sprites:template` → `.cache/sprites/templates/body.png`) in an image viewer at 4–8×
  zoom: grid, labels above cells, guide ticks and required marks readable.
- Open `pnpm sprites:contact` output: today's placeholder/legacy characters in every direction and pose at 4×.
Both are visual sanity checks only; the real art review happens in GAME-005/006/007 (D138).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `scripts/sprites/raster.mjs` | add `flipX(img)` and `clearRect(img, x, y, w, h)` (sets RGBA 0, clipped) | contact sheet mirroring; derive `clear`/masks | no |
| `scripts/sprites/raster.test.ts` | cases for `flipX`, `clearRect` | R5 | no |
| `scripts/sprites/font.mjs` (new) | 3×5 bitmap glyphs for `a-z`, `0-9`, `.`, `-`; `textWidth(s)`, `drawText(img, x, y, s, hex)` (throws on an unknown char) | template labels outside cells; contact-sheet labels | no |
| `scripts/sprites/font.test.ts` (new) | glyph coverage and width | R5 | no |
| `scripts/sprites/template.mjs` (new) | frame sets per kind, layout, `renderTemplate(kind)`, `writeTemplates({ outDir })`, CLI `main()` (`--out`, default `.cache/sprites/templates`) | AC1 | no |
| `scripts/sprites/template.test.ts` (new) | AC1 tests | R5 | no |
| `scripts/sprites/derive.mjs` (new) | derive-file validation, steps, `deriveFile(spec, ctx)`, `runDerive({ root, files })`, CLI `main()` | AC2 | no |
| `scripts/sprites/derive.test.ts` (new) | AC2 tests incl. pack integration and index-colour parity | R5 | no |
| `assets/art/derive/.gitkeep` (new) | the folder the CLI scans; no derive files in this ticket | ticket scope | no |
| `scripts/sprites/palette.mjs` (new) | `listColours(img, rect?)`, `groups(img, { cell?, row? })`, CLI `main()` | AC3 | no |
| `scripts/sprites/palette.test.ts` (new) | AC3 tests | R5 | no |
| `scripts/sprites/contact-sheet.mjs` (new) | `composite(...)`, `sampleLooks(manifest)`, `CONTACT_POSES`, `contactSheet(...)`, CLI `main()` loading `character.ts`/`palette.ts` by computed-URL dynamic import | AC4 | no |
| `scripts/sprites/contact-sheet.test.ts` (new) | AC4 tests | R5 | no |
| `package.json` | scripts `sprites:template`, `sprites:derive`, `sprites:palette`, `sprites:contact` (exact lines in Approach 7) | AC1-4 | no |
| `.gitignore` | add `.cache/` | generated templates and contact sheets are not committed (A2) | no |
| `docs/art/style-guide.md` | §8b: template layout/guides/sidecar, derive file format, the `derived` source convention, palette and contact commands | ticket Technical notes | no |
| `CLAUDE.md` | Commands: add the four `pnpm sprites:*` commands next to `sprites:pack` | CLAUDE.md "Commands" is the command list; keeps it current | no |

Not touched: `scripts/sprites/pack.mjs` (derive output goes through existing paths, A5), `scripts/sprites-pack.mjs`,
`src/**` (scripts import `src/lib/sprites/character.ts`/`palette.ts`/`registry.ts` read-only), `src/lib/sprites/keys.json`,
`assets/art/sprite-map.json`, `public/sprites/*`, `.claude/loop.config.md` (no new CI check, A3), CI workflows.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `raster.test.ts › flipX mirrors columns and keeps alpha; flipX twice is identity` | helper |
| `raster.test.ts › clearRect zeroes RGBA inside the rect and clips at the edges` | helper |
| `font.test.ts › every char of a-z0-9.- has a 3x5 glyph; textWidth("walk.s.1") = 31; drawText throws on "A" or "_"` | labels, edge case |
| `font.test.ts › every template label fits in 32 px (textWidth <= 32)` (iterate `templateKinds()`) | labels outside cells fit |
| `template.test.ts › writes one PNG + JSON per kind (shadow, body, pants, top, outfit, head, face, hair, headwear) into a temp dir; a second run into another dir gives identical bytes` | AC1 |
| `template.test.ts › body frame set: 28 cells = rows stand, walk.0..3, sit, type.1 × columns s, e, n, w; labels "stand.s" … "type.w.1"` | AC1, VIS-02 P1 set |
| `template.test.ts › head = <d> + blink.<d>; hair = <d> + trim.<d>; face/headwear = <d>; shadow = one cell labelled "shadow"` | AC1 |
| `template.test.ts › image size = cols × 40 by rows × 48; cell (c, r) rect = [c·40+4, r·48+12, 32, 32]; sidecar rects equal the layout and never overlap` | AC1, sidecar |
| `template.test.ts › every pixel inside every cell is transparent; label pixels lie in the label strip above their cell` | "labels outside the cells" |
| `template.test.ts › required = direction not w and not trim.*; ring colour REQUIRED on required cells, OPTIONAL on others` | VIS-07 required rule |
| `template.test.ts › head guide ticks at y = cellY + HEAD_GUIDE[1] (left gutter) and x = cellX + HEAD_GUIDE[0] (top gutter); feet ticks at x = cellX + 16 below the cell and y = cellY + 31 in the left gutter; no tick pixel inside a cell` | guides |
| `derive.test.ts › INDEX hex values equal palette.ts INDEX_COLOURS (light, mid, dark)` | parity, no rule copy drift |
| `derive.test.ts › crop: a cell copies rect [x,y,w,h] of a 6x6 fixture to "at" in the out sheet` | crop |
| `derive.test.ts › clear and keepRects mask by rect` | mask by rect |
| `derive.test.ts › dropColours and keepColours mask by colour set (alpha ignored for matching, transparent pixels untouched)` | mask by colour |
| `derive.test.ts › map turns source colours into light/mid/dark or a #rrggbb, keeps alpha; strict reports each unmapped opaque colour with the cell index; non-strict keeps them` | palette map |
| `derive.test.ts › shift cuts the rect and pastes it dx/dy lower (cut-and-lower sit); the vacated pixels are transparent` | shift |
| `derive.test.ts › errors: non-integer value, rect outside the source, shift target outside the cell, unknown step, bad hex, missing src file, overlapping cells, sheet path outside assets/art/derived/, size not matching cells; nothing is written when any error exists` | validation edge cases |
| `derive.test.ts › export output: unknown registry key, key also in sprite-map, canvas bigger than 32x32 for an avatar key are errors` | export guard |
| `derive.test.ts › a derived sheet cut by a sprite-map "derived" source is packed as source "map", with index-colour pixels and head = [dx·scale, dy·scale]` (temp root, `pack({ root, outDir })`) | AC2 "pack picks up" |
| `derive.test.ts › an export output ("avatar.shirt.stand.s") is packed as source "export" with a bottom-centred anchor` | AC2 |
| `derive.test.ts › runDerive processes assets/art/derive/*.json in name order; output is byte-stable across two runs; an empty folder is ok with 0 files` | determinism |
| `palette.test.ts › listColours counts distinct RGBA, skips alpha 0, sorts by count desc then hex, tags light/mid/dark` | AC3 |
| `palette.test.ts › rect limits the listing; groups with cell 2 lists per frame (empty frames skipped) and row 2 per row band` | AC3 "per sheet, row or frame" |
| `palette.test.ts › formatListing prints "#rrggbbaa  <count>  <tag>" lines` | AC3 output |
| `contact-sheet.test.ts › composite places a tinted op remapped by rampFor, a flipped op mirrored, at dx/dy + headroom, scaled ×4` (fixture atlas 8 px frames + fixture manifest) | AC4 |
| `contact-sheet.test.ts › composite of resolveCharacter ops for a fixture look equals the hand-composited expectation` | AC4, same rules as the app |
| `contact-sheet.test.ts › sampleLooks finds hair styles 1..3 from the committed manifest keys, and top/face/headwear items from avatar.top.<id>.*, avatar.face.<id>.*, avatar.headwear.<id>.* keys of a fixture manifest` | "every look" |
| `contact-sheet.test.ts › contactSheet size = 8 pose columns × (looks × 4 directions) rows at 4× with label strips; walk poses use walkKeyFrame` | "every pose" |
| `contact-sheet.test.ts › CLI renders the committed atlas into --out` (spawn `process.execPath` with the same flags as the package script, `--out <tmp>/c.png`; exit 0; decoded size > 0; nothing written under public/) | AC4 command end-to-end |

## Approach
1. **raster.mjs**: `flipX(img)` returns a new image with columns reversed; `clearRect(img, x, y, w, h)` sets RGBA 0 in the
   clipped rect. No other change.
2. **font.mjs**: `GLYPHS` = map char → 5 strings of 3 chars (`"#"`/`"."`), for `abcdefghijklmnopqrstuvwxyz0123456789.-`;
   advance 4 px (3 + 1 gap); `textWidth(s) = s.length * 4 - 1`; `drawText` sets pixels with `fillRect(…,1,1,hex)`.
   Keep it to these 38 glyphs (consult risk: effort).
3. **template.mjs** (AC1; spec VIS-03/VIS-07).
   - Constants (exported): `CELL = 32`, `PAD = 4`, `LABEL = 8`, pitch `PX = CELL + 2·PAD = 40`, `PY = LABEL + CELL + 2·PAD =
     48`; `DIRS = ["s", "e", "n", "w"]` (columns); `HEAD_GUIDE = [16, 8]`, `FEET = [16, 31]` (A1); colours `GRID =
     "#c0c0c0"` (1 px ring just outside each cell), `REQUIRED = "#ff00ff"`, `OPTIONAL = "#808080"` (ring colour: required
     rings use `REQUIRED`, which replaces `GRID`), `GUIDE = "#00a0ff"`, `TEXT = "#202020"`. Every non-cell colour is
     outside the cells, so a sprite-map cut of a cell never contains template pixels.
   - Kinds and rows (each row × the 4 dirs, label = suffix):
     - `body`, `pants`, `top`, `outfit`: `stand.<d>`, `walk.<d>.0`, `walk.<d>.1`, `walk.<d>.2`, `walk.<d>.3`, `sit.<d>`,
       `type.<d>.1` (type frame 0 is the sit frame, VIS-02) → 7 × 4.
     - `head`: `<d>`, `blink.<d>` → 2 × 4. `hair`: `<d>`, `trim.<d>` → 2 × 4 (labels `s`, `trim.s`, …).
     - `face`, `headwear`: `<d>` → 1 × 4. `shadow`: one cell, suffix `""`, label `shadow`.
     Suffixes are the pose part of the keys `character.ts` resolves (`avatar.body.<suffix>`, `avatar.top.<id>.<suffix>`,
     `avatar.head.<suffix>`, `avatar.hair.<n>.<suffix>`, `avatar.shadow`), so the sidecar is kind-generic (A6).
   - `required(kind, suffix)` = direction is not `w` and the suffix does not start with `trim.` (A4).
   - Layout: cell (c, r) at `x = c·PX + PAD`, `y = r·PY + LABEL + PAD`; label at `(x, r·PY + 1)`; ring at the 1 px border
     around the cell; ticks 2 px long in the gutter: head `(x-3..x-2, y+HEAD_GUIDE[1])` and `(x+HEAD_GUIDE[0], y-3..y-2)`,
     feet `(x+FEET[0], y+33..y+34)` and `(x-3..x-2, y+FEET[1])`. Sheet = `cols·PX × rows·PY`, transparent background.
   - Exports: `templateKinds()` → `[{ kind, cells: [{ suffix, label, rect, required }] }]`; `renderTemplate(kind)` →
     `{ img, sidecar }` with sidecar `{ kind, cell: 32, headGuide, feet, cells: [{ suffix, rect, required }] }`;
     `writeTemplates({ outDir })` writes `<kind>.png` (`encodePng`) and `<kind>.json` (`JSON.stringify(…, null, 2) + "\n"`).
   - CLI: `node scripts/sprites/template.mjs [--out <dir>]`, default `<ROOT>/.cache/sprites/templates`; prints one line
     per kind. Same `main()` guard as `scripts/sprites-pack.mjs:32`.
4. **derive.mjs** (AC2).
   - File format (`assets/art/derive/<name>.json`), integers only:
     ```json
     { "out": { "sheet": "assets/art/derived/<name>.png", "size": [w, h] },
       "cells": [ { "at": [x, y], "src": "<repo path>", "rect": [x, y, w, h],
         "steps": [ { "clear": [x, y, w, h] }, { "keepRects": [[x, y, w, h]] },
                    { "keepColours": ["#rrggbb"] }, { "dropColours": ["#rrggbb"] },
                    { "map": { "#aabbcc": "light", "#ddeeff": "#202020" }, "strict": true },
                    { "shift": { "rect": [x, y, w, h], "dx": 0, "dy": 3 } } ] } ] }
     ```
     or `"out": { "export": "<registry key>" }` with exactly one cell and no `at` (canvas = the cell's rect size).
   - Per cell: decode `src` (cached per path) → `crop(src, rect)` (rect fully inside the source, else error) → steps in
     order on the cell image (step coordinates are cell-local; any rect outside the cell is an error) → `blit` into the
     out canvas at `at`. Step semantics: `clear` = `clearRect`; `keepRects` = clear everything outside the union;
     `keepColours`/`dropColours` = clear pixels whose RGB is (not) in the set, alpha-0 pixels untouched; `map` = set RGB of
     matching visible pixels to the index colour (`light`/`mid`/`dark`) or the given hex, alpha kept; with `strict`, any
     visible pixel whose colour is not a map key is an error naming the colour and cell; `shift` = copy rect, clear it,
     blit the copy at `(rect.x+dx, rect.y+dy)`; the target must stay inside the cell.
   - `INDEX = { light: "#e6e6e6", mid: "#bdbdbd", dark: "#8f8f8f" }` mirrors `src/lib/sprites/palette.ts:4-8`; a parity
     test guards it (same pattern as `selfCheck` in `pack.mjs:195`).
   - Output rules: `sheet` must be under `assets/art/derived/` and `size` must contain every cell; cells must not overlap.
     `export`: key in `loadRegistry(root)` (`pack.mjs:24`), not a key of `assets/art/sprite-map.json` `sprites` (else
     `committed-atlas.test.ts:37` would break), canvas accepted by `exportAnchor` (`pack.mjs:34`). Keys that need a `head`
     (`avatar.body.*`) are cut from a derived sheet through the sprite map, never exported (A5); derive does not enforce
     this beyond the docs, since `exportAnchor` already accepts the canvas.
   - `runDerive({ root = ROOT, files })`: `files` default = every `*.json` in `assets/art/derive/` sorted by name; all
     files are validated and rendered in memory first; if any error exists nothing is written (`{ ok: false, errors }`),
     else every output is written and `{ ok: true, written }` returned. CLI: `node scripts/sprites/derive.mjs [file…]`,
     prints written paths or errors (exit 1).
5. **palette.mjs** (AC3).
   - `listColours(img, rect?)` → `[{ hex: "#rrggbb", alpha, count, tag: "light" | "mid" | "dark" | null }]`, distinct
     RGBA, alpha 0 skipped, sorted by count desc then `hex+alpha`. `groups(img, { cell?: n, row?: n })` → `[{ label:
     "sheet" | "row <r>" | "cell <c>,<r>", rect, colours }]`, empty groups skipped. `formatListing` → lines
     `#rrggbbaa  <count>  <tag>`, one header line per group.
   - CLI: `node scripts/sprites/palette.mjs <png> [--rect x,y,w,h] [--cell N | --row N]`; missing/undecodable file → exit 1
     with a message.
6. **contact-sheet.mjs** (AC4).
   - Pure `composite(atlas, manifest, ops, { scale = 4, remap })`: a 32 × 48 cell (16 px headroom, like the export
     convention); per op `crop(atlas, frame.x, frame.y, frame.w, frame.h)`; if `op.tint` and `remap`, `remap(data, op.tint)`;
     if `op.flip`, `flipX`; `blit` at `(op.dx, op.dy + 16)`; then `scaleNearest(…, scale)`. Unknown key → skipped.
   - `CONTACT_POSES` = per direction: `stand`, `walk` 0-3, `sit`, `type` frame 1, `sit` + `blink` (8 columns).
   - `sampleLooks(manifest)`: one base look per hair style `n` found in `avatar.hair.<n>.` keys (colours cycled from the
     style guide §5 ramps, copied as sample data), plus one look per `avatar.top.<id>.`, `avatar.face.<id>.`,
     `avatar.headwear.<id>.` item found (worn on the first base look; headwear `hairMode: "full"`); `pants: { item: null,
     colour }` only when an `avatar.pants.` key exists.
   - `contactSheet({ atlas, manifest, resolve, walkKeyFrame, remap, scale = 4 })`: rows = look × direction, columns =
     poses; walk poses map their frame with the injected `walkKeyFrame` (same as `walkerOps` in `walk.ts`); a label strip
     (font at 2×) above each column header and left of each row; light grey background `#dcdcdc` so transparent areas read.
   - CLI: `--atlas` (default `public/sprites/office.png`), `--manifest` (default `public/sprites/office.json`), `--out`
     (default `.cache/sprites/contact.png`). It loads `character.ts` and `palette.ts` with `await import(new URL(
     "../../src/lib/sprites/character.ts", import.meta.url).href)` held in a variable (computed specifier, so `tsc` does
     not resolve a `.ts` import from an `.mjs`; consult risk) and builds `remap = (d, hex) => remapRgba(d, INDEX_COLOURS,
     rampFor(hex))`. No rule is copied from `character.ts`; `avatar.ts` is not imported (it has extensionless value
     imports, consult finding 4).
7. **package.json** scripts:
   - `"sprites:template": "node scripts/sprites/template.mjs"`
   - `"sprites:derive": "node scripts/sprites/derive.mjs"`
   - `"sprites:palette": "node scripts/sprites/palette.mjs"`
   - `"sprites:contact": "node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/sprites/contact-sheet.mjs"`
8. **Docs**: style guide §8b gets a "Templates, derive and review" part: template layout (pitch, guides, ring colours,
   sidecar), the required rule, the derive format and steps, the convention "derived sheets live in
   `assets/art/derived/`, are committed, and are cut by a sprite-map source `derived` (with `head` for body frames);
   other layers may use `export`", and the palette/contact commands. CLAUDE.md Commands: add the four commands.
   `.gitignore`: `.cache/`.
9. Run all Checks. Run each CLI once locally (template into a temp dir, palette on a MetroCity sheet, contact into the
   default `.cache` path, derive with the empty folder) and note the output in impl-log. Do not run `pnpm sprites:pack`.

Rules: R1 — all new code is under `scripts/`, outside the layer guard; scripts may import `src/lib` (pure) but nothing in
`src/` imports scripts; `pnpm check:layers` stays green. R2/R6/R7 — no schema, query or route. R3 — no config or env.
R4 — only the files above; real cuts, derived art and CI wiring are follow-ups. R5 — tests above. D2/AC5 — Node built-ins
only, no new dependency; D41 untouched (no app rendering change).

## Specialist input used
software-architect (`consult-software-architect.md`):
- Adopted: export PNGs carry no head, so body frames go through a committed derived sheet cut by a sprite-map source
  (findings 1, 2, 6) — pack unchanged; derive refuses export keys that are in the sprite map (finding 3); index colours
  mirrored with a parity test (finding 4); `flipX` in `raster.mjs`; 3×5 font limited to key characters; labels and guide
  ticks in the gutter; template sidecar JSON with cell rects; derive JSON format with ordered integer steps and `strict`;
  pure `listColours` with `--rect`/`--cell`; pure `composite` fed by `resolveCharacter` ops; contact CLI imports
  `character.ts`/`palette.ts` via type stripping, does not import `avatar.ts`; output to `.cache/sprites/` gitignored;
  fixtures built in tests with `encodePng`; no committed derived art.
- Adapted: cells come from the spec's frame set per kind, not from `keys.json` prefixes, because the registry does not
  yet have `pants`, `head`, `face`, `headwear`, `type` or `blink` keys (GAME-005/006/007 register them) — a registry-driven
  template would be empty for most kinds (A6). Labels are pose suffixes (max 8 chars, fit 32 px), not full keys. The
  `.ts` import uses a computed URL by default instead of trying a static import first (the consult's own fallback),
  so `pnpm typecheck` cannot fail on it. `--row` added next to `--cell` (ticket: "per sheet, row or frame").
  `keepColours` added next to `dropColours` (ticket: "mask by rect or colour set"); `map` targets may also be a fixed
  hex so `strict` can whitelist outline/eye colours.
- Open questions resolved: Q1 → A1, Q2 → A2, Q3 → A3, Q4 → A4.

## Assumptions
- **A1 Head-anchor guide (consult Q1).** The current sprite map has no `head` values (only the `_doc` line, 
  `assets/art/sprite-map.json:5`), so the guide cannot come from them. Every kind is drawn in the same 32 × 32 cell
  coordinate frame, and one exported constant `HEAD_GUIDE = [16, 8]` (head reference point of the stand pose) is used for
  all kinds, with `FEET = [16, 31]` (bottom-centre, the export convention's bottom edge). Body frames' real `head` offsets
  are set per frame in the sprite map by GAME-005; if Ming or GAME-005 wants another guide point it is a one-constant
  change and a re-run, because templates are not committed (A2).
- **A2 Templates are generated, not committed (consult Q2).** Output goes to `.cache/sprites/templates/` (gitignored,
  `--out` to override). They are deterministic, so committing adds nothing now; GAME-021 (Admin download) decides whether
  to commit them or generate at build time.
- **A3 No `derive --check` and no CI step (consult Q3).** No derived sheet is committed in this ticket, so there is
  nothing to check yet. Follow-up for GAME-005 (first committed derived sheet): add `derive --check` (re-render in memory,
  compare decoded pixels) and wire it into CI + `loop.config.md` Checks.
- **A4 Required cells follow the spec, not the registry `optional` flag (consult Q4).** VIS-07 defines required as every
  P1 frame for `s`, `e`, `n`; `w` is optional (mirrored). The registry flag is the packer's transition tolerance (e.g.
  `avatar.body.sit.*` is optional today, `keys.json:18-44`) and would mark P1 poses optional. Hair `trim.<d>` is marked
  optional (only drawn with a brimmed hat; VIS-03 "trim hair variants together with the first brimmed hat"); `blink.<d>`
  and `type.<d>.1` are P1 (D135) and required for `s`/`e`/`n`; the single shadow cell is required. GAME-021 reuses the same
  `required` function for upload checks.
- **A5 Pack unchanged.** Derived sheets are consumed by a normal sprite-map source (convention name `derived`, files under
  `assets/art/derived/`), exports by the existing `assets/art/export/` path. Since `pack.mjs:94-96` only warns on a missing
  sheet, GAME-005 must commit derived sheets; documented in §8b.
- **A6 Template frame set beyond today's registry.** Kinds `pants`, `outfit`, `head`, `face`, `headwear`, `shadow` and the
  `type`/`blink` rows have no registry keys yet; templates are drawing aids and do not register keys. `hand` is left out
  (SIM-089). Hair walk rows are not in the template: `character.ts:126` resolves `avatar.hair.<n>.<d>` before any walk key.
- **A7 Node type stripping.** CI pins Node 22 (`.github/workflows/ci.yml:44`, latest 22.x ≥ 22.6); `--experimental-strip-types`
  is accepted there (and harmless where stripping is already on). `character.ts` has only `import type` lines and
  `palette.ts` no imports, so both load. If the CLI test cannot spawn Node with the flag in CI, the implementer records
  it and keeps the pure `contactSheet` tests (AC4 still verified by the local run).
- **A8 Hotspots.** No other GAME or SIM ticket in `IN_PROGRESS`/`REVIEW`/`DONE` edits these files. GAME-004 (BACKLOG)
  wants a before/after furniture contact sheet; it can extend `contact-sheet.mjs` later. GAME-005 builds on `derive.mjs`.
- **A9 Size.** About 650-750 changed lines of which about half are tests and fixtures (product code roughly 380: font 60,
  template 110, derive 150, palette 50, contact 110, raster 15; docs about 40). Kept as one PR as asked.

## Blocking questions
None.

## Split proposal
None. If the reviewer finds the diff too large, the cut is: slice 1 = `raster` helpers, `font`, `template`, `palette`
(AC1, AC3); slice 2 = `derive`, `contact-sheet`, §8b derive docs (AC2, AC4).
