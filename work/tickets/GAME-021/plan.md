Status: READY

# Plan — GAME-021: Wardrobe slot templates and sheet validator

## Scope summary
Ticket: "Admins download a template per slot, and one pure validator checks sheets in the browser and on the server."
Scope: "Template per slot (required cells marked) from the GAME-003 generator, served for download." and "Pure validator on decoded RGBA: size, transparent background, required cells non-empty, index colours for recolourable items." Out of scope: "Upload endpoint (GAME-022)."

Spec VIS-07 (`docs/spec-v1.md` 1477-1485), the parts this ticket implements:
- "**Template per slot.** The Admin downloads a PNG template for the slot (VIS-03 template: grid, head-anchor guides, one cell per frame, required cells marked). Required: headwear and face, one frame per direction `s`, `e`, `n` (`w` mirrored), plus the headwear's hair mode; top and outfit, every P1 body pose (stand, walk steps, sit, type) for `s`, `e`, `n`. Optional: `w` overrides and P2 frames."
- "**Upload checks.** ... exactly the template's size, transparent background ... Every required cell must contain pixels: a missing required frame is refused with 422 `missing_frame` (naming the cells); an empty optional cell falls back to the base layer (VIS-01). A recolourable item must use the template's three index colours in the parts that take the member's colour (422 `no_index_colours`)."
- Not in this ticket: PNG-only / `acTL` / 64 KB / header-before-DB checks (server, GAME-022; `parsePng` in `src/lib/validate/png.ts` already does the structural part), preview, licence, storage.

Other sources: D137 (upload design), OQ-98 (headwear and face are never recolourable; only top and outfit are), GAME-016 (hats ship s/e/n, `w` = mirrored `e`). The hair mode is an item property (`WardrobeItemDto.hairMode`, `src/lib/wardrobe/types.ts:32`), not a cell, so "plus the headwear's hair mode" is GAME-022 input validation, not a template cell.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Templates match the frame set per slot. | `src/lib/sprites/wardrobe-template.test.ts › layout equals template.mjs templateKinds() for top, outfit, headwear, face` (cell suffix, rect, required identical). `scripts/sprites/wardrobe-templates.test.ts › committed public templates equal a fresh render` (bytes of `public/wardrobe-templates/<slot>.png` and `.json`). Required cells per slot: top/outfit = 7 poses x s,e,n = 21; headwear and face = 3. |
| 2 | The validator names missing required cells. | `src/lib/validate/wardrobe-sheet.test.ts › missing_frame names every empty required cell` (for example `["walk.e.2","sit.n"]`; optional empty `w` cells are not named). |
| 3 | The same validator runs in browser and server. | `wardrobe-sheet.ts` is pure TS in `src/lib/validate/`: no `server-only`, no DOM or Node imports, input is plain `{width,height,data}`. `pnpm check:layers` passes. Test `› accepts Uint8Array and Uint8ClampedArray data`. The server decodes with its own decoder and the browser with canvas `getImageData` (both GAME-022/023). |

## Ming verification after merge
None. (Manual download of each template can be done from a `pnpm dev` run by the reviewer: `/wardrobe-templates/top.png`, `outfit.png`, `headwear.png`, `face.png`.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/wardrobe-template.ts` | Create. Pure layout per wardrobe slot: `WARDROBE_TEMPLATE_CELL = 32`, padding/label constants, `wardrobeTemplate(slot)` returns `{ width, height, cells: { suffix, label, rect, required }[] }` (same geometry as `scripts/sprites/template.mjs` lines 12-16, 27-74). Numbers only, no hex. | Browser and server both need the cell rects; lib cannot import `scripts/*.mjs`. Under `src/lib/sprites/**` (token-guard allowlisted anyway). | no |
| `src/lib/validate/wardrobe-sheet.ts` | Create. `validateWardrobeSheet(input)` (see Approach). Uses `INDEX_COLOURS` from `@/lib/sprites/palette`. | The pure validator (ticket Files). | no |
| `src/lib/validate/wardrobe-sheet.test.ts` | Create. Validator unit tests. | R5. | no |
| `src/lib/sprites/wardrobe-template.test.ts` | Create. Layout equals generator output (imports `templateKinds` from `scripts/sprites/template.mjs`, as `committed-atlas.test.ts` imports scripts). | Keeps the TS copy from drifting. | no |
| `scripts/sprites/template.mjs` | Modify (small): add `writeWardrobeTemplates({ outDir })` for the four slots only, and CLI flag `--wardrobe` that writes to `public/wardrobe-templates`. No change to existing output. | "from the GAME-003 generator". | no |
| `scripts/sprites/template.test.ts` | Modify: one test for the new function. | R5. | no |
| `scripts/sprites/wardrobe-templates.test.ts` | Create. Committed files equal a fresh render; PNG decodes to the layout size. | Static templates must stay in sync. | no |
| `public/wardrobe-templates/{top,outfit,headwear,face}.png` and `.json` | Create (generated, committed). | "served for download". | no |
| `package.json` | Modify: script `sprites:template:wardrobe` (`node scripts/sprites/template.mjs --wardrobe`), keep sorted. | Reproducible regeneration. | no |
| `CLAUDE.md` | Modify: add the new script to Commands. | Project rule: commands listed. | no |

Files outside this list need a note in impl-log. Do not touch `src/proxy.ts` (High path; it only sets CSP and lets `public/` files through).

## Data model / migration
None.

## API contract
None. (Templates are static files; the upload endpoint is GAME-022.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `wardrobe-sheet.test.ts › ok for a complete top sheet with index colours` | happy path |
| `› wrong_size for a width or height that differs from the template (and does not read pixels)` | size |
| `› data length not width*height*4 -> wrong_size` | defensive input |
| `› missing_frame lists all empty required cells in template order` | AC2; regression-style: first test written |
| `› empty optional cell (w, trim) is not missing` | optional cells |
| `› headwear and face need only s, e, n (3 cells); w absent is ok` | GAME-016 |
| `› content in the gutter or guide area is ignored` | only cell rects are read |
| `› a cell with alpha 0 everywhere but RGB non-zero counts as empty` | alpha rule |
| `› background_not_transparent when a required cell has no transparent pixel` | transparent background |
| `› no_index_colours for a recolourable top with none of the three index colours` | AC from ticket test plan |
| `› index colours are not required for non-recolourable items, nor for headwear/face` | OQ-98 |
| `› accepts Uint8Array and Uint8ClampedArray` | AC3 |
| `wardrobe-template.test.ts › layout equals templateKinds() for each slot` | AC1 |
| `wardrobe-templates.test.ts › committed templates equal a fresh render` | AC1 |

## Approach
1. Layout module (`src/lib/sprites/wardrobe-template.ts`): mirror `template.mjs` constants (`CELL 32`, `PAD 4`, `LABEL 8`, `PX`, `PY`), `DIRS`, the body rows and per-slot rows, and `required(suffix)` (`""` required; `trim.*` and any `.w` segment optional). Slot to generator kind is identity (`top`, `outfit`, `headwear`, `face`). Type `WardrobeSlot` from `@/lib/sprites/wardrobe`.
2. Validator signature: `validateWardrobeSheet({ slot, recolourable, width, height, data })` returns `{ ok: true } | { ok: false, code: "wrong_size" | "background_not_transparent" | "missing_frame" | "no_index_colours", cells?: string[] }`. `cells` holds the labels (for example `walk.e.2`) of the offending cells for `missing_frame` and `background_not_transparent`. Codes equal the future 422 codes of VIS-07 (`missing_frame`, `no_index_colours`); GAME-022 maps them. Check order: size, then missing_frame, then background, then index colours (first failure returned).
3. Pixel rules (inside the 32 x 32 cell rects only; ring, guides and labels sit outside the cells, so an Admin may leave or delete them): a cell is non-empty if any pixel has alpha > 0. "Transparent background": a required, non-empty cell must still contain at least one pixel with alpha 0 (a fully opaque cell is a filled background). Index check: only when `recolourable` and slot is top or outfit; pass if at least one pixel with alpha 255 has exactly an `INDEX_COLOURS` RGB. Tests use numeric RGB, so no hex literals in `src/` (token guard `scripts/check-tokens.mjs` flags 6-digit hex and `rgb(`; do not write either in the new `src` files, including comments).
4. Generator: add `writeWardrobeTemplates` reusing `renderTemplate(kind)` and `encodePng`; PNG and JSON sidecar per slot; run it once and commit output. The generator is deterministic (tested in `template.test.ts` already), so the byte-equality test is stable.
5. Rules: R1 (validator in `lib`, imports only `lib`), R4 (no upload, no UI, no route), R5 (tests above), R3 n/a.
6. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` (includes the token guard test), `pnpm build`.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Default (Ming's choice, not blocking): templates are committed static files under `public/wardrobe-templates/`, not an API route. They hold no org data, need no bearer, and the sidecar JSON lets GAME-023 draw required cells without extra code. If Ming wants them behind auth, a route is a small follow-up.
- "Transparent background" is read as: pixels inside the cells that are not art must be alpha 0 (each required cell must keep at least one transparent pixel). Guides, rings and labels outside the cells are not checked, so an Admin does not have to delete them. Stricter reading (whole sheet outside cells transparent) is a one-line change, flagged to the reviewer.
- "Index colours" check passes when at least one fully opaque pixel is exactly one of the three `INDEX_COLOURS` (light, mid, dark); it does not demand all three. Canvas premultiplied alpha can alter semi-transparent pixels only, hence the alpha 255 condition.
- The size check, the 64 KB limit, PNG signature and `acTL` refusal stay in GAME-022 (server, uses `parsePng`); decoding PNG to RGBA is the caller's job (browser canvas, server decoder) so the validator needs no decoder.
- The TS layout is a deliberate copy of `template.mjs` (lib cannot import scripts); a test locks them together.
- Hotspots: `scripts/sprites/template.mjs` and `package.json` (also touched by any open GAME ticket; none other is IN_PROGRESS/REVIEW/DONE per `work/backlog.md`). GAME-022 and GAME-023 consume `validateWardrobeSheet`, `wardrobeTemplate` and the static files.
- Template size now: top/outfit 7 rows x 4 cols of 40 x 48 cells = 160 x 336 px; headwear/face 160 x 48 px. The template includes the `w` column (optional), as generated by GAME-003.

## Blocking questions
None.

## Split proposal
None. Estimated about 350 changed lines plus generated PNGs, one cycle.
