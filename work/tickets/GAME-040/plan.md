Status: READY

# Plan — GAME-040: Pets at rest on the room maps: beside the chair, sleep and zzz

## Scope summary
Spec `docs/spec-v1.md` VIS-08 (D208), lines 2565-2578:
- "**Resting.** ... When the owner sits (own seat, a public chair or sofa sit spot), the pet sits on a free tile beside the chair, or overlaps the chair's tile when none is free (rule: OQ-253). If the owner stays seated for a while (delay: OQ-254) the pet plays `sleep` with a code-drawn "zzz" overlay (VIS-01 overlays); it wakes when the owner stands. At a desk-only seat the pet rests beside the standing spot by the same rule."
- "**Drawing.** Pets are depth-sorted with characters and furniture by tile row (PRE-09 drawing); name tags, bubbles, seat-state overlays and the VIS-05 tint stay above. Pets are decorative: not focusable, not clickable (a click on a pet's tile acts as a click on that tile), not announced by the map's live region. Performance: one extra small sprite per character; a busy room stays within the VIS-05 bar (8 walkers, their pets and ambient animation), pet frames tick with the ambient clock (8 fps or less) and stop while the tab is hidden."
- "**Reduced motion.** The pet shows its static `sit` frame at its resting tile and jumps with its owner; no walk or sleep animation and no "zzz"."
- "**Room maps.** On room maps that show present members (PRE-06), a present member's pet sits beside their seat by the OQ-253 rule; no follow animation outside the check-in view. The layout editor shows no pets (static, VIS-05)."
- OQ-253 (line 4471): "candidate tiles in order — left of the chair, right of the chair (as seen from the chair's facing), then behind the chair; the first that is a PRE-09 free tile (in the room, not blocked, not a desk, chair or standing spot) and not already taken by another pet wins. Taken is decided the same way in every browser: pets are placed in member id order. When none is free, the pet overlaps the chair's tile, drawn at the character's feet offset 8 px to the side away from the desk."
- OQ-254 (line 4477): "the pet falls asleep ("zzz") after its owner has been seated without moving for 60 seconds, timed in each browser from when that browser drew the owner seated (a reload restarts the timer; no server time)."
- OQ-251 (line 4463): 16 x 16 cell, "feet at the bottom centre of their tile". OQ-252: `sit` s/e/n, one `sleep` frame "side view, mirrored by facing"; `w` mirrored from `e`.
- D78: presence is display-only; nothing about pets is stored or sent. Ticket technical note: "Pets do not count toward MAX_WALKERS."

Out of scope (ticket): follow while walking (GAME-041), hearts (GAME-042). See Decision 5 for the seat-rest-only boundary.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Rest-tile rule is deterministic and unit-tested for free, blocked and shared tiles. | `pnpm test src/lib/sprites/pet.test.ts` — `restTiles` cases: all free → left; left blocked → right; left+right blocked → behind; all blocked → overlap with the formula offset; tile taken by a lower member id → next candidate; shuffled input → identical output; room edge; another seat's spot; desk-only standing spot; facing table s/n/e/w. |
| 2 | Pets draw behind or in front of furniture correctly (depth tests); not focusable, not announced, not clickable. | `pnpm test src/lib/sprites/depth.test.ts` (pet behind a desk below it gets the desk as mask; in front of an item above it gets none; pet sorts before its owner on a tie; overlap fallback sorts with owner) and `placement.test.ts` (static pet emitted before a desk whose front row is below it; pet ops in `occluders`; `seats` (SeatBox list, the only click/focus targets) identical with and without pets). Code read: no DOM, aria or handler added for pets; the overlay canvas stays `aria-hidden` + `pointer-events-none` (WalkLayer.tsx:247-256). |
| 3 | Sleep and zzz after the default delay; reduced motion shows a static pet; the layout editor shows no pets. | `pet.test.ts` (`sleepDue` false at 59 999 ms, true at 60 000 ms; `nextSince` keeps/drops/resets); `idle.test.ts` (`petFrameKey` changes once at the threshold and only on the 125 ms grid); `depth.test.ts` (sleeping → `.sleep` frame + zzz painter; awake → `.sit.<d>`, no zzz); `placement.test.ts` (idle off = the reduced-motion path → static `sit` ops, no `pets` field; `art.pets` unset (editor) → no pet ops, no `pets`). Local: `pnpm dev`, check-in map with a pet equipped, wait 60 s → sleep + zzz; OS reduced motion → static sit pet, no zzz; layout editor → no pets. |
| 4 | A busy room stays within the VIS-05 bar; nothing about pets is stored or sent to the server (D78). | Local: `pnpm dev`, open `/dev/roommap-busy` (every seat now has a pet) at 1x and 2x; the readout's "over 20 ms" share is no worse than on `main` (record both numbers in impl-log). Code read / grep of the diff: no `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, cookie or route change in any touched file; the sleep map lives in a `useRef` only. `pnpm test` passes (goldens unchanged). |

## Ming verification after merge
- Visual pass of pets on the real check-in map and a room map in light and dark themes, including the zzz glyph and the pet shadow on the lightest and darkest floors (D138 art review). Reduced motion on a real device.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/pet.ts` (new) | Pure: `PET_SLEEP_MS = 60_000`, `ZZZ_FRAME_MS = 500`, `sideTiles(dir)` facing table, `restTiles(...)` OQ-253 rule, `petOps(manifest, rest, state)` (shadow + `sit`/`sleep` frame, `w` = flipped `e`), `sleepDue`, `nextSince`, `petKey(seatId, memberId)`, `zzzOps(x, y, frame)` + `PixelOp` type. Imports lib only. | Ticket scope bullet 1; spec Resting / OQ-253 / OQ-254 | No |
| `src/lib/sprites/pet.test.ts` (new) | Unit tests listed below | R5, AC1, AC3 | No |
| `src/lib/sprites/placement.ts` | New `art.pets?: boolean` (lines 216-241); new `PetRest` type and `DrawList.pets?` (lines 83-127); compute rest tiles once with `walkGrid(layout, specs, art.shapes)` when `art.pets` and some view has `pet`; idle seats (lines 871-886) push a `PetRest` into `pets`; static seats insert the pet's ops into the row-sorted furniture loop (lines 843-869) with `furnitureRank`, and into `occluders` when `art.depth`; return `pets` only when `art.pets && art.idle` (line 965). Nothing changes when no view has `pet` or `art.pets` is off. | Ticket scope bullet 2 (static room maps, reduced motion) | No |
| `src/lib/sprites/placement.test.ts` | Pet cases listed below | R5, AC2, AC3 | No |
| `src/lib/sprites/depth.ts` | `DepthPainter.kind` adds `"pet"`, `ops` adds `PixelOp` (lines 19-26); `petPainter(...)` (shadow+frame with `masksFor`) and zzz painter; `sortPainters` rank pet 0, character 1, ambient 2 (line 74); `layerPainters` takes `pets?` and `since?` (lines 82-128). | Ticket scope bullet 2 (depth-sorted `petPainter`) | No |
| `src/lib/sprites/depth.test.ts` | Pet painter / sort / layerPainters cases | R5, AC2, AC3 | No |
| `src/lib/sprites/idle.ts` | `petFrameKey(pets, since, now)`: per pet `sleeping` flag + zzz index (via `ambientIndex(3, ZZZ_FRAME_MS, now, seed)`), so the overlay repaints only on change. | Ticket scope bullet 2 ("idle seated pets in idle.ts"), VIS-05 | No |
| `src/lib/sprites/idle.test.ts` | `petFrameKey` cases | R5, AC3/AC4 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | Prop `pets?: readonly PetRest[]`; `sinceRef` updated with `nextSince(..., performance.now())` when `pets` changes; pass `pets` + `since` to `layerPainters` (line 153); add `petFrameKey` to `timerKey` (line 131-132); `ticking` also true for `pets.length > 0 && !hidden` (line 222-225). | Sleep timer is client-local, counted from when this browser drew the owner seated | No |
| `src/ui/roomlayout/paint.ts` | `paintWalkers` (lines 291-343) draws `PixelOp` (`fillRect`, two constants: ink `#202a3a`, paper `#eef1f5`, as the name tag at lines 188-190). | zzz is code-drawn, not an atlas frame | No |
| `src/ui/roomlayout/paint.test.ts` | One case: a `pixel` op is filled with its tone | R5 | No |
| `src/ui/roomlayout/RoomMap.tsx` | Pass `pets: presenceView !== undefined` in the `buildDrawList` art (lines 419-433) and `pets={list.pets ?? []}` to `WalkLayer` (lines 623-643). | Pets only on maps with presence; editor/thumbnails never set the flag | No |
| `src/app/dev/roommap-busy/busy-fixture.ts` | `busyViews` (line 59) gives every seat `pet: \`pet.${PET_IDS[i % 4]}\``. | AC4 measurement: VIS-05 bar with pets | No |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | `pets: true` in art (lines 29-34) and `pets={list.pets ?? []}` on `WalkLayer`. | AC4 measurement | No |

No file matches a High path in `.claude/loop.config.md` (no migration, auth, config, deploy or `scripts/check-layers.mjs`).

## Data model / migration
None.

## API contract
None. `SeatView.pet` already reaches the client (layout.ts:49-50, validated by `isPetDrawKey` in map-view.ts:138, GAME-039).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| pet.test.ts › sideTiles: left/right/behind for s, n, e, w (s: left = +x, right = −x, behind = y−1; n: mirrored; e: left = y−1, right = y+1, behind = x−1; w: mirrored) | OQ-253 "as seen from the chair's facing" |
| pet.test.ts › restTiles: all free → left tile | AC1 free |
| pet.test.ts › restTiles: left blocked → right; left and right blocked → behind | AC1 blocked |
| pet.test.ts › restTiles: all blocked → overlap at the anchor tile with dx per Decision 2 (s +8, n −8, e −8, w +8) | AC1 fallback |
| pet.test.ts › restTiles: two seats sharing one candidate → lower member id wins, other takes its next candidate | AC1 shared |
| pet.test.ts › restTiles: shuffled input order → identical output | AC1 determinism |
| pet.test.ts › restTiles: candidate outside the room, on another seat's spot, on a sit spot or a blocked tile is skipped | edges |
| pet.test.ts › restTiles: desk-only seat anchors on its standing spot | spec Resting |
| pet.test.ts › restTiles: an overlap does not mark a tile taken | rule |
| pet.test.ts › petOps: shadow first then frame at tile px + anchor; `w` uses `sit.e` with `flip`; sleep flips per Decision 4; missing frame → no frame op | rendering |
| pet.test.ts › sleepDue: 59 999 ms false, 60 000 ms true | OQ-254 |
| pet.test.ts › nextSince: new key gets `now`, existing kept, missing dropped, same seat with another member restarts | timer resets |
| pet.test.ts › zzzOps: 3 frames, deterministic, all pixels above the pet frame top | zzz |
| idle.test.ts › petFrameKey: stable within a 125 ms tick, changes at the 60 s threshold, empty for no pets | VIS-05 repaint budget |
| depth.test.ts › petPainter: a desk whose front row is below the pet is in its mask; an item above is not | AC2 |
| depth.test.ts › sortPainters: on equal baseY pet < character < ambient; existing character/ambient order unchanged | AC2 |
| depth.test.ts › layerPainters: awake pet uses `.sit.<d>`, no zzz painter; sleeping pet uses `.sleep` and adds a zzz painter after it | AC3 |
| placement.test.ts › pets off (editor path): view with `pet` → ops deep-equal to the same view without `pet`, no `pets` key | AC3 editor, goldens |
| placement.test.ts › pets on, no view has `pet`: ops deep-equal to pets off | golden safety |
| placement.test.ts › static path (idle off, present): shadow + `sit` ops at the rest tile, emitted before a desk whose front row is below, listed in `occluders` with `(row + 1) * TILE` | AC2/AC3 reduced motion |
| placement.test.ts › idle path: `pets` has the rest entry, no static pet ops | no double draw |
| placement.test.ts › away and vacant seats get no pet; an absent member's pet still reserves its tile (Decision 1) | presence + determinism |
| placement.test.ts › `seats` equal with and without pets | AC2 not clickable |
| paint.test.ts › paintWalkers fills a `pixel` op | zzz paint |
| placement.golden.test.ts (unchanged) › all goldens pass untouched | goldens unchanged without pets |

## Approach
1. `pet.ts` (pure, lib → lib, R1):
   - `restTiles(anchors, isFree, size)`: `anchors` = `{ seatId, memberId, prefix, x, y, dir }[]`. Sort by `memberId`, then `seatId`. Start the taken set with every seat spot tile. For each anchor, take the first `sideTiles(dir)` candidate that is in the room, `free`, and not taken; add it to taken. Otherwise return an overlap at the anchor tile with `dx` from Decision 2. Output keyed by seat id: `{ tile, dx, overlap }`.
   - `memberId` is `SeatView.avatarSeed`, which is the member id (server test layout.db.test.ts:185 `avatarSeed: me`). So OQ-253's member-id order is available without new data.
   - Pixel position: tile px + the frame's anchor ([8,16] = bottom centre, OQ-251), the same as the Ming-reviewed sheet tile in scripts/sprites/pets.mjs:432-440. That includes `sleep`, so no per-pet offset constant is needed. `pet.shadow` sits under every pose at the same offset.
2. `placement.ts`:
   - When `art.pets` is on and some view has `pet`, build `walkGrid(layout, specs, art.shapes)` once and use `grid.free`. The `blocked`/sit-spot tiles are already 0 there.
   - Anchors are every `seatItems` entry whose view has `pet` and `avatarSeed`, whatever its presence (Decision 1). The anchor is the spot (`chairX`, `chairY`, `dir`), which is the standing tile for desk-only seats.
   - Draw only for seats in `seated` with presence `present`:
     - idle → push a `PetRest` into `pets`.
     - otherwise → static ops. Queue them by row and emit them in the entries loop (843-869) before the first entry whose `row` > the pet row, ahead of `pendingBehind`, so the pet is behind its owner on a tie. Mark them `furnitureRank`, add them to `occluders` (when `art.depth`), and emit the rest after the loop.
   - `emit` unions bounds already. With no pets, every code path is a no-op, so goldens are unchanged.
3. `depth.ts`:
   - `petPainter`: `baseY = (tileY + 1) * TILE`. An overlap uses the anchor row, so it ties with the owner and the rank puts it behind. The mask is `masksFor(occluders, baseY, rect)`.
   - The zzz painter has kind `"ambient"`, the same baseY and no mask, so the glyph is never cut by furniture. `top` ops and the tint still draw after it (paint.ts:334-341, RoomMap.tsx:645-651).
4. `idle.ts`: `petFrameKey`. Sleep state = `sleepDue(since, now)`. The zzz index uses `ambientIndex(3, ZZZ_FRAME_MS, now, fnv1a(memberId))`, so repaints stay on the 125 ms grid.
5. `WalkLayer.tsx`:
   - Keep a `sinceRef` Map keyed by `petKey(seatId, memberId)`, updated by `nextSince` in a layout effect on `pets`. It is memory only, never persisted or sent (D78). A reload or remount restarts it (OQ-254).
   - Add the pet key to `timerKey`. Extend `ticking`. The hidden-tab gate is unchanged.
   - Reduced motion: `idleOn` is false, so `list.pets` is undefined and the static path draws `sit`. No timer, no zzz.
6. `paint.ts`: a `pixel` op branch in `paintWalkers`.
7. `RoomMap.tsx` and the busy demo: the `pets` flag and prop. Pets are not walkers, so `MAX_WALKERS` (walk.ts:25) is untouched.
8. Run the Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Measure `/dev/roommap-busy` before and after; record it in impl-log.

Rules:
- R1: new logic is in `src/lib/sprites`; ui imports lib only.
- R3: no env.
- R4: plan files only.
- R5: tests above.
- R2/R6/R7: not touched (no DB or API).

UI copy: none (zzz is a glyph, not text, D36).

## Specialist input used
- frontend-developer:
  - Adopted:
    - both draw paths (F1 / risk 1);
    - `walkGrid().free`, never the occupant `blocked` (F4);
    - `art.pets` flag off in the editor (F6);
    - fold the sleep state and zzz into `timerKey` on the 125 ms grid (F7);
    - pixel-op zzz, not `fillText` (F7);
    - goldens gated on `view.pet` (R2);
    - pets drawn only after the owner settles, which the existing `drawn` presence already does (walk-ins are `away`, RoomMap.tsx:369-370).
  - Q1 is answered: `avatarSeed` is the member id.
  - Rejected:
    - the per-pet sleep offset constant: the reviewed sheet draws `sleep` at the same [8,16] anchor (pets.mjs:432-440), so it is not needed;
    - memoising `walkGrid` across calls: it is built only when a pet is present, and that is cheap next to the rest of `buildDrawList`.
- ux-architect:
  - Adopted:
    - the facing table tested for 4 facings;
    - the test list for AC1;
    - the overlap uses the owner's `baseY`, with the pet behind on a tie;
    - masks via `masksFor`;
    - timer keyed by seat id + member id, not object identity (risk);
    - reset only on stand / seat change / occupant change, not on PRE-10 status (OQ-254 default);
    - the editor test;
    - no DOM / aria / pointer work.
  - "Hit-test unchanged" is covered by the `seats` equality test: clicks resolve to seat buttons and tile coordinates, which pets do not change.
  - The rest-tile flicker risk is removed by Decision 1.

## Assumptions
- Facing of a resting pet (Decision 4): `sit.<chair dir>` (w = flipped e). `sleep` faces toward its owner horizontally, and toward e when the pet is in the same column.
- Hotspots:
  - `src/ui/roomlayout/RoomMap.tsx` may also be edited by SIM-223 (SiLoteri Buy button, PLANNING in batch 2026-12-16-6, another session). Expect a small rebase.
  - GAME-041 (next batch) will extend `pet.ts`, `depth.ts` and `WalkLayer.tsx`.
- The ~60 s sleep is measured with `performance.now()`, which keeps counting while the tab is hidden. A member who returns after more than 60 s sees the pet already asleep. That is fine under OQ-254.
- Size: about 330 changed production lines plus about 350 test lines. That is in line with an M ticket, so no split (see below).

## Decisions for Ming
Each has a recommended default; the plan is written with the default.
1. **Which pets reserve a rest tile.** Default: every occupied seat whose member has a pet, present or not. Tiles then never shift when someone arrives or leaves, and every browser computes the same tiles from the same layout answer. Alternative: only present members, as OQ-253 literally reads. A pet's tile can then move when a lower-id colleague checks in, and can differ briefly between browsers during a walk-in.
2. **The overlap offset "8 px to the side away from the desk".** Default: always horizontal. For a seat facing e or w, 8 px away from the desk (e: −8, w: +8). For a seat facing s or n, 8 px toward the owner's left (s: +8, n: −8). Alternative: for e/w seats, offset vertically toward the owner's left.
3. **Sleep at a desk-only seat** (the owner stands at the desk). Default: yes, the pet sleeps after 60 s like at a chair. Alternative: it stays awake.
4. **Pet facing.** Default: it sits facing the same way as its owner. The side-view `sleep` frame faces toward the owner.
5. **Scope boundary with GAME-041.** Default: GAME-040 draws pets only for members resting at their own seat (chair or desk-only spot). These go to GAME-041 together with follow:
   - pets of characters away from their seat (walking, standing still, or sitting at a public chair or sofa);
   - the "tile behind the owner" rest.
   The `restTiles` rule takes any anchor, so GAME-041 reuses it for sit spots.
6. **Zzz look.** Default: a code-drawn pixel "z" glyph that rises in 3 frames of 500 ms. Dark ink `#202a3a` with a light `#eef1f5` outline, so it reads on light and dark floors. Drawn above the pet, below the seat-state overlays and the tint.

## Blocking questions
None.

## Split proposal
None. Production code is about 330 lines across 8 files. Most of the size is unit tests.
