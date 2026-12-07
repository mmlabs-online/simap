Status: READY

# Plan — GAME-029: Depth-sorted character drawing with furniture

This plan covers slice 1 of the ticket: depth sorting, AC1, AC3 and the AC4 measurement. AC2 (away-from-seat look and
the following tag and bubble) is proposed as a follow-up ticket. See Q1 and `## Split proposal`. Every question below
has a default, and the plan is READY on those defaults.

## Scope summary
- Spec PRE-09 *Drawing* (`docs/spec-v1.md:1561-1565`): "Characters (own and others', standing, walking or sitting) are
  drawn depth-sorted with the furniture by their tile row, so a character behind a desk, sofa or wall top is partly
  hidden by it and one in front covers it (today walkers paint on an overlay canvas above everything). Name tags, chat
  bubbles, seat-state overlays and the VIS-05 tint stay above. A busy room (VIS-05 performance bar: 8 walkers plus
  ambient animation) stays smooth."
- VIS-05 performance (`docs/spec-v1.md:1709-1711`): "a busy room (8 walkers plus ambient animation) stays smooth.
  Ambient frames tick at 8 fps or less, the overlay canvas repaints only when a frame changes, and everything stops
  while the browser tab is hidden."
- PRE-06 as amended (`docs/spec-v1.md:1383-1385`) and OQ-121 (`:2232-2234`, D152): "the seat keeps the monitor on and
  shows the empty chair; the always-visible name tag follows the character, not the seat". PRE-09 `:1568`: "A chat
  bubble (PRE-08) and the always-visible name tag (PRE-06, D80) follow the character's current position."
  **Deferred to the follow-up under the Q1 default.**
- D152 (`work/decisions.md`, spec `:2311`): OQ-118 to OQ-126 answered with their defaults.
- Ticket scope bullets 1 and 3 (sorting and masking; performance and the `MAX_WALKERS` review). Bullet 2 (away look)
  is deferred under Q1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A character standing behind a desk or sofa is partly hidden by it; in front, it covers it (snapshot/paint tests). | `pnpm test`: `depth.test.ts` › `masksFor` cases (behind and in front of a desk, a sofa and a wall top; same row; fractional y; no overlap; custom image), `layerPainters` order cases; `placement.test.ts` › "buildDrawList depth (GAME-029)" occluder cases; `paint.test.ts` › image silhouette erase. Locally on `/dev/roommap-busy` at 1× and 2×, walkers passing north of a desk or sofa lose their legs behind it, and walkers south of it draw over it. |
| 3 | Tags, bubbles, seat overlays and the time tint stay above characters. | `paint.test.ts` › "draws `top` ops after every painter with source-atop" (the "mine" outline and the seat-state frames are drawn over character pixels). `placement.test.ts` › "`top` holds the mine outline and state overlay frames, not screen ops". Code read: the tint `div` and `SeatOverlay` stay after `WalkLayer` in `RoomMap.tsx` (`:417-450`, unchanged DOM order). |
| 4 | 8 walkers plus ambient animation on a large room keep the VIS-05 bar (measured, recorded in impl-log). | impl-log has the `/dev/roommap-busy` readout (p50/p95 frame interval, share of frames over 20 ms) at 1× and 2×, against the Q3 bar. If the implementer has no browser, the impl-log says "not measured" and the item moves to Ming verification (below). |
| 2 | (Deferred, Q1) Away seat: empty chair, monitor on, no tag; tag and bubble above the character. | Not in this slice. Under the Q1 default it moves to the follow-up ticket. |

## Ming verification after merge
- AC4, only if the impl-log says the implementer could not run a browser: open `pnpm dev` → `/dev/roommap-busy`, wait
  10 s at 1× and again at 2× (buttons on the page), and compare the readout with the Q3 bar.
- Visual check in a real check-in room: walk the own character around desks, a sofa and a wall at 1× and 2×. Look for
  clipping artefacts beside wide furniture and custom images.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/depth.ts` | New, pure. Types `Occluder = { baseY: number; op: DrawOp }` (frame, image or placeholder op) and `DepthPainter = { id; kind: "character" \| "ambient"; baseY; ops; alpha; mask? }`. Functions `opsRect(ops)`, `masksFor(occluders, feetY, rect)`, `characterPainter(manifest, id, who, frame, occluders)`, `sortPainters(painters)` and `layerPainters({ idle, ambient, walkers, own, occluders, manifest, now })`. | AC1: the depth rule as testable lib code (R1). It is reusable by GAME-032: remote characters are more `characterPainter` entries. | No |
| `src/lib/sprites/depth.test.ts` | New. Unit tests (see Tests). | R5, AC1 | No |
| `src/lib/sprites/placement.ts` | With the new flag `art.depth`, `buildDrawList` also returns `occluders` and `top`. `ordered` (`:676-685`) keeps each item's `row`. `emitItem` (`:710-763`) records the occluder ops it emitted (the loop at `:765-783`). The static seated character ops (`:770-772` and `:801-802`) are occluders at the chair row. The seat loop (`:815-828`) also pushes the outline and state frames to `top`. `AmbientItem` gains `baseY` (steam: host item row `:751`; pulse: the seat's desk front row `:810`). | AC1, AC3 | No |
| `src/lib/sprites/placement.test.ts` | New describe "buildDrawList depth (GAME-029)". | R5 | No |
| `src/lib/sprites/idle.ts` | `idlePainters` (`:46-56`) adds `id: seatId` and `baseY: s.y + TILE`. The existing `mask` is unchanged. | AC1: idle seats take part in the depth order | No |
| `src/lib/sprites/idle.test.ts` | Update the painter expectations for `id` and `baseY`. | R5 | No |
| `src/lib/sprites/ambient.ts` | `ambientPainters` (`:27-49`) adds `id` and `baseY` from the item. | AC1: ambient takes part in the depth order (replaces the `WalkLayer.tsx:111` ordering workaround) | No |
| `src/lib/sprites/ambient.test.ts` | Update the painter expectations. | R5 | No |
| `src/ui/roomlayout/paint.ts` | `paintWalkers` (`:242-279`) takes `opts?: { top?: readonly DrawOp[]; images?: (src, version) => CanvasImageSource \| null }`. `eraseMask` (`:217-235`) erases an `image` op by drawing the loaded image with `destination-out` (its silhouette) and falls back to the box. After all painters, `top` ops are drawn with `source-atop` and then `source-over` is restored. The outline drawing from `paintRoom` (`:108-130`) is extracted to a shared `drawOutline`. | AC1 (custom-image clipping), AC3 | No |
| `src/ui/roomlayout/paint.test.ts` | New cases in the `paintWalkers` describes (`:493`, `:580`). | R5 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | New props `occluders`, `top` and `images`. `draw()` (`:101-125`) builds its painter list with `layerPainters(...)` instead of the fixed idle → ambient → walks → own order, and passes `{ top, images }`. The `:111` comment is removed. The rAF loop, idle tick and visibility logic stay the same. | AC1, AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `buildDrawList` (`:239-247`) gets `depth: presenceView !== undefined`. `WalkLayer` (`:402-415`) gets `occluders={list.occluders ?? []}`, `top={list.top ?? []}` and `images={catalogImages?.source}`. | Wiring | No |
| `src/app/dev/roommap-busy/page.tsx` | New. Dev-only route that mirrors `src/app/dev/roommap/page.tsx` (NODE_ENV guard, `notFound()` otherwise, dynamic import). | AC4: a measurable busy room without Identity (SIM-143 could not reach one) | No |
| `src/app/dev/roommap-busy/BusyRoomDemo.tsx` | New, client. A large generated room: rows of desks with monitors, sofas, a wall run along the top and props with steam. All seats are present with idle and ambient on. It runs `paintRoom` plus `WalkLayer` with 8 looping `ActiveWalk`s built with `findPath` between random free tiles (re-planned in `onDone`), plus one "own" standing character. It has 1× and 2× buttons and a frame readout: rAF intervals over the last 10 s, p50/p95, and the share of frames over 20 ms. | AC4 measurement, and the manual depth check | No |
| `src/app/dev/roommap-busy/busy-fixture.ts` | New. The generated layout, views and devices. The size is the largest room the layout validator accepts (find the cap in `src/lib/validate/`; use 40 × 30 tiles if there is none). | AC4 | No |

Not touched: `walk.ts` (`MAX_WALKERS` stays 8, see Q2), `move.ts`, `SeatOverlay.tsx`, the tint. Any file outside this
list needs a line in the impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `depth.test.ts › masksFor › a character behind a desk gets the desk and monitor ops` (desk front row 3, feet row 2, overlapping) | AC1 behind |
| `depth.test.ts › masksFor › a character in front of a desk gets no mask` (feet row 4) | AC1 in front |
| `depth.test.ts › masksFor › same row: the character is in front` (item front row = feet row) | same-row rule |
| `depth.test.ts › masksFor › fractional y: occluded at y 2.5, not at y 3.0 for a desk with front row 3` | no pop mid-step (feet pixel, not rounded tile) |
| `depth.test.ts › masksFor › skips occluders whose rect does not overlap the character` | per-frame cost, no stray erase |
| `depth.test.ts › masksFor › a 2-deep sofa uses its front row; a wall op at a later row hides, one at an earlier row does not` | AC1 sofa, wall top |
| `depth.test.ts › masksFor › a custom image taller than its footprint occludes by its footprint front row` | custom items (D151) |
| `depth.test.ts › sortPainters › by baseY, then character before ambient, then id` | order and tie rule |
| `depth.test.ts › characterPainter › ops from walkerOps, rect from ops, baseY from the unrounded y, mask from masksFor` | reusable for GAME-032 |
| `depth.test.ts › layerPainters › a walker north of a south-facing idle seat paints before it; one south of it paints after` | characters among characters |
| `depth.test.ts › layerPainters › a monitor pulse paints after the south-facing idle seat behind its desk` | replaces the `WalkLayer:111` workaround |
| `depth.test.ts › layerPainters › the own character is sorted by depth, not drawn last` | AC1 own |
| `depth.test.ts › opsRect › union of ops; empty → null` | helper |
| `placement.test.ts › depth › no occluders or top without art.depth` | golden output unchanged |
| `placement.test.ts › depth › desk and on-desk device ops get baseY = (front row + 1) × TILE (device uses host row)` | AC1 |
| `placement.test.ts › depth › floor, shadow, screen and outline ops and floor-layer items are never occluders` | correctness |
| `placement.test.ts › depth › a wall-layer fixture is an occluder at its front row` | wall top |
| `placement.test.ts › depth › a seated character on the static layer (idle off) is an occluder at its chair row` | static sitters |
| `placement.test.ts › depth › a custom image item is an image occluder with its footprint baseY` | custom items |
| `placement.test.ts › depth › top holds the mine outline and state overlay frames, not screen ops` | AC3 |
| `placement.test.ts › depth › ambient items carry baseY (steam = host row, pulse = desk front row)` | ambient depth |
| `paint.test.ts › paintWalkers › erases a loaded image mask by drawing it with destination-out; an unloaded one by its box` | custom-image clipping |
| `paint.test.ts › paintWalkers › draws top ops after every painter with source-atop, then restores source-over` | AC3 |
| `paint.test.ts › paintWalkers › without top, no source-atop call` (the existing call logs are unchanged) | regression |
| `idle.test.ts`, `ambient.test.ts` › painters carry `id` and `baseY` | AC1 |
| Existing `paintRoom mine highlight` tests still pass after the `drawOutline` extraction | regression |

## Approach
1. **Depth rule (lib, `depth.ts`).** Depth is in room pixels. An occluder's `baseY = (row + 1) × TILE`, where `row` is
   the item's front row as used by `ordered` (`hostRow ?? sortRow`). A character's `feetY = (y + 1) × TILE` from the
   unrounded tile y, without the bob. `masksFor` keeps the occluders with `baseY > feetY` (strict, so on the same row
   the character is in front) whose op rect intersects `opsRect(character ops)`.
2. **Occluders (placement).** Under `art.depth`, every non-shadow op emitted by an item becomes an occluder, except
   items or ops in the `floor`, `shadow` and `overlay` layers. This includes wall-layer fixtures, sofas, desks, devices
   and custom images and placeholders. Static seated character ops also become occluders at their chair row. Idle seats
   are not occluders: they are painters. `top` = the `outline` op plus the `overlayFor` frames of each seat. Nothing
   changes in `ops`, so the static canvas and the golden snapshots stay the same.
3. **Painter list (`layerPainters`).** Idle seats (baseY = chair y + TILE, keeping their own desk `mask` and no extra
   occluders, to avoid a double mask), ambient items (their `baseY`), walkers and own (`characterPainter` with
   `masksFor`) form one list. It is sorted by `sortPainters`. Painting back to front with "draw, then erase the
   occluders in front" is correct: whatever a later mask erases is also in front of everything drawn earlier.
4. **Paint.** `paintWalkers` keeps its contract and adds `top` and `images`. Erasing an image uses its silhouette when
   it is loaded. `top` uses `source-atop`, so outlines and state frames appear over character pixels only and never
   double over the static copy.
5. **WalkLayer and RoomMap wiring.** No change to the repaint triggers. VIS-05's "repaints only when a frame changes"
   is already met by the idle tick and the rAF loop that runs only while walking (`WalkLayer.tsx:155-191`).
6. **Measure (AC4).** Use `/dev/roommap-busy` at 1× and 2×, and record the result in the impl-log. Dirty-rect repaint
   is not built (Q2). If the bar is missed, record the numbers and propose the follow-up. Do not optimise inside this
   ticket.
7. Rules: R1 (all new logic is in `src/lib/sprites`, the UI imports only lib, and the dev page imports only lib and ui;
   `pnpm check:layers`), R4, R5. No server, env or schema changes. UI copy: the dev demo labels are dev-only and are not
   added to `src/ui/copy`. Run every check in `loop.config.md`.

## Specialist input used
- frontend-developer 1 (pure `masksFor`/sort in lib), 2 (same-row rule), 3 (silhouette erase, box fallback):
  **adopted**. Images now also erase by silhouette when loaded, instead of clipping the box to rows.
- frontend-developer 4 / architect R-d (vacant state, FollowTag): **deferred** to the follow-up (Q1).
- frontend-developer 5 (dirty rect, raise `MAX_WALKERS`): **rejected for now**. The spec asks only for "repaints only
  when a frame changes", which is already met. Measure first (Q2).
- frontend-developer risk "do not double-mask idle seats": **adopted**. Idle seats keep only `IdleSeat.mask`.
- architect R-a (`occluders` beside `ops`, no depth on `DrawOp`): **adopted**, behind the `art.depth` flag so golden
  snapshots and other consumers are unchanged.
- architect R-b (one sorted list, characters before ambient on ties): **adopted** as `layerPainters`/`sortPainters`.
- architect R-c (move the outline to HTML): **replaced** with a `source-atop` redraw of `top` on the walk canvas. This
  keeps BUG-019/D150 look and tests intact and also covers state frames. Same AC3 result, fewer files.
- architect R-e (measure first, keep `MAX_WALKERS = 8`): **adopted**.
- architect risk "feet pixel, not rounded tile": **adopted** (test case).

## Assumptions
- **Same row = character in front**, including a character sitting on a chair or sofa sit spot. This matches today's
  static order, where the avatar layer is above furniture except the south-facing desk case.
- Wall tops occlude by the wall item's front row, like any item. Walls are on the `wall` layer, below furniture on the
  static canvas, so erasing reveals whatever the static canvas shows there.
- Seated characters on the static layer (reduced motion, idle failed) are occluders. Idle seated characters are not
  occluded by neighbouring furniture (their look is unchanged). The only visible change for them: a monitor pulse in
  front of a north-facing sitter's head is now drawn under the head (depth order), not over it.
- Wide art (sofa arms, plants) that overlaps a character in an earlier row hides that part of the character. This is
  intended depth behaviour, not an artefact. Placeholder ops erase by box (they are opaque boxes anyway).
- The own seat keeps today's behaviour while the own character is off-seat: it is drawn as `away` (monitor off) and the
  tag stays at the seat. This continues until the AC2 follow-up lands.
- `MAX_WALKERS = 8` is unchanged. The own character is outside that cap (9 characters in the busy demo).
- Hotspots: GAME-032 (next in this batch) edits `WalkLayer.tsx` and `RoomMap.tsx` and adds remote characters through
  `characterPainter`/`layerPainters` (its `walkers` input). Expect a rebase there. GAME-030/031 do not touch these
  files.
- Size: about 400 non-test lines plus about 350 test lines. This is the upper edge of one cycle, and the reason AC2 is
  split out.

## Blocking questions
Each question has a default. The plan proceeds on the defaults unless Ming answers otherwise in the batch approval
round.

1. **Split the ticket?** Default: **yes**. GAME-029 = AC1, AC3, AC4 (this plan). A new ticket, **GAME-034 "Away-from-seat
   look: empty chair with monitor on; tag and bubble follow the character"** (PRE-06 `:1383-1385`, PRE-09 `:1568`,
   OQ-121), takes AC2. It depends on GAME-029 and GAME-032 and is added to the backlog after GAME-033, so it covers
   the own character and other members' characters at once. Alternative: one ticket. The plan then gains a `vacant`
   seat state (placement `:702`/`:804`, `walk.ts` `drawPresence`, `RoomMap.tsx:212-218`) and a ref-positioned follow tag
   and bubble fed by `onOwnFrame` (about +300 lines, over one cycle).
2. **Performance work?** Default: **measure first**. No dirty-rect repaint and no `MAX_WALKERS` change in this ticket.
   If the measurement misses the bar, the impl-log records it and a follow-up perf ticket is proposed. Alternative:
   build dirty rects now (high complexity with `destination-out`, per the architect).
3. **What counts as "smooth" for VIS-05?** The spec gives no number. Default: on `/dev/roommap-busy` (8 walkers, the
   own character, idle and ambient, largest room) in desktop Chrome at 1× and 2× zoom, the rAF interval p95 is at most
   20 ms (about 50+ fps on a 60 Hz display) and at most 5 % of frames are over 20 ms, over 10 s. Alternative: a stricter
   bar, such as p95 at most 17 ms, or a 4× CPU-throttled run.

## Split proposal
- **GAME-029 (this plan):** depth-sorted drawing (AC1), overlays above characters (AC3), busy-room measurement (AC4).
- **GAME-034 (proposed, Q1):** AC2. Planned in its own cycle. Outline for the ticket text:
  - a `vacant` drawn presence (no character, chair drawn, monitor screen and pulse on) for a present member whose
    character is off-seat, own and remote, instead of `away`;
  - `SeatOverlay` hides that seat's tag and bubble;
  - a follow tag and bubble positioned by a ref and `transform` from the per-frame callback (no React state per frame),
    keyboard-reachable as the open tag is today;
  - consult questions to carry over: whether the seat looks vacant while walking to or from it, and whether the
    following tag is interactive.
