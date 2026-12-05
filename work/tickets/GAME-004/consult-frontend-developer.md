# Consult: frontend-developer (GAME-004, 2026-12-03)

## Findings

- Targets are exactly the sprite-map keys: `assets/art/sprite-map.json` has 84 sprites, 79 from `imersa-office` and 5 from `2dpig-office`. `committed-atlas.test.ts` already guarantees `meta.sources[key] === "map"` for exactly those keys and for no others. I did not find any `derived` or `metrocity` entries in the map. Avatars, placeholders and exports are therefore out of scope, and no extra identification mechanism is needed. A test can read the map keys and look at `json.frames[key]` rects in `office.png`.
- `pack.mjs` (`resolveSources`) cuts and scales (`crop` then `scaleNearest`) per key, with priority export > map > placeholder. If a source sheet is missing it warns and falls back to a placeholder. The `guard()` then refuses to overwrite the atlas unless `--force` is given. A pack run without the Imersa sheets therefore cannot clobber the atlas by accident. That is good, but it also means Imersa frames cannot be re-packed in this environment.
- The palette source of truth is §3 plus `assets/art/palette/simap-style2.hex`. That file has 61 entries: the §3 table, the three avatar greys (`c8c8c8`, `9a9a9a`, `6c6c6c`), and no shadow entry. The shadow (`#202a3a` at 18%) is the only §3 colour that carries alpha. `palette.mjs` has `listColours(img, rect)`, which returns `#rrggbb`, alpha and count and skips alpha 0. It can serve as the checker's primitive. `raster.mjs` (`crop`) and `png.mjs` (`decodePng` and `encodePng`) are reusable. The tooling has no recolour or "map to palette" function yet. `derive.mjs` `map` steps exist but only work per cell with explicit hex keys, and they target index colours.
- §0 and the GAME-004 ticket both say phase 2 recolours to §3. §3 calls for "map to palette", which is a nearest-colour operation in Pixelorama. A pure nearest map is not enough on its own (see Risks).
- The Imersa licence (see `CREDITS.md`) allows modification but forbids redistributing the original sheets. Recolouring the committed atlas in place does not change that position (the repo is private).

## Recommendations

1. **Single palette module.** Add `scripts/sprites/recolour.mjs`. It exports:
   - `PALETTE`, the §3 hex list. Load it from `simap-style2.hex` or hard-code it, with a parity test as in `derive.test.ts`.
   - `recolourImg(img, table)`, which maps each pixel by exact lookup in an explicit table.
   - `unmapped(img, table)`, which lists the colours the table does not cover.

2. **Explicit table, not a bare nearest-colour map.** Commit `assets/art/recolour-map.json`:
   - Structure: `{ "imersa-office": { "#rrggbb": "#rrggbb" }, "2dpig-office": { ... }, "overrides": { "<key>": { "#from": "#to" } } }`.
   - Generate the first draft with a one-off script (`recolour:suggest`). Run nearest colour in Lab or OKLab from every distinct opaque colour to the palette. Write the result to JSON. Then Ming and the implementer review and hand-fix it.
   - Apply the table strictly: any colour not in it is an error, as with `derive`'s `strict`. This keeps results deterministic and reviewable, and it stops silent drift when nearest-colour ties flip.
   - Nearest-colour is acceptable only as the table generator. It is not acceptable at pack time. The reasons:
     - It collapses shading ramps unevenly.
     - It can send one pack colour to two roles.
     - It sends warm Imersa wood and orange to the wrong role. The sprite map itself notes "warm orange wood, darker than the §3 wood".
   - Choose the target per role, not per colour. For example, a desk-top ramp goes to desk top/highlight/front, and chair colours go to the teal chair ramp.
   - Allow per-key `overrides`, because the same source colour can be a wall in one frame and a desk in another.

3. **Reproducibility (b).** Apply the table in `resolveSources` (`pack.mjs`) right after `scaleNearest(crop(...))`. Recolour before scaling, or equally after, since nearest-neighbour scaling is colour-preserving. This applies to `source: "map"` items only. Exports and placeholders are never touched. The pack output for someone who has the sources is then recoloured at the source level.
   - Because the pack is the only place that recolours, in-place remaps of the atlas must never run in the pack. They are a separate tool.
   - Make the recolour idempotent. It maps old-colour to palette-colour, and palette colours that appear in the table map to themselves. Then running the pack on top of an already-recoloured atlas, or re-running the in-place tool, is safe.

4. **One-off in-place remap of the committed atlas (a).** Add `scripts/sprites/recolour-atlas.mjs` (CLI `pnpm sprites:recolour-atlas`):
   - Read `public/sprites/office.png` and `office.json`.
   - For each key with `meta.sources[key] === "map"`, remap only the pixels in `frame.x/y/w/h` using the same table. Do not touch other frames or the 1 px gaps.
   - Re-encode the PNG, recompute `meta.version` (sha256 of the PNG, first 12 hex), and keep geometry (x, y, w, h, anchor, tiles, blocks) byte-identical. That is the AC "Keys and frame geometry unchanged". Reading the manifest and writing it back with the same `JSON.stringify(..., null, 2)` and a trailing newline keeps the diff to `version` only.
   - Verify equivalence against the pack. Where the sources exist (2dPig always, Imersa on Ming's machine), `pack --out <tmp>` output must have identical PNG bytes for the map frames and the same table. Note that atlas layout can change if frame sizes differ; they do not, so shelf packing is stable.
   - 2dPig can be re-packed here. Do both routes for 2dPig and diff them to prove the in-place tool equals the pack. That is the strongest evidence this environment can produce for the Imersa path too.
   - Document in `ticket.md` and `CLAUDE.md`'s Commands list or the README that the committed atlas was remapped in place once because the Imersa sheets are not redistributable. Also state that a later pack by someone with the sources gives the same output because the table is applied in the pack. Keep `.claude/loop.config.md` Checks in sync if a new script is added to the checks.

5. **Test for "only §3 colours" (AC 1).** Extend `committed-atlas.test.ts`, or add `palette-check.test.ts`:
   - For each key in `assets/art/sprite-map.json`, take the frame rect from `office.json` and `decodePng("public/sprites/office.png")`, then call `listColours(img, rect)`.
   - Assert every `#rrggbb` is in the §3 set.
   - Alpha policy: alpha must be 0 or 255, except where the colour is the shadow (see Risks).
   - Report failures as `key: #hex xN`, so a failure is actionable.
   - Also add a pure unit test for `recolourImg`: it changes only mapped pixels, preserves alpha, errors on an unmapped colour, and is idempotent.
   - Also add a test for the table: every target is in `PALETTE`, and every key under `overrides` is a sprite-map key.
   - This is a data-driven test over the committed PNG, so it needs no Imersa sheets and runs in CI.

6. **Before/after sheet for Ming.** Do this before the in-place remap and write `before.png` to the scratchpad or `.cache`. Do not commit `before.png` unless Ming wants it in the PR (it contains Imersa frames, which the licence and the repo's private-only assumption already cover, but it adds a second copy; I recommend not committing it).
   - Use the existing contact-sheet code. `pnpm sprites:contact --atlas <png> --manifest <json> --out <png>` renders avatar looks, not furniture. Check `contact-sheet.mjs` before reusing it. A small new `before-after` mode that lays each map key out as a before cell and an after cell, at 2× or 4× on a neutral background, is probably easier.
   - Group by §3 role: floors, walls, desks, chairs, tech, storage, and so on.
   - The "before" input is the current committed atlas from git (`git show HEAD:public/sprites/office.png`), so no Imersa sources are needed.
   - Ming's review gets noted in the ticket (AC 3). The implementer can only produce the sheet. Mark the AC open until Ming says so.

7. **Do not touch.** `assets/art/export/` (export overrides the map and is a separate flow), keys, `scale: 2` for 2dPig, `blocks`, and the 13 code-drawn placeholders (OQ-99).

## Risks

- **Alpha.** Source art may have semi-transparent pixels (soft shadows, glass, antialiased edges). Run `listColours` over all 84 frames first to see alpha values other than 0 and 255. Policy:
  - Keep the alpha and map RGB only. The result is then not strictly "a §3 colour at alpha 255", so the test must allow it.
  - Alternatively, the Imersa baked shadow might map to `#202a3a` at about 18% alpha, matching §3. The guide also says "no shadow baked in" for exports. A baked shadow in a pack sprite could be dropped (alpha 0), but that changes the look and is a design decision for Ming.
- **Antialiasing and shading ramps.** Pack art has more distinct colours than the 61-entry palette, so several source shades will collapse to one palette entry. That flattens detail (for example, the wall face versus its shade). Where a ramp has more steps than the palette has, merging is inevitable, and some outlines may disappear. §4 says every object sprite gets a 1 px outline `#2a3140`. Pack sprites are not outlined that way, so after recolouring they will not satisfy §4. The ticket's AC only requires §3 colours, not §4 outlines, so I recommend not adding outlines (that would be redrawing).
- **Semantic collisions.** The same source colour may appear in two roles with different targets (a desk-front brown and a wood-shelf brown). A per-colour table cannot separate them, hence the per-key `overrides`. An exact table plus nearest-colour suggestions will give wrong results for orange wood, green plants, and pink or red accents. Mismatches are visible in the before/after sheet.
- **Missing roles in the palette.** Imersa may have colours with no analogue in §3 (a bright red chair, a purple rug, tall-plant details). Nearest-colour forces a wrong hue, for example red to `e86a5a`. Options: map to the closest accent, or add a colour to §3 (the guide allows "add a colour only by updating this table", but this needs Ming's decision, not the implementer's, and `.hex`, `.gpl`, `.png` must stay in sync).
- **The in-place remap cannot be validated against Imersa sources here.** If Ming's table differs from what the sources would give, the first real `pack` on his machine produces a different atlas. That is acceptable only if the pack applies the same table, which is why the pack route (recommendation 3) is essential. Ming should run `pnpm sprites:pack --out <tmp>` once locally and diff, or the tests should confirm via `meta.version`. Without that, "reproduces the same result" is untested for Imersa. I would add a note in the ticket Handoff asking Ming (or any person with the sources) to run it.
- **Atlas churn.** `meta.version` changes, and the PR will include a binary PNG diff. That is expected. Make sure the client cache-busting works via the version, and that no code keys off the old hash.
- **Guard behaviour.** The pack's `guard()` refuses an overwrite whenever frames would fall to placeholders. Be sure that running `pnpm sprites:pack` in CI or here without the Imersa sources is not part of the check flow.
- **Hand-edited atlas.** The style guide says "nobody edits the atlas or JSON by hand". The in-place tool is scripted and documented, so it is not a hand edit, but it should be recorded as a one-off with its input table, so the repo history explains the discrepancy between the atlas and the sources.
- **Performance.** None meaningful. The remap is a one-off script and a pack-time table lookup.

## Open questions

1. Imersa colours with no §3 role (see Risks). Does Ming prefer forcing them to the nearest accent, or adding colours to §3? This affects the AC wording "only §3 palette colours".
2. Alpha policy: allow partial alpha on frames (with RGB mapped), or force alpha to 0 or 255? Also whether baked shadows in pack sprites are kept, converted to the §3 shadow, or dropped.
3. Should the shading-ramp collapse be accepted (some sprites lose internal detail) or should the table preserve more steps by reusing the nearest lighter or darker palette entry per role? I recommend per-role mapping with Ming's review.
4. Is it acceptable to commit the before/after PNG (it contains Imersa pixels)? Default: keep it out of git, attach to the PR or put it in `.cache`.
5. Does the 2dPig map frame set (5 keys) share the table with Imersa, or does it need its own? Different colour families suggest separate sections, as proposed.
6. Who can run `pnpm sprites:pack` with the Imersa sheets to confirm the reproduction? The ticket should name this as a follow-up or a manual check.

Relevant files:
- /home/user/simap/work/tickets/GAME-004/ticket.md
- /home/user/simap/docs/art/style-guide.md (§3, §8b)
- /home/user/simap/assets/art/sprite-map.json
- /home/user/simap/assets/art/palette/simap-style2.hex
- /home/user/simap/scripts/sprites/pack.mjs
- /home/user/simap/scripts/sprites/palette.mjs
- /home/user/simap/scripts/sprites/derive.mjs
- /home/user/simap/scripts/sprites/contact-sheet.mjs
- /home/user/simap/scripts/sprites/committed-atlas.test.ts
