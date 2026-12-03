# Visual overhaul: a game-style world for simap

**Status: proposal (brainstorm, 2026-12-03; questions 1–17 answered the same day, Q18 open, section 10). Not scope yet.** `docs/spec-v1.md` stays the source of truth. Nothing
here is built or approved until Ming decides the open questions (section 10) and the parts are shaped into the spec
with `/idea` and split into tickets. Where this file and the spec or `work/decisions.md` disagree, the spec and the
decisions win.

## 1. Goal

Lift the whole look of simap's end-user surfaces (D52: sign-in, room browser, room map, check-in view, My seat, seat
requests) from "a pixel map with placeholders" to "a small, living office world": real art everywhere, characters
that walk, sit, type and wave, an office that moves a little, and, later, characters people can dress up.

Management screens (Members, Devices, Approvals, tables, dashboard numbers) keep the clean UI kit (D52, D87). Whether
they get any polish from this feature is an open question (Q12).

Fixed constraints:

- **No game engine or new rendering library** (D41). The renderer stays Canvas 2D in `src/lib/sprites` and
  `src/ui/roomlayout`.
- **Art licences** (D45): only CC0, CC-BY or packs whose page explicitly allows commercial use and modification,
  not games-only; no CC-BY-SA, GPL, personal-only or unlicensed art. Licence screenshot plus a row in
  `assets/art/CREDITS.md` before any use.
- **Presence is display-only** (D78): never attendance, time tracking, reporting or exports.
- **Motion respects `prefers-reduced-motion`** (as `idleOn` does today): static frames only.
- **Org scope** (R6) and **forward-only migrations** (R2) for any data this feature adds.

## 2. Where we are today

Facts from the code on 2026-12-03.

- **Renderer:** Canvas 2D. Atlas packed from `assets/art/sprite-map.json` by `pnpm sprites:pack`.
  - Tile-grid walking: `walk-path.ts`, `walk.ts`, PRE-07. 357 ms per tile, at most 8 walkers.
  - Typing idle: `idle.ts`, PRE-06. A 1 px bob every 500 ms.
  - Thought-cloud chat bubbles (D101).
  - Always-visible name tags in the presence view (D80).
- **Furniture art:** 84 sprite keys are real art: Imersa "Office Pixel Art" (79) and 2dPig "Pixel Office" (5, CC0).
  Admins can pick bundled or custom art per map item (D64, D66, D73).
- **Placeholders:** 77 registry keys are still drawn by code:
  - **every avatar frame;**
  - rack server, phone, PC, dual monitor, whiteboard, glass partition, stairs, elevator, bookshelf, floor lamp,
    `desk.pair`, keyboard, mouse;
  - lavender floor, some wall parts, state overlays.
- **Characters:**
  - Three tinted layers: `body` (skin), `shirt`, `hair.{1,2,3}`. Colours come from append-only ramps in `avatar.ts`.
    The member's pick is stored in `members.pixel_look` (D71, POR-06): a jsonb with a check constraint requiring
    exactly `skin`, `hair`, `style`, `shirt`.
  - Seated views: only `front`/`back`, so chairs facing east or west draw a wrong pose.
  - Walking: 4 directions × 2 steps.
  - No standing frame: the start and end of a walk reuse the seated frame.
  - No real typing frames: typing is only the 1 px bob.
- **Style mismatch:** the 16 px 2dPig art is scaled 2× next to 32 px Imersa art. The palette pass (style guide §3,
  phase 2) is not done.

## 3. Reference: Pixel Agents

Someone suggested reusing "the animation lib from Pixel Agents". Findings from reading
`github.com/pixel-agents-hq/pixel-agents` (formerly `pablodelucca/pixel-agents`) on 2026-12-03:

- **What it is:** a VS Code extension and npm CLI that shows Claude Code agents as pixel characters in an office.
  They walk to desks, type while editing, read while searching, and show bubbles when waiting.
- **What it is built with:** React 19 and its own Canvas 2D code, with pathfinding and character state machines.
  **It is not a library:** the npm package ships `dist/` and assets with no exported API. Reuse means porting code,
  not adding a dependency.
- **Code licence:** MIT ("Copyright (c) 2026 Pablo De Lucca"). Ideas and code can be ported with the MIT notice kept.
- **Art licence: unclear. Do not take art from that repo.**
  - Characters are "based on JIK-A-4, Metro City".
  - Furniture, floors, walls and pets have no stated source.
  - The repo has no art licence or credits file. An MIT grant cannot cover third-party art the author does not own.
  - The Donarg office tileset is user-supplied, not committed.
  - The Metro City and Donarg itch.io terms could not be opened from the session (host blocked), so they are
    **unverified**.
- **Overlap with simap:** simap already has the same architecture: Canvas 2D, tile pathfinding, walk to chair,
  bubbles, layered avatars, layout editor.
- **Worth borrowing:**
  1. richer character states (type, read, sit, stand, wave);
  2. furniture manifests with on/off states and animation frames;
  3. recolouring a sprite in code (`colorize.ts`) to get variants;
  4. a layered wardrobe (`wardrobe.json`).

## 4. Art first

Animation cannot rescue placeholder art, so the first gap to close is art.

- **Furniture:** D64 already gives every org an escape hatch, because Admins can pick or upload art. The remaining
  built-in placeholders (section 2) need either more licence-checked packs or in-house drawing.
- **Style:** run the palette pass (style guide §3) so the Imersa and 2dPig art read as one set.
- **Characters:** they are generated from ramps (D51, D71), so no admin upload can fix them. Real character sheets
  are required. Options:

| Option | For | Against |
|---|---|---|
| A. Metro City (JIK-A-4) from the original itch.io page, never from the Pixel Agents repo | Proven to work for office characters | Licence must pass D45. Check whether it has sit and type frames. May not match the Imersa style. |
| B. Another character pack with sit and type frames | Same D45 workflow as the furniture | Commercial and modify-allowed character packs are rare; LPC is out (CC-BY-SA/GPL) |
| **C. Draw in-house** (the style guide already planned "layered avatars drawn in-house") | No licence risk. Fits the ramp system and `pixel_look`. We choose the frames. | Drawing effort (section 5.4) |

**Recommendation (approved 2026-12-03):** C as the main path. A is a shortcut only if its licence is clean.

**Metro City licence check (Q10, 2026-12-03, read by Claude in Chrome from the itch.io page): passes D45.**
- "More information": "Asset license — Creative Commons Zero v1.0 Universal". Description: "You can use it as you
  wish." Author in the comments: "Yes you can also use it in a commercial project."
- "Top down games" in the description is a description, not a condition; CC0 has no purpose limit. Bundling and
  modifying are allowed. Credit "not necessary but would be appreciated"; simap credits it anyway on the Credits page
  (D45): "Character art: MetroCity by JIK-A-4 (jik-a-4.itch.io), CC0".
- Free ("Name your own price"), one edition. The page says "No generative AI was used".
- **Before use:** Ming saves the licence screenshot in `assets/art/licences/`, adds the `assets/art/CREDITS.md` row,
  and puts the original files in `assets/art/sources/metrocity/` (CC0, so they may be committed, like 2dPig).

**What the pack has (checked from the files, 2026-12-03):** `MetroCity.rar` (sha256 `fdfb5061…467d`) and
`MetroCity 2.0.rar` (sha256 `efccbcdd…96ec`), both opened.

| File | Size | Content |
|---|---|---|
| `CharacterModel/Character Model.png` | 768 × 192 | 6 rows = 6 skin tones; body **with the head** |
| `CharacterModel/Shadow.png` | 32 × 32 | contact shadow |
| `Hair/Hairs.png` (+ `Hair1–7.png`, single front frames) | 768 × 256 | 8 hair styles, one colour each |
| `Outfits/Outfit1–6.png` | 768 × 32 each | 6 outfits, top and pants in one layer |
| 2.0 `Hair.png` | 768 × 160 | 4 more hair styles + 1 row of beard/moustache |
| 2.0 `Suit.png` | 768 × 128 | 4 uniforms, each **with a hat** in the same row (police, guard, cap, ...) |
| 2.0 `Suit1.png` | 768 × 160 | 5 shirt-and-pants colourways |

- **Frames are native 32 × 32**, matching simap's grid with no scaling. Each row has 24 frames = 4 directions × 6
  walk frames, in the order front, side, back, other side. **Both sides are drawn**, so west needs no mirroring for
  walking.
- **Walk only.** The first frame of each direction is a neutral pose and can serve as `stand`. Hair has frames
  for every direction and walk frame. There are no sit, type or blink frames.
- **Colours are baked in**, not greyscale. Each layer uses few colours (hair 3–8, outfits 4–12), so Admin-chosen
  colours (6.1b) can be done by remapping the palette per layer.
- **Layers differ from simap's slots (6.1):**
  - The head is part of the body sheet, so the head/body split (5.1) needs a recut.
  - Outfits combine top and pants, so a separate pants layer means splitting them, or keeping "outfit = top +
    pants" for Metro City items.
  - The 2.0 uniforms carry their hats, which must be cut out into the headwear slot.
- **Style:** a quick mock with the Imersa desks and carpet (a scratch composite, not committed) reads as one
  world. Characters are about 24 px tall at 32 px cells, in a chibi look (Q1). Metro City outlines are a little
  darker and its colours a little more saturated; the palette pass (style guide §3) can even that out.

**To draw on top of Metro City:**
- `sit` in 4 directions. Facing `s` or `n`, the desk hides the legs, so a seated frame can start from the stand
  frame with the legs cut and the body lowered 3–4 px. Facing `e` or `w` needs bent legs drawn.
- `type`: 1 extra frame per direction (arms).
- `blink`: 1 head frame per direction.
- Seated frames for each outfit (the same cut-and-lower trick for `s`/`n`).
- Hair `trim` variants once headwear ships.

The plan in section 4 stands: Metro City is the base and Claude draws the missing frames in its style.

### 4.1 Who draws: Claude, with tools (Q11)

Claude draws the art; Ming reviews it. Candidate tools and sources, found 2026-12-03 and **not yet tried**:

| Tool or source | How it works | Notes |
|---|---|---|
| Pixel grids in code (Python or TypeScript writing PNGs) | Claude writes each frame as a grid of palette indices; a script renders and previews it | Works in any session, no extra install. Today's placeholders are already drawn by code. Full control of the palette (style guide §3). |
| Aseprite MCP servers (for example `diivi/aseprite-mcp`, `willibrandon/pixel-mcp`, `aseprite-live-mcp`) | Claude drives Aseprite: layers, frames, animation, preview export | Community projects, unverified. Need Aseprite (paid, or built from source) on Ming's PC. |
| AI pixel-art generators with an API or MCP (PixelLab, Sprite AI, others) | Text prompt to sprite or sprite sheet | Commercial terms differ per plan and must be read. Output style and layer split are hard to control. D45 says nothing about AI-generated art yet, so using one needs a decision (Q18). |
| CC0 inventories: **Metro City (JIK-A-4, CC0, chosen as the base, section 4)**; OpenGameArt CC0, Kenney | Base parts and reference | Metro City covers walking only; the other poses are drawn to match it. |

Proposed: draw in code (first row) as the default, since it needs nothing new and fits the layered, palette-indexed
design. Try an Aseprite MCP if review shows the code-drawn frames lack quality.

## 5. Character frame set (option C)

### 5.1 Design rules

1. **Separate the head from the body.**
   - Body frames per pose: skin arms and hands, pants and shoes, shirt.
   - Head (skin) and hair drawn per direction only.
   - Each body frame declares a head anchor `(dx, dy)` in the manifest, and the renderer attaches the head.
   - Hair is then drawn once per direction instead of once per pose, which roughly halves the work.
2. **West = mirrored east** by default, with a per-frame override for asymmetric details.
3. **Three-tone ramps instead of flat tints.** Art uses three index colours (light, mid, dark) that map to a ramp
   derived from the member's stored colour. This keeps shading, and stored `pixel_look` indices stay valid because
   the ramps are append-only.
4. **Code draws the overlays, not frames:** bubbles, emotes, status icons, name tags, "zzz".

### 5.2 Frame set

**P1, the minimum that feels like a game:**

| Animation | Directions | Frames | Notes |
|---|---|---|---|
| `stand` | 4 | 1 | Start and end of walks; standing at the door |
| `walk` | 4 | 4: stand, left step, stand, right step | Only 2 new drawings per direction. ~90 ms per frame, matching 357 ms per tile. |
| `sit` | 4 | 1 | Adds east and west, fixing side-facing chairs |
| `type` | 4 | 2 (frame 0 = `sit`) | 1 new drawing per direction. ~250 ms per frame with random pauses; phase offset from `sub` so a room never types in sync. |
| `blink` | 4 (head layer) | 1 | Eyes closed for ~150 ms every few seconds, random per character |

**P2, more life:**
- `sit↔stand`: 1 transition frame per direction.
- `wave`: 2 frames, front only. Ships with emote reactions, SIM-090.

**P3, tied to features:**
- Hand props for statuses such as phone and coffee mug (SIM-089; display-only, D78).
- Accessories (section 6).

### 5.3 Technical rules

- **Cell and anchor:** 32 × 32 cell. Feet anchored at the bottom centre of the tile. Chibi proportions, about 2.5
  heads, character height about 26–28 px (Q1).
- **Seated draw order:**
  - Chair facing `s`: the character is drawn *before* the desk. The desk hides the legs, so `sit.s` needs detail
    only on the upper body.
  - Chair facing `n`: the character is drawn *after* the desk.
- **Keys follow today's pattern:** `avatar.body.sit.e`, `avatar.body.walk.e.0`, `avatar.body.type.s.1`,
  `avatar.head.e`, `avatar.hair.2.e`. The old `front`/`back` keys alias to `sit.s`/`sit.n`. This is art and
  registry only, **no DB migration**.
- **Reduced motion:** only static `sit`/`stand` frames.
- **Workflow:**
  1. Claude draws on one template sheet (grid and guides) with the tools in section 4.1; Ming reviews (Q11).
  2. `sprite-map.json` cuts the sheet.
  3. `pnpm sprites:pack` builds the atlas, the same pipeline as the furniture.

### 5.4 Drawing effort for P1 (with mirroring, so 3 directions)

| Layer | Poses | Drawings |
|---|---|---|
| Body and arms (skin) | stand 3 + walk 6 + sit 3 + type 3 | 15 |
| Shirt | follows the body | 15 |
| Pants and shoes (new layer) | stand, walk, sit | ~12 |
| Head (skin) | 3 directions | 3 |
| Blink (head) | 3 directions | 3 |
| Hair × 6 built-in styles (Q4) | 3 per style | 18 |
| **Total** | | **~66 drawings of 32 × 32** |

Without head separation, hair would need every pose: about 150 drawings. Each extra hair style costs 3 (plus 3
`trim` drawings once headwear ships).

## 6. Wardrobe, hats and skins (later)

Direction: members will later change outfits and wear hats. P1 must leave room for that now, while it is cheap.

**Points are a separate feature** (answered 2026-12-03). This feature delivers the look, the slots and the item
catalog, and does not design points. Section 6.5 only lists what the points feature will need from this one.

### 6.1 Decide in P1

**Slots, bottom to top:**
1. shadow
2. body (skin)
3. pants and shoes
4. **top / outfit**
5. head (skin)
6. **face** (glasses)
7. hair
8. **headwear**
9. **hand prop**

**Rules:**
1. **Fixed head anchor per body frame** (5.1). Headwear and face items then cost 3–4 drawings each.
2. **Headwear sets the hair mode** `full | trim | hidden`.
   - Each hair style gets a `trim` variant (top rows cut) for brimmed hats.
   - The rule is defined now; the `trim` drawings come with the first hat.
3. **Every item falls back to the base layer** for any animation it lacks. Adding an animation later (e.g. `wave`)
   never breaks old items.

### 6.1b Who chooses what (answered 2026-12-03)

- **Admins set up every option:** the colour choices (skin, hair, shirt, pants and shoes), the hair styles offered,
  and the items (outfits, headwear, accessories). Admins can add, hide, reorder and configure them.
- **Users and Managers only pick from what the Admin set up** for their org. They cannot add colours, styles or
  items. (Assumed: they still choose their own look among those options, as POR-06 does today.)
- **Pants and shoes are their own layer from the start** (P1), with colours from the Admin's list.
- **Hair styles:** more built-in styles than today's 3 (proposed 6 in P1), and the Admin chooses which are offered.
- **Options are hidden, never deleted**, like seat sets (D107), so a stored look keeps rendering. A hidden option
  stays on members who already wear it until they change their look.

### 6.2 Cost per kind of item

| Kind | Drawings per item | Note |
|---|---|---|
| Headwear, glasses, head accessories | 3–4 | Cheapest; ship first |
| Shirt recolour or pattern on the base shape (ramp or mask) | 0–1 | Many variants almost free |
| Outfit with a new shape (hoodie, suit, áo dài) | ~15 (one per body pose) | Expensive, and every new animation multiplies it |
| Hand props | 2–4 (sit or stand only) | Pairs with statuses (SIM-089) |

More animations make outfits more expensive. So keep the animation set small, and draw the value of a wardrobe
mostly from headwear, accessories and recolours.

### 6.3 Admins upload the items (answered 2026-12-03)

Admins own the wardrobe catalog: they upload items, like map item art today (D64, D66). Bundled built-in items
(licence-checked, D45) can still ship as a starting set. Because an item is a set of frames, not one picture,
the upload needs rules:

- **Template sheet per slot:** a downloadable PNG with the grid, the head anchor guides and one cell per required
  frame (for example headwear: one cell per direction, plus the hair mode; outfit: one cell per body pose).
- **Validation on upload:** sheet size, cell grid, transparent background, and the three index colours when the
  item is recolourable. A missing optional frame falls back to the base layer (6.1 rule 3); a missing required
  frame is refused (422, not 401/403, R7).
- **Preview before save:** the item on a sample character in every direction and animation.
- **Licence:** the Admin confirms they have the right to use the art (D45 applies to the org's own uploads too).
- **Storage:** the same image storage and limits as map item images (SIM-036.5, D68 precedent).

### 6.4 Data direction (not now)

- **Look storage:**
  - Extend `members.pixel_look` with the `headwear`, `face`, `outfit` and `hand` slots.
  - This needs an expand migration that widens `members_pixel_look_check` (R2). Existing looks stay valid.
  - Today `skin`, `hair`, `shirt` and `style` are indices into hard-coded ramps. With Admin-configured options they
    become references to org catalog rows (colours, hair styles, items). Existing indices map to seeded built-in
    rows, like the Standard seat set seed (D107).
- **Item catalog:** built-in items with the bundled art; Admin-uploaded items as org catalog rows (`org_id`, R6).
- **Ownership:** which items a member may wear. In this feature: every visible catalog item is free to wear.
  Locking items behind points belongs to the points feature (6.5).

### 6.5 Handoff to the points feature (separate, later)

Answered 2026-12-03:
- Points are a **separate feature**; this visual feature does not need them.
- Points are counted **per account**.
- Points are scored and ranked **per user** (a per-user score and ranking), later.

Also answered 2026-12-03 (Q14–Q16), for the points feature to build on:
- **Per account, org-aware:** one wallet per Identity account, but every grant records its org; an org's Admin sees
  and grants only that org's part. This needs a written rule next to R6.
- **Rankings stay inside one org**, never across orgs (a cross-org ranking would reveal who belongs to which org).
- **Items stay org data:** an Admin-uploaded item belongs to its org and is worn only there.

Notes for whoever shapes that feature (not decided here; Q17 leaves point sources to that feature):
- **D78.** Points or rankings fed by check-ins or attendance streaks would conflict with D78 (presence is never
  used for attendance or reporting). Sources that fit simap well: IT chores (inventory checks, timely returns and
  handoffs, complete profile), kudos, seasonal gifts.
- **Ledger:** an append-only `points_ledger` (amount, reason, source, actor), not a balance column.
- **Never** buy points with money or turn them into money (billing belongs to the admin portal, spec §9).

## 7. A living office (environment, characters, camera)

| Tier | What | Notes |
|---|---|---|
| 0. Art | Section 4 | The bottleneck |
| 1. Environment | Monitors glow while their seat's member is checked in; plants sway; steam from mugs; contact shadows; morning and evening light from the UTC+7 time | Cheap; no data change. Furniture manifests gain on/off states and frames (idea from Pixel Agents). |
| 2. Characters | Section 5; emotes (SIM-090) mapped to `wave`; statuses (SIM-089) as overlays or hand props, display-only (D78) | |
| 3. Camera | Smooth zoom and pan; fly to a colleague (SIM-091) | |

Performance budget: the map must stay smooth on a busy room (today at most 8 walkers at once). The overlay canvas
repaints only while something moves, and stops when the tab is hidden.

## 8. Proposed phases

1. **Foundations:**
   - renderer changes: head and body split with anchors, three-tone ramps, `stand`/`sit` in 4 directions, the
     4-frame walk, `type`, mirroring, slot-ready layer order;
   - the template sheet for Ming;
   - the palette pass on furniture.
2. **Character art P1:** import Metro City as the base (section 4), then Claude draws the missing frames (4.1);
   Ming reviews; pack and ship. The count in 5.4 drops by whatever Metro City already covers.
3. **Living office:** tier 1 environment; P2 animations (`sit↔stand`, `wave`, `blink`); camera polish.
4. **Character options for Admins, then the wardrobe:** Admins configure colours, hair styles and items (6.1b);
   members pick from them in their profile (extends POR-06 and D71). Every item is free to wear.
5. **Admin-uploaded items:** template sheets, upload validation and preview (6.3).

Points, unlocks and per-user ranking are a separate feature (6.5). Each phase goes through `/idea` and then
tickets. Phases 1–3 touch art and rendering only. Phases 4–5 add data: migrations, org scope, uploads, possibly High
paths under `.github/risk-tiers.yml`.

## 9. Not in this feature

- A game engine or rendering library (D41).
- Any art taken from the Pixel Agents repo (section 3).
- Photos on the map (D44).
- Points, unlocks, shop and rankings: a separate feature (6.5).
- Pixel styling of management screens beyond Q12.

## 10. Questions for Ming

All answered on 2026-12-03 except Q10 (licence check running) and Q18 (new).

1. Proportions: **chibi, about 2.5 heads**, 26–28 px tall.
2. West as mirrored east: **yes**, with a per-frame override.
3. Pants and shoes: **their own layer from the start.** Only Admins set up colours and options; Users and Managers
   only use what was set up (6.1b).
4. Hair styles: **more choices** than today's 3, and **Admins configure** which are offered (6.1b).
5. P1 scope: **`stand`, `walk`, `sit`, `type` and `blink`**; `wave` ships with emotes (SIM-090).
6. Points from check-ins: **a separate feature**, not handled here (6.5).
7. Wallet per org or per account: **per account** (6.5).
8. Org-uploaded items: **Admins upload the items** (6.3).
9. Leaderboard: **yes**, per-user score and ranking, later, in the points feature.
10. Metro City licence: **passes D45 (CC0)**, checked 2026-12-03 (section 4). Use it as the base, and Claude
    draws the missing poses. Screenshot, credits row and source files still to add before use.
11. Who draws: **Claude**, with tools or CC0 sources (4.1); Ming reviews.
12. Management screens: **stay on the clean kit** (D52). Only places that already show the pixel head (chat, Who's
    here, welcome card) get the new character.
13. "Points per user": **points per account**, with a per-user score and ranking.
14. Per account vs R6: **yes**, a wallet per account, but each grant records its org, and an org's Admin sees and
    grants only that org's part.
15. Ranking: **within one org only**, never across orgs.
16. Admin-uploaded items: **belong to their org**, wearable only there.
17. Point sources: **decided in the points feature.**
18. *(new)* May AI pixel-art generators (PixelLab, Sprite AI and others) be used, or only art Claude draws itself
    and licence-checked packs? This needs a line next to D45.

## 11. Sources

- Code: `src/lib/sprites/avatar.ts`, `walk.ts`, `walk-path.ts`, `idle.ts`; `src/ui/roomlayout/WalkLayer.tsx`;
  `assets/art/sprite-map.json`; `src/lib/sprites/keys.json`; `db/migrations/20261126140000_members_pixel_look.sql`.
- Docs: `docs/art/style-guide.md`, `docs/art/asset-candidates.md`, `assets/art/CREDITS.md`, spec PRE and POR-06.
- Decisions: D41, D44, D45, D46, D51, D52, D54, D64, D66, D71, D73, D78, D80, D83, D87, D101.
- Pixel Agents: `github.com/pixel-agents-hq/pixel-agents` (README, LICENSE, CONTRIBUTING, `docs/external-assets.md`,
  asset folder listings), read 2026-12-03. Art licence terms on itch.io not verified.
