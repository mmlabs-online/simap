# Visual overhaul: a game-style world for simap

**Status: proposal (brainstorm, 2026-12-03). Not scope yet.** `docs/spec-v1.md` stays the source of truth. Nothing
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

**Recommendation:** C as the main path. A is a shortcut only if its licence is clean.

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

**P2, more life:**
- `sit↔stand`: 1 transition frame per direction.
- `wave`: 2 frames, front only. Used by emote reactions, SIM-090.
- `blink`: 1 head frame.

**P3, tied to features:**
- Hand props for statuses such as phone and coffee mug (SIM-089; display-only, D78).
- Accessories (section 6).

### 5.3 Technical rules

- **Cell and anchor:** 32 × 32 cell. Feet anchored at the bottom centre of the tile. Character height about 26–28 px;
  the proportions are Q1.
- **Seated draw order:**
  - Chair facing `s`: the character is drawn *before* the desk. The desk hides the legs, so `sit.s` needs detail
    only on the upper body.
  - Chair facing `n`: the character is drawn *after* the desk.
- **Keys follow today's pattern:** `avatar.body.sit.e`, `avatar.body.walk.e.0`, `avatar.body.type.s.1`,
  `avatar.head.e`, `avatar.hair.2.e`. The old `front`/`back` keys alias to `sit.s`/`sit.n`. This is art and
  registry only, **no DB migration**.
- **Reduced motion:** only static `sit`/`stand` frames.
- **Workflow:**
  1. Ming draws on one template sheet (grid and guides) in Pixelorama (D45).
  2. `sprite-map.json` cuts the sheet.
  3. `pnpm sprites:pack` builds the atlas, the same pipeline as the furniture.

### 5.4 Drawing effort for P1 (with mirroring, so 3 directions)

| Layer | Poses | Drawings |
|---|---|---|
| Body and arms (skin) | stand 3 + walk 6 + sit 3 + type 3 | 15 |
| Shirt | follows the body | 15 |
| Pants and shoes (new layer) | stand, walk, sit | ~12 |
| Head (skin) | 3 directions | 3 |
| Hair × 3 styles | 3 per style | 9 |
| **Total** | | **~54 drawings of 32 × 32** |

Without head separation, hair would need every pose: about 100 drawings. Each extra hair style costs 3.

## 6. Wardrobe, hats and skins (later)

Direction: members will later change outfits and wear hats, and may earn points to unlock skins. P1 must leave room
for that now, while it is cheap.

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

### 6.2 Cost per kind of item

| Kind | Drawings per item | Note |
|---|---|---|
| Headwear, glasses, head accessories | 3–4 | Cheapest; ship first |
| Shirt recolour or pattern on the base shape (ramp or mask) | 0–1 | Many variants almost free |
| Outfit with a new shape (hoodie, suit, áo dài) | ~15 (one per body pose) | Expensive, and every new animation multiplies it |
| Hand props | 2–4 (sit or stand only) | Pairs with statuses (SIM-089) |

More animations make outfits more expensive. So keep the animation set small, and draw the value of a wardrobe
mostly from headwear, accessories and recolours.

### 6.3 Data direction (not now)

- **Look storage:**
  - Extend `members.pixel_look` with the `headwear`, `face`, `outfit` and `hand` slots.
  - This needs an expand migration that widens `members_pixel_look_check` (R2). Existing looks stay valid.
- **Item catalog:**
  - Built-in items ship with the bundled art (D45).
  - Org-uploaded items (like D64) only for headwear and static items. Admins cannot be expected to draw full
    animated outfits.
- **Ownership:** `member_items`, the items each member owns.
- **Points:** an append-only `points_ledger` (amount, reason, source, actor), not a balance column, so every change
  is auditable.
- **Org scope (R6):** wallet and wardrobe are per org. The same person in two orgs has two of each.

### 6.4 Where points come from (the key tension)

Points for check-ins or attendance streaks would turn presence into an attendance incentive. A leaderboard would
make it a public attendance report. That **conflicts with D78**, and the third-party check-in provider (D83) would
then decide points.

| Source | Fit |
|---|---|
| **IT chores:** confirm a device inventory check, return a device on time, confirm a handoff quickly, complete the profile | **Strong.** Gamifies the dull part and makes asset data cleaner, which is simap's purpose. |
| **Kudos** from Admin or Manager, or peer to peer with a weekly cap | Good; social and hard to abuse |
| **Seasonal gifts** (Tết hat, year-end hat) given to the whole org | Cheap and fun; no points needed |
| Check-ins or attendance streaks | **No**, unless Ming amends D78 |
| Chat message counts | No; rewards spam |

**Always:**
- Points are never bought with or turned into money (billing belongs to the admin portal, spec §9).
- No leaderboard by default.
- Every source has a rate limit.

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
2. **Character art P1:** Ming draws the ~54 drawings; pack and ship.
3. **Living office:** tier 1 environment; P2 animations (`sit↔stand`, `wave`, `blink`); camera polish.
4. **Free wardrobe:** members pick headwear, glasses and shirt recolours in their profile (extends POR-06 and D71).
   This tests whether people want to dress up.
5. **Unlocks without points:** seasonal gifts, kudos, achievements for IT chores.
6. **Points and shop:** only if phases 4–5 show demand.

Each phase goes through `/idea` and then tickets. Phases 1–3 touch art and rendering only. Phases 4–6 add data:
migrations, org scope, possibly High paths under `.github/risk-tiers.yml`.

## 9. Not in this feature

- A game engine or rendering library (D41).
- Any art taken from the Pixel Agents repo (section 3).
- Photos on the map (D44).
- Points from presence (D78, unless amended).
- Real-money purchases.
- Pixel styling of management screens beyond Q12.

## 10. Open questions for Ming

1. **Proportions:** chibi about 2.5 heads, or about 3.5 heads (taller, more hidden by desks)?
2. West as mirrored east: yes or no?
3. **Pants and shoes layer:** fixed colour, or member-chosen (a new ramp and a `pixel_look` migration)?
4. Number of hair styles in P1: keep 3?
5. **P1 scope:** only `stand`/`walk`/`sit`/`type`, or also `wave` and `blink`?
6. **Points from check-ins:** yes (amends D78) or no? Proposed: **no**; earn from IT chores and kudos.
7. Wallet and wardrobe per org (proposed) or per Identity account across orgs?
8. **Org-uploaded items:** proposed, headwear and static items only.
9. Leaderboard: proposed none, or an org-level opt-in.
10. Option A: should Ming check the Metro City licence on itch.io before committing to drawing in-house?
11. Who draws the art: Ming in Pixelorama, or a hired pixel artist? This sets the timeline.
12. Should management screens get any visual polish from this feature, or stay on the clean kit as D52 says?

## 11. Sources

- Code: `src/lib/sprites/avatar.ts`, `walk.ts`, `walk-path.ts`, `idle.ts`; `src/ui/roomlayout/WalkLayer.tsx`;
  `assets/art/sprite-map.json`; `src/lib/sprites/keys.json`; `db/migrations/20261126140000_members_pixel_look.sql`.
- Docs: `docs/art/style-guide.md`, `docs/art/asset-candidates.md`, `assets/art/CREDITS.md`, spec PRE and POR-06.
- Decisions: D41, D44, D45, D46, D51, D52, D54, D64, D66, D71, D73, D78, D80, D83, D87, D101.
- Pixel Agents: `github.com/pixel-agents-hq/pixel-agents` (README, LICENSE, CONTRIBUTING, `docs/external-assets.md`,
  asset folder listings), read 2026-12-03. Art licence terms on itch.io not verified.
