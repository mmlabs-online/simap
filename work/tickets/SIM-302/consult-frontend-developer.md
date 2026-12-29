# Consult: frontend-developer (SIM-302)

## Findings

**1. Key and size (`src/...`)**
- Constant: `lib/sprites/xidach.ts:5,15`. `xidachTableRect` already reads the size from specs.
- One-table limit: `lib/validate/layout.ts:185`. Fixed size: `lib/map-items/library.ts:27`. AI exclusion: `lib/layout-ai/brief.ts:39`.
- Server, one key each: `server/xidach/store.ts:92` and `read.ts:78` (through `findRoomFixture`, `server/pet-battle/arena.ts:12-37`), `settle.ts:30-38,92,105`, `settings.ts:35-37`.
- 3 x 2 geometry: `lib/xidach/table-art.ts:23,32-39,126-138`; `ui/roomlayout/XidachCards.tsx:59,74`; `RoomMap.tsx:627-630,865-890`; `lib/sprites/xidach-board.ts:32-37`.
- Art: `keys.json:4594`, `scripts/sprites/xidach.mjs`.
- Also: dev demos (`app/dev/xidach/**`, `roommap-busy/busy-fixture.ts`), `scripts/schema-check.mjs:1787,7289`, `map-items/sql-sync.test.ts:129`, `library.test.ts:319` (size at most 4).

**2. Walk grid and overlap**
- `walk-path.ts:70-81` blocks the whole footprint of a blocking item.
- `validate/layout.ts:293-309` reserves the whole footprint against blocking items and chairs. Keeping `blocks: true` therefore already reserves the 13 open tiles.
- Missing: a per-cell mask in `walkGrid`, and refusal of non-blocking fixtures on the set (`:295` skips them; rugs and wall items get through).

**3. Art and depth**
- One fixture gives one item, one frame and one depth line (`placement.ts:569-600,959-985`). Depth comes from the item's bottom row.
- Non-placeable frames exist through `variantOf` (`registry.ts:37-39`). `pack.mjs:183` silently omits one that has no art.
- `avatar.body.sit` is 32 x 32 with anchor y -7.

**4. Names:** the map shows no per-person names at the table today, only the board (`XidachBoard.tsx`). `cardsBox` makes the whole art box a tag obstacle (`RoomMap.tsx:878-890`), which would push tags off all seven chairs.

**5. Editor:** warnings come from `draftWarnings` (`lib/layout-editor/reachability.ts:15`) into `EditorWarnings.tsx`. The palette filters only `hidden` (`palette.ts:59`). The server refuses new hidden items at `server/layout/save.ts:298-316`.

## Recommendations

**Lookup (AC3, AC4)**
- In `lib/sprites/xidach.ts` export `XIDACH_TABLE_KEYS`, a per-variant geometry and the chair table. `xidachTableRect` returns the variant too.
- `findRoomFixture` and the SQL use `sprite_key = any($n::text[])`. The limit counts both keys.
- Save swap then needs nothing more: settlement only checks that a table exists.
- Old table: keep its current numbers as the second variant, with its own unchanged test.

**Partial block (AC2)**
- A pure `footprintBlocks(libraryKey, dx, dy)` used only by `walkGrid`. Leave overlap as is and add one check for non-blocking fixtures under the large set.

**Parts and depth**
- In the fixture loop, expand the large key into ordinary items, each with its own row, so `depth.ts` needs no change:
  - `.top`: 5 x 3 tiles at (1,1), canvas 160 x 112, line y=128. Upper and side sitters fall behind it, lower sitters in front.
  - `.chair-s`, `.chair-e`, `.chair-w`, `.chair-n`: 1 x 1, canvas 32 x 48 (16 px headroom).
  - `.chair-n-back`: line = row line + 1, so lower sitters are behind their backrest (SIM-304 needs no new art).
- Keep `table.xidach.large` as a 224 x 176 composite for the palette and preview. Set its `shadow` false; parts carry their own.
- `xidach.mjs --export` writes all seven PNGs, then `pnpm sprites:pack --keep-atlas`.

**Places (AC6).** Room px from the set's top left (table x 32-192, y 32-128). Give each hand a 46 x 19.6 box, used before and after the reveal, with stacks centred in it:

| Place | Card box x, y |
|---|---|
| Banker | 89, 38 |
| Seat 1 / 2 | 34, 38 / 144, 38 |
| Seat 3 / 4 | 34, 68 / 144, 68 |
| Seat 5 / 6 | 57, 90 / 121, 90 |

- These boxes do not overlap, and stay clear of sitters (lower heads start near y=121).
- Names go on the empty chair: above the top chairs, below the side and lower ones. Max width about 60 room px times zoom, truncated, full text on hover or focus. Side names extend outward.
- Cards use the line y=128, not `table.y + table.h`, both in `cardOccluders` and in the `XidachCards` mask.
- Replace the single `cardsBox` with seven card boxes, also in `followStore.avoid.over`.
- Board and button: keep `xidachPlaces`, pass the variant's art box, and add lift so the label does not cover the banker's name and status.

**Editor and hint (AC4, AC5)**
- Add `bankerBlocked` to `draftWarnings`: all of (x+2..4, y-1) are outside the room or `blocked`. Show the exact GAM-13 text; never block saving.
- One `RETIRED` set read by `catalogPalette`, `paletteEntries`, and added to the `hidden` set in `save.ts` (mind the early return at `:299`). Stored tables still save.
- Settings view: add `small: boolean` per room; `XidachSection` shows the hint.

**Migration (AC1)**
- Relax `map_items_size_check` only for `table.xidach.large` with w=7, h=5, before seeding.
- Rebuild the seed from `20261229130000` (SIM-300). Keep `sizeMax` at 4.

**6. Split.** Yes: SIM-302 for migration, lookup, mask, validation, editor and hint with placeholder art; SIM-302.1 for art, parts, card and name places. Ming's art rounds then don't hold up the High path. Both stay out of the palette until SIM-304.

**Tests**
- Unit: 22 blocked and 13 open cells; non-blocking refusal; limit across keys; warning at the top wall; part depth lines; boxes with 7 five-card hands before and at reveal; old geometry unchanged.
- DB: seed for new and old org; size check; swap during a round; hint flag.
- Atlas: every part frame present, plus a new "before" fixture.
- Screenshots: `/dev/xidach/map` with seven long Vietnamese names at 0.5, 1 and 2 zoom, desktop and 390 px; editor with the warning; an old table.

## SIM-298 overlap
Its plan and this ticket both touch:
- `walk-path.ts`: 298 edits `walkTarget` (`:175`), 302 the `walkGrid` fill (`:70-81`).
- `RoomMap.tsx`: 298 edits the stage click (`:892-913`), next to 302's `:877-890`.
- `docs/spec-v1.md` changelog, if 302 edits it.

298 plans no change to `placement.ts`. Rebase 302 on it.

## Risks
- Stranded chairs beyond the banker's: with the set in the top-left corner, tiles (0,0) and (0,1) are cut off, so seat 1 cannot be reached. Other corners have similar traps.
- Screen-size names, tags and the button can cover scaled cards at low zoom. "At any zoom" is not achievable for text without a hide threshold.
- Not verified: how the previous image lists an unknown 7 x 5 catalog row (AC7), and the Map Items size select, which offers only 1-4 (`MapItemEditorDetails.tsx:69-73`).
- Tall pets or hats may reach the lower cards.
- An Admin's custom art for the large item would replace the parts and lose the depth split.

## Open questions
1. Keeping the new item out of the palette until SIM-304 means AC4's "old no longer offered" cannot take effect in this ticket. Flip both with one constant in SIM-304?
2. Should the editor also warn about other unreachable chairs, or is the banker-only warning enough?
3. Below which zoom may names be hidden (suggestion: under 0.5, the list and title still give them)?
4. Should rugs or floor decor be allowed under the set? The spec says no other fixture.
