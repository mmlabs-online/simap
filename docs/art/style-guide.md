# simap pixel-art style guide

Status: v1 draft, 2026-11-20. Decisions: D41–D46, D48–D52 (`work/decisions.md`). Reference mockup: the "Simap Room Map"
artifact (style 2, 32 px, UI A). Everything in that mockup is placeholder art drawn by code; it shows the target
quality, not final sprites.

## 0. Phase 1: reuse packs as they are (D54)

To ship the map sooner, phase 1 uses objects cut from free packs **with their original colours**. Sections 3–5
(palette, drawing rules) apply in phase 2, when Ming recolours and touches up the art. VIS-04 (GAME-004) recoloured
the pack (map) frames of Imersa and 2dPig to the section 3 palette; see section 8b, *Recolour*.

Phase 1 rules:
- Licences still apply (D45, section 9): no pack is used before its licence row is in `assets/art/CREDITS.md`.
- Prefer **one main pack** for floors, walls, desks and chairs so the room looks consistent; fill gaps from a second
  pack only when needed.
- Packs drawn at 16 px are scaled 2× with nearest-neighbour to the 32 px grid (no redraw).
- Nobody cuts sprites by hand: the pack's original sheet is stored in `assets/art/sources/<pack>/` and
  `assets/art/sprite-map.json` lists, for each key, the source sheet and the rectangle to cut (plus scale and
  anchor). The packing script (SIM-024) cuts, scales and packs them.
- Keys with no source in any accepted pack keep the code-drawn placeholder (for example `rack.server`, `device.phone`,
  `whiteboard`) until drawn in phase 2.

## 1. Where the pixel style is used (D52)

| Pixel / game style | Clean UI kit (no pixel art) |
|---|---|
| Sign-in and org picker screens | Members, Devices, Approvals |
| Room browser and room map (availability, who sits where) | Groups and projects, audit log, CSV export |
| My seat, request a seat, "My requests" | Manager dashboard and numbers |
| Seat panel opened from the map | Room and seat management tables; the layout editor's chrome (its canvas is pixel art) |

Rules:
- Body text, numbers, tables and forms are never in a pixel font, on any screen. Pixel styling goes into art, frames,
  headings and decoration only, so everything stays readable.
- The clean UI kit (SIM-003) stays the base for both columns. Pixel surfaces add art and pixel accents; they do not
  replace the kit's controls.

## 2. Grid and rendering

- Tile: **32 × 32 px** (D48). Rooms are measured in tiles (width × height).
- Sprites snap to whole tiles. A sprite may cover several tiles (a desk is 2 × 1, a meeting table 3 × 2).
- Rotation: 0°, 90°, 180°, 270° only. A sprite that needs different art per direction ships one frame per direction
  (`.n`, `.e`, `.s`, `.w`); symmetric sprites ship one frame.
- Scaling: whole numbers only (1×, 2×, 3×), `image-rendering: pixelated`, no smoothing, no sub-pixel positions.
- View: top-down with a 3/4 tilt. Horizontal surfaces (desk tops, floors) are seen from above; front faces (desk
  front, wall face, cabinet front) are visible as a 4–8 px band below the top.

## 3. Palette (style 2, "modern office")

One palette for every sprite. Art from other packs is recoloured to it (Pixelorama: Image → Palette → map to palette).
Add a colour only by updating this table.

| Role | Hex | Use |
|---|---|---|
| Outline | `#2a3140` | 1 px outline on every object sprite (not floors or walls) |
| Shadow | `#202a3a` at 18% | soft contact shadow under objects |
| Carpet / alt / line | `#d9dee5` `#d2d8e0` `#c6cdd7` | work zone floor |
| Lavender / alt / line | `#d3cdea` `#cbc4e5` `#bcb3db` | meeting zone floor |
| Wood floor / line | `#eadfca` `#d8c9ae` | lounge / entrance floor |
| Wall top / highlight | `#8b95a7` `#a2acbc` | wall top face |
| Wall face / shade / base | `#eef1f5` `#dfe3ea` `#98a1b0` | wall front face, skirting |
| Glass / highlight / frame | `#bfe3f5` `#eaf7ff` `#7d8896` | windows, glass partitions |
| Desk top / highlight | `#f6f5f2` `#ffffff` | desk surfaces |
| Desk front / dark / leg | `#d8d3ca` `#c3bdb2` `#8c95a3` | desk faces and legs |
| Chair / dark / highlight / base | `#2f8f8a` `#236e6b` `#4fb3ac` `#3a4250` | office chairs (teal accent) |
| Screen frame / screen / screen light / glare | `#262b33` `#3b7dd4` `#6aa3ee` `#d6e8ff` | monitors, laptops |
| PC / PC light / LED green / LED blue | `#353b45` `#4a515d` `#5ee08f` `#38bdf8` | PC towers, racks |
| Light device / dark | `#b9c0ca` `#9aa2ad` | laptop body |
| Keyboard / keys | `#e3e6ea` `#c6ccd4` | keyboards, mice |
| Plant leaf / dark / light, pot / pot dark | `#4ea56b` `#337a4d` `#7cc893`, `#f2efe9` `#d6d1c6` | plants |
| Cabinet / dark / handle | `#bcc4ce` `#9ea7b2` `#eef1f4` | filing cabinets, doors |
| Wood furniture / dark | `#c9a27a` `#a5805c` | shelves |
| Soft furniture / dark / light | `#5a7bd6` `#4462b5` `#7d98e3` | sofas |
| Table / dark | `#ead9c0` `#cdb995` | meeting and coffee tables |
| Accent warm | `#e86a5a` `#f2c14e` | mugs, books, lamp, small details |
| Floor mint / alt / line | `#d3ebdf` `#c8e3d6` `#b4d5c5` | mint zone floor |
| Floor sky blue / alt / line | `#d2e3f3` `#c6daee` `#b1c9e2` | sky blue zone floor |
| Floor sand / alt / line | `#efe4cb` `#e7dabd` `#d7c7a4` | sand zone floor |
| Floor peach / alt / line | `#f4dbd1` `#eccfc3` `#dfbaab` | peach zone floor |
| Floor grey / alt / line | `#e5e4e1` `#dbd9d5` `#c9c6c0` | grey zone floor |
| Floor (seasonal): Christmas plaid | `#d9837a` `#c96f66` `#7fae86` `#f3e6d0` `#5f9068` | `floor.xmas.plaid` |
| Floor (seasonal): Christmas snow | `#eef3f8` `#c9d9ea` `#d8e4f0` | `floor.xmas.snow` |
| Floor (seasonal): Candy cane | `#e58a80` `#f6efe6` `#9cc4a2` | `floor.xmas.candycane` |
| Floor (seasonal): Pine and lights | `#b7d6b4` `#a6c9a3` | `floor.xmas.pine` |
| Floor (seasonal): New Year night | `#3e4f78` `#c6d0e6` `#fff3c4` | `floor.newyear.night` |
| Floor (seasonal): New Year confetti | `#f7efd9` | `floor.newyear.confetti` |
| Floor (seasonal): Gold 2027 | `#f1dfae` `#e3cc8f` `#fff6d8` `#d4b46a` | `floor.newyear.gold2027` |
| Floor (seasonal): Holly | `#faf6ee` `#8fa98a` `#7fa0a8` `#647f62` `#5f8088` `#d64a52` `#a8343c` | `floor.xmas.holly` |
| Floor (seasonal): Winter frost | `#f4f6f8` `#a9c2d4` `#7b9bb2` `#c9d3db` | `floor.winter.frost` |
| Floor (seasonal): Gingerbread | `#fbf7f0` `#a86d36` `#e9ecef` `#c98a4b` `#3a2a20` `#e8b8a0` `#fffaf2` | `floor.xmas.gingerbread` |
| Floor (seasonal): Gingerbread house | `#b98450` `#d29a62` | `floor.xmas.gingerbread.house` |
| Decor (seasonal): Tết | `#3a2a20` `#a86d36` `#4ea56b` `#337a4d` `#7cc893` `#f2c14e` `#fff6d8` `#d4b46a` `#f59e0b` `#e58a80` `#f4dbd1` `#fffaf2` `#c96f66` `#a8343c` `#d64a52` `#e86a5a` `#5a7bd6` `#4462b5` `#7d98e3` `#f2efe9` `#d6d1c6` `#fbf7f0` `#d2d8e0` `#e9ecef` `#f3e6d0` `#e8b8a0` `#c98a4b` `#262b33` `#3a4250` `#ffffff` `#eadfca` `#f7da7e` | `decor.tet.*` (SIM-255, SIM-255.1, `scripts/sprites/tet.mjs`), `scene.tet` (SIM-297, `tet-scene.mjs`), `scene.tet.bench` (SIM-300, `tet-bench.mjs`; `#f7da7e` is its wall), `floor.tet.*` (SIM-255.1, `floors.mjs`) |
| Clothing (seasonal): Tết | `#d9363e` `#b8262f` `#8f1b26` `#3f62b0` `#304c8c` `#243a6e` `#4a70c4` `#f2c14e` `#ffd966` `#d4b46a` `#fff6d8` `#f7f2e8` | áo dài, khăn đóng and mấn (`scripts/sprites/ao-dai.mjs`, GAME-057, D251) |
| Effect (seasonal): Tết blossoms | `#f7c61c` `#c98a00` `#c4561a` `#f6a5bd` `#d4577d` `#b03060` | `public/seasons/tet/{mai,dao,petal}.svg` (code-drawn vector, SIM-256; regenerate with `node scripts/seasons/tet-blossoms.mjs`) |
| State: mine / pending / cannot | `#14b8a6` `#f59e0b` `#ef4444` | overlays (section 6) |

Avatars use their own small ramps (section 5); they still take the outline colour.

Time-of-day tint (VIS-05, GAME-010): a flat overlay over the room, UTC+7 hours. Morning 05-08 `#f2c14e` at 10%, day 09-16 `#fff6dc` at 4%, evening 17-19 `#e86a5a` at 14%, night 20-04 `#202a3a` at 20%. Source: `src/lib/sprites/time-tint.ts`.

## 4. Drawing rules

**Exception, playing cards (SIM-281).** Cards are not pixel art and do not use the section 3 palette: they are ordinary
vector playing cards (white, rounded corners, thin border, bold system font, smooth suit paths), drawn at device
resolution. Ming, 2026-12-29: "là bài khó nhìn quá vẽ theo phong cách thường đi".

- Light comes from the top-left: highlights on top and left edges (1–2 px), darker tone on bottom and right.
- Outline: 1 px `#2a3140` around the silhouette of every object. Inner lines use a darker tone of the fill, never the
  outline colour.
- No pure black (`#000`) or pure white for large areas; pure white only for small highlights.
- Shadows: a soft band 3–4 px tall under the object's bottom edge, `#202a3a` at 18%, drawn on the floor layer, not
  baked into the sprite.
- Dithering: none. Gradients: none. Use 2–3 flat tones per material.
- Detail density: a 2 × 1 desk carries 1–3 small props (monitor, keyboard, mug); keep at least 4 px of empty desk.
- Text in art: none (no readable words in sprites). Labels are HTML.

## 5. Avatars (D44, D51)

- MetroCity (JIK-A-4, CC0, VIS-03) is the base: a character is about 24 px tall inside a native 32 × 32 cell. Layers,
  each a separate frame so colours can be swapped at runtime, drawn in slot order: `shadow`, `body`, `pants`,
  `top`/`outfit`, `head`, `face`, `hair`, `headwear`, `hand`. Frames follow VIS-02: `stand` (1 per direction) and
  `walk.0..3` (stand, left step, stand, right step in the spec; GAME-005 cuts four distinct MetroCity frames, see §8b),
  and, seated (GAME-006), `sit` (1 per direction) and `type.1` (frame 0 of `type` is `sit`); the seated body is lowered
  `SIT_DROP` px (3) against `stand` and its `head` anchor follows;
  for the directions `n`, `e`, `s`, `w` (both sides are drawn). The head is its own layer, placed by the `head` anchor
  of each body frame (the head bobs with the body). Blink (GAME-007) is a head-layer frame per direction
  (`avatar.head.blink.<d>`, same size and anchor as the head): the eye closes to a 1 px lid line; `n` shows no eyes and
  is a copy of the head. The renderer swaps it in for about 150 ms (VIS-02).
- Items (GAME-016): outfits (slot `outfit`, keyed `avatar.top.<id>`) replace the base shirt and ride the body cell
  (`stand`, `walk.0..3`, `sit`, `type.1`, `trans` per direction, same size and anchor as the base shirt of the pose);
  headwear (`avatar.headwear.<id>.<d>`, `s`, `e`, `n`) and face items (`avatar.face.<id>.<d>`, all four) ride the head
  anchor and are placed at the head origin. A head-anchored frame may extend right of the head box (an `e` visor, 19 px
  wide) and is mirrored by its own width in `w` (`dx = 24 - w`), never left of the head origin; headwear therefore has
  no own `w` frame. A hat's hair mode (`full`, `trim`, `hidden`) is metadata (`src/lib/sprites/wardrobe.ts`); a `trim`
  hat draws `avatar.hair.<s>.trim.<d>`.
- Recolourable layers are drawn in the three index greys `#e6e6e6 #bdbdbd #8f8f8f` (light, mid, dark); outlines are the
  fixed `#2a3140`, the shadow is `#202a3a`. Fixed colours (eye white, jeans, shoes of the default outfit) stay as drawn.
- Colours are picked from fixed ramps by a hash of the Identity `sub` (stable per person):
  skin `#f6d0b1 #e8b48f #c98e66 #8d5a3b`; hair `#2b2118 #5a3a22 #b07a3a #1f2a44 #a33b3b #3b2b4a`;
  shirt `#e05d5d #3a7bd5 #2fa36b #8e5bd6 #f0a03c #3fb5b0 #5a6b8c`.
- No faces that imitate real people; no photos.

## 6. Seat states and overlays (LAY-06)

State is never shown by colour alone: each state has a shape.

| State | On the map | Name-tag dot |
|---|---|---|
| Occupied | avatar on the chair | green `#16a34a` |
| Empty | empty chair | grey `#8a93a3` |
| My seat | faint teal outline (about 20 % opacity) around the seat box, no fill; the desk is not tinted | teal `#14b8a6` |
| Request pending | amber speech bubble with "!" above the chair | amber `#f59e0b` |
| Cannot seat | red round "no" sign on the desk | red `#ef4444` |
| Selected / hover / focus | HTML outline (white 2 px + teal ring), not part of the sprite | — |

Name tags (D50): HTML, not pixel: dark pill `rgba(22,27,37,.92)`, white Inter 12 px semibold, status dot, seat number;
shown only on hover or keyboard focus, at every zoom.

## 7. Sprite inventory for v1 (32 px)

Source column: **draw** = in-house; **adapt** = start from a free pack that passed the licence check
(`docs/art/asset-candidates.md`), then recolour and fix to these rules.

| Group | Key(s) | Tiles | Frames | Source |
|---|---|---|---|---|
| Floors | `floor.carpet`, `floor.carpet.alt`, `floor.lavender`, `floor.wood`, `floor.mint`, `floor.sky`, `floor.sand`, `floor.peach`, `floor.grey`, `floor.xmas.plaid`, `floor.xmas.snow`, `floor.xmas.candycane`, `floor.xmas.pine`, `floor.newyear.night`, `floor.newyear.confetti`, `floor.newyear.gold2027`, `floor.xmas.holly`, `floor.xmas.holly.sparse`, `floor.winter.frost`, `floor.newyear.frost2027`, `floor.xmas.gingerbread`, `floor.xmas.gingerbread.house`, `floor.tet.red`, `floor.tet.blossom` | 1×1 | 1 each | draw (simple) |
| Walls | `wall.top`, `wall.face`, `wall.face.shade`, `wall.base`, corners `wall.corner.*` | 1×1 / 1×2 | 9-slice set | draw |
| Openings | `door`, `window.double`, `partition.glass` | 1×2, 2×1, 1×1 | n/e/s/w where needed | adapt or draw |
| Desks | `desk.single`, `desk.pair` (back to back with screen) | 2×1, 2×2 | n/e/s/w | adapt |
| Chairs | `chair.office` | 1×1 | n/e/s/w | adapt |
| Devices (D37) | `device.monitor`, `device.monitor.dual`, `device.pc`, `device.laptop`, `device.phone`, `device.other` | sub-tile props | 1 (+ facing) | adapt / draw phone |
| Desk props | `prop.keyboard`, `prop.mouse`, `prop.mug` (+ `fx.steam.0..2`, GAME-009), `prop.papers` | sub-tile | 1 | draw |
| Storage | `cabinet.filing`, `shelf.books`, `rack.server` | 1×1–2×1 | 1 | adapt / draw rack |
| Meeting / lounge | `table.meeting`, `table.coffee`, `sofa` (+ `sofa.e`/`sofa.w` vertical, 1×2, SIM-252), `whiteboard`, `lamp.floor`, `jukebox` | various | 1–2 | adapt / draw whiteboard |
| Plants | `plant.small`, `plant.large`, `plant.cactus`, `plant.tall` | 1×1 | 1 | adapt / draw |
| Decor (SIM-178) | `rug` (2×1, floor layer, non-blocking), `picture.wall` (sub-tile, wall-mounted like `clock.wall`), `counter.coffee` (coffee machine on a small counter, 1×1) | 2×1 / sub-tile / 1×1 | 1 (`picture.wall` n/e/s/w) | draw |
| Christmas decor (SIM-250) | `decor.xmas.tree` (2×2 footprint, canvas 64 × 128, 64 px headroom), `decor.xmas.snowman`, `decor.xmas.santa`, `decor.xmas.snowqueen` (1×1, canvas 32 × 48; the Snow Queen is an original character) | 2×2 / 1×1 | 1 | draw (code, `pnpm sprites:xmas`) |
| Tết decor (SIM-255) | `decor.tet.mai`, `decor.tet.dao` (2×2 footprint, canvas 64 × 128, 64 px headroom), `decor.tet.quat`, `decor.tet.goat` (an original 2027 Goat mascot), `decor.tet.mam` (five-fruit tray with a bánh chưng), `decor.tet.phao` (firecracker string) (1×1, canvas 32 × 48) | 2×2 / 1×1 | 1 | draw (code, `pnpm sprites:tet`) |
| Tết decor (SIM-255.1) | `decor.tet.banhchung` (stack of bánh chưng on a red tray, 1×1, canvas 32 × 48); `decor.tet.lantern` (pair of red lanterns) and `decor.tet.caudoi` (pair of couplet scrolls with abstract gold strokes, never characters), wall-mounted, full-tile canvas 32 × 32 | 1×1 | 1 (`lantern` and `caudoi` n/e/s/w) | draw (code, `pnpm sprites:tet`) |
| Scene items (SIM-297) | `scene.tet` (Tết corner: a backdrop with a tiled roof, mai and đào, two lanterns and lì xì envelopes, no readable characters; canvas 96 × 128 with 64 px headroom; the front tile row is empty; no shadow) | 3×2 | 1 | draw (code, `pnpm sprites:tet-scene`) |
| Scene items (SIM-300) | `scene.tet.bench` (Tết bamboo bench: a yellow wall with two couplet scrolls of abstract strokes, a round mirror and a mai with red paper lanterns, behind a bamboo bench with a woven mat, bánh chưng, a tray and white pebbles; canvas 96 × 128 with 64 px headroom; three people sit on the front row, drawn over it; no shadow) | 3×2 | 1 | draw (code, `pnpm sprites:tet-bench`) |
| Pet arena (SIM-262) | `arena.pet` (a raised fighting ring: red corner left, blue corner right, paw print on the mat; canvas 96 × 80) | 3×2 | 1 | draw (code, `pnpm sprites:arena`) |
| Xì dách table (SIM-281) | `table.xidach` (half-round card table: dealer edge at the back, six betting spots, chip tray and deck; canvas 96 × 80) | 3×2 | 1 | draw (code, `pnpm sprites:xidach`) |
| Xì dách set (SIM-302.1) | `table.xidach.large` (the whole set, 7×5, canvas 224 × 176) and its parts: `.top` (wooden table with green felt, deck and chips, 5×3, canvas 160 × 112), `.chair-s`, `.chair-e`, `.chair-w`, `.chair-n` (wooden chairs, 1×1, canvas 32 × 48) and `.chair-n-back` (the backrest of a chair facing away, drawn over its sitter); the parts carry the shadows | 7×5 | 1 + 6 | draw (code, `pnpm sprites:xidach`) |
| Tug-of-war machine (SIM-291) | `machine.tug` (upright cabinet with a screen, a lamp, a button and a rope reel; canvas 64 × 48) and the busy frames `machine.tug.on.{cat,buffalo,monkey,elephant,dragon}` (lamp lit, the opponent's face on the screen) | 2×1 | 6 | draw (code, `pnpm sprites:tug`) |
| Tug-of-war opponents (SIM-291), own sheet, not atlas frames | cat, buffalo, monkey, elephant, dragon: `public/sprites/tug.png`, 64 × 64 frames, see *Tug-of-war opponents* | - | 29 | draw (code, `pnpm sprites:tug`) |
| Playing cards (vector, not pixel art) (SIM-281) | 52 faces and a back, `src/lib/xidach/card-art.ts`, not atlas frames | - | - | draw (code) |
| Circulation | `stairs`, `elevator` | 2×2 | 1 | draw |
| Markers | `marker.blocked` (area), `label.sign` | 1×1 | 1 | draw |
| Overlays | `state.cannot`, `state.pending`, `state.mine.tint` | sub-tile | 1 | draw |
| Avatars | `avatar.shadow`; `avatar.body\|shirt.{stand.<d>, walk.<d>.{0..3}, sit.<d>, type.<d>.1}`; `avatar.head.<d>`, `avatar.head.blink.<d>`; `avatar.hair.{1..N}.<d>` and `avatar.hair.{1..N}.trim.<d>` (N = 7 today, trim for every style since GAME-016); `avatar.top.<id>.{stand.<d>, walk.<d>.{0..3}, sit.<d>, type.<d>.1, trans.<d>}`, `avatar.headwear.<id>.{s,e,n}` (`w` mirrored), `avatar.face.<id>.<d>`; legacy `front`/`back`/`walk.<d>.{0,1}` kept as aliases (32×32; head and hair are the head box) | 1×1 cell | layered | adapt (MetroCity, VIS-03) + draw |
| Sign-in scene | `scene.signin` (a small office vignette) | about 12×7 tiles | 1 | composed from the above |

Accepted extra keys: the sprite map's `wall.*` tile keys (D55) as the wall set, `window.single` and
`window.single.top`, and n/e/s/w frames for `device.monitor`, `device.laptop`, `cabinet.filing` and `table.meeting`.

About 45 sprites plus frames. Estimate for Ming (M-5): 3–4 days at 32 px.

## 8. Files and naming

- Working files: `assets/art/src/<group>.pxo` (Pixelorama) or `.aseprite`. Not shipped.
- Palette files: `assets/art/palette/simap-style2.gpl` (GIMP/Pixelorama/Aseprite/Piskel), `.hex`, and a swatch
  `.png`. Avatar layers are drawn in the three greys at the end of the palette; the app recolours them.
- **Export convention (what Ming exports):** one PNG per frame in `assets/art/export/`, named exactly by its key
  (`desk.single.s.png`, `chair.office.n.png`, `device.laptop.png`). Canvas width = tiles wide × 32; canvas height =
  tiles deep × 32 + 16 px headroom on top for tall things (monitors, plants, people). The bottom edge of the canvas
  is the bottom edge of the footprint tiles. Transparent background; no shadow baked in. Sub-tile props (devices,
  desk props) use a tight canvas and are placed by code (the `decor.tet.lantern` and `decor.tet.caudoi` wall views instead use a full-tile 32 × 32 canvas, so the drawing places itself against the wall). A packing script (SIM-024) builds `office.png` + `office.json`
  from this folder, so nobody edits the atlas or JSON by hand. A key may declare a larger `headroom` in `keys.json` (px above the footprint; only `decor.xmas.tree`, SIM-250, `decor.tet.mai` and `decor.tet.dao`, SIM-255, `scene.tet`, SIM-297, and `scene.tet.bench`, SIM-300, all 64 px); the packer then accepts exactly that canvas height. The `pet.*` exports are generated by `pnpm sprites:pets`
  (see Pets, GAME-038), `arena.pet` by `pnpm sprites:arena --export`, `table.xidach` and the `table.xidach.large*` exports by `pnpm sprites:xidach --export`, the `machine.tug*` exports and `public/sprites/tug.png` by `pnpm sprites:tug --export`, the `decor.xmas.*` exports by `pnpm sprites:xmas --export` the `decor.tet.*` exports by `pnpm sprites:tet --export` `scene.tet` by `pnpm sprites:tet-scene --export` and `scene.tet.bench` by `pnpm sprites:tet-bench --export`, never hand-edited.
- Licence record: `assets/art/CREDITS.md`, one row per adapted source (section 9).
- Export: one atlas `public/sprites/office.png` (power-of-two not required, 1 px transparent gap between frames) and
  `public/sprites/office.json`:

```json
{
  "tile": 32,
  "frames": {
    "desk.single.s": { "x": 0, "y": 0, "w": 64, "h": 40, "anchor": [0, -8], "tiles": [2, 1], "blocks": true },
    "chair.office.n": { "x": 66, "y": 0, "w": 22, "h": 24, "anchor": [5, -4], "tiles": [1, 1], "blocks": false }
  },
  "layers": ["floor", "wall", "shadow", "furniture", "avatar", "overlay"]
}
```

- `anchor` = offset in px from the tile's top-left to the sprite's top-left (sprites with a front face overhang their
  tiles). Draw at x = tileX·32 + anchor[0], y = tileY·32 + anchor[1]; an anchor may be negative. `blocks` = whether another blocking item may share the tile.
- `meta` (optional, written by the packer): `{ generator, version, sources }`, where `sources` maps each key to
  `export`, `map` or `placeholder`, and `version` is a hash for cache-busting. The atlas size is not in the JSON; the
  validator takes it from the PNG.
- Keys are stable: the app code refers only to keys, so replacing `office.png` + `office.json` changes the art without
  code changes. Removing or renaming a key is a code change.

### Tug-of-war opponents (SIM-291)

`public/sprites/tug.png` is a sheet of its own (only the tug-of-war sheet loads it), drawn by
`scripts/sprites/tug.mjs`; the layout is also in `src/lib/sprites/tug.ts`.

- Grid: 64 × 64 frames, 8 columns × 5 rows. One row per opponent in ladder order (cat, buffalo, monkey, elephant,
  dragon), one column per pose; unused cells are transparent.
- Side view facing left, towards the member. Transparent background, no baked shadow, no text.
- Baseline: the lowest opaque row is y = 61 in every frame.
- Rope: leaves the left edge on rows 32 to 37 (outline included), so the sheet can continue it; in the win and lose
  frames it is slack and lies on rows 56 to 61. Otherwise columns 0 and 63 are empty.
- A warning pose differs from the pull poses in silhouette, not only in colour.

## 8b. Sprite map (phase 1)

```json
{
  "sources": { "2dpig-office": { "file": "assets/art/sources/2dpig-office/sheet.png", "tile": 16 } },
  "sprites": {
    "chair.office.s": { "source": "2dpig-office", "rect": [48, 32, 16, 16], "scale": 2, "tiles": [1, 1] },
    "desk.single.s":  { "source": "2dpig-office", "rect": [0, 64, 32, 24], "scale": 2, "tiles": [2, 1] }
  }
}
```

`rect` is `[x, y, w, h]` in source pixels. The script scales by `scale`, places the result by `anchor` (D55; pack
sprites overhang their footprint), not bottom-aligned: the manifest anchor is −(map anchor × scale), and a key with no map
anchor gets [0, 0]. A missing source sheet falls back to the placeholder. The script then packs the atlas. Exported PNGs in `assets/art/export/` (drawn or recoloured
art) override the map for the same key, so phase 2 replaces sprites one by one.

### Templates, derive and review (GAME-003)

**Template sheets** (`pnpm sprites:template [--out dir]`, default `.cache/sprites/templates/`, not committed): one PNG
and one JSON sidecar per kind (`shadow`, `body`, `pants`, `top`, `outfit`, `head`, `face`, `hair`, `headwear`). Cell
(c, r) is a transparent 32 x 32 square at `[c*40+4, r*48+12]`; the sheet is `cols*40` by `rows*48`. Columns are `s`,
`e`, `n`, `w`. Body, pants, top and outfit rows: `stand`, `walk.0..3`, `sit`, `type.1` (28 cells). Head rows: `<d>`,
`blink.<d>`; hair rows: `<d>`, `trim.<d>`; face and headwear: `<d>`; shadow: one cell. The label (3 x 5 font) is above
the cell. A 1 px ring marks the cell: magenta `#ff00ff` = required (direction not `w`, not `trim.*`, VIS-07), grey
`#808080` = optional. Blue `#00a0ff` ticks in the gutters mark the head guide (`[16, 8]`, left and top) and the feet
guide (`[16, 31]`, bottom and left). Nothing is drawn inside a cell, so a cut of a cell never holds template pixels. The
sidecar lists `suffix`, `rect`, `required` per cell.

**Derive** (`pnpm sprites:derive [file...]`): every `assets/art/derive/*.json`, in name order, is rendered; nothing is
written if any file has an error.

```json
{ "out": { "sheet": "assets/art/derived/<name>.png", "size": [w, h] },
  "cells": [ { "at": [x, y], "src": "<repo path>", "rect": [x, y, w, h],
    "steps": [ { "clear": [x, y, w, h] }, { "keepRects": [[x, y, w, h]] },
               { "keepColours": ["#rrggbb"] }, { "dropColours": ["#rrggbb"] },
               { "map": { "#aabbcc": "light", "#ddeeff": "#202020" }, "strict": true },
               { "shift": { "rect": [x, y, w, h], "dx": 0, "dy": 3 } },
               { "paint": { "at": [x, y], "rows": ["..o.", ".l.-"], "palette": { "o": "#2a3140", "l": "light" } } } ] } ] }
```

or `"out": { "export": "<registry key>" }` with one cell and no `at`. Steps run in order on the cell (cell-local
coordinates); `map` targets are `light`/`mid`/`dark` (the index colours) or a `#rrggbb`, and `strict` makes an unmapped
visible colour an error. `paint` draws a pixel grid at `at`: `.` keeps the pixel, `-` clears it, any other character must
be a palette key (one character, not `.` or `-`; value `light`/`mid`/`dark` or `#rrggbb`) and writes that colour with alpha 255;
rows are non-empty and of equal length and the grid must lie inside the cell; errors name the cell, row and column. `mirror` (value `true`) flips the whole cell horizontally (BUG-043: the `w` hair cells are the mirrored `e` cells). Convention: derived sheets live in `assets/art/derived/`, are committed, and are cut by a
sprite-map source named `derived` (with `head` for body frames); other layers may use `export`. A missing derived sheet
only warns in the pack, so commit it. An export key must not also be in the sprite map.

**Review**: `pnpm sprites:palette <png> [--rect x,y,w,h] [--cell N | --row N]` lists colours (`#rrggbbaa  count  tag`);
`pnpm sprites:contact [--atlas png] [--manifest json] [--out png]` writes `.cache/sprites/contact.png`, every sample look
in every direction and pose at 4x from the current atlas.

### Keep atlas (GAME-005)

`pnpm sprites:pack --keep-atlas` takes every map frame whose source sheet is missing (the Imersa sheets are not
committed) from the atlas already in the output directory: pixels, `anchor` and `head` byte for byte, no recolour; the
layout is rebuilt. It errors if the old `office.png` or `office.json` is absent, and the overwrite guard still applies.
Never pack over `public/sprites/*` without it while a sheet is missing.

### MetroCity (GAME-005)

`node scripts/sprites/metrocity.mjs` (constants in that file) writes `assets/art/derive/metrocity-{body,head,shirt,hair,shadow}.json`
and merges the `derived` source and the MetroCity `avatar.*` entries into `sprite-map.json`; then `pnpm sprites:derive`
writes `assets/art/derived/metrocity-*.png`. Source: `assets/art/sources/metrocity/v1`; body = `Character Model.png` row 0
(blocks of 6 frames: front `s`, side facing right `e`, back `n`, side facing left `w`), shirt = `Outfit5.png`
(default dressing, jeans and shoes in fixed colours), hair = `Hairs.png` rows 3, 7, 5 for styles 1 to 3 (styles 4 to 7: rows 0, 6, 2, 1, GAME-007). Frame list:
`stand` = source frame 0; `walk.0..3` = source frames 1, 2, 4, 5 (source frame 3 is a second neutral pose and is
dropped). Head box `[8, 1, 16, 18]`; each body frame has the head cleared out and `head = [8, 1 + bob]` (bob = -1 on
walk frames). Head and hair sprites carry the anchor `[-8, -1]` (negated like every sprite-map anchor).

### Seated frames (GAME-006)

`metrocity.mjs` also writes `assets/art/derive/metrocity-sit-{body,shirt}.json` (sheets 96 x 128: column 0 = `sit`,
column 1 = `type.1`, column 2 = `trans` (GAME-011); rows `s`, `e`, `n`, `w`). Each cell is the `stand` cell of that layer and direction with the legs
cut (`LEG_CUT`), the figure shifted `SIT_DROP` = 3 px down (`SIT_DX` = 0) and a `paint` step for the legs; the body also
clears the head. `s`/`n` keep the stand torso with a short jeans stub (`s`: knees and shoe tops, `n`: seat edge, no
shoes); `e`/`w` have a thigh forward, knee, shin and shoe. `type.1` repeats the sit steps and paints 2 to 4 px of arm
(never head or torso). The pixel grids (`SIT_GRIDS`, `TYPE_GRIDS`) live in `metrocity.mjs`: the shirt layer draws jeans
and shoes, the body layer the same silhouette in skin; `w` grids are the `e` grids mirrored (`mirrorPaint`) over the
source `w` stand cell, so `sit.w` and `type.w.1` are their own keys, never a flip. Alignment reference: the Standard set
(`desk.single` + `chair.office`); `seated.test.ts` checks the constants against the chair frames and writes the review
composite `.cache/sprites/seated.png` (`pnpm test scripts/sprites/seated.test.ts`), next to `pnpm sprites:contact`.
Ming reviews every sheet before it ships (D138).

Transition frame (GAME-011): column 2 is `trans.<d>`, the half-crouch played between the walk and the seated pose in both
directions (150 ms, `TRANSITION_MS` in `walk.ts`; skipped under reduced motion and when the atlas lacks the keys,
`hasTransition`). Each cell is the `stand` cell with `TRANS_DROP` = 2 rows of the thigh band removed (`TRANS_CUT`, below
the hips) and everything above it shifted down by `TRANS_DROP`, so the legs close up and the feet stay (the body also
clears the head). The frame is drawn `TRANS_LIFT` (s 4, e 5, n 4, w 5) px above the cell origin, so its hips sit about
midway between stand and sit; the head, face, hair and headwear ride the body `head` anchor (`[BX, BY + TRANS_DROP]`),
so no layer other than body and shirt has a transition key. Keys: `avatar.{body,shirt}.trans.<d>`, optional, `w` is its own
cell.

### Heads, blink and hair (GAME-007)

`metrocity-head.png` is 128 x 64: row 0 = the open head per direction, row 1 = `blink`. A blink cell is the head cell
plus one `paint` step from `BLINK_GRIDS` (`metrocity.mjs`): the eye white and pupil become skin (`m`) and one 2 px lid
line (`o`) is drawn at the eye's middle row; `s` has two eyes, `e` one, `w` = `mirrorPaint(e)` (the source `w` head is
the mirrored `e` head), `n` has no paint (a copy of the head). Hair: `HAIR_ROWS` maps every style id to a `Hairs.png`
row; `HAIR_STYLE_IDS` is the list, in `metrocity-hair.png` row order. A style keeps its slot for good: styles 1 to 3 (rows
3, 7, 5) are never re-cut, so a stored look keeps its hair; styles 4 to 7 (rows 0, 6, 2, 1) get their strict colour
mapping from `HAIR_ROW_MAP` (by source row; `HAIR_MAP` is never edited). Side and back frames are MetroCity's own cuts;
`HAIR_GRIDS` (paint fixes) is not needed today. Hair frames are clipped to the head box; rows 0 and 6 lose at most 4
stray pixels. Styles 4 and up are art only: the picker and `avatarFor` still offer 1 to 3 until the v2 look
(`pixel_look_v2`, D143). Review: `pnpm sprites:contact` writes `.cache/sprites/contact.png` (one sample look per style).

### Wardrobe (GAME-016)

`scripts/sprites/wardrobe.mjs` is the single home of the wardrobe constants; `node scripts/sprites/wardrobe.mjs` writes
`assets/art/derive/wardrobe-{outfits,headwear,face,hair-trim}.json` and the separate sprite-map source `wardrobe`
(`metrocity.mjs` overwrites `derived`, so the wardrobe never shares it), then `pnpm sprites:derive` cuts the sheets.
- Sources: each 32 px band of `v2/Suit.png` holds a hat (rows 1-16) and an outfit body (row 17 down); `v2/Suit1.png`
  is one outfit in five colours. Outfits: `uniform-red` (Suit band 1), `uniform-orange` (band 3), `casual` (Suit1 band
  0); caps: `peaked-cap` (band 0), `baseball-cap` (band 3). The hat part is cleared (`[0, 0, 32, 17]`) before an
  outfit is mapped and the body part before a hat is cut.
- Outfits: stand and walk cells as cut; `sit`, `type.1` and `trans` use the GAME-006 and GAME-011 grids with a per-item
  paint palette (`OUTFITS[id].paint`: letters `1-4` legs, `a-c` shoes, `m` sleeves), so the seated legs match the outfit.
  Fixed-colour outfits keep their own colours (near-black edges map to the outline `#2a3140`) and hold no index grey;
  `casual` maps its shirt to `light/mid/dark` (recolourable, OQ-98), legs and shoes stay fixed.
- Headwear: `s` and `n` in the head box, `e` in a 19 px box (x8-26) for the visor; fixed colours. `w` is the mirrored
  `e` frame (the renderer places a flipped head-layer by its own width).
- Hair trim: `avatar.hair.<s>.trim.<d>` is the full hair cell with `TRIM_CUT[d]` cleared: for each column of the hair
  box the rows above the lower of the two caps' top rows in that column (a cap without pixels in a column counts with its
  overall top; `w` from the mirrored `e` frame). One trim set serves both caps; `TRIM_GRIDS` (optional paint fixes) is
  empty today. The tests check that no trim hair lies above a cap and that every cleared pixel is under or above it.
- Glasses (`GLASSES`, drawn in code, D138): `s`/`e` frames over the `BLINK_GRIDS` eye rows, `n` temple stubs, `w` =
  `mirrorPaint(e)`; colours from `FACE_PALETTE`.
- Tết clothing (`ao-dai.mjs`, GAME-057, D251): three áo dài and two headpieces drawn in code as pixel grids over a cleared
  cell; one set of grids, one palette per outfit. `ao-dai-colour` leaves its trousers out of `avatar.top.*` and ships them as
  `avatar.pants.ao-dai-colour.*` in the index colours, so they take the member's pants colour. The headpieces (hair mode
  `full`) are rings in the head box; they do not count for `TRIM_CUT`.
- Review: `pnpm sprites:contact --looks top-,hat-,face- --scale 2 --out <png>` (hats are drawn on every hair style with
  their hair mode; each outfit and pair of glasses on two looks). Pack with `pnpm sprites:pack --keep-atlas` only.

### Ambient frames (GAME-009)

Ambient animation is declared in `src/lib/sprites/keys.json` and copied to `office.json` by the pack.
- **Variant keys**: `variantOf: "<base key>"`, `optional`, `dir: null`, same `layer` and `tiles` as the base. A variant is
  never placeable (palette, library, device families, layouts and map-item art skip it) and is named `<base>.on` (the on
  state) or `fx.<name>.<i>` (an "over" frame).
- **`states: { on: "<variant key>" }`** on a base key: a lit monitor (checked-in member) draws that frame instead of the
  base and gets no screen rect or pulse.
- **`anim: { mode, frames, ms, offset? }`** on a base key: `mode` `"over"` draws the frames above the base at the base
  op's top-left plus `offset` (the frame's own anchor is ignored); `"replace"` swaps the base frame (validated now, drawn
  from GAME-009.1). 2 to 8 frames, each a variant of the base (frame 0 of `replace` may be the base); `ms` per frame is a
  multiple of 125 from 125 to 10000 (frames tick on a global 125 ms grid, so at most 8 fps); `offset` is an integer pair
  within -64..64.
- **Pack**: a variant key with no `export`/`map` art is skipped (no placeholder). `states`/`anim` are copied only when
  every frame they name has export/map art, otherwise the key draws as today. `selfCheck` mirrors the validator rules.
- **Steam**: `assets/art/derive/fx-steam-{0,1,2}.json` (a CC0 2dPig cell, fully cleared, then a painted 8x10 wisp in
  `#eef1f5` / `#dfe3ea`; no source pixels remain) export `fx.steam.0..2`; run
  `pnpm sprites:derive assets/art/derive/fx-steam-*.json` (only those files), then `pnpm sprites:pack --keep-atlas`.
  `prop.mug` uses `offset [6, -8]`.

### SiLoteri kiosk (SIM-220, SIM-224)

- Art: `assets/art/derive/kiosk-lottery.json` (a CC0 2dPig cell, fully cleared, then a painted 64x48 grid in section 3
  colours; no source pixels remain) exports `kiosk.lottery`. A standing machine as wide as the whiteboard (2 x 1 tiles,
  D214): canvas 64x48, anchor `[0, -16]`, packer tiles `[2, 1]` from `src/lib/sprites/keys.json`. Regenerate with
  `pnpm sprites:derive assets/art/derive/kiosk-lottery.json`, then `pnpm sprites:pack --keep-atlas`.
- Layout: head y 0-30 with a two-tone bezel around one large flat LED window (`#262b33`, `KIOSK_LED` `{4,3,56,26}`),
  a control strip y 31-34 with three `#4a515d` lamp housings (`KIOSK_LAMPS`, 4x2 at x 12, 30, 48, y 32), body y 36-47
  with a ticket slot and a counter shelf. The code paints the two LED lines (jackpot above, countdown below, 3x5 glyphs
  at 2x) and the lit lamps over them (`src/lib/lottery/led.ts`, `KIOSK_FACE` `{0,0,64,36}`); the rolling digits use a
  36x20 board at 3x. Rects are in `src/lib/sprites/kiosk.ts`; `scripts/sprites/kiosk-art.test.ts` checks the art against them.
- Review: that test writes `.cache/sprites/kiosk-contact.png` (4x: the art, the placeholder, sample two-line LED faces,
  lamps lit and unlit, night tint, a desk and a character for scale).

### Recolour (GAME-004)

`assets/art/recolour-map.json` maps source colours to section 3 colours: `{ "imersa-office": { "#from": "#to" },
"2dpig-office": { … }, "overrides": { "<key>": { "#from": "#to" } } }`. `pack.mjs` applies it to the map frames of those
two sources (after the cut and scale); other sources pass through. RGB is mapped, alpha is kept, alpha-0 pixels are
skipped, colours already in the palette (section 3 without the State row, plus the shadow `#202a3a`) stay, and any other
colour is a pack error. The table was drafted by role (desks to Desk, chairs to the Chair ramp, walls to Wall, ...),
nearest colour only inside a role.

The Imersa sheets are not redistributable, so the committed `public/sprites/office.png` was remapped **once in place**
by `pnpm sprites:recolour` (same table, same pixels as a pack with the sheets). Re-run it after a table fix from the
untouched base atlas, never over an already recoloured one:
`mkdir -p .cache/sprites/recolour-before; git show <base>:public/sprites/office.png > .cache/sprites/recolour-before/office.png`
(same for `office.json`), then `pnpm sprites:recolour`. It refuses if the frames differ from the committed manifest, writes
the atlas, the manifest (`meta.version` only) and `.cache/sprites/recolour-before-after.png` (not committed; every map key,
before and after at 2x). `--suggest` writes a draft table to `.cache/sprites/recolour-suggest.json`; `--check` lists
off-palette colours of the committed atlas and exits 1 if any.

## 9. Licence workflow (D45)

1. Only CC0, CC-BY, or a free pack whose page explicitly allows commercial use and modification (and does not limit
   use to games). Screenshot the licence text and save it as `assets/art/licences/<pack>.png`.
2. Add a row to `assets/art/CREDITS.md` before using any pixel of the pack.
3. After adapting, the sprite follows this guide (palette, outline, light) so mixed sources look like one set.
4. The in-app Credits page reads `CREDITS.md`.

### Cookie icon (SIM-189)

`public/sprites/cookie.png` is a one-off 16x16 icon outside the atlas, built by `pnpm sprites:cookie`
(`scripts/sprites/cookie.mjs`; review sheet in `.cache/sprites/cookie-preview.png`). Colours come from the section 3
table, no new colour: outline `#2a3140`, dough `#c9a27a` and shade `#a5805c` (Wood furniture), chips `#3a2a20`
(Gingerbread chocolate). Shown at 1x or 2x, `image-rendering: pixelated`, decorative, always next to text.

SIM-200 adds `public/sprites/trophy.png` (Monthly ranking card) from the same generator, same rules: outline `#2a3140`,
gold `#d4b46a` and light `#e3cc8f` (Gold 2027), shade `#a5805c` (Wood furniture).

### Pets (GAME-038, GAME-044, GAME-047, GAME-049, GAME-050, GAME-052, GAME-054, GAME-055)

The 19 pets (VIS-08; D218 adds the butterfly, snake and snowman; D223 adds the Chibi boy; D224 adds the Coat boy; Ming 2026-12-18 adds the White snake; D234 adds the Chibi girl; D235 adds the Dress girl and the Suit boy; D237 adds the Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician) are pixel grids in `scripts/sprites/pets.mjs`, run by `pnpm sprites:pets`: it writes
`assets/art/export/pet.<id>.*.png` and `pet.shadow.png`, plus a review sheet in `.cache/sprites/pets-preview.png`
(D138: Ming reviews every sheet before it ships). Then `pnpm sprites:pack --keep-atlas` (never without
`--keep-atlas`). No AI pixel-art generators; no CREDITS row (Claude-drawn).

- Ids and order (OQ-256, D218): `cat_orange`, `cat_black`, `shiba`, `corgi`, `butterfly`, `snake`, `snowman`, `chibi_boy`, `coat_boy`, `snake_white`, `chibi_girl`, `dress_girl`, `suit_boy`, `dino`, `bell_cat`, `bear_kid`, `kungfu_kid`, `detective_kid`, `magician`.
- Cell 16 x 16 px at 1x map scale (OQ-251), pet about 10-14 px tall, feet on the bottom row. Export anchor `[8, 16]`
  (section 8 sub-tile rule): feet at the bottom centre of the tile. The Chibi boy (D223 amendment, Ming 2026-12-17), the Coat boy (D224), the
  Chibi girl (D234), the Dress girl and the Suit boy (D235) are standing humans taller than a character (26-28 px, D134): a 32 x 48 cell for walk and sit (about 36-40 px tall, feet on
  row 47, anchor `[0, -16]`, registry `tiles [1, 1]`) and a 32 x 16 cell for sleep (anchor `[0, 16]`, sub-tile). The upload
  template stays 16 x 16. The boys stand about 20 px wide, the girls 22 px (their bobs).
- Frames (OQ-252): `pet.<id>.walk.{s,e,n}.{0..3}` (frame 0 doubles as standing), `pet.<id>.sit.{s,e,n}`,
  `pet.<id>.sleep` (side view facing `e`): 16 per pet. There is no `w` key; the renderer draws `e` mirrored.
- Palette: section 3 colours only, outline `#2a3140` (black cat: light rim `#8b95a7`, see below), never an index grey. A pet is never recoloured (VIS-08).
  Orange cat `#c98a4b` `#a86d36` `#f3e6d0` (Gingerbread/Plaid); black cat `#3a4250` `#262b33` `#4a515d` with a
  `#8b95a7` rim so it reads on dark floors (Ming, D138), eyes `#f2c14e`; Shiba `#d29a62` `#b98450` `#fbf7f0`; Corgi `#c98a4b` `#a86d36` `#fbf7f0`; ear and nose `#e8b8a0`.
  Butterfly (GAME-044): wings `#38bdf8`, shade `#7d98e3`, spots `#f2c14e`, body `#a86d36`. Snake: back `#4ea56b`, spots
  `#337a4d`, highlight `#7cc893`, belly `#f3e6d0`, blush `#e8b8a0`, tongue `#d64a52`. White snake (GAME-050): the Snake's
  grids with back `#e9ecef`, spots and shade `#c6ccd4`, highlight `#ffffff`, belly `#f3e6d0`, outline and eyes `#2a3140`,
  tongue `#d64a52`, blush `#e8b8a0`. Snowman: snow `#fbf7f0`, shade
  `#d2d8e0`, outline `#2a3140` (needed on the light panel), scarf and hat band `#e86a5a`, hat `#5a7bd6` (dark `#4462b5`),
  carrot `#f59e0b`, arms `#a86d36`. Chibi boy (GAME-047): hair `#262b33` with highlight `#3a4250`, sleeves and trousers
  `#3a4250`, skin and hands `#f3e6d0`, blush `#e8b8a0`, eyes `#3a2a20` over iris `#a86d36`, jacket and shoes `#fbf7f0`
  with shade `#d2d8e0`, eye highlight `#fbf7f0`, open mouth `#e86a5a`, a plain round 3 px badge `#5a7bd6` (no emblem, no
  text); Coat boy (GAME-049): hair `#262b33` with highlight `#3a4250`, skin and hands `#f3e6d0`, blush `#e8b8a0`, eye lid
  and pupil `#262b33` over iris `#3b7dd4` and lower iris `#6aa3ee`, eye highlight `#fbf7f0`, closed smile `#a86d36`,
  coat `#ead9c0` with shade `#cdb995`, hoodie `#4a515d` with shade, zip and cuffs `#353b45`, shirt stripes `#9aa2ad`
  over `#353b45`, trousers `#262b33` with pocket flap and shoes `#3a4250`; two-tone outline: `#2a3140` on face, jacket
  and shoes, the light rim `#8b95a7` only on the outer edge of hair and trousers so they read on the dark map.
- The butterfly, snake (and White snake) and snowman have their own full-frame grids (no legs). Butterfly: wings open, half, closed, half over
  the walk frames; walk frames float 2-3 px above row 15 over the shadow (lowest pixel on row 12 or 13); sit and sleep touch
  row 15. On the maps the butterfly does not walk, sit or sleep: it flies around the top of its owner's head on a flat
  ellipse, using the walk frames as its wing cycle (`e`, mirrored when it moves left; still frame `walk.s.0` under
  reduced motion), with `pet.shadow` on the floor below it (D221, GAME-046). The `sit` and `sleep` frames remain for the
  picker preview. Snake: the body wave shifts in each walk frame. Snowman: hops by squash and stretch only, the base always on row 15.
- The Chibi boy has its own full-frame grids, drawn in the chibi style of the concept picture (original, not traced):
  head about half the height (20 of 38 rows), big round eyes with a highlight, blush, open mouth, messy hair with a
  cowlick, short arms and legs; every pixel outlined. He walks upright on two legs (legs alternate, never crawls); `sit` =
  standing and waving both hands (one static pose per direction), `sleep` = lying on his side with eyes closed. He uses the
  shared `pet.shadow`. Never recolourable.
- The Coat boy (D224) has its own grids in the same chibi style and cell: messy black hair with a parted fringe, big blue
  eyes with highlights, blush, a closed smile, a long beige coat over a dark grey hoodie and a striped shirt, black cargo
  trousers, dark shoes; every pixel outlined (light rim `#8b95a7` on hair, trousers and soles). Walks upright; `sit` =
  standing as in the picture (one hand holds the coat at the chest, the other is in the pocket; facing west the renderer
  mirrors `e`), `sleep` = lying on his side, side face with a closed eye, the coat over him. Original art, not traced.
- The Chibi girl (D234, GAME-052) has its own grids in the same chibi style and cell: a light brown bob with a cowlick and
  hair clips, big blue eyes, pink blush, an open smile, a white sailor blouse with a blue collar and a pink bow, a blue
  pleated skirt with a white stripe, white socks and brown loafers. `sit` = standing with a notebook in both hands (from
  behind only the elbows show), `sleep` = lying down, eyes closed. Palette: hair `#c9a27a` with strands `#a5805c`,
  highlight `#ead9c0` and outline `#3a2a20` (also the eye lids), skin `#f3e6d0`, blush, bow, heart clip and cover heart
  `#f6a5bd`, bow knot `#d4577d`, iris `#3b7dd4` over `#6aa3ee` with highlight `#ffffff`, mouth `#e86a5a`, blouse, stripes and socks `#fbf7f0`
  with shade `#d2d8e0`, collar, cuffs and skirt `#6aa3ee` with pleats `#3b7dd4`, yellow clips `#f2c14e`, notebook
  `#fff6d8` with spiral `#8b95a7`, loafers `#a86d36`; outline `#2a3140` elsewhere. Original art, not traced.
- The Dress girl (D235, GAME-054) shares the Chibi girl's build: black bob `#262b33` with a loose strand, highlight
  `#4a515d` and the light rim `#8b95a7`, skin `#f3e6d0`, blush `#e8b8a0`, eyes `#3a2a20` over `#a86d36` with lids
  `#262b33` and highlight `#ffffff`, smile `#a86d36`, pink strap dress `#f6a5bd` with folds `#d9837a`, frill and socks
  `#f4dbd1`, shoes `#d4577d`. `sit` = standing with both hands behind her back.
- The Suit boy (D235, GAME-054): swept-up black hair (same ramp and rim), skin `#f3e6d0`, ear shade `#e8b8a0`, sunglasses `#262b33` with lens shade `#4a515d`
  and highlight `#ffffff`, a smirk `#3a2a20`, black suit `#3a4250` with lapels, seams, tie and shoes
  `#262b33`, shirt and cuffs `#fbf7f0`, button and rim `#8b95a7`. `sit` = one hand at the ear, the other giving a thumbs
  up; he sleeps with the sunglasses on. Both are original art, not traced.
- The Dino, the Bell cat and the Bear kid (D237, GAME-055) are standing critters about as tall as a character: a 32 x 32 cell for walk and sit
  (25-30 px tall, feet on row 31) and 32 x 16 asleep. They share one stand (`critterRows`); back views are the front views with the face filled in.
- The Kung fu kid, the Detective kid and the Magician (D237, GAME-055) use the 32 x 48 human cell and share one stand (`kidRows`); 36-37 px tall.
  Rest: a guard stance, a magnifying glass, a star wand. The palettes of all six are `PET_LEGENDS` in `pets.mjs`, section 3 colours only.
- Never draw a well-known copyrighted character as a pet; make our own with its own name, shape and colours (D237).
- Visible height per pet (`PET_BANDS` in `pets.mjs`, tested): starter pets walk 10-14, sit 8-14, sleep 5-12; butterfly walk 7-8,
  sit 8, sleep 5; snake walk 8-9, sit 9-10, sleep 6 (White snake = snake); snowman walk 12-14, sit 12, sleep 10; Chibi boy walk 36-40, sit 36-42, sleep 13; Coat boy walk 36-40, sit 36-42, sleep 12-14; Chibi girl, Dress girl and Suit boy walk 36-40, sit 36-42, sleep 13; Dino walk 26-28, sit 26-30, sleep 14-16; Bell cat walk and sit 25-28, sleep 14-16; Bear kid walk and sit 26-28, sleep 14-16; Kung fu kid, Detective kid and Magician walk 36-37, sit 37, sleep 13.
- `pet.shadow`: the pet layer's own shadow, a 10 x 3 px ellipse on rows 13-15, `#202a3a` at alpha 78 (the alpha of
  `avatar.shadow`). The pet frames carry no shadow.
- Registry: group `pet`, layer `avatar`, optional; pet keys are not placeable in the editor.
