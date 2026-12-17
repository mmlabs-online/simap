SIM-250 consult (frontend/sprites, read-only). Nothing was edited.

## Findings

1. **The tree export is rejected by the packer as written.**
   - `exportAnchor` (`scripts/sprites/pack.mjs:42-54`) accepts only `h == tiles_h*32` or `+16` headroom.
   - With `tiles [2,2]`, the 64x128 tree gives "canvas 64x128 must be 64x64 or 64x80", and `resolveSources` (`pack.mjs:82-83`) turns that into a pack error.
   - The 32x48 figures on `tiles [1,1]` are fine: h=48 is 32+16, so the anchor is `[0,-16]`.
   - `tiles [2,4]` would make the packer happy, but it makes the footprint 2x4 (8 tiles blocked).
   - So the 2x2 option needs a packer change. The ticket's `anchor [0,-64]` is exactly what `exportAnchor` would compute (`[0, -(h-eh)]`) once the check allows 64 px of headroom.

2. **How exports are picked up.**
   - `resolveSources` (`pack.mjs:72-88`) scans `assets/art/export/*.png`, and the file name is the registry key.
   - Export wins over map and placeholder (`pack.mjs:135-139`), so the four PNGs are picked up automatically once the keys exist in `keys.json`. An export for an unknown key is an error (`pack.mjs:76-79`).
   - `assets/art/export/decor.xmas.*.png` do not exist yet, so run `node scripts/sprites/xmas.mjs --export` first (`xmas.mjs:688-694`).
   - `--keep-atlas public/sprites` is mandatory. The map-sheet sources are not in the repo, and `pack.mjs:144-157` copies those frames byte for byte from the old `office.png`.
   - Existing frames then stay unchanged. The `committed-atlas.test.ts:121` self-test (keep-atlas re-pack reproduces the committed files byte for byte) plus a new fixture prove it.
   - Resulting manifest values:
     - tree: w 64, h 128, anchor `[0,-64]`, tiles `[2,2]`, source `export`.
     - the three figures: w 32, h 48, anchor `[0,-16]`, tiles `[1,1]`.

3. **`drawPlaceholder` throws for an unknown group.**
   - `placeholders.mjs:640-641` has no drawer for `decor`, and `key.split(".")[0]` is also `decor`. So `pnpm sprites:pack --no-map`, `placeholders.test.ts` and `registry.test.ts` (which loop over registry keys) would fail.
   - Exports mask this in the real pack, but not in those tests.
   - `placeholders.mjs:625-629` also gives non-`TALL` groups zero headroom, so the placeholder canvas would not match the export canvas.

4. **The library is derived from the registry, so there is no list to edit in `src/lib/map-items`.**
   - `library.ts:27-71` builds `LIBRARY_ITEMS` from `PLACEABLE_ENTRIES` filtered by `FIXTURE_GROUPS` (`item-spec.ts:41-69`).
   - A new group is therefore needed in `FIXTURE_GROUPS`, or the items are not placeable. Suggested group: `decor`, inserted alphabetically between `counter` and `door`.
   - `kind` becomes `fixture` via `kindOf` (`item-spec.ts:129-135`).
   - Size comes from the registry `tiles`, and it is not "fixedSize": `library.ts:44` makes only `chair.public` and the kiosk fixed. The Admin could therefore resize the items. This is the same as the SIM-178 plants, so leave it. Consider adding the tree to `FIXED_SIZE_FIXTURES` (`library.ts:19`) so a resized tree does not stretch weirdly. That is optional, to be decided in the plan.
   - `art.ts:8` builds `ALLOWED_GROUPS` from library groups, so `decor.*` frames become selectable as custom art for any item that fits. This is harmless. `spriteFits` already filters out the tree for a 1x1 item.

5. **Depth (RoomMap painter order).**
   - Static placement sorts items by `row = y + d - 1`, the footprint's bottom row (`placement.ts:747-763`), then paints them in that order. The final op sort is by layer rank, then insertion order (`placement.ts:1021-1027`).
   - The tree with footprint d=2 at `y` sorts at row `y+1`, so it paints after everything on rows up to `y+1` and before row `y+2`. Its 2 overhang tiles (rows y-2, y-1) paint over any wall, rug or furniture on those rows. Wall and floor layers rank below furniture, so the tree covers walls.
   - Characters: `emitItem` registers each non-floor, non-shadow, non-overlay op as an occluder with `baseY = (row+1)*TILE` (`placement.ts:924-929`). `characterPainter` (`depth.ts:61-62`) masks pixels of any character whose feet are above that line (`o.baseY > feetY`) and whose box overlaps the op. An avatar standing on rows y-1 or y-2, behind the trunk, is hidden by the overhang. One on row y+2 is in front.
   - The occluder box is the whole 64x128 frame, so overlap tests are generous, but masking only erases the frame's opaque pixels.
   - Shadow: `keys.json` `shadow: true` draws a 4 px strip at `(y+d)*TILE-1` (`placement.ts:852-861`). For the tree that is the footprint bottom, which is correct.
   - The figures behave like `plant.tall` (1x1 plus 16 px overhang). A tree at `y < 2` draws above the room. `bounds` is a union of ops (`placement.ts:283`, `:822`), so the map grows upward, but verify this in the screenshot. No validator rule stops `y=0`.

6. **`pack.mjs` has no other per-key logic. The registry has no `headroom` field.** The `RegistryEntry` type is in `src/lib/sprites/types.ts:16-32`.

7. **LAY-08 AI exclusion.**
   - `src/lib/layout-ai/brief.ts:28` excludes only the kiosk. The new `decor` fixtures would be offered to the AI generator as furniture.
   - The ticket lists "placing them with the LAY-08 AI generator" as out of scope.
   - So add an exclusion for group `decor` next to the `KIOSK_KEY` line, with a test in `brief.test.ts`.
   - Alternatively, accept that the AI may use them and amend the scope. Ask Ming.

8. **No `package.json` script exists for `xmas.mjs`.** Sibling scripts are `sprites:cookie` and `sprites:pets` (`package.json:23-24`), and CLAUDE.md Commands lists them. `xmas.mjs` runs standalone with `--export`, `--out` and a review sheet at `.cache/sprites/xmas-preview.png`.

## Recommendations (files and values)

**A. Registry** (`src/lib/sprites/keys.json`, alphabetical after `counter.*`, before `desk.*`; objects use the existing shape):
- `decor.xmas.tree`: `{"group":"decor","dir":null,"layer":"furniture","tiles":[2,2],"blocks":true,"shadow":true}` (plus the headroom field from B).
- `decor.xmas.snowman`, `decor.xmas.santa`, `decor.xmas.snowqueen`: same but `"tiles":[1,1]`, `blocks:true`, `shadow:true`, layer `furniture`.
- That mirrors `plant.tall` (`keys.json:3319-3326`). The AC "block walking on their footprint like plant.tall" holds because `blocks:true` is read from the registry spec and from the manifest (`committed-atlas.test.ts:82`).

**B. Packer headroom (the real design change).**
- Add an optional `headroom` number to the key entry and to the `RegistryEntry` type (`types.ts`). Set it to 64 on the tree only.
- In `exportAnchor` (`pack.mjs:50`) accept `h === eh + (entry.headroom ?? 0)` in addition to the existing `eh` and `eh+16`. Update the error text.
- This keeps existing keys byte-identical and typo-safe. The alternative of "any multiple of 32" loosens validation for every key.
- Update `pack.test.ts:63-66` with `exportAnchor({tiles:[2,2],headroom:64}, 64, 128)` giving `{anchor:[0,-64]}`.
- Update `placeholders.mjs:626-628` to use `entry.headroom ?? (TALL.has(group) ? 16 : 0)`.
- Check the style-guide §8 text (`docs/art/style-guide.md:189`) and amend it for the 64 px case.
- Decide whether `derive.mjs:231` (the other `exportAnchor` caller) needs a change. It should not.

**C. Placeholder.** Add `"decor"` to `TALL` (`placeholders.mjs:11-25`) and a `decor` drawer in the DRAW table, which is a simple tree or figure silhouette. Add rows to `placeholders.test.ts:~23` (`[key, w, h, anchor]`), for example the figures `32, 48, [0,-16]` and the tree `64, 128, [0,-64]`.

**D. Groups.** `item-spec.ts:41-69`: add `"decor"` to `FIXTURE_GROUPS`. `palette.test.ts:262-268` maps key to group, so add the four. `layout.test.ts` may check the group list. `registry.test.ts:~66` lists the SIM-178 keys, so add the four keys there.

**E. Migration** `db/migrations/<ts>_map_items_xmas.sql`. Copy the shape of `20261209140000_map_items_decor.sql` and base it on the newest `map_items_seed` body, which is `20261217100000_lottery_kiosk_wide.sql` (`:59-62` shows its row style).
- Replace the `map_items_seed` function with the full library list in `LIBRARY_ITEMS` order. `sql-sync.test.ts:98-101` demands exact equality (`seedRows(latestSeed) == libraryRows`). Order is group then key, so the four `decor` rows go between the `counter` and `door` rows.
- Insert the four rows per existing org from `map_item_catalogs`, with the same `(built-in)` name-clash guard and `on conflict (org_id, builtin_key) do nothing` as `:108-122`.
- Row values: `('decor.xmas.tree','decor xmas tree','decor',2,2)`, and the three figures `('decor.xmas.santa','decor xmas santa','decor',1,1)`, `...snowman...`, `...snowqueen...`. The name is `mapItemName(key)`, which turns dots into spaces.
- It is expand-only, with no DDL. The previous image drops unknown `builtin_key`s, as the SIM-178 header notes. Include a rollback note.
- Update `sql-sync.test.ts`:
  - Add `backfill250 = readFileSync(...)` and a `SIM_250_KEYS` list.
  - Add a test that the backfill rows equal the four `LIBRARY_ITEMS` rows.
  - Add `SIM_250_KEYS` to the `later` set at `:120-126`.
- Update `db/migrations/README.md:272` (new row counts) and `scripts/schema-check.mjs`: the counts 85 and 84 at `:1507-1539` (+4) and the key list `newKeys` at `:1555-1556`.
- `src/server/map-items/map-items.db.test.ts` hard-codes SIM-178 key counts, so update it. Run `pnpm test:db` and `pnpm schema:check`.
- Org-scoped and audited behaviour is inherited. The org-wide seed is the same function that already does this.

**F. Atlas test fixture.**
- Before re-packing, generate `scripts/sprites/fixtures/atlas-before-sim-250.json` with `frameDigest` over every committed frame. The shape is `{w,h,anchor,head,tiles,blocks,source,sha}`, as in the other fixtures.
- Add a `SIM_250_KEYS` constant in `committed-atlas.test.ts`, after `SIM_218_KEYS` (`:55`), and a new "every pre-SIM-250 frame is unchanged" test modelled on `:330-367`. It checks the length (the old frame count + 4) and that every non-`before` key is a SIM-250 key.
- Add the four keys to the length arithmetic and the `!(k in before)` exclusions of each existing "pre-X" test (`:270-280`, `:304-326`, `:349-366`, `:390-396`, `:420-425`, `:449-452`). The GAME-044, 047 and 049 tests use a `/^pet\./` regex and hard-coded totals (`:477-482`, `:506-510`, `:534-538`), so add `decor.xmas.` to those regexes and `+4` to those totals.
- Add a specific test that the four frames are `source: export` with the sizes and anchors above.
- `scripts/sprites/xmas.test.ts` keeps pinning the art, so no change is needed there.

**G. Snapshots.**
- `placement.golden.test.ts.snap`, `editor.golden.test.ts.snap` and `layout.golden.test.ts.snap` are generated per registry key at `@0,0`, `@5,3` and `@9,7`.
- Run `pnpm test -u` and review the diff. It should be pure additions of 12 key lines per golden test (4 keys x 3 positions), with no change to existing lines. The tree at `9,7` on a 10x8 grid should be rejected out of bounds.
- Also add or extend `item-spec.test.ts` (the SIM-178 block at `:73-79`: the tree is 2x2, the figures are 1x1, `blocks` true, layer furniture), `library.test.ts:56-77` and `art.test.ts`.
- In `placement.test.ts`, add one depth test beside `:1801-1810`: a tree at `y=4` sorts after a table on row 4 and before a row-6 item, and its occluder `baseY` is `(5+1)*32`.
- `src/lib/layout-ai/test-catalog.ts:56` is only needed if you add the brief exclusion test.

**H. Tree footprint 2x2 vs 2x1.**
- 2x2 (anchor `[0,-64]`, recommended default):
  - Pros: the base occupies a square, which looks right. The trunk and presents stay inside the blocked area, and the 2 overhang tiles are limited to what the sprite visually covers.
  - Cons: it needs the packer `headroom` change. It blocks 4 tiles and a 2x2 placement wastes space, but a real tree needs that.
- 2x1 (anchor `[0,-96]`):
  - Pros: it blocks only 2 tiles.
  - Cons: the 3 overhang tiles are much more than the existing 16 px max (`exportAnchor` would need `headroom 96`). Avatars can walk "inside" the visible trunk and be hidden by 2-3 tiles of tree. Depth fights are more visible.
  - It also contradicts the 2 tiles wide x 2 tall base of the drawn art.
- Recommend 2x2 because the base of the drawn tree is wide and square. Ask Ming (the ticket's open question).

**I. package.json script.**
- Worth it: `"sprites:xmas": "node scripts/sprites/xmas.mjs"` (the `--export` flag is passed through). It is a one-line addition next to `sprites:pets` at `package.json:24`.
- Add it to the CLAUDE.md Commands line that lists the art tooling, as the ticket says.
- The script has no output-dir flag. It writes review PNGs to `.cache/`, which is already the convention.

**J. UI.**
- No new UI code is needed. `Palette.tsx:87-105` uses `ItemSwatch`, which renders the frame via `FramePreview` scaled to a fixed `SWATCH` box (`ItemSwatch.tsx:57-67`). A 64x128 frame gets scaled down into a square box, so check the tree preview in the screenshot.
- `src/ui/mapItems/map-item-art.test.ts:145-153` would catch frames larger than 1x1 for a 1x1 item.
- UI PR rules (CLAUDE.md): screenshots in `work/tickets/SIM-250/screenshots/`, linked with `?raw=true`.

**K. Screenshots and manual checks.**
- Use a dev demo page such as `/dev/roommap-busy`, or one new demo fixture with the four items placed, and take screenshots with Playwright.
- Needed shots:
  - The four items on a floor with a wall behind, with an avatar behind the tree and one in front.
  - The tree at `y=0/1` (top clipping).
  - The editor palette group showing the four previews.
  - Armed placement and an invalid placement overlapping a blocking item.

**L. Docs.** Add the style-guide §7 inventory row and spec amendments, as the ticket lists:
- `docs/art/style-guide.md:169` area (inventory table).
- `docs/spec-v1.md` LAY-07 (around `:873`), plus the SHL-04, SHL-06 and §10 out-of-scope lines.
- The note about the 64 px headroom in §8 (`:189`).
- `assets/art/sprite-map.json:2685` is a comment on "drawn in placeholders.mjs"; add the xmas keys there only if it is a maintained list, otherwise skip.

## Risks
- The tree needs the packer `headroom` change. If this is skipped, `pnpm sprites:pack` fails with an export error. The change touches kit-adjacent art tooling (`scripts/sprites/**` is not kit-managed, so it is fine).
- `placeholders.mjs` missing a `decor` drawer breaks `registry.test.ts`, `placeholders.test.ts` and a `--no-map` pack.
- 8+ existing "pre-X frame unchanged" tests have hard-coded totals and regexes. Missing one makes `pnpm test` fail.
- The migration seed body must equal `LIBRARY_ITEMS` order exactly (`sql-sync.test.ts:98-101`). Order is by group, then key, so `decor` lands between `counter` and `door`. Check against the `20261217100000` seed.
- The AI generator would offer the items unless excluded (finding 7).
- High-path status is unknown: `db/migrations/**` is probably a High path in `.github/risk-tiers.yml`, so the plan gate applies.
- A tree overhang at the top rows may clip or grow the map bounds (check in screenshots).
- Seasonal items stay in rooms until an Admin removes them (out of scope by design).

## Open questions
1. Tree footprint: 2x2 (recommended) or 2x1? Needs Ming's answer, per the ticket.
2. Group name: `decor` (recommended) or `seasonal` or `xmas`? It becomes the palette group heading and the permanent `group_name`.
3. Should the AI generator exclude the new group (recommended), or may it place them?
4. Should the tree be a fixed-size fixture (`FIXED_SIZE_FIXTURES`, `library.ts:19`)? SIM-178 decor keys are resizable.
5. Add the `headroom` field to the registry (recommended), or loosen the packer rule globally?

Key files: `/home/user/simap/scripts/sprites/pack.mjs`, `/home/user/simap/scripts/sprites/xmas.mjs`, `/home/user/simap/scripts/sprites/placeholders.mjs`, `/home/user/simap/scripts/sprites/committed-atlas.test.ts`, `/home/user/simap/src/lib/sprites/keys.json`, `/home/user/simap/src/lib/sprites/item-spec.ts`, `/home/user/simap/src/lib/sprites/placement.ts`, `/home/user/simap/src/lib/sprites/depth.ts`, `/home/user/simap/src/lib/map-items/library.ts`, `/home/user/simap/src/server/map-items/sql-sync.test.ts`, `/home/user/simap/db/migrations/20261209140000_map_items_decor.sql`, `/home/user/simap/db/migrations/20261217100000_lottery_kiosk_wide.sql`, `/home/user/simap/scripts/schema-check.mjs`, `/home/user/simap/src/lib/layout-ai/brief.ts`.
