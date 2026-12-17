Status: READY

# Plan — GAME-046: Make the Butterfly pet fly in circles above its owner's head

## Scope summary
- Ticket goal: "The Butterfly pet flies in slow circles above its owner's head instead of sitting, sleeping and following
  on the floor, so it reads as a butterfly on the maps." Ming (2026-12-17): "tại sao con bướm lại bò dưới đất, phải bay
  vòng vòng trên đầu chứ"; "Tạo ticket bướm bay".
- Spec VIS-08 (`docs/spec-v1.md:2760-2779`), the parts this ticket amends for the butterfly only:
  - *Following* (2760): "follows its owner one tile behind along the owner's PRE-07 / PRE-09 walk path at the same speed … Pets do not block anyone and may overlap characters and each other."
  - *Resting* (2766): "When the owner stands still, the pet sits on the tile behind them. When the owner sits … the pet sits on a free tile beside the chair … If the owner stays seated for a while (delay: OQ-254) the pet plays `sleep` with a code-drawn "zzz" overlay".
  - *Drawing* (2771): "Pets are depth-sorted with characters and furniture by tile row (PRE-09 drawing); name tags, bubbles, seat-state overlays and the VIS-05 tint stay above. … pet frames tick with the ambient clock (8 fps or less) and stop while the tab is hidden."
  - *Reduced motion* (2776): "The pet shows its static `sit` frame at its resting tile and jumps with its owner; no walk or sleep animation and no "zzz"."
  - *Room maps* (2778): "a present member's pet sits beside their seat by the OQ-253 rule; no follow animation outside the check-in view."
- D218 (`work/decisions.md:225`): "the butterfly flutters, the snake slithers and the snowman hops in place of walking."
- OQ-253 (`docs/spec-v1.md:4819`) rest tiles, OQ-254 (4825) sleep, OQ-251 (4811) 16 x 16 pet cell, D80 name tag anchored
  at "the character's head anchor … (centre x, top of the art); the tag sits above it" (`src/lib/sprites/tag-layout.ts:23`).
- D78 display-only: no server change, nothing stored.

### Decisions taken in this plan (PM defaults, Ming may change; recorded as D221)
Measured facts behind them: `TILE` is 32 px (`placement.ts:41`); pet cells are 16 x 16 with anchor `[8, 16]` (bottom
centre of the tile, `public/sprites/office.json` `pet.butterfly.walk.e.0`); butterfly walk frames are 7-8 px tall with
the lowest pixel on cell row 12 or 13 (`docs/art/style-guide.md:439-441`), so the visible top is cell row 5 or lower; the
character body cell is 32 x 32 at the tile top, and `headY` (the top of the owner's drawn ops, `placement.ts:800`) is the
D80 name-tag anchor; the always-visible name tag is 22 CSS px tall and sits 2 px above `headY` at every zoom
(`tag-layout.ts:4,10`, `SeatOverlay.tsx:291`), with a status pill above that.

1. **Which pets fly is data.** `FLYING_PETS: ReadonlySet<string> = new Set(["pet.butterfly"])` and
   `isFlyingPet(prefix)` in `src/lib/sprites/pet.ts`. Snake, snowman, starter pets and Admin-uploaded `pet.u-…` never fly.
2. **Height: around the top of the head, just under the name tag.** The butterfly's visible pixels never go above
   the owner's `headY`: the body frame's cell top is `headY + FLY_TOP_PX + dy` with `FLY_TOP_PX = -2` and
   `dy ∈ [-3, 3]`, so its visible pixels lie between `headY` and about `headY + 14`. Why not "about one tile above the
   head" (ticket default): the always-visible name tag (and the status pill) covers exactly the band above `headY` for
   every present, standing or walking member at every zoom, so a butterfly flying higher would be hidden behind the
   tag most of the time and Ming's complaint would not be fixed. The band between `headY` (body cell top) and the visible
   hair (about 7-10 px lower) is empty, so the butterfly reads as flying on top of the head.
3. **Circle: a flat ellipse, 12 px wide radius, 3 px tall radius, one lap in 4000 ms.** The position is stepped on the
   ambient grid of 125 ms (32 steps per lap, at most 8 position changes a second, VIS-08 *Drawing*): `dx = round(12 cos a)`,
   `dy = round(3 sin a)`. Wings: walk frames 0..3, one per 125 ms step. Facing: `walk.e.<n>`, mirrored (`w`) when the
   butterfly moves left.
4. **Deterministic phase and direction.** `h = fnv1a(ownerSeed)`; phase offset `h % 4000` ms, direction (clockwise or
   counter-clockwise) from bit `(h >>> 16) & 1`, wing phase `h % 4`. The clock is the wall clock `Date.now()` (injected
   in tests), so every viewer sees the same butterfly at the same place within clock drift (display-only, D78).
   `performance.now()` stays the clock for everything else.
5. **Depth: it orbits the head.** On the overlay canvas the near half of the ellipse (`dy >= 0`) is drawn just after its
   owner (above the owner), the far half just before its owner (it passes behind the head). Both are masked by the
   furniture of rows in front of the owner (`masksFor` at the owner's depth line), so it is above the owner's row
   furniture and below the next row. Name tags, bubbles, emotes, seat-state `top` ops and the VIS-05 tint stay above it.
   On the static canvas (idle off) the still butterfly is drawn in the owner's chair row like other static pets (the
   seated owner is drawn over it where they meet, which at the still position is at most a pixel row of hair).
6. **Shadow on the floor.** `pet.shadow` stays at the owner's ground point (the owner's tile, as a pet on that tile),
   x following the butterfly's `dx`; it is its own painter on the owner's depth line, before the owner, so the owner's
   feet cover it.
7. **Never sleeps.** `isAsleep` is false for a flier: no `sleep` frame and no "zzz", however long the owner sits; fliers
   are left out of `offSeatSleepers`.
8. **Takes no rest tile.** In `restTiles` a flier never takes a candidate tile (its rest record is its owner's own tile,
   `dx 0`), and the off-seat allocator does not reserve it. Consequence (accepted): in a room with a butterfly owner,
   another pet may now get a tile the butterfly used to hold; rooms without a butterfly are unchanged.
9. **Reduced motion (and idle off).** The butterfly is still at the far top-centre of its ellipse (`dx 0`, `dy -3`),
   `walk.s.0` (wings open, facing the viewer), no circling, no flapping, no "zzz"; its shadow stays below it; it jumps
   with its owner like other pets.
10. **Walk timing unchanged.** Walks still carry the GAME-041 pet fields and tail (`petFrom`/`petTo`/`petTail`); for a
    flier they are simply not drawn (the butterfly is drawn from the owner's own frame). No change to walk planning.
11. **Click target.** GAME-042 hearts keep working at the drawn position: the body painter keeps the `pet:<seat>` /
    `petw:own` / `petw:remote:<seat>` ids, so `petTargets` reads the box from the drawn frame (24 px minimum box).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | On the check-in map and on room maps with presence, an equipped butterfly is drawn above its owner's head (seated, standing and walking) and moves in a circle over time; other pets behave exactly as before. | `depth.test.ts` › "flier (GAME-046): a seated owner's butterfly circles over the idle seat's head", "… standing and walking owners (own, remote, presence walker)", "non-flying pets: layerPainters output is identical with and without the fly options"; `pet-fly.test.ts` › "flyOffset is periodic …", "flyOps: body cell top stays in [headY − 5, headY + 1]"; `pet.test.ts` › "restTiles without fliers is unchanged". Local run: `pnpm dev`, `/dev/roommap-busy` with a butterfly (see Approach step 9). |
| 2 | Wings flap continuously (walk frames cycle) while flying; shadow drawn on the floor below it. | `pet-fly.test.ts` › "wing frame cycles 0..3 on 125 ms steps", "shadow stays on the owner's ground line, x follows dx". |
| 3 | Never plays `sleep`, never shows "zzz", however long the owner stays seated. | `pet.test.ts` › "isAsleep is false for a flier"; `depth.test.ts` › "flier: no sleep key and no zzz painter at now − since ≫ PET_SLEEP_MS"; `pet-follow.test.ts` › "offSeatSleepers leaves fliers out". |
| 4 | Ticks with the ambient clock (≤ 8 fps), stops while the tab is hidden; name tags, bubbles and seat overlays stay above it; GAME-042 hearts work on a click at its drawn position. | `pet-fly.test.ts` › "flyFrameKey changes only on 125 ms steps; empty with no flier or still"; WalkLayer code review: `ticking` includes `fliers && !reduced && !hidden`, interval unchanged (`IDLE_TICK_MS`); tags/bubbles are DOM over the canvas and `top` ops are painted after painters (`paint.ts`, unchanged); `pet-hit.test.ts` › "petTargets: a flier's box is its drawn body frame, not the shadow", "staticPetTargets: a flier's box is the still frame at headY". |
| 5 | Reduced motion: still above the owner's head (one frame, no circling, no flapping). | `pet-fly.test.ts` › "still: same ops at any clock, walk.s.0 at the top-centre"; `placement.test.ts` › "idle off: a seated butterfly is drawn still above headY with its shadow"; `depth.test.ts` › "fly.still: standing own butterfly is the still frame". |
| 6 | Unit tests cover the circle over time, never-sleeps, shadow position, reduced motion and that non-flying pets' ops are unchanged. | The tests listed in *Tests to write*; `pnpm test` green. |

All Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- Equip the Butterfly, check in, sit for more than 60 s (no sleep, no zzz), stand, walk, sit on a sofa; look on the
  check-in map and a room map with presence; check that the butterfly reads as flying on top of the head and is not
  hidden by the name tag, with and without a status pill, at the fit zoom and at 2x.
- With the OS "reduce motion" setting on: the butterfly is still on top of the head.
- Taste call on the D221 numbers (height band, 12 x 3 px ellipse, 4 s lap, orbit in front of and behind the head).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/pet.ts` | Add `FLYING_PETS`, `isFlyingPet`; `restTiles` (76-112): a flier anchor takes no tile (`{ tile: {x: a.x, y: a.y}, dx: 0, overlap: true }`, not added to `taken`); `isAsleep` (129-136): accept `prefix?` and return false for a flier. `petOps`, `petPoseOps` untouched. | Decisions 1, 7, 8 | no |
| `src/lib/sprites/pet-fly.ts` (new) | Pure: constants (`FLY_RX_PX 12`, `FLY_RY_PX 3`, `FLY_PERIOD_MS 4000`, `FLY_STEP_MS 125`, `FLY_TOP_PX -2`), `flyOffset(clock, seed)`, `flyOps(manifest, prefix, at, seed, clock \| null)`, `staticPetOps(manifest, rest, headY?)`, `hasFlier(prefixes)`, `flyFrameKey(on, clock)`. | Decisions 2-6, 9 | no |
| `src/lib/sprites/pet-fly.test.ts` (new) | Unit tests for the module. | R5 | no |
| `src/lib/sprites/pet.test.ts` | `isFlyingPet`, `restTiles` and `isAsleep` flier cases. | R5 | no |
| `src/lib/sprites/pet-follow.ts` | `offSeatRests` (37): do not reserve a flier's seat rest; `offSeatSleepers` (64-72): skip fliers. | Decisions 7, 8 | no |
| `src/lib/sprites/pet-follow.test.ts` | Flier cases for both functions. | R5 | no |
| `src/lib/sprites/depth.ts` | New `flyPainters`; `layerPainters` gains `fly?: { clock: number; still: boolean }`, keeps walker/remote/own character painters to anchor the flier; `follow()` (202-221) and the `o.pets` loop (223-225) branch on `isFlyingPet`. | Decisions 3-6, 9, 11 | no |
| `src/lib/sprites/depth.test.ts` | Flier and unchanged-non-flier cases. | R5 | no |
| `src/lib/sprites/placement.ts` | Line 818: `petOps(manifest, rest, false)` → `staticPetOps(manifest, rest, box?.headY)` (non-fliers delegate to `petOps`, byte-identical). | Decision 9 (static path) | no |
| `src/lib/sprites/placement.test.ts` | Idle-off butterfly case; existing shiba cases stay as they are. | R5 | no |
| `src/lib/sprites/pet-hit.ts` | `staticPetTargets(rests, manifest, headOf?)` uses `staticPetOps`. `petTargets` unchanged. | AC 4 (hearts at drawn position) | no |
| `src/lib/sprites/pet-hit.test.ts` | Flier target cases. | R5 | no |
| `src/ui/roomlayout/WalkLayer.tsx` | New optional prop `reduced`; pass `fly: { clock: Date.now(), still: reduced }` to `layerPainters`; `timerKey` (173-174) appends `flyFrameKey`; `ticking` (279-283) adds fliers. | AC 1, 4, 5 | no |
| `src/ui/roomlayout/RoomMap.tsx` | Pass `reduced={reduced}` to `<WalkLayer>` (719-740); `staticPetTargets(staticRests, atlas.manifest, headOf)` at 682 with `headOf` from `list.seats` `headY`. Not in the ticket's file list: needed because `WalkLayer` and `staticPetTargets` get new inputs from here. | AC 4, 5 | no |
| `docs/spec-v1.md` | VIS-08 *Following*, *Resting*, *Drawing*, *Reduced motion*, *Room maps* (2760-2779): add the butterfly wording below. | Ticket scope; spec stays the source of truth | no |
| `docs/art/style-guide.md` | Butterfly line 438-440: add the map behaviour sentence below. | Ticket scope | no |
| `work/decisions.md` | Append row D221 (text below). | Rule 1 / ticket scope | no |

`src/ui/roomlayout/paint.ts` (listed in the ticket): no change expected; `paintWalkers` already paints any painter with
its alpha and mask and draws `top` after them. The implementer records it in impl-log if a change turns out necessary.
Do not touch the unrelated `petOps` / `petFrameKey` in `src/ui/portal/pixel-look-preview.ts` and `characters-state.ts`
(same names, different functions); the picker preview is out of scope.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pet.test.ts` › "isFlyingPet: only pet.butterfly" (snake, snowman, 4 starters, `pet.u-<uuid>-1` false) | D1 |
| `pet.test.ts` › "restTiles: a flier takes no tile; its record is its own tile with dx 0" | D8 |
| `pet.test.ts` › "restTiles: a flier ordered first no longer blocks the next pet's left tile" (documented shift) | D8 |
| `pet.test.ts` › "restTiles without fliers is unchanged" (existing fixtures, equal to a pinned expectation) | non-fliers |
| `pet.test.ts` › "isAsleep is false for a flier long after PET_SLEEP_MS; unchanged without prefix or for a shiba" | D7 |
| `pet-fly.test.ts` › "flyOffset is periodic (clock and clock + 4000 equal), |dx| ≤ 12, |dy| ≤ 3, constant within a 125 ms step" | D3 |
| `pet-fly.test.ts` › "flyOffset is deterministic per seed; two seeds differ in phase; direction bit flips the travel" | D4 |
| `pet-fly.test.ts` › "wing frame cycles 0..3 on 125 ms steps" | AC 2 |
| `pet-fly.test.ts` › "facing: mirrored (flip) while dx decreases, not while it increases" | D3 |
| `pet-fly.test.ts` › "flyOps: body cell top stays in [headY − 5, headY + 1] over a full lap, so visible rows (≥ 5) never go above headY" | D2 |
| `pet-fly.test.ts` › "shadow stays on the owner's ground line, x follows dx" (`pet.shadow` op y = `round(y*TILE) + 16`, x = `round(x*TILE) + 8 + dx`) | D6, AC 2 |
| `pet-fly.test.ts` › "still: same ops at any clock, walk.s.0 at the top-centre (dx 0, dy −3)" | D9, AC 5 |
| `pet-fly.test.ts` › "staticPetOps: equals petOps for every non-flying bundled pet; flier = still flyOps at headY (fallback: owner tile top)" | non-fliers, D9 |
| `pet-fly.test.ts` › "flyFrameKey changes only on 125 ms steps; empty with no flier or still" | AC 4 |
| `pet-fly.test.ts` › "missing frames draw nothing" (manifest without butterfly keys) | robustness |
| `pet-follow.test.ts` › "offSeatRests: a flier's seat rest is not reserved; a flier owner off seat takes no tile" | D8 |
| `pet-follow.test.ts` › "offSeatSleepers leaves fliers out" | D7 |
| `depth.test.ts` › "flier (GAME-046): a seated owner's butterfly circles over the idle seat's head" (two clocks, different dx; body y from the idle painter's top) | AC 1 |
| `depth.test.ts` › "flier: standing and walking owners (own, remote, presence walker) are anchored at the owner's drawn frame, alpha follows a fade" | AC 1 |
| `depth.test.ts` › "flier depth: near half sorts right after the owner, far half right before; shadow painter before the owner" | D5 |
| `depth.test.ts` › "flier: no sleep key and no zzz painter at now − since ≫ PET_SLEEP_MS" | AC 3 |
| `depth.test.ts` › "fly.still: standing own butterfly is the still frame" | AC 5 |
| `depth.test.ts` › "non-flying pets: layerPainters output is identical with and without the fly options" (seat rest, sleeping, standing, walking shiba) | non-fliers |
| `pet-hit.test.ts` › "petTargets: a flier's box is its drawn body frame, not the shadow (shadow painter skipped)" | AC 4 |
| `pet-hit.test.ts` › "staticPetTargets: a flier's box is the still frame at headY; non-fliers unchanged" | AC 4 |
| `placement.test.ts` › "idle off: a seated butterfly is drawn still above headY with its shadow; list.pets/petRests of a shiba seat unchanged" | AC 5, non-fliers |

## Approach
1. **`pet.ts`.** Add `FLYING_PETS` and `isFlyingPet(prefix: string | undefined)`. In `restTiles`, inside the ordered
   loop, `if (isFlyingPet(a.prefix)) { out[a.seatId] = { tile: { x: a.x, y: a.y }, dx: 0, overlap: true }; continue; }`
   before the candidate search. `isAsleep(since, p: Pick<PetRest, "seatId" | "memberId"> & { prefix?: string }, now)`:
   `if (isFlyingPet(p.prefix)) return false;` first. No other change in this file.
2. **`pet-fly.ts`** (imports `TILE` from `./placement`, `fnv1a` from `./avatar`, `petPoseOps`, `petOps`, `isFlyingPet`
   from `./pet`; pure, lib layer):
   - `flyOffset(clock: number | null, seed: string)` → `{ dx, dy, frame, flip }`. `null` = still: `{ dx: 0, dy: -3,
     frame: 0, flip: false }` (`flyOps` then uses `walk.s.0`). Otherwise `step = floor(clock / 125)`, `h = fnv1a(seed)`, `sign = (h >>> 16) & 1 ? 1 : -1`,
     `t = (step * 125 + (h % 4000)) % 4000`, `a = sign * 2π t / 4000`, `dx = round(12 cos a)`, `dy = round(3 sin a)`,
     `frame = (step + (h % 4)) % 4`, `flip = -sin(a) * sign < 0` (moving left). Normalise `-0` to `0`.
   - `type FlyAnchor = { x: number; y: number; headY: number }` (owner tile in tile units, may be fractional; `headY` in
     room px). `flyOps(manifest, prefix, at, seed, clock)` → `{ shadow: FrameOp | null; body: FrameOp | null; front:
     boolean }`: call `petPoseOps(manifest, prefix, pose, at.x, at.y, dx)` with `pose = still ? { anim: "walk", dir: "s",
     frame: 0 } : { anim: "walk", dir: flip ? "w" : "e", frame }` (it already falls back to `sit` and mirrors `w`); take
     its shadow op unchanged (floor) and move the body op to `y = Math.round(at.headY) + FLY_TOP_PX + dy`. `front = !still
     && dy >= 0`. Missing frames → both null.
   - `staticPetOps(manifest, rest: PetRest, headY?: number): FrameOp[]`: non-flier → `petOps(manifest, rest, false)`
     (same call as today); flier → `[shadow, body]` of `flyOps(..., { x: rest.x, y: rest.y, headY: headY ?? rest.y *
     TILE }, rest.memberId, null)`.
   - `hasFlier(prefixes: readonly (string | undefined)[])` and `flyFrameKey(on: boolean, clock: number)` →
     `on ? \`f${Math.floor(clock / 125)}\` : ""`.
3. **`pet-follow.ts`.** `offSeatRests` line 37: `if (r.dx === 0 && !isFlyingPet(r.prefix)) reserved.add(...)`. The
   flier's own off-seat entry is still produced (step 1 gives it its owner's tile) so `petTileAt` / walks keep working.
   `offSeatSleepers`: skip `isFlyingPet(m.who.pet)`.
4. **`depth.ts`.**
   - `flyPainters(manifest, id, prefix, at: FlyAnchor, seed, clock, ownerBaseY, alpha, occluders): DepthPainter[]`:
     body painter `{ id, kind: "pet", baseY: front ? ownerBaseY + 0.5 : ownerBaseY, ops: [body], alpha, mask:
     masksFor(occluders, ownerBaseY, body) }` and shadow painter `{ id: \`flyshadow:${id}\`, kind: "pet", baseY:
     ownerBaseY, ops: [shadow], alpha, mask: masksFor(occluders, ownerBaseY, shadow) }`. With the existing
     `sortPainters` (pet rank 0 before character on a tie) the far half and the shadow land before the owner and the
     near half after it. The `flyshadow:` id never matches `petTargets`' id shapes.
   - `layerPainters`: new optional `fly?: { clock: number; still: boolean }`; `clock = o.fly?.clock ?? o.now`,
     `still = o.fly?.still ?? false`, `flyClock = still ? null : clock`. Build the walker painters into a local array
     (spread into `all` as today) so `follow` can take the owner's painter; for remote/own pass the painter just pushed.
   - `follow(id, who, walk, rest, owner?: { painter: DepthPainter; frame: WalkFrame })`: first line after `!who.pet`:
     if `isFlyingPet(who.pet)` → if `owner`, push `flyPainters(manifest, \`petw:${id}\`, who.pet, { x: frame.x, y:
     frame.y, headY: opsRect(owner.painter.ops)?.y ?? frame.y * TILE }, who.seed, flyClock, owner.painter.baseY,
     frame.alpha, occluders)`; then `return` (no `petFrame` / `petRestFrame` / dedupe for fliers). A remote with no
     frame (seat rest) gets no owner and draws nothing here (its seat rest draws it, as today). Non-fliers: code path
     unchanged.
   - The `o.pets` loop: flier → `flyPainters(manifest, \`pet:${p.seatId}\`, p.prefix, { x: p.x, y: p.y, headY:
     idleTop.get(p.seatId) ?? p.y * TILE }, p.memberId, flyClock, (p.y + 1) * TILE, 1, occluders)` where `idleTop` maps
     idle painter id (seat id) → `opsRect(ops).y`; non-flier → `petPainters(...)` exactly as today.
5. **`placement.ts:818`.** `else petStatic.push({ row: rest.tileY, ops: staticPetOps(manifest, rest, box?.headY) })`
   (`box` is the seat box from line 799; for a flier `rest.tileY` is the chair row). Nothing else in placement changes.
6. **`pet-hit.ts`.** `staticPetTargets(rests, manifest, headOf?: (seatId: string) => number | undefined)`: ops =
   `staticPetOps(manifest, rest, headOf?.(rest.seatId))`, then the same shadow filter.
7. **`WalkLayer.tsx`.** Prop `reduced?: boolean` (default false, added to `latest`). `const fliers = (cur) =>
   hasFlier([...cur.pets.map(p => p.prefix), cur.own?.who.pet, ...cur.remote.map(m => m.who.pet), ...cur.walks.map(w =>
   w.who.pet)])`. `timerKey` appends `|${flyFrameKey(fliers(cur) && !cur.reduced, Date.now())}`. `draw` passes `fly: {
   clock: Date.now(), still: cur.reduced }`. `ticking` adds `(fliers(latest.current) && !reduced && !hidden)` (computed
   from props in render). The interval and rAF loop are unchanged; a hidden tab stops the interval as today.
8. **`RoomMap.tsx`.** `<WalkLayer … reduced={reduced}>`; line 682: `staticPetTargets(staticRests, atlas.manifest, (id)
   => list.seats.find((s) => s.id === id)?.headY)`.
9. **Local check.** `pnpm dev`, open `/dev/roommap-busy` (BusyRoomDemo) after temporarily giving a sitter
   `pet.butterfly` in the browser devtools or the demo's data (no commit), or check in on a local DB seeded with
   `pnpm seed:dev` and equip the butterfly; record what was looked at in impl-log. Not a reviewer gate (Ming verifies).
10. **Docs.** Apply the wording below to `docs/spec-v1.md` and `docs/art/style-guide.md`, append D221 to
    `work/decisions.md` (take the next free number at commit time; renumber if another ticket took D221 first).
11. Run the Checks.

Rules: R1 — all new logic is in `src/lib/sprites` (pure, lib → lib), UI only wires props; `pnpm check:layers`. R3 — no
config. R4 — stays inside this file list. R5 — tests above. R2/R6/R7 not touched (no DB, no API).

### Spec wording (`docs/spec-v1.md`, VIS-08)
- *Following* (end of the bullet at 2765), append: "The Butterfly flies instead (D221): on the check-in map it never
  walks behind its owner; it circles around the top of its owner's head (seated, standing or walking) with its wings
  flapping and its shadow on the floor below it."
- *Resting* (end of 2770), append: "The Butterfly does not rest on a tile and never sleeps (D221): it keeps circling
  above its owner's head, takes no OQ-253 tile (other pets may use one it used to hold) and shows no "zzz"."
- *Drawing* (after "stay above." at 2772), insert: "The Butterfly flies on a flat ellipse around the top of its
  owner's head, below the name tag's line, passing in front of the head on the near half and behind it on the far
  half; one lap takes about 4 s, its position and wing frame step with the ambient clock, and its phase comes from the
  owner so every viewer sees the same circle (D221)."
- *Reduced motion* (end of 2777), append: "The Butterfly shows one still frame (wings open) on top of its owner's head,
  no circling and no flapping, with its shadow below (D221)."
- *Room maps* (end of 2779), append: "Exception (D221): a present member's Butterfly circles above their head on room
  maps too."

### Style guide wording (`docs/art/style-guide.md:438-440`)
After "…sit and sleep touch row 15." insert: "On the maps the butterfly does not walk, sit or sleep: it flies around the
top of its owner's head on a flat ellipse, using the walk frames as its wing cycle (`e`, mirrored when it moves left;
still frame `walk.s.0` under reduced motion), with `pet.shadow` on the floor below it (D221, GAME-046). The `sit` and
`sleep` frames remain for the picker preview."

### Decision row (`work/decisions.md`, append after D220)
`| D221 | 2026-12-17 | The Butterfly flies (Ming: "tại sao con bướm lại bò dưới đất, phải bay vòng vòng trên đầu chứ"; "Tạo ticket bướm bay"). Wherever pets are drawn (check-in map, room maps with presence) the Butterfly circles around the top of its owner's head instead of following one tile behind, resting beside the chair or sleeping: (1) which pets fly is one data set (`pet.butterfly` only; snake, snowman, starter and uploaded pets never fly); (2) its pixels stay between the owner's head anchor (the D80 name-tag line) and about 14 px below it, so the always-visible name tag and status pill never hide it; (3) a flat ellipse 12 x 3 px, one lap in 4 s, position and wing frame (walk 0..3) stepped every 125 ms, facing its travel; (4) phase and direction from the owner seed on the wall clock, so every viewer sees the same circle; (5) the near half is drawn over its owner, the far half behind the head, furniture in front of the owner's row still hides it, name tags, bubbles and seat overlays stay above; (6) its shadow stays on the floor under it; (7) it never sleeps and shows no "zzz"; (8) it takes no OQ-253 rest tile, so another pet may use one it used to hold; (9) reduced motion: one still frame (wings open) on top of the head with its shadow. Display-only (D78), no new art (GAME-044 frames). Amends D218 ("the butterfly flutters") and VIS-08 *Following*, *Resting*, *Drawing*, *Reduced motion* and *Room maps* for the Butterfly only; ticket GAME-046. | A butterfly crawling on the floor does not read as a butterfly; flying higher than the head line would put it behind the name tag (Ming) |`

## Specialist input used
- frontend-developer: adopted the three draw paths and hook points (`petPainters`/`o.pets`, `follow()`, static
  `petOps` at `placement.ts:818` and `staticPetTargets`), `isAsleep` guard plus `offSeatSleepers` exclusion, keeping the
  `pet:`/`petw:` ids so `petTargets` is unchanged, fliers taking no rest tile (with the documented shift), the head
  measured from the owner's ops, 125 ms stepping. Adjusted: the tick key is a separate `flyFrameKey` (also covers
  standing/walking fliers, which are not in `pets`) instead of a change inside `petFrameKey`; `baseY` is split into a
  shadow painter and a near/far body painter instead of a single `+1`; a new `staticPetOps` wrapper so `petOps` itself
  stays byte-identical. Its open question 3 (reduced motion for standing owners) is answered by the new `reduced` prop
  on `WalkLayer`; question 4 (GAME-029 `top` ops) — they stay above the butterfly, as VIS-08 *Drawing* wants.
- ux-architect: adopted the flat ellipse, deterministic phase and direction from the owner seed on a shared wall clock
  (injected in tests), wings one frame per tick, `e` frames mirrored by travel, shadow on the floor following x, no rest
  tile, reduced motion still frame, docs list. Changed: height — its 10-12 px clearance above the head (and the
  ticket's "about one tile") assumed 16 px tiles; at the real 32 px tiles the 22 px name tag covers that band, so the
  butterfly flies in the empty band between the tag line and the hair (Decision 2), with a 12 px horizontal radius.
  Rejected: per-owner radius variation (phase and direction already separate neighbours; fewer numbers to tune);
  "Not a top overlay" kept. Its 16 x 16 hit box: kept the existing GAME-042 `petHitBox` (24 px minimum), no new size.

## Assumptions
- `headY` (top of the owner's drawn ops) is the body cell top at the tile top unless headwear reaches higher; the
  visible hair starts about 7-10 px lower (style guide: a character is about 24 px tall in a 32 px cell, `SIT_DROP` 3 px).
  The constants live in `pet-fly.ts` so Ming's look check can tune them in a follow-up without code changes elsewhere.
- A tall wave frame does not change `headY` (frames share the 32 x 32 cell), so the butterfly does not jump when its
  owner waves.
- The GAME-041 pet tail at the end of a walk still runs for a butterfly owner (invisible); no walk timing change.
- PetHearts DOM buttons for a butterfly sit over the owner's head area; their z-order against seat buttons is GAME-042's
  existing behaviour and is not changed here.
- Hotspots: `docs/spec-v1.md` and `work/decisions.md` are also edited by SIM-225 (DONE) and SIM-239 (IN_PROGRESS);
  expect a rebase and possibly a decision renumber. No open ticket edits the `src/lib/sprites/pet*`, `depth.ts`,
  `WalkLayer.tsx` or `RoomMap.tsx` files listed here (checked against SIM-225, SIM-228, SIM-239 plans).
- Size: about 250-300 changed lines of code and docs plus about 250 lines of tests; one slice (tests dominate the
  count).

## Blocking questions
None.

## Split proposal
None.
