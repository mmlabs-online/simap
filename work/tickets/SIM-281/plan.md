Status: READY

# Plan — SIM-281: Draw the xì dách table and cards (GAM-13, GAM-16)

> **For the orchestrator:**
> - Criterion 4 needs Ming to approve the art in the PR. Do not auto-merge this PR in an `--auto-merge` batch,
>   whatever its risk tier. SIM-282 depends on it.
> - Start only after **SIM-280** (adds `table.xidach` with placeholder art) **and SIM-279** (adds the `Card` type) are
>   on `main`. The ticket lists only SIM-280.

## Scope summary
- `docs/spec-v1.md:4111-4114`, GAM-13 *Fixture*: "`table.xidach` [...] palette group "games", 3 × 2, blocking, not
  directional, not sittable, fixed size [...] Art is drawn by Claude and reviewed by Ming (D138)."
- `:4209-4210`, GAM-16 *On the map*: "Every viewer of the room sees the banker, the bet range while betting is open, the
  players, face-down cards, and at the reveal all hands and who won."
- `:4214-4215`: "Reduced motion: cards appear without dealing or flipping. Suits differ by shape, not colour alone. The
  sheet is keyboard-operable [...] and works at 390 px."
- Ticket: "The `table.xidach` sprite (3 × 2) and the card art: 52 faces and a back, for the map and the sheets." and
  "Cards may be drawn in code instead of sprites if that reads better: the plan decides."
- D254: up to 7 people in a round including the banker. D255: GAM-13 to GAM-17 are decided text. D138.
- Style guide §3 (palette), §4 (top-left light, 1 px `#2a3140` outline, no gradients, no dithering), §8 (export).

## Decision: table is a sprite, cards are code-drawn
- **Table:** an atlas frame, drawn by script like `arena.pet` (SIM-262).
- **Cards:** pure pixel data in `src/lib`, one drawing of **9 × 15** art px, shared by React (SVG) and canvas
  (`fillRect`). Same pattern as `src/lib/pet-battle/hands.ts` with `src/ui/pet-battle/MoveIcon.tsx`.
- Why: no 53 atlas frames, the sheet needs no atlas load, and one rank set plus one suit set covers all faces.
- Sizes: sheet at scale 4 = 36 × 60 CSS px (five cards with 4 px gaps = 196 px, fits 390 px). Map at 1 art px per room
  px, scaled by the map zoom: five cards overlapped at step 8 = 41 px, so seven hands (banker row, then 2 columns × 3
  rows of players) fit inside the 96 × 64 footprint.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The table fits its 3 × 2 footprint and reads as a card table at map scale | `committed-atlas.test.ts` › "table.xidach is the export frame" (96 × 80, anchor `[0,-16]`, tiles `[3,2]`); `/dev/xidach` in `pnpm dev` at zoom 1, 2, 4 |
| 2 | Every rank and suit readable at sheet size at 390 px; suits differ by shape | `card-art.test.ts` (glyphs distinct, suit shapes differ without colour); `/dev/xidach` at a 390 px viewport: all 52 faces, the back, seven hands of five, no horizontal scroll |
| 3 | Original, credited like the other generated art, passes the sprite checks | `scripts/sprites/xidach.mjs`; `pnpm sprites:xidach --export` leaves no diff in `assets/art/export/`; `pnpm test`. No `CREDITS.md` row: it says "Sprites drawn in-house need no row." |
| 4 | Ming approves the review sheet in the PR before merge | PR body shows the screenshots listed under *Approach* 7. The approval is Ming's |

## Ming verification after merge
- **Before merge:** approve the table and cards from the PR images.
- After deploy: place the table in a room in the layout editor and look at it on the room map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/card-art.ts` | Create: card pixel data and `paintCard` | Cards for sheet and map | No |
| `src/lib/xidach/card-art.test.ts` | Create | AC2 | No |
| `src/ui/xidach/PlayingCard.tsx` | Create: SVG card | SIM-286 sheet; AC2 screenshots | No |
| `src/ui/xidach/PlayingCard.test.tsx` | Create | R5 | No |
| `scripts/sprites/xidach.mjs` | Create: `drawXidachTable()`, `previewSheet()`, `--export`, `--out`, shaped like `arena.mjs` | AC1, AC3, AC4 | No |
| `scripts/sprites/xidach.test.ts` | Create | AC1, AC3 | No |
| `package.json` | `"sprites:xidach": "node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/sprites/xidach.mjs"` after `sprites:arena` | Review sheet command (flags as `sprites:contact`) | No |
| `assets/art/export/table.xidach.png` | Generated, 96 × 80 | Packer source | No |
| `scripts/sprites/fixtures/atlas-before-sim-281.json` | Create: `frameDigest` of every frame, taken **before** the export PNG exists (method: `work/tickets/SIM-262/impl-log.md:3`) | AC3 | No |
| `scripts/sprites/committed-atlas.test.ts` | Two tests; adjust any SIM-280 assertion that `table.xidach` is a placeholder | AC1, AC3 | No |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` | AC1 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION`; `SCENE_PROPS` x/y only if frames moved | Its tests check them against `office.json` | No |
| `src/app/dev/xidach/page.tsx`, `XidachDemo.tsx`, `page.test.tsx` | Dev-only page, gated like `dev/arena/page.tsx` | AC1, AC2, AC4 screenshots (UI PR rule) | No |
| `docs/art/style-guide.md` | §7 rows "Xì dách table" and "Playing cards (code-drawn, 9 × 15)"; §8 names `pnpm sprites:xidach --export`. No new §3 colour | Art record | No |
| `work/tickets/SIM-281/screenshots/*.png` | Review sheet and dev page shots | AC4 | No |

Not touched: `keys.json`, `placeholders.mjs`, `pack.mjs`, `placement.ts`, `DrawOp`, `src/ui/copy/*`, `CREDITS.md`.

## Data model / migration
None.

## API contract
None (no endpoint). Library and component contract for SIM-286 and SIM-287:

```ts
// src/lib/xidach/card-art.ts  (type-only import, so Node can load it with --experimental-strip-types)
import type { Card } from "./rules";
export const CARD_W = 9;
export const CARD_H = 15;
/** Left edge to left edge of overlapped cards: the next card covers only the border column. */
export const CARD_STEP = 8;
export type CardBox = readonly [x: number, y: number, w: number, h: number, fill: string];
/** The boxes of a face, or of the back for `null`, in card px, painted in order. */
export function cardBoxes(card: Card | null): readonly CardBox[];
/** Paints a card with its top-left at (x, y); `px` is the size of one card pixel on the canvas. */
export function paintCard(
  ctx: { fillStyle: unknown; fillRect(x: number, y: number, w: number, h: number): void },
  card: Card | null,
  x: number,
  y: number,
  px: number,
): void;

// src/ui/xidach/PlayingCard.tsx
export function PlayingCard(props: { card: Card | null; scale?: number; label?: string }): JSX.Element;
```

- `PlayingCard`: `<svg viewBox="0 0 9 15">` of `cardBoxes`, `width = 9 * scale`, `height = 15 * scale`, default scale 4,
  `shapeRendering="crispEdges"`, `className="shrink-0"`, `data-card={card ?? "back"}`. With `label`: `role="img"` and
  `aria-label`; without: `aria-hidden`. The words come from SIM-286 (`src/ui/copy/xidach.ts`).
- Sheet (SIM-286): `<PlayingCard card={c} label={…} />` for own and revealed cards, `<PlayingCard card={null} />` for
  backs.
- Map (SIM-287): `paintCard(ctx, card, x, y, px)` on its overlay canvas, x stepping by `CARD_STEP * px`. The table itself
  needs no new code: it is drawn by frame key `table.xidach`.

## Art design

**Card, 9 × 15.** Corners transparent; 1 px border `#2a3140`.
- Face: fill `#ffffff`. Rows 1-5 rank in a 3 × 5 font, centred (x 3-5). "10" is a 1 px "1", 1 px gap, 3 px "0" (x 2-6).
  Row 6 blank. Rows 7-13 suit, 7 × 7 (x 1-7).
- Spades and clubs `#262b33`; hearts and diamonds `#d64a52`. Rank uses the suit colour.
- Back: fill `#5a7bd6`, 1 px inner frame `#eef1f5` inset by one, a small centred diamond `#f2c14e`. No pattern dithering.
- Glyphs: copy the 3 × 5 shapes of A, J, Q, K and 2 to 9 from `scripts/sprites/font.mjs` (lib cannot import scripts).

Suit grids (starting point; small pixel changes are fine while the tests hold):

| spade | heart | diamond | club |
|---|---|---|---|
| `...#...` | `.##.##.` | `...#...` | `..###..` |
| `..###..` | `#######` | `..###..` | `..###..` |
| `.#####.` | `#######` | `.#####.` | `##.#.##` |
| `#######` | `#######` | `#######` | `#######` |
| `#######` | `.#####.` | `.#####.` | `##.#.##` |
| `.#.#.#.` | `..###..` | `..###..` | `...#...` |
| `..###..` | `...#...` | `...#...` | `..###..` |

**Table.** Canvas 96 × 80 (footprint 96 × 64 plus 16 px headroom, anchor `[0,-16]`). Paint in columns 1-94, above row 79;
`outline()` adds the 1 px edge.
- A half-round blackjack table seen with the 3/4 tilt: straight dealer edge at the back (about row 22), curved edge at the
  front (about row 66), a 6 px front face and two short legs down to row 78.
- Rim `#c9a27a` with shade `#a5805c`; front face `#a86d36`; felt `#4ea56b` with inner shade `#337a4d` and one arc line
  `#7cc893`.
- Back edge: a small chip tray (`#e86a5a`, `#5a7bd6`, `#f2c14e`) and a deck showing the card back colours.
- **Six** small round betting spots along the front curve (the six players). No text, no logo, nothing in the headroom
  above the chip stacks. No baked shadow.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/xidach/card-art.test.ts` › every card and the back | 53 distinct pixel results (rasterised from the boxes); all boxes inside 9 × 15; corners transparent |
| › palette | every fill is a style guide §3 colour (parse as `scripts/sprites/arena.test.ts:6-11`) |
| › rank and suit areas | same rank, same shape in rows 1-5 across suits; same suit, same rows 7-13 across ranks; 13 rank shapes pairwise different |
| › suits differ by shape | the four suit masks, colour ignored, differ pairwise in at least 8 pixels |
| › paintCard | fake context: one `fillRect` per box, offset by (x, y) and scaled by `px`; `null` paints the back |
| `src/ui/xidach/PlayingCard.test.tsx` › size, back and label | 36 × 60 at default; `data-card`; `role="img"` with label, `aria-hidden` without |
| `scripts/sprites/xidach.test.ts` › canvas, palette, outline, ground row, preview sheet | as `arena.test.ts` for 96 × 80 |
| `committed-atlas.test.ts` › "table.xidach is the export frame" | 96 × 80, anchor `[0,-16]`, tiles `[3,2]`, blocks, source `export`, pixels equal `drawXidachTable()` |
| `committed-atlas.test.ts` › "every pre-SIM-281 frame except table.xidach is unchanged" | same key set, sizes, anchors, sources and digests as the fixture |
| `dev/xidach/page.test.tsx` › production and test mode call notFound; development renders | Dev page stays out of production |

## Approach
1. Branch after SIM-279 and SIM-280 are on `main`. Generate the "before" fixture first.
2. Write `card-art.ts`, its test, then `PlayingCard.tsx` and its test.
3. Write `xidach.mjs` and its test, reusing `raster.mjs` and `png.mjs`. `previewSheet()` shows: the empty table at 4x and
   1x on `floor.wood` colour with tile lines; the table with seven five-card hands as in the map layout below; all 52
   faces (one row per suit) and the back at 4x.
4. `pnpm sprites:xidach` writes `.cache/sprites/xidach-preview.png` (review sheet). `pnpm sprites:xidach --export` also
   writes `assets/art/export/table.xidach.png`. Then `pnpm sprites:pack --keep-atlas` (never without the flag) and update
   `officeScene.ts`.
5. Dev page `/dev/xidach`, no sign-in or database, `data-demo-fixture={DEMO_FIXTURE_MARKER}`:
   - a small room with `table.xidach` drawn as `ArenaDemo.tsx:53-72` does, zoom buttons 1, 2, 4, and a toggle: empty /
     betting (backs) / reveal (faces). Cards are painted after `paintRoom` with `paintCard`, positions through
     `screenRect`. Demo-only layout in footprint px: banker at (27, 1); players at x 5 and 50, y 17, 33, 49.
   - below it, a column no wider than the 390 px viewport: seven hands of five `PlayingCard`s with a short name each, one
     hand of backs, and all 52 faces wrapped.
6. Run the Checks from `loop.config.md`, plus `pnpm check:dev-bundle` after the build.
7. Screenshots into `work/tickets/SIM-281/screenshots/`, embedded in the PR body with `?raw=true` blob URLs
   (Playwright, `deviceScaleFactor: 2`):
   - `xidach-sheet.png` (the review sheet);
   - `xidach-map-idle-{1,2,4}x.png`;
   - `xidach-map-reveal-{1,2,4}x.png` and `xidach-map-betting-2x.png`;
   - `xidach-hands-390.png` and `xidach-faces-390.png` (viewport width 390).
   The PR asks Ming to approve: the table, all ranks and suits at 390 px, and the small cards on the map. No editor
   palette shot unless a local sign-in works; say so in the PR.

Rules: R1 (`lib` imports only types from `lib`; `ui` imports `lib`; the dev page imports `ui` and `lib`), R4 (file list),
R5 (tests above). R2, R3, R6 and R7 are not touched.

## Specialist input used
None for this ticket (Size S, Gate none). `SIM-280/consult-software-architect.md` §8 was read: SIM-280 adds the key, the
placeholder and the `keys.json` entry, so this ticket only replaces the art.

## Assumptions
- SIM-280 ships `table.xidach` as a fixed-size 3 × 2 key with a 96 × 80 placeholder, as `arena.pet` had. Its
  `SIM-280/plan.md` did not exist when this plan was written. If its canvas differs, follow the merged `keys.json`.
- SIM-279 ships `Card` in `src/lib/xidach/rules.ts` as `<rank><suit>` with suits `S H D C` and rank `"10"`.
- One card size serves both uses. If Ming finds it too coarse in the sheet, a larger face is added behind the same
  `PlayingCard` props.
- Map cards are small at 1x zoom; the sheet is the reading view. Where hands, names and results really go on the map is
  SIM-287's choice; the demo layout only shows that seven hands fit. Names do not fit inside the footprint with them.
- **Hotspots:** `office.png`, `office.json`, `officeScene.ts`, `committed-atlas.test.ts`, `package.json` (SIM-279 and
  SIM-280 too) and the style guide. On conflict take main's atlas, regenerate the fixture and re-pack; never hand-merge
  the atlas.
- Follow-up: add `sprites:xidach` to `CLAUDE.md` → Commands with Ming's consent.

## Blocking questions
None.

## Split proposal
None. The new logic is small (card data, one component, one drawing script); the rest is tests, generated art and a dev
page, though the line count may pass 400 with the glyph data and tests.
