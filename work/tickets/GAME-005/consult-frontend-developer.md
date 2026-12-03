# Consult: frontend-developer (GAME-005, 2026-12-03)

GAME-005 consult (read-only; no shell, so I could not run `sprites:palette` or measure rects). Everything on the MetroCity sheets comes from docs/visual-overhaul/README.md §4 and the images I viewed, not from pixel reads.

## Findings

**1. Atlas packing without the Imersa sheets**
- `resolveSources` (`scripts/sprites/pack.mjs`) puts a key whose source sheet is missing on the placeholder path, and `guard()` then refuses to write. Adding keys therefore needs a pack feature. Without it, `office.png` cannot be rebuilt here.
- The shelf layout is recomputed for ALL frames. Any new key moves the old frames, so an append tool cannot just add pixels in free space. It has to re-layout and rewrite `office.json` x/y for every frame. A repack that takes the old pixels is the cleaner way to do that.
- `pack()` does not read the committed `office.json` except in `guard()`. `recolour-atlas.mjs` does read it, so that tool already has the pattern.

**2. MetroCity sources**
- Files, sizes and layout are as listed in README §4:
  - `v1/CharacterModel/Character Model.png` is 768x192: 6 rows = 6 skin tones, 24 columns of 32x32.
  - `Hair/Hairs.png` is 768x256: 8 styles.
  - `Outfits/Outfit1-6.png` are 768x32.
  - `v2/Suit.png` is 768x128 and `Suit1.png` is 768x160.
  - `Shadow.png` is 32x32.
- Columns are 4 directions x 6 walk frames, in the order front, side, back, other side. Which side is `e` and which is `w` needs checking in a contact sheet. I could not tell from the thumbnail.
- The body is nude and bald, and the head is part of the body cell (a head and body cell is one 32x32 frame).
- The 6 skin rows have the same silhouette in different palettes. Derive from ONE row and drop the other five. Which row, and which shade becomes light/mid/dark, is to be decided (see Open questions).
- Because the body is nude, a character that wears only `avatar.shirt.*` placeholders would look wrong. The default top needs MetroCity art too (see Recommendation 3).
- Outfits are one layer: shirt and pants together. A split is feasible by colour role (see Recommendation 5), not by geometry.
- The 2.0 Suit sheet carries hats in the same rows as the outfits. They need hand-picked rects.

**3. How derive output reaches the atlas**
- The route in style guide §8b is a committed derived sheet in `assets/art/derived/`, cut by a sprite-map source named `derived` (`files` entry; `head: [dx, dy]` on body keys).
- `export` cannot carry `head`.
- `export` also uses `exportAnchor`, which would place a 32x32 body at bottom-aligned anchor `[0, 0]` and so does not fit the grouped-placement rule used by `character.ts`.
- `derive.mjs` refuses an export key that is also a sprite-map key.
- `committed-atlas.test.ts` is satisfied by the map route. Every sprite-map key must have meta source `map`, and every other key must be `placeholder` or `export`.
- `selfCheck` allows `head` only on `avatar.body.*` keys.
- `tableFor(recolour, source, key)` only touches `imersa-office` and `2dpig-office`, so the `derived` source is not recoloured by the recolour pass.

**4. Registry state in `src/lib/sprites/keys.json`**
- Present today: `avatar.body.{front,back,sit.*,stand.{n,e,s},walk.{n,e,s,w}.{0,1}}`, `avatar.hair.{1..3}.{front,back,walk.*}` (with optional `.e/.n/.s` keys), and `avatar.shirt.*`.
- ABSENT from the registry, though `character.ts` already requests them:
  - `avatar.shadow`
  - `avatar.head.{s,e,n,w}`
  - `avatar.body.stand.w`
  - `avatar.body.walk.{d}.{2,3}`
  - `avatar.hair.{1..3}.walk.{d}.{2,3}`
  - hair styles 4-6
  - `avatar.top.<item>.*` and `avatar.pants.<item>.*`
  - `avatar.headwear.*`
- Today every avatar key is `placeholder` in meta.sources.
- `walkKeyFrame` switches to 4-frame art when `avatar.body.walk.<d>.3` exists, else it uses `floor(frame/2)`. So body, shirt and hair `.2/.3` frames must land together, or the frame mapping desyncs between layers.
- `hairCandidates` tries `avatar.hair.N.<d>` before `walk.<d>.<f>`. If a static `<d>` hair key exists, the hair stays put while the head bobs. For a walk, ship only `walk.<d>.<f>` hair, or make `<d>` equal to frame 0 and expect a bob mismatch.
- Grouped layers (head, face, hair, headwear) are placed at `body.anchor + body.head`, NOT at their own anchor. So head, hair and hat cuts must share one head-rect origin. The head image is one per direction, and bobbing is carried by the body's per-frame `head` offset.

**5. Credits**
- `credits.test.ts` takes table rows from `CREDITS.md` above the word "Rejected". It requires `CREDITS.length === rows.length`, and the same pack, author, URL and verbatim attribution (column 6) per row.
- To pass: add a table row, and remove or reword "Checked, not used yet" and the "No sprite uses them yet" note. Add a `CREDITS` entry in `src/lib/credits.ts`. Add an assertion for the MetroCity attribution to the second test.
- Conflict to flag: the spec (VIS-03) and README give the attribution as "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0", while `CREDITS.md` has the full-URL form "(https://jik-a-4.itch.io/metrocity-free-topdown-character-pack), CC0". Per CLAUDE.md the spec wins unless Ming decides otherwise. The other entries use full URLs. Either is fine, but pick one and make the md row, `credits.ts` and the test identical.
- The Credits page copy (`src/ui/copy/credits.ts`) is generic and needs no change.

## Recommendations

**R-1 (criterion: Stand/walk from MetroCity; reproducibility). Pack option "keep from committed atlas".**
- Add `--keep-atlas` (or `fallbackAtlas`) to `pack()`: when a map frame's sheet file is missing AND the committed `office.json` marks that key as `map`, crop the pixels by the committed rect from the committed `office.png`. Reuse the committed anchor (and `head`), skip the recolour (already applied), and keep source `map`.
- Then pack as usual. The shelf layout re-runs over everything. Pixels stay byte-identical because crop and blit are lossless.
- Do not use the option when the sheets exist. Someone with the sheets reproduces the same pixels from source, which GAME-004 already says is true.
- Warn loudly, and keep the guard for keys that are neither present nor in the committed atlas.
- This is better than a separate append tool: one packer, no divergence, the layout change is handled, and `meta.version` is recomputed from the full PNG.
- Tests:
  - pack with a fake missing sheet plus a fake old atlas gives identical frame pixels after the layout shift;
  - the option off keeps the guard;
  - a committed-atlas run gives the same pixels for every pre-existing map key, plus a hash check on one Imersa key.
- Document it in style guide §8b next to Recolour.

**R-2 (criteria: native 32x32; head at anchors; index colours). Derive pipeline.**
- Generate the derive JSON with a small committed generator script (for example `scripts/sprites/metrocity-derive.mjs`) or write it as explicit JSON. Do not hand-type roughly 30 cells per file: the grid is regular (cell (d*6+f, row) x 32).
- Use one derive file per layer kind (body, head, shadow, hair, outfit) and one derived sheet per layer in `assets/art/derived/`.
- Derived sheet loading: `{ "source": "derived", "sheet": "<file>", "rect": [...], "scale": 1, "tiles": [1,1], "head": [dx,dy] }`. Add the derived source with its `files` map to `sprite-map.json`, and remember `tiles` must be `[1,1]` for avatar keys.
- Bodies and hair keep `anchor` omitted ([0,0]).
- Head: cut ONE head rect per direction from frame 0, with a fixed rect for all directions. `head` offsets per body frame absorb the 0 or 1 px bob. After the cut, body cells clear the same head rect (`clear` step), keeping the neck/shoulders. Check for gaps with the contact sheet.
- Colour mapping: derive with `map` and `"strict": true` (it lists unmapped colours, so use it to discover). Skin shades go to light/mid/dark. Outlines and eye pixels map to fixed `#rrggbb` (not index), so they survive the tint. Do NOT map the outline into the three greys.
- Frame mapping: frame 0 = `stand`; `walk.0..3` pick 4 of the remaining 5 (likely src 1, 2, 4, 5 if frames 1..5 are a 2-contact + passing cycle, to be confirmed on the contact sheet). Apply the same index list to body, head offsets, hair and outfits.
- Add `avatar.body.stand.w`, `walk.{d}.{2,3}` and the matching hair `.w` keys. `perDir` tries `w` first, so both sides drawn avoids mirroring.

**R-3 (criteria: layers; Credits). Registry and keys.**
- Add the new keys to `keys.json` (layer `avatar`, `shadow: false`, `blocks: false`) and the matching optional flags.
- Mark the keys that now have art as non-optional only if every one is produced. Otherwise `selfCheck` fails on a missing frame.
- Placeholder code (`scripts/sprites/placeholders.mjs` lines 40-90, `DRAW.avatar` around 435) handles only the old key forms (`avatar.body|shirt|hair`, with stand/walk `n/e/s` regexes). Check that new keys such as `avatar.head.s` do not throw, and keep placeholder frames for what you do not ship.
- Default top: either derive `avatar.shirt.*` from a plain MetroCity outfit so the default (`top.item === null`) is dressed, or add the `avatar.top.<item>` keys and change the default look. The cheaper option keeps `fromAvatarLook` unchanged: map `avatar.shirt.*` stand/walk (the existing keys) to MetroCity Outfit1 with its shirt colours index-mapped and pants fixed colours.
- Outfit item: in the top slot as `avatar.top.outfitN.*`, with `pants: null`. A split needs hand masks and is the item the ticket itself flags as growing.

**R-4. Top/pants split.** Try it by colour role first (`keepColours`/`dropColours` with shirt shades vs pants shades), using `sprites:palette --row` on each outfit. Where the colours overlap or the geometry is not clean, keep "outfit = one item": shirt in the index colours, pants in fixed colours. Only one tint exists per layer (three greys), so a single layer cannot carry two independently recoloured garments.

**R-5. Credits and docs.** Add the CREDITS row, `credits.ts` entry and test assertion as above. Update style guide §5/§7 (the Avatars row at line 141 lists the 40-frame set) to the VIS frame set.

**R-6 (Test plan). Tests.** Manifest key presence (existing `committed-atlas.test.ts` plus `registry.test.ts`), `credits.test.ts`, a derive test for the `head` sprite-map field, and a "walks all directions" manual check on the check-in map. Contact sheet via `pnpm sprites:contact` for Ming.

**R-7. Split recommendation: yes, two to three PRs.**
1. Tooling PR: the pack option (R-1) plus tests and style guide §8b. Small, tooling only, independently reviewable.
2. Body/head/shadow/default shirt PR: R-2/R-3 for body, head, shadow and the default dressing, plus credits (the credit must ship with the first MetroCity pixel, per spec), §5/§7 docs. This is the ticket's acceptance-critical part.
3. Hair (6+ styles x 4 directions x 5 frames, the largest key count), outfit items and 2.0 hats: its own ticket, since hats pair with `trim` hair variants and `headwear` `hairMode` (spec says "trim hair together with the first brimmed hat").
- The cut gives Ming one contact sheet for the nude-body-plus-default-top look and one for the wardrobe.
- If only one ticket is allowed, do 1 and 2 under GAME-005 and move hats and extra hair styles out as a follow-up (R4).

## Risks
- The pack option makes the committed atlas a source for those frames. Imersa frames then depend on the previous commit. Keep it opt-in and keep the guard on by default.
- The same walk-frame mapping must be used for body, hair and outfit or the layers desync (`walkKeyFrame` plus `hairCandidates`).
- Head placement relies on one rect per direction. If MetroCity's head moves more than 1 px between frames, there are gaps (an acceptance criterion).
- Creating the `.w` keys avoids mirror flipping (and the mirrored `tile - x - w` offset); the tests cover `flip`.
- `committed-atlas.test.ts` requires a key to be exactly `map` or `export`/`placeholder`, and the sprite-map `derived` source must exist in the file or `sheetOf` errors.
- Strict mapping may surface many shades per layer (hair 3-8, outfits 4-12 colours). Collapsing them to three greys flattens the art and may look different from the pack. Ming reviews.
- Atlas size grows (shelf pack at 1024 wide).
- Pixel bytes of non-MetroCity frames must remain identical: verify by hash in a test.

## Open questions
- Which of the 6 skin rows (shade mapping) becomes the base, and does Ming want the Imersa/2dPig recolour palette's skin ramp (style guide §3 skin `#f6d0b1 #e8b48f #c98e66 #8d5a3b`) used as the index source?
- Which attribution form: full URL (CREDITS.md) or short "(jik-a-4.itch.io)" (spec)?
- Does the default dressed look use `avatar.shirt.*` (keeping `fromAvatarLook`) or new `avatar.top.*` items?
- Is hair (more than 3 styles) and the hats in or out of GAME-005? And does the walk cycle skip a source frame (which of 1..5)?
- Is a split into 2-3 PRs acceptable, with the tooling PR first?

Files: /home/user/simap/work/tickets/GAME-005/ticket.md, /home/user/simap/scripts/sprites/pack.mjs, /home/user/simap/scripts/sprites/derive.mjs, /home/user/simap/scripts/sprites/recolour-atlas.mjs, /home/user/simap/scripts/sprites/committed-atlas.test.ts, /home/user/simap/src/lib/sprites/character.ts, /home/user/simap/src/lib/sprites/keys.json, /home/user/simap/assets/art/sprite-map.json, /home/user/simap/assets/art/CREDITS.md, /home/user/simap/src/lib/credits.ts, /home/user/simap/src/lib/credits.test.ts, /home/user/simap/docs/art/style-guide.md.
