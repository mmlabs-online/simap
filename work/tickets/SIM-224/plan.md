Status: READY

# Plan — SIM-224: SiLoteri kiosk as big as the whiteboard, with jackpot and countdown on a large LED (GAM-04, D214)

## Scope summary
- **D214** (2026-12-17): "(1) `kiosk.lottery` becomes a 2 × 1 footprint like `whiteboard`, art 64 × 48, still a standing
  machine on the floor whose head is mostly one large LED screen with the blinking lamps; Claude redraws the art (D138),
  Ming reviews it in the PR. (2) The LED shows the jackpot (full number with separators while it fits, compact above
  that) and the countdown at the same time on two lines; the draw moment keeps its rolling digits. (3) A forward-only
  migration widens every existing kiosk library row and placed kiosk to 2 × 1 keeping its left tile; a placement whose
  new right tile overlaps another item is kept and the Admin fixes the layout. (4) "Near the kiosk" (GAM-03, 2 tiles) is
  measured to the nearest kiosk tile."
- **LAY-07 *SiLoteri kiosk*** (`docs/spec-v1.md:765-768`): "**2 × 1 footprint like the whiteboard** (D214; art 64 × 48,
  may overhang up to 32 px upward), blocking, not directional, not sittable, fixed size (not resizable, so the code-drawn
  LED stays legible). At most **one per org**".
- **GAM-04 *Living kiosk*** (`docs/spec-v1.md:3234-3240`): "a standing machine as wide as the whiteboard (2 × 1, D214) whose
  head is mostly one large LED screen. On the check-in view and room maps the code-drawn LED shows the jackpot and the
  time to the draw **at the same time on two lines** (jackpot above, e.g. "1,250", countdown below, e.g. "03:41:12"; D214,
  replacing the alternating compact LED); its lights blink faster in the last 5 minutes (VIS-05 …). Reduced motion:
  static LED and lights. SiLoteri off: while a draw with tickets is still pending the LED keeps its countdown … after it
  the LED is dark".
- **GAM-04 *Draw moment* / *Winner moment*** (`spec-v1.md:3248-3254`): rolling digits above the kiosk, bubble, LED reset or
  count-up — unchanged behaviour, re-centred on the wider art.
- **GAM-03 *Where*** (`spec-v1.md:3206-3210`): "own character within **2 tiles** of the kiosk (OQ-275), measured … to the
  nearest of the kiosk's tiles (D214), as the server sees it … The Buy button shows only then; the server checks again on
  every buy."
- **D138**: art is drawn by Claude ("with pixel grids in code"), no AI generators, Ming reviews every sheet.
- **D210 (8)/(9)**: one kiosk per org; buying only near it.
- Ticket out of scope: panel and Buy sheet changes, more kiosks, sounds.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The kiosk is 2 × 1 (64 × 48 art, anchor `[0,-16]`) in the registry, the atlas, the library and every org's catalog | `src/lib/map-items/library.test.ts` › "kiosk.lottery is a fixed-size 2 x 1 …"; `scripts/sprites/committed-atlas.test.ts` › "kiosk.lottery is an export frame 64x48 …"; `scripts/sprites/kiosk-art.test.ts` (all); `src/server/map-items/sql-sync.test.ts` › latest seed equals LIBRARY_ITEMS; `pnpm sprites:pack` exits 0 |
| 2 | Editor palette, room maps and check-in view place and draw it 2 × 1; new placements are 2 × 1 | Updated golden snapshots (`editor.golden`, `layout.golden`, `placement.golden`): the only diffs are `kiosk.lottery` lines (1x1 → 2x1, `@9,7` → `layout_out_of_bounds`); `pnpm dev`: place a kiosk in the editor, preview is 2 tiles, check-in map shows the 64 px machine |
| 3 | The LED shows jackpot (top) and countdown (bottom) together; jackpot "1,250"/"999,999", "1.2M" from 1,000,000; countdown "3:41:12" from 1 h, "41:12"/"05:09" below; "---" while the jackpot is pending | `src/lib/lottery/led.test.ts` (jackpotText, countdownText, ledLines widths ≤ `KIOSK_LED.w`, facePixels two lines); `src/lib/lottery/kiosk-view.test.ts` (open, pending, jackpotPending) |
| 4 | Off: dark LED, lamps off; settling: roll phase result jackpot over "-:--:--", then count-up/reset over the next countdown; reduced motion static (jackpot over the UTC+7 draw time, lamps all on, no timer) | `kiosk-view.test.ts` › the state cases listed under *Tests to write*; `KioskDisplay.test.tsx` › reduced motion paints once, no interval |
| 5 | Rolling digits (3x on a 36 × 20 board) and the result bubble are centred on the 64 px art; the Buy button centres on the 2-tile kiosk | `led.test.ts` › boardPixels centred in `KIOSK_BOARD`; `KioskDisplay.test.tsx` › face/board rect at zoom 1 and 2; `src/lib/sprites/kiosk.test.ts` › kioskBuyAnchor for a 64 px kiosk (centred, clamped at both canvas edges) |
| 6 | "Near" and the buying pose use the nearest of the kiosk's two tiles, client and server | `src/lib/lottery/near.test.ts`, `src/lib/lottery/panel.test.ts` (nearKiosk / kioskNearFor / kioskFaceDir with w 2); `src/server/lottery/buy.db.test.ts` › "near the right tile only: ok; 3 tiles right of the right tile: too_far" |
| 7 | `findKiosk` returns the catalog `w`/`h`, scoped by org (R6); the lottery state DTO carries them | `src/server/lottery/state.db.test.ts` › kiosk DTO `{…, w: 2, h: 1}`; reviewer reads the SQL: `join map_items m on m.org_id = f.org_id and m.builtin_key = f.sprite_key`, `where f.org_id = $1` |
| 8 | Migration widens every org's library row and the seed; keeps placed kiosks (overlap kept); moves only a kiosk whose right tile would leave the room; idempotent | `src/server/lottery/schema.db.test.ts` › the five SIM-224 cases; `pnpm test:db` green (CI) |
| 9 | `pnpm schema:check` passes with a new stage before the migration | `pnpm schema:check`: new checks "46 …" listed under *Tests to write* |
| 10 | Previous image keeps working with the widened data (R2) | Migration header + README entry state the compatibility argument (see *Data model*); schema-check stage 8 checks rows written by the previous image survive; reviewer confirms `catalogSpecs` (`src/lib/sprites/item-spec.ts:219-223`) takes size from the row in both images |
| 11 | All checks green | `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`, `pnpm schema:check` |

## Ming verification after merge
- **Art (in the PR, before merge):** the new `assets/art/export/kiosk.lottery.png` and the review sheet
  `.cache/sprites/kiosk-contact.png` (copied into `work/tickets/SIM-224/kiosk-contact.png` by the implementer) — Ming
  approves or asks for changes (ticket AC 5, D138).
- On the deployed app at the default zoom: both LED lines readable on the check-in map; walk up to the kiosk from the
  left, the right, above and below: the Buy button appears within 2 tiles of either tile.
- After deploy: open the room holding the kiosk. If the kiosk (or a neighbour) is missing from the map, its new right
  tile overlapped another item (D214 (3)); move one of them in the layout editor and save.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261217100000_lottery_kiosk_wide.sql` | New: widen library rows, move last-column kiosks one tile left, bump those rooms' `layout_version`, redefine `map_items_seed` with the kiosk row `2, 1` | D214 (3), LAY-07, R2 | **High** |
| `db/migrations/README.md` | SIM-224 entry (after the SIM-214 entry near line 420): what changes, previous-image compatibility, rollback note | R2, README rules | **High** |
| `scripts/schema-check.mjs` | Stage 8 before `20261217100000` (old-seed org with placed kiosks); check 45 "fresh org … 2x1"; new checks 46 | AC 9 | no |
| `src/lib/sprites/keys.json` | `kiosk.lottery.tiles` `[1, 1]` → `[2, 1]` (line 3195) | Registry footprint drives `LIBRARY_ITEMS`, `footprintOf`, the packer canvas check and the placeholder | no |
| `assets/art/derive/kiosk-lottery.json` | Redrawn 64 × 48 paint grid (rect/clear `[0,0,64,48]`), §3 palette only | D214 (1), D138 | no |
| `assets/art/export/kiosk.lottery.png` | Regenerated by `pnpm sprites:derive assets/art/derive/kiosk-lottery.json` | Art | no |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerated by `pnpm sprites:pack --keep-atlas` (frame 64 × 48, tiles `[2,1]`; other frames may move in the shelf pack) | Atlas | no |
| `src/lib/sprites/kiosk.ts` | `KIOSK_FACE` `{0,0,64,36}`, `KIOSK_LED` `{4,3,56,26}`, `KIOSK_LAMPS` three `4×2` at `{12,32}`, `{30,32}`, `{48,32}`, `KIOSK_BOARD` `{w:36,h:20,gap:2}`, add `LED_SCALE = 2`, `BOARD_SCALE = 3`; fix the 32 × 48 comment | Constants the art and code share | no |
| `src/lib/lottery/led.ts` | `textPixels(text, scale = 1)`; `","` glyph; `jackpotText(n)`; new `countdownText`; `KioskFace = { led: { top: string; bottom: string } \| null; lamps }`; `facePixels` paints two centred lines; `boardPixels` scale from `KIOSK_BOARD.h` | GAM-04 two lines | no |
| `src/lib/lottery/kiosk-view.ts` | `KioskView.led` → `{ top, bottom } \| null`; remove `LED_FACE_MS`; state table below; `kioskViewKey` joins both lines | GAM-04 states | no |
| `src/lib/lottery/types.ts` | `LotteryKioskDto` gains `w: number; h: number` | Client near/face need the footprint | no |
| `src/lib/lottery/panel.ts` | `nearKiosk`, `kioskNearFor`, `kioskFaceDir` take `Pick<LotteryKioskDto, "tileX" \| "tileY" \| "w" \| "h">`; rect `{x,y,w,h}` (line 58); face toward the nearest kiosk tile (clamp) instead of the anchor tile (line 81) | GAM-03 *Where*, buying pose | no |
| `src/server/lottery/kiosk.ts` | `Kiosk` gains `w`, `h`; SQL joins `map_items` on `(org_id, builtin_key = sprite_key)` | Server near check, DTO | no |
| `src/server/lottery/near.ts` | Line 62: `{ x: kiosk.tileX, y: kiosk.tileY, w: kiosk.w, h: kiosk.h }` | GAM-03 server check | no |
| `src/server/lottery/state.ts` | Lines 221-227: add `w`, `h` to the kiosk DTO | DTO | no |
| `src/ui/gaming/lottery-api.ts` | `readState` (line 73): accept `w`/`h` when numbers; when absent (an older server) fill `1`/`1` | Client reads the new fields; tolerant during rollout | no |
| `src/ui/checkin/CheckinPage.tsx` | Line 539 effect deps: add `kiosk?.w, kiosk?.h` | Pose re-sent if the footprint changes | no |
| `src/ui/gaming/lottery-fixtures.ts` | Kiosk fixture (line 42) gains `w: 2, h: 1` | Test fixture typing | no |
| `docs/art/style-guide.md` | Lines 369-379: 64 × 48, anchor `[0,-16]`, new LED/lamp layout, two LED lines at 2x, board at 3x | Docs follow the art | no |
| `docs/spec-v1.md` | Line 3237 example "03:41:12" → "3:41:12" — **only if Ming keeps default Q1** | Spec and code agree | no |
| `src/ui/roomlayout/KioskDisplay.tsx` | No change expected (sizes come from the constants, bubble/board already centred on `kiosk.w`); touch only if the `KioskFace` type change requires it, and record why | — | no |
| Tests (see *Tests to write*): `src/lib/lottery/led.test.ts`, `kiosk-view.test.ts`, `panel.test.ts`, `near.test.ts`, `src/lib/sprites/kiosk.test.ts`, `src/lib/map-items/library.test.ts`, `src/lib/layout-ai/brief.test.ts` (l.34), `compile.test.ts` (l.390), `src/server/map-items/sql-sync.test.ts`, `src/server/map-items/map-items.db.test.ts` (l.247), `src/server/lottery/schema.db.test.ts`, `state.db.test.ts`, `buy.db.test.ts`, `src/ui/gaming/lottery-api.test.ts`, `src/ui/roomlayout/KioskDisplay.test.tsx`, `KioskOverlay.test.tsx` / `RoomMap.test.tsx` (only where they assert the 32 px box), `scripts/sprites/kiosk-art.test.ts`, `committed-atlas.test.ts` (l.66), `placeholders.test.ts` (l.26) | Update / add | R5 | no |
| Snapshots: `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`, `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` | `vitest -u`; diffs only on `kiosk.lottery` lines | Footprint change | no |

## Data model / migration
No new table or column. New file `db/migrations/20261217100000_lottery_kiosk_wide.sql` (one transaction; no
`begin`/`commit`; `end $$;`), header documents D214, R2 compatibility and rollback:

```sql
set local lock_timeout = '5s';

-- 1. Every org's library row (renamed rows included: matched by key). updated_at changes the positions grid key
--    (src/server/positions/positions.ts:54), so walk grids rebuild without a layout_version bump.
update map_items set w = 2, h = 1, updated_at = now()
 where builtin_key = 'kiosk.lottery' and (w, h) is distinct from (2, 1);

-- 2. A placed kiosk keeps its left tile (D214 (3)); overlaps are kept. Only a kiosk whose new right tile would leave
--    the room moves one tile left (still inside), and that room's layout_version is bumped as a save would.
with moved as (
  update layout_fixtures f set tile_x = f.tile_x - 1, updated_at = now()
    from rooms r
   where r.org_id = f.org_id and r.id = f.room_id
     and f.sprite_key = 'kiosk.lottery' and r.grid_w is not null
     and f.tile_x + 2 > r.grid_w and f.tile_x >= 1
  returning f.org_id, f.room_id)
update rooms r set layout_version = r.layout_version + 1, updated_at = now()
  from moved m where r.org_id = m.org_id and r.id = m.room_id;

-- 3. New orgs: the 85-row body of 20261216110000_lottery_schema.sql:201-293 verbatim, only the kiosk row → 'games', 2, 1.
create or replace function map_items_seed(p_org uuid) returns void language plpgsql as $$ … $$;
```

- No index or constraint change; `layout_fixtures_org_kiosk_lottery_key` (on `org_id`) is unaffected.
- Idempotent: step 1 filters on size, step 2 stops matching after one move (`tile_x + 2 = grid_w`).
- Rollback (README + header): previous image keeps working (below); to undo, a later migration sets the row back to
  `1, 1` and restores the SIM-214 seed body. The one-tile move is not undone (harmless at 1 × 1).
- **Previous image (R2), verified in code:** the old image reads the row size through `catalogSpecs`
  (`item-spec.ts:219-223`, row `w/h` override the registry `[1,1]`) for the read path (`layout.ts:214-219`), the save
  validation (`save.ts:170-173`, no registry fallback), the walk grid and the editor (`editor-state.ts:108`), so it treats
  the kiosk as 2 × 1 consistently; it draws its old 32 × 48 frame in the left tile (`placement.ts:364-369`, shift 0) and
  its LED over the 32 px `kioskBox` (`placement.ts:782-783`, from the frame's tiles), and its near check uses the left tile
  only (stricter, not unsafe). `fixedSize` is checked only in `updateMapItem` (`edit.ts:177`) against a patch's `w/h`; the
  form sends no size for fixed items (`map-item-form.ts:50`), so renames/hiding still work. One window: the old image's
  *Reset* on an unplaced kiosk row writes its old `lib.w = 1` (`edit.ts:278`); with a placed kiosk it is refused
  (`item_in_use`, `edit.ts:121`). Accepted (Admin resets again on the new image).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/lottery` (unchanged route, `src/app/api/lottery/route.ts`) | — | `kiosk` object gains `w: number`, `h: number` (additive) | unchanged | unchanged |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `led.test.ts` › jackpotText: 0, 999, 1,000, 1,250, 999,999 full with commas; 1,000,000 → "1M", 1,234,567 → "1.2M", 99,999,999 → "99.9M"; NaN/negative → "0" | Jackpot format (Q1 default) |
| `led.test.ts` › countdownText: 3,600 s → "1:00:00", 13,272 s → "3:41:12", 86,400 s → "24:00:00", 3,599 s → "59:59", 309 s → "05:09", 0.4 s → "00:01" (rounds up), ≤ 0 → "00:00" | Countdown format (Q1 default) |
| `led.test.ts` › textPixels scale 2: "8" is 6 × 10, "," lit at rows 3-4 only; widths: "24:00:00" 54, "999,999" 50, "99.9M" 34, "---" 22, "-:--:--" ≤ 56 | Fit in `KIOSK_LED.w = 56` |
| `led.test.ts` › facePixels with `{top, bottom}`: both lines centred horizontally, top at LED y+2, bottom at LED y+15, all text pixels inside `KIOSK_LED`; `led: null` paints only the background; lamps at the new rects | Two-line face |
| `led.test.ts` › boardPixels: three 3x digits (9 × 15) centred in the 36 × 20 board, all inside | Rolling board |
| `kiosk-view.test.ts` › open: top `jackpotText(jackpot)`, bottom countdown, both every tick (no alternation) | GAM-04 |
| `kiosk-view.test.ts` › jackpotPending: top "---", bottom countdown | Pending jackpot |
| `kiosk-view.test.ts` › mode pending (SiLoteri off, draw still to settle): top jackpot (or "---" if pending), bottom countdown; closed: `led` null, lamps off | Off states |
| `kiosk-view.test.ts` › moment roll: top result jackpot, bottom "-:--:--"; bubble with winner: top reset jackpot; no winner: count-up; bottom next countdown or "-:--:--" without a head draw | Settling |
| `kiosk-view.test.ts` › reduced: top jackpot (or "---"), bottom `utc7Clock(drawAt)`, lamps all on; `kioskViewKey` changes when either line changes | Reduced motion, repaint key |
| `near.test.ts` › 2 × 1 rect at (5,5): (8,5) and (3,5) in (2 from each end), (9,5) and (2,5) out, (6,7) in, (6,8) out | Nearest tile |
| `panel.test.ts` › nearKiosk / kioskNearFor with `w: 2`: tile 2 right of the right tile is near; kioskFaceDir: below the right tile → "n", right of the right tile → "w", left of the left tile → "e" | Client near and pose |
| `kiosk.test.ts` › kioskBuyAnchor for a 64 × 32 kiosk: centred on the 64 px art, clamped at left and right canvas edges | Buy button |
| `library.test.ts` › "kiosk.lottery is a fixed-size 2 x 1 non-directional blocking fixture in group games" | Library |
| `sql-sync.test.ts` › SIM-214 backfill row frozen as `kiosk.lottery 1,1` (no longer equal to LIBRARY_ITEMS); new: the SIM-224 seed row equals the LIBRARY_ITEMS kiosk row; latest seed equals LIBRARY_ITEMS (picks the new file) | Seed/TS sync |
| `lottery-api.test.ts` › readState keeps `w/h`; fills 1/1 when absent; rejects a non-number `w` | Client parse |
| `schema.db.test.ts` › "map_items_seed gives a kiosk.lottery row … 2x1 …" (update l.731-738) | Seed |
| `schema.db.test.ts` › "SIM-224 migration: an org at 1x1 becomes 2x1; other items and other orgs unchanged; whiteboard stays 2x1; a second run changes nothing" (run the file in a client transaction, assert, roll back) | Library rows, idempotence |
| `schema.db.test.ts` › "SIM-224: a placed kiosk keeps tile_x/tile_y and layout_version; a kiosk whose right tile overlaps a jukebox is kept unchanged" | D214 (3) |
| `schema.db.test.ts` › "SIM-224: a kiosk on the last column (grid_w 5, x 4) moves to x 3 and its room's layout_version +1; grid_w 1 at x 0 is left unchanged" | Q-default (last column) |
| `map-items.db.test.ts` › l.247 "SIM-218/SIM-224: a new org lists kiosk.lottery … 2x1 …" | DTO |
| `state.db.test.ts` › kiosk DTO includes `w: 2, h: 1` (l.185) | DTO |
| `buy.db.test.ts` › "near the right tile only (x+3): bought"; "x+4 from the left tile: 422 too_far" | Server near |
| `KioskDisplay.test.tsx` › face rect at zoom 1 `width:64px;height:36px`, zoom 2 doubled; board 36 × 20 centred on the 64 px art | Layout |
| `kiosk-art.test.ts` › 64 × 48, palette only, outline rule, LED window and lamp housings match the constants; atlas frame 64 × 48 anchor `[0,-16]`; contact sheet with two-line faces ("1,250"/"3:41:12", "99.9M"/"05:09", "---"/"59:59", dark) | Art (D138) |
| `committed-atlas.test.ts` › "kiosk.lottery is an export frame 64x48 with anchor [0,-16]"; `placeholders.test.ts` › kiosk placeholder 64 × 48 | Atlas, placeholder |
| `scripts/schema-check.mjs` › stage 8 (all migrations `< 20261217100000`): org seeded 1 × 1 with a room `grid_w 10` kiosk at x 2 and a jukebox at x 3; another org with `grid_w 5` kiosk at x 4. Checks: "45 a fresh org's seed has kiosk.lottery: …, 2x1, not hidden"; "46 stage 8 org rows widened to 2x1, names kept"; "46 overlapping kiosk kept at x 2, room layout_version unchanged"; "46 last-column kiosk moved to x 3, layout_version +1"; "46 rows the previous image wrote survive (other map_items unchanged)" | Real schema (R2) |

## Approach
1. **Registry and art.** Set `keys.json` tiles `[2,1]`. Redraw `assets/art/derive/kiosk-lottery.json` as a 64 × 48 paint
   grid the way SIM-220 made the 32 × 48 one (CC0 2dPig cell `rect [0,0,64,48]`, fully cleared, then `paint` rows in §3
   colours only, same palette letters): standing machine, head y 0-30 with a two-tone bezel and the flat `#262b33` LED
   window at `KIOSK_LED`, control strip y 30-35 with three `#4a515d` lamp housings at `KIOSK_LAMPS`, body y 36-47 with
   ticket slot and counter shelf, outline `#2a3140` on every edge pixel, bottom row opaque. Run
   `pnpm sprites:derive assets/art/derive/kiosk-lottery.json`, then `pnpm sprites:pack --keep-atlas`. The packer does
   not derive tiles from the art: it takes them from the registry and refuses a canvas other than `64×32`/`64×48`
   (`scripts/sprites/pack.mjs:42-53`, `HEADROOM = 16`), so 64 × 48 is the only valid size. Copy
   `.cache/sprites/kiosk-contact.png` to `work/tickets/SIM-224/kiosk-contact.png` for Ming.
2. **Constants and LED (pure lib).** Update `kiosk.ts`; in `led.ts` add the scale parameter and `","`, `jackpotText`
   (`n < 1,000,000` → digits with `,` every three, built by hand, no locale; else `compactJackpot`), the new
   `countdownText`, and two-line `facePixels`. `boardPixels` takes `scale = floor((KIOSK_BOARD.h - 2) / 5)` (3).
3. **View state.** `kioskView` returns `led: { top, bottom } | null` per the table in *Tests to write*; delete
   `LED_FACE_MS` and the alternation. `KioskDisplay` keeps painting `facePixels(view)` on the `KIOSK_FACE` canvas.
4. **Near / face (client and server).** `LotteryKioskDto` and `Kiosk` gain `w/h`; `findKiosk` joins `map_items`
   (inner join is safe: the save refuses a key without a catalog row and seeds the catalog first, `save.ts:149-173`).
   `near.ts` and `panel.ts` pass the full rect; `kioskFaceDir` faces
   `{ x: clamp(tile.x, kx, kx+w-1), y: clamp(tile.y, ky, ky+h-1) }`. `readState` fills absent `w/h` with 1.
5. **Migration, README, schema-check, DB tests** as in *Data model* and *Tests to write*.
6. **Docs:** style guide section; the spec example only if Ming keeps Q1's default.
7. Update the tests and the three golden snapshots; check every snapshot diff is a `kiosk.lottery` line.

Rules: **R1** — lib stays pure, server code only under `src/server/**`, no UI import of server. **R2** — forward-only,
expand-safe, previous image verified (above). **R6** — `findKiosk` joins on `org_id` and filters `f.org_id = $1` via
`orgQuery`; the migration is a schema-wide data fix with every join on `org_id`. **R7** — no handler change.
**R3** — no config. **R4** — `KioskOverlay`'s click target is not extended to the headroom (see below). **R5** — tests above.

### Answers to the consultants' open questions (verified in code)
1. **Kiosk on a room's last column.** The right tile would be outside the room. The read path drops any stored fixture
   that fails `checkLayoutRulesSpec` or overlaps an earlier item (`src/lib/sprites/resolve-layout.ts:99,115`, fixtures
   in `id` order, after seats: `src/server/layout/layout.ts:106-109,214-219`), so such a kiosk would **vanish from the
   map and the editor**, and the next editor save would delete its row (`save.ts:215`, fixtures are replaced). The save
   path does not tolerate it (`validate/layout.ts:261-263` → 422 `layout_out_of_bounds`). **Decision: the migration
   moves only such a kiosk one tile left when that tile is in the room (`tile_x >= 1`), else leaves it**, and bumps that
   room's `layout_version` like a save. Default for Ming in Q2.
2. **Previous image and a 2 × 1 row.** Accepted on load and save: every path sizes items from the catalog row, not the
   registry (`catalogSpecs`); `fixedSize` is only checked against a patch's size in `updateMapItem`. Nothing refuses.
   The only gap is the old *Reset* (above), accepted.
3. **Does `sprites:pack` derive `[2,1]` from 64 × 48 art?** No. Tiles come from `src/lib/sprites/keys.json`; the packer
   and `sprites:derive` (`derive.mjs:231`) validate the canvas against them. `keys.json` must change to `[2,1]` first.
4. **Countdown and jackpot formats:** defaults for Ming (Q1): H:MM:SS from 1 h without a leading zero ("3:41:12"),
   MM:SS below ("41:12", "05:09"), jackpot with commas to 999,999, compact from 1,000,000 ("1.2M"), "---" while pending.
   All fit the 56 px LED at 2x (widest "24:00:00" = 54 px; the interval max is 24 h, `types.ts:9`).
5. **`rooms.layout_version`:** bumped **only for rooms whose kiosk the migration moved**. For the others it is not
   needed: the positions grid key already includes `max(map_items.updated_at)` (`positions.ts:54`), which the
   migration sets, and a bump would make `memberTile` (`src/lib/lottery/near.ts:35-44`) discard every in-memory position
   in those rooms (members fall back to their seat spot and may get `too_far`) and would return 409 `layout_stale`
   (`save.ts:74`) to any open editor for no layout change.

## Specialist input used
- **database-optimizer:** adopted — no `layout_fixtures` size column to update (size lives in the row); update by
  `builtin_key`, idempotent `where`; seed body copied verbatim with only the kiosk row changed; no new constraint;
  `findKiosk` joins `map_items` (R6); README entry with rollback; the db/schema-check test list. Added: `updated_at = now()`
  on the row (grid cache key). Changed: rec. 3 "keep, no move" — kept for overlaps, but a last-column kiosk moves one
  tile left because the read path would hide it (Q2). Rejected: filtering on `origin = 'library'` (the key alone
  identifies the library row; custom keys are `custom.<n>`). Rec. 4 resolved as "bump only moved rooms".
- **ux-architect:** adopted — art layout (head y0-30, LED `{4,3,56,26}`, lamps on a strip at y32, body y36-47), 2x LED
  font, `","` glyph, `ledLines`-style centring, H:MM:SS without leading zero, compact from 1,000,000, "---" while
  pending, state table, reduced motion with `utc7Clock`, board 36 × 20 at 3x, no change to Buy anchor/bubble code,
  style-guide and art-test updates. Rejected: extending `KioskOverlay`'s click target over the headroom — it would cover
  the bottom half of the tile above the kiosk and swallow click-to-walk there (PRE-09); the footprint target already
  grows to 64 px; not required by the ticket (R4).

## Assumptions
- SIM-223.1 is merged (dependency).
- The deploy runs the migration before the new image starts (standard `migrate` container); in-memory positions are
  reset by the restart anyway.
- A kiosk row with an Admin-chosen package sprite or uploaded image is left as is; the code-drawn LED paints over the
  `KIOSK_FACE` rect as today.
- After the migration, an overlap means one of the two items is hidden from the map (read path drops it) until the Admin
  moves one; the DB rows are kept, as D214 (3) says. Server `findKiosk` still sees a hidden kiosk (buys near it stay
  possible) — accepted for the short fix window.
- The 54 px countdown in a 56 px LED leaves 1 px each side; accepted (UX risk noted).
- Hotspots: GAME-040 (IN_PROGRESS) edits `src/lib/sprites/placement.ts` and may touch
  `placement.golden.test.ts.snap`; this ticket regenerates that snapshot → expect a rebase/regenerate. GAME-043
  (PLANNING) may add a migration and a schema-check stage → keep timestamps ordered on rebase.
- Predicted risk tier: **High** (`db/migrations/**`, `**/*.sql` in `.github/risk-tiers.yml`). The planner had no shell,
  so `python3 -I .github/scripts/risk_tier.py --files <list>` was not run; the orchestrator should run it with the file
  list above.

## Blocking questions
None blocking — the plan proceeds with these defaults unless Ming overrides them at the plan-approval gate:
- **Q1 LED formats.** Countdown "3:41:12" from 1 h (no leading zero), "41:12"/"05:09" below; jackpot "1,250" … "999,999",
  "1.2M" from 1,000,000; "---" while the jackpot is pending. The spec's GAM-04 example says "03:41:12" (also fits, 54 px).
  *Default:* no leading zero, and fix the spec example to "3:41:12" in this PR.
- **Q2 Kiosk on a room's last column.** Keeping the left tile would put the right tile outside the room and the map would
  hide the kiosk. *Default:* the migration moves only such a kiosk one tile left (if that tile is in the room).
- **Q3 Overlap after widening.** D214 keeps it; in practice one of the two items disappears from the map until the
  Admin moves one (the next save drops the hidden one). *Default:* accept as D214 says; Ming checks the kiosk room after
  deploy.
- **Q4 Pending SiLoteri (switched off, draw still to settle).** *Default:* top line keeps the jackpot that will settle
  (or "---" if not known yet), bottom line the countdown.

## Split proposal
None. The registry footprint, art, seed, migration and LED must land together (the packer refuses a 64 × 48 canvas
against tiles `[1,1]`; `sql-sync.test.ts` ties `LIBRARY_ITEMS` to the newest seed). The size is above the ~400-line
guide mainly from the copied 85-row seed body, the 48-row art grid and snapshot updates; the hand-written logic is
about 250 lines plus tests.
