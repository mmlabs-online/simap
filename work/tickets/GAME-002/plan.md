Status: READY

# Plan — GAME-002: Animation states on the map: stand, sit in 4 directions, 4-frame walk, type, blink

Track GAME (D136): branch `ticket/GAME-002` from `origin/feature/change-game-ui` (already contains GAME-001); diff base
and PR base `origin/feature/change-game-ui`. No High path is touched (gate `none`). Do not run `pnpm sprites:pack` and do
not change `public/sprites/*` (the Imersa sheets are not in this environment); no new registry keys (see A3).

## Scope summary
Spec `docs/spec-v1.md` VIS-02 (lines 1288-1302), quoted:

| Animation | Directions | Frames | Timing and use |
|---|---|---|---|
| `stand` | 4 | 1 | Start and end of walks; the desk-only standing spot (D107) |
| `walk` | 4 | 4: stand, left step, stand, right step | About 90 ms per frame; 357 ms per tile kept (PRE-07) |
| `sit` | 4 | 1 | `e` and `w` fix side-facing chairs |
| `type` | 4 | 2 (frame 0 = `sit`) | About 250 ms per frame with random pauses; phase offset per character so a room never types in sync |
| `blink` | 4 (head layer) | 1 | Eyes closed about 150 ms every few seconds, random per character |

- "Present at a desk-and-chair seat = `type` with blink (replaces the 1 px bob of PRE-06). Chair-only seat = `sit` with
  blink, no type (D107). Desk-only seat = `stand` with blink (P1 has no standing type frames)."
- "Seated draw order: chair facing `s` → the character is drawn before the desk (the desk hides the legs); chair facing
  `n` → after the desk."
- "Reduced motion: static `sit` or `stand`; no type, blink or walk frames (PRE-07 skip rules kept)."
- Out of this ticket (VIS-02 P2, GAME-011): "a `sit↔stand` transition frame per direction".

VIS constraints (line 1257, 1260): "Canvas 2D in `src/lib/sprites` and `src/ui/roomlayout`; no game engine or new
rendering library (D41)." "Motion follows `prefers-reduced-motion`: static `sit`/`stand` frames, no ambient animation".
VIS-01 (line 1276-1277): "a layer or item with no frame for an animation or direction draws the base layer's frame for
it ... a missing base frame falls back to `stand`, then to the placeholder." VIS-01 key pattern (line 1283):
`avatar.body.sit.e`, `avatar.body.walk.e.0`, `avatar.body.type.s.1`.

PRE-06 (line 1105-1106): "With the VIS art (VIS-02): typing idle = the `type` frames with blink; at a desk-only seat the
character stands with blink (no standing type frames)." PRE-07 (line 1124-1130): "With `prefers-reduced-motion`, the
character is shown seated (or gone) with no walk." "At a desk-only seat the walk ends on its standing spot (D107)." "The
VIS art supplies them: `stand` at the start and end, the 4-frame `walk`, and from VIS phase 3 a `sit↔stand` transition".

Decisions: D129 (P1 set `stand`, `walk`, `sit`, `type`, `blink` in 4 directions; `sit↔stand` in phase 3); D137 ("A
member at a desk-only seat stands and blinks (no standing type frames)"); D107 (5) "Chair-only: ... present = seated, no
typing, no monitor"; D128 (west = mirrored east, handled by GAME-001); D136 (track).

Ticket scope: pose model with stand/walk/sit/type/blink; walk 4 frames at about 90 ms keeping 357 ms per tile; pure
`typeFrame(now, seed)` and `blinkOn(now, seed)` in `idle.ts` with phase from `fnv1a(sub)`; pose per seat mode; seated
draw order; reduced motion. Out of scope: `sit↔stand` (GAME-011), real art.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Walks start and end on `stand` and cycle 4 frames per direction. | `pnpm test`: `walk.test.ts › walkFrame starts and ends on stand: p <= 0 without startPose and done without endPose give {anim: "stand", dir}`, `› the frame index is 0 (a stand frame of the cycle) in the first and last eighth of a tile`, `› cycles frames 0,1,2,3 per tile in n/e/s/w (STEP_MS stays 357, one frame ≈ 89 ms)`; `character.test.ts › walkKeyFrame: 4-frame art uses the frame, 2-key art uses floor(frame / 2)`; `walk.test.ts › walkerOps with the committed manifest draws today's 2-step walk keys`, `› walkerOps with a 4-frame fixture draws walk.<d>.0..3` |
| 2 | A side-facing chair shows `sit.e`/`sit.w`, not the front pose. | `character.test.ts › sit e/w: sit.<d> key, w mirrors e, legacy stand (walk.<d>.0) before the seated front`; `placement.test.ts › a present or occupied character at an e/w chair uses the sit.e chain (fixture: avatar.body.sit.e; w flipped) and never avatar.body.front (committed manifest: avatar.body.walk.e.0)` |
| 3 | Typing and blinking are out of sync between characters in one room. | `idle.test.ts › typeFrame and blinkOn are deterministic per seed`, `› 8 subs in one room: typeFrame sequences (50 ms samples over 20 s) are pairwise different and their first blink times differ`, `› typeFrame types in bursts of 250 ms frames with 1-4 s pauses`, `› blinkOn is on for 150 ms once every 3-6 s`; `placement.test.ts › two present seats in one room get different idle seeds (fnv1a of the avatar seed)` |
| 4 | Desk-only seats stand and blink; chair-only seats sit and blink. | `idle.test.ts › idlePose: desk_chair = type + blink, chair = sit + blink (never type), desk = stand + blink (never type)`; `idle.test.ts › idlePainters draws type.<d>.1 and head.blink.<d> keys from a fixture manifest at the right times`; `placement.test.ts › per seat shape (art.shapes): present seats of all three modes are idle with their mode and spot dir; static (idle off) desk-only draws the stand chain, chair-only the sit chain` |
| 5 | With `prefers-reduced-motion` only static frames are drawn. | `placement.test.ts › idle off (reduced motion): present seats draw only rest-pose keys (sit / stand chains), no type.* or head.blink.* key, no idle list`; `idle.test.ts › idleOn is false under reduced motion` (kept); `walk.test.ts` existing `startWalks` reduced case (kept, NO_WALKS); code review: `RoomMap.tsx:241` mounts `WalkLayer` only with walks or idle seats, so no timer runs when reduced |
| — | Scope: seated draw order (chair `s` before the desk, `n` after) | `placement.test.ts › seated draw order: an occupied character at a chair facing s is emitted after its chair and before its desk frame; at n after the desk; e/w unchanged (after all furniture)`; `› an idle seat facing s carries its desk and device ops as mask; n/e/w and chair-only carry none`; `paint.test.ts › paintWalkers erases a painter's mask with destination-out after its ops (frame masks drawn, image/placeholder masks as rects) and restores source-over` |
| — | Risk: overlay repaints only on frame change | `idle.test.ts › idleFrameKey changes only at type/blink boundaries; a 50 ms tick over 60 s with 10 seats repaints exactly as often as the key changes, far below the tick count`; code review of `WalkLayer.tsx` (paint on tick only when the key changed) |

All checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
- On `feature/change-game-ui`, open the check-in map in a real browser with a room that has chairs facing all four
  directions and members checked in:
  - characters at east/west chairs show a side view (with today's committed atlas this is the side walk frame
    `walk.e.0`, mirrored for west, until `sit.e` art or a repack exists), not the front view;
  - a character at a chair facing south sits behind the desk (the desk hides the legs), also while present (overlay);
    a chair facing north draws the character in front of the desk as before;
  - present characters no longer bob. With today's atlas there is no `type.<d>.1` or `head.blink.<d>` frame, so present
    characters are still (A3); typing and blinking become visible with GAME-006/GAME-007 art;
  - walk-in/out keep their speed (357 ms per tile); with today's 2-step art the legs move as before;
  - switching the OS "reduce motion" on while the page is open: characters stay static, no walk.
- Desk-only and chair-only seats can only be seen on the live map after SIM-109 (seat shapes passed to `RoomMap`) is in
  the feature branch (A1). Then: desk-only = standing at the spot, chair-only = seated, both still with today's art.
- The stand → sit snap at the end of a walk-in (and sit → stand at the start of a walk-out) is expected until GAME-011.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/character.ts` | `Anim` += `"type"`; `Pose` += `blink?: boolean`; `poseSuffix` for type = `type.<d>.<frame>`; `candidateKeys` handles `type` (frame 0 = the sit chain, frame ≥ 1 = item `type` key → base `type` key → the sit chain) and adds the legacy stand step `<base>.walk.<d>.0` after base `stand.<d>` for non-walk poses; `hairCandidates` treats `type` as `sit` and adds `walk.<d>.0` for stand and for sit/type e/w; head candidates `avatar.head.blink.<d>` first when `pose.blink`; new `restPose(spot)`, `walkKeyFrame(manifest, dir, frame)` | AC1, AC2, AC4 | no |
| `src/lib/sprites/character.test.ts` | new cases below; existing cases unchanged | R5 | no |
| `src/lib/sprites/idle.ts` | remove `IDLE_MS`, `idleBob`, the bob `idlePainters`; add `TYPE_FRAME_MS`, `BLINK_MS`, `IDLE_TICK_MS`, `typeFrame`, `blinkOn`, `idlePose`, `idlePainters(idle, now, manifest)`, `idleFrameKey(idle, now)`; keep `idleOn`, `idleTicking`, `walksDone` | AC3, AC4, repaint risk | no |
| `src/lib/sprites/idle.test.ts` | replace the bob tests with the cases below; keep `idleOn`/`idleTicking`/`walksDone` tests | R5 | no |
| `src/lib/sprites/placement.ts` | `IdleSeat` becomes `{ seatId, seed, look, mode, dir, x, y, mask }`; `SeatItem` += `mode`, `pose`, `desk: boolean`; the seated character uses `restPose`; every present seat is idle when `art.idle` (no monitor condition); chair `s` with a desk: static ops emitted before the seat's desk group with furniture rank, idle seats carry the desk group as `mask`; final sort uses the rank override (lines 49-51, 94-105, 396-405, 450-553) | AC2, AC4, AC5, draw order | no |
| `src/lib/sprites/placement.test.ts` | update `idle option` tests (lines 641-687: `IdleSeat` shape, present-without-monitor is now idle); new cases below; line 267-278 unchanged (n/s still back/front) | R5 | no |
| `src/lib/sprites/walk.ts` | `WALK_FRAMES = 4`; `ActiveWalk.startView/endView` → `startPose/endPose: Pose \| null` (from `restPose` of the seat spot); `WalkFrame` drops `view`/`walk`, gains `pose: Pose` (keeps `bob`); `walkFrame` frame = `floor(pos × 4 + 0.5) % 4`, stand at start/end; `walkerOps(manifest, who, pose, x, y, bob)` maps walk frames with `walkKeyFrame` | AC1, AC2 | no |
| `src/lib/sprites/walk.test.ts` | lines 157, 166, 227-301, 316-368, 472, 477: views → poses, step → frame expectations; new cases below | R5 | no |
| `src/lib/sprites/walk-path.ts` | `WalkGrid.spots` entries gain `pose: "sit" \| "stand"` from `parts.spot.pose` (lines 21-22, 81) | walk end pose per mode (PRE-07 "ends on its standing spot") | no |
| `src/lib/sprites/walk-path.test.ts` | line 226 `toEqual` adds `pose: "sit"`; one new case for a desk-only spot `pose: "stand"` | R5 | no |
| `src/ui/roomlayout/paint.ts` | `paintWalkers` painters accept `mask?: readonly DrawOp[]`, erased with `destination-out` after the painter's ops (lines 204-235) | draw order on the overlay | no |
| `src/ui/roomlayout/paint.test.ts` | mask case; line 442 `walkerOps` call takes a pose | R5, signature | no |
| `src/ui/roomlayout/WalkLayer.tsx` | painters from `idlePainters(idle, now, manifest)` and `walkerOps(..., f.pose, ...)`; idle timer at `IDLE_TICK_MS` that paints only when `idleFrameKey` changed; doc comment | repaint risk, AC1, AC4 | no |

Not touched: `src/lib/sprites/seat-view.ts` (listed in the ticket, but seat status derivation needs no change: the pose
comes from the seat's spot and shape in `placement.ts`); `src/lib/sprites/avatar.ts` (`WALK_STEPS = 2` and
`walkFrameKeys` describe the required legacy keys and stay, A5); `src/ui/roomlayout/RoomMap.tsx` and
`RoomMapSection.tsx` (seat shapes wiring is SIM-109, A1); `src/lib/sprites/keys.json`, `registry.ts`,
`scripts/sprites/*`, `public/sprites/*` (A3); any DB/API file.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `character.test.ts › type frame 0 resolves exactly like sit (same keys, positions, flips)` | AC4, type frame 0 = sit |
| `character.test.ts › type frame 1: base type.<d>.1 when present, else the sit chain; an item without type falls back to the base type key, then the sit chain; w mirrors e` | AC4, VIS-01 fallback |
| `character.test.ts › blink: head slot uses avatar.head.blink.<d> when present, else avatar.head.<d>, else nothing (not missing); body/top keys unchanged by blink` | AC4 |
| `character.test.ts › sit e/w: sit.<d> key, w mirrors e, then base stand, then legacy stand walk.<d>.0, then front` (fixtures removing keys one by one; with the committed manifest `sit e` → `avatar.body.walk.e.0`, `sit w` → same key flipped; hair follows the same direction: `avatar.hair.<s>.walk.e.0`) | AC2 |
| `character.test.ts › stand <d>: stand key, then legacy stand walk.<d>.0 for body, shirt and hair, never the seated front when walk.<d>.0 exists` | AC1, AC4 |
| `character.test.ts › sit s/n keep their aliases front/back for body and hair (no walk.<d>.0 step reached with the committed manifest)` | regression (GAME-001 AC6) |
| `character.test.ts › walkKeyFrame: avatar.body.walk.<d>.3 present → frame; absent → floor(frame / 2); w checks w then e` | AC1 |
| `character.test.ts › restPose({dir, pose}) = {anim: pose, dir, frame: 0}` | AC4 |
| `idle.test.ts › typeFrame and blinkOn are deterministic per seed and accept any now (negative, huge)` | AC3 |
| `idle.test.ts › typeFrame types in bursts of 250 ms frames (8-16 frames) separated by 1-4 s of frame 0` (scan one cycle for 3 seeds) | AC3, VIS-02 timing |
| `idle.test.ts › blinkOn is on for exactly 150 ms once per 3-6 s cycle` | AC3, VIS-02 timing |
| `idle.test.ts › 8 subs in one room: typeFrame sequences (50 ms samples over 20 s) are pairwise different and their first blink start times differ` (seeds = `fnv1a(sub)` of fixed fixture subs) | AC3 |
| `idle.test.ts › idlePose: desk_chair = {type, frame typeFrame, blink blinkOn}; chair = {sit, frame 0, blink}; desk = {stand, frame 0, blink}` for each of n/e/s/w | AC4 |
| `idle.test.ts › idlePainters draws type.<d>.1 and head.blink.<d> keys from a fixture manifest at times where typeFrame = 1 / blinkOn; at other times the sit keys; returns the seat's mask and alpha 1` | AC4 |
| `idle.test.ts › idleFrameKey changes only at type/blink boundaries; a 50 ms tick over 60 s with 10 seats repaints exactly as often as the key changes` (count < 1200 ticks, equal to the number of per-seat transitions that fall on distinct ticks) | repaint risk |
| `idle.test.ts` existing `idleOn` / `idleTicking` / `walksDone` cases kept | AC5, hidden tab |
| `placement.test.ts › seated draw order: chair facing s (desk rotation 180) emits the avatar ops after the chair frame and before the desk frame; facing n (rotation 0) after the desk; e/w (90/270) after all furniture as today` (assert op indices in `list.ops`) | draw order |
| `placement.test.ts › desk-only seat facing s (art.shapes) also draws the standing character before the desk; chair-only has no desk and keeps the avatar layer` | draw order, A4 |
| `placement.test.ts › an occupied character at an e/w chair uses the sit.e chain (fixture manifest with avatar.body.sit.e: key sit.e, w flipped) and never avatar.body.front (committed manifest: avatar.body.walk.e.0)` | AC2 |
| `placement.test.ts › idle option: every present seat is idle (with or without a monitor); IdleSeat has seatId, seed = fnv1a(avatarSeed), look, mode, dir, x/y = spot × TILE; screen ops and bounds unchanged` (replaces lines 651-670) | AC4 |
| `placement.test.ts › an idle seat facing s carries its desk and device ops (not the chair, not shadows) as mask; n/e/w and chair-only seats carry an empty mask` | draw order |
| `placement.test.ts › two present seats in one room get different idle seeds` | AC3 |
| `placement.test.ts › per seat shape: with art.shapes and idle on, desk_chair/desk/chair present seats are idle with their mode and spot dir; with idle off, desk-only draws the stand chain and chair-only the sit chain` | AC4 |
| `placement.test.ts › idle off (reduced motion): present seats draw only rest-pose keys, no type.* or head.blink.* key even when the manifest has them, no idle field` | AC5 |
| `walk.test.ts › walkFrame starts and ends on stand: p <= 0 without startPose and done without endPose give {anim: "stand", dir}; with poses the rest poses` | AC1 |
| `walk.test.ts › the frame index is 0 in the first and last eighth of a tile; cycles 0,1,2,3 per tile in n/e/s/w; STEP_MS stays 357` | AC1 |
| `walk.test.ts › plan: in/out/move/fade walks take startPose/endPose = restPose of the seat spot (sit.<dir>; desk-only spot stand.<dir>)` (replaces the `endView`/`startView` expectations at 157, 166, 477) | AC1, AC2, AC4 |
| `walk.test.ts › walkerOps at the chair with the rest pose equals the avatar ops buildDrawList emits for that seat` (existing test at 317, all four rotations, now `restPose`) | AC2 consistency |
| `walk.test.ts › walkerOps with the committed manifest draws today's 2-step walk keys at the same tile positions as before (step = floor(frame / 2))` | AC1, no visual regression |
| `walk.test.ts › walkerOps with a 4-frame fixture (walk.e.0..3) draws walk.e.<frame>` | AC1 |
| `walk.test.ts › walker poses never blink` | A6 |
| `walk-path.test.ts › spots carry pose: sit for desk_chair and chair, stand for desk` | AC4 (walk end pose) |
| `paint.test.ts › paintWalkers erases a painter's mask with destination-out after its ops (frame masks via drawImage, image/placeholder masks as fillRect), skips shadow/screen masks, restores source-over and alpha 1` | draw order |

No bug ticket; no regression test required beyond the cases above.

## Approach
1. **Pose model (`character.ts`, lib).**
   - `export type Anim = "stand" | "walk" | "sit" | "type"`; `export type Pose = { anim: Anim; dir: Direction; frame:
     number; blink?: boolean }`. Blink is a flag, not an `anim`: VIS-02 lists it as a head-layer frame drawn together
     with `type`, `sit` or `stand` ("`type` with blink"), so it cannot replace the body pose (deviation from the ticket's
     wording, A2).
   - `poseSuffix`: `walk` → `walk.<d>.<frame>`, `type` → `type.<d>.<frame>`, else `<anim>.<d>`.
   - `candidateKeys(pose, item, base, itemPrefix)`: if `pose.anim === "type"`: `sit = { ...pose, anim: "sit", frame: 0 }`;
     frame 0 → `return candidateKeys(sit, ...)`; frame ≥ 1 → item `type` key (perDir, when item) → base `type` key
     (perDir, when base) → `...candidateKeys(sit, ...)`. Otherwise today's chain, plus, for `anim !== "walk"` and a base,
     the legacy stand step `perDir(dir, d => \`${base}.walk.${d}.0\`)` right after the base `stand.<d>` entry (for
     `stand`, which has no base0, right after its own pose key) and before the legacy `front`/`back` view. `sit s/n`
     always resolve their `front`/`back` aliases first, so the step is only reached for `stand` and side poses.
     Rationale: the GAME-001 placeholders define `stand.<d>` as the `walk.<d>.0` drawing (GAME-001 plan Approach 7), so
     `walk.<d>.0` is the legacy stand frame (VIS-01 "falls back to `stand`").
   - `hairCandidates`: `type` behaves as `sit`. Order: `.<d>` → (walk) `walk.<d>.<frame>` → (non-walk, and not a
     sit/type facing s or n) `walk.<d>.0` → `front`/`back`. This keeps hair in the same view as the body.
   - Head slot: `pose.blink` → `[...perDir(dir, d => \`avatar.head.blink.${d}\`), ...perDir(dir, d => \`avatar.head.${d}\`)]`,
     else today's list. Head stays unreported in `missing` (as today).
   - `export function restPose(spot: { dir: Direction; pose: "sit" | "stand" }): Pose` → `{ anim: spot.pose, dir:
     spot.dir, frame: 0 }`.
   - `export function walkKeyFrame(m: SpriteManifest, dir: Direction, frame: number): number`: `f = ((frame % 4) + 4) %
     4`; four-frame art = `own(m, \`avatar.body.walk.${dir}.3\`)` or, for `w`, the `e` key; return four ? `f` :
     `Math.floor(f / 2)`. With today's 2-key art this gives exactly today's step for every walk position.
2. **Timing (`idle.ts`, lib, pure).** Constants: `TYPE_FRAME_MS = 250`, `BLINK_MS = 150`, `IDLE_TICK_MS = 50`. Helpers
   `mod(a, n) = ((a % n) + n) % n` and `mix(seed, salt)` (32-bit avalanche: `h = (seed ^ Math.imul(salt, 0x9e3779b1))
   >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; return (h ^ (h
   >>> 16)) >>> 0`).
   - `typeFrame(now, seed): 0 | 1`: `burst = TYPE_FRAME_MS × (8 + mix(seed, 1) % 9)` (2-4 s), `pause = 1000 + mix(seed, 2)
     % 3001` (1-4 s), `cycle = burst + pause`, `t = mod(Math.floor(now) + mix(seed, 3) % cycle, cycle)`; return `t < burst
     && Math.floor(t / TYPE_FRAME_MS) % 2 === 1 ? 1 : 0`.
   - `blinkOn(now, seed): boolean`: `every = 3000 + mix(seed, 4) % 3001`, `t = mod(Math.floor(now) + mix(seed, 5) %
     every, every)`; return `t < BLINK_MS`.
   - `idlePose(mode: SeatShape["mode"], dir, now, seed): Pose`: `desk_chair` → `{ anim: "type", dir, frame:
     typeFrame(now, seed), blink: blinkOn(now, seed) }`; `chair` → `{ anim: "sit", dir, frame: 0, blink }`; `desk` →
     `{ anim: "stand", dir, frame: 0, blink }`.
   - `idlePainters(idle, now, manifest)` → per seat `{ ops: toFrameOps(characterOps(s.look, idlePose(...), manifest),
     s.x, s.y), alpha: 1, mask: s.mask }`.
   - `idleFrameKey(idle, now): string` = per seat `${mode === "desk_chair" ? typeFrame : 0}${blinkOn ? 1 : 0}`, joined.
   - Delete `IDLE_MS`, `idleBob` and the bob painter. `idleOn`, `idleTicking`, `walksDone` unchanged.
   The seed is `fnv1a(avatarSeed)` (the member's `sub`), computed once in `buildDrawList`.
3. **Draw list (`placement.ts`, lib).**
   - `export type IdleSeat = { seatId: string; seed: number; look: CharacterLook; mode: SeatShape["mode"]; dir:
     Direction; x: number; y: number; mask: DrawOp[] }` (x/y = spot tile × `TILE`; `mask` = ops the overlay erases).
   - `SeatItem` += `mode: shape.mode`, `pose: parts.spot.pose`, `desk: parts.desk !== null`. Record which item ids form
     the seat's *desk group*: the seat item `seat.id` when `parts.desk` and its device items `${seat.id}:dev:<n>` (a
     `Map<itemId, seatId>`; the chair item is not in the group).
   - Before the furniture emit loop, for each seat with a character (`view.avatarSeed !== null && presence !== "away"`):
     `look = fromAvatarLook(resolveLook(view.look, view.avatarSeed))`, `ops = toFrameOps(characterOps(look, restPose(s),
     manifest), s.chairX × TILE, s.chairY × TILE)`; `behind = s.dir === "s" && s.desk`; `idleSeat = art.idle === true &&
     presence === "present"` (the monitor condition is dropped, A7).
     - idle: union `bounds` with `ops` (as today), push the `IdleSeat` after the loop with `mask` = the ops emitted for
       its desk group when `behind` (frame, image and placeholder ops; not shadow), else `[]`.
     - static and `behind`: keep the ops pending for that seat; in the emit loop, right before emitting the first item
       of the seat's desk group, emit them and add each op to `furnitureRank` (a `Set<DrawOp>`). Ops keep `layer:
       "avatar"` (callers and tests filter on it).
     - static otherwise: emit after the furniture as today (avatar layer).
   - Final sort: `rank(op) = furnitureRank.has(op) ? manifest.layers.indexOf("furniture") :
     manifest.layers.indexOf(op.layer)`. Screen ops still use `facingView(s.dir)`; overlays unchanged.
   - Effect: chair `s` → character after its chair (chair row is above the desk) and under the desk and its devices;
     `n` → after the desk (avatar layer); `e`/`w` → unchanged (A4).
4. **Walks (`walk.ts`, `walk-path.ts`, lib).**
   - `walk-path.ts:22,81`: spots `{ x, y, dir, pose: parts.spot.pose }`.
   - `WALK_FRAMES = 4`. `ActiveWalk.startPose/endPose: Pose | null`; in `plan`, `rest(seat) = restPose(grid.spots[seat])`
     replaces `seated(seat)`.
   - `WalkFrame = { x, y, pose: Pose, alpha, bob, done }`. Walking: `frame = Math.floor(pos × WALK_FRAMES + 0.5) %
     WALK_FRAMES`, `pose = { anim: "walk", dir, frame }` (frame 0 = a stand frame of the cycle, centred on each tile
     boundary, so the cycle starts and ends on it; about 89 ms per frame at 357 ms per tile). `p <= 0` → `startPose ??
     { anim: "stand", dir, frame: 0 }`; `done` → `endPose ?? { anim: "stand", dir, frame: 0 }`. Fade → `endPose ?? {
     anim: "sit", dir: "s", frame: 0 }`. `bob` unchanged (A8). Walker poses never set `blink` (A6).
   - `walkerOps(manifest, who, pose, x, y, bob = 0)`: for `walk` poses, `frame = walkKeyFrame(manifest, pose.dir,
     pose.frame)`; then `toFrameOps(characterOps(look, pose, manifest), round(x × TILE), round(y × TILE) - bob)`.
   - `STEP_MS`, `MAX_WALK_MS`, `FADE_MS`, `startWalks` (reduced → `NO_WALKS`) unchanged.
5. **Overlay (`paint.ts`, `WalkLayer.tsx`, ui).**
   - `paintWalkers(..., walkers: readonly { ops: readonly FrameOp[]; alpha: number; mask?: readonly DrawOp[] }[])`:
     after a painter's ops, if `mask?.length`: `globalAlpha = 1`, `globalCompositeOperation = "destination-out"`; frame
     masks via `drawFrameOp`, `image`/`placeholder` masks as `fillRect(screenRect(op))`, `shadow`/`screen` skipped; then
     `"source-over"`. Idle painters come before walkers, so a mask only erases its own (and earlier idle) pixels; the
     static layer underneath already shows the desk.
   - `WalkLayer`: `draw()` builds painters `[...idlePainters(cur.idle, now, cur.atlas.manifest), ...walkers]` with
     `walkerOps(manifest, w.who, f.pose, f.x, f.y, f.bob)` and stores `lastKey.current = idleFrameKey(cur.idle, now)`.
     The layout effect still paints on every prop change. The idle effect (`ticking`) runs `setInterval(IDLE_TICK_MS)`;
     each tick, when no walk runs, computes `idleFrameKey(latest.current.idle, performance.now())` and calls `draw()`
     only when it differs from `lastKey.current`. The rAF loop while walking is unchanged (positions move every frame).
     Hidden tab (`idleTicking`) and reduced motion (`idleOn` → no idle seats → no layer) stop all timers, as today.
     Update the props doc ("present characters that type and blink") and the component comment.
6. **Reduced motion.** No new code path: `idleOn` is false → `buildDrawList(..., { idle: false })` → every character is
   drawn once on the static layer in its rest pose (`sit` or `stand`, chair `s` behind the desk); `startWalks` returns
   no walks; `RoomMap` mounts no `WalkLayer`. `useReducedMotion` is live, so switching mid-session re-renders static.
7. **Tests** as listed. Fixtures are small inline manifests (as GAME-001), plus the committed `public/sprites/office.json`
   for the "today's keys" cases. Do not run `pnpm sprites:pack`; do not commit `public/sprites/*`.
8. Run all Checks. Manual browser check if available, else record in impl-log that it is left to Ming.

Rules: R1 — `character.ts`, `idle.ts`, `placement.ts`, `walk.ts`, `walk-path.ts` stay pure lib (no DOM, no timers);
canvas compositing only in `src/ui/roomlayout/paint.ts`; timers only in `WalkLayer.tsx`; `pnpm check:layers` green. The
type-only import cycles (`idle.ts`/`character.ts` → `placement.ts` types) are type-only, as in GAME-001. R2/R6/R7 — no
schema, query or route change. R3 — no config. R4 — only the files above; seat-shape wiring and art stay out. R5 — tests
above. D41 — Canvas 2D only, no new dependency.

## Specialist input used
frontend-developer (`consult-frontend-developer.md`):
- Adopted: widen `Anim` with `type` and give it explicit candidates ending in the sit chain; 4 frames per tile
  (`floor(pos × 4)`-based) with a 2-key fallback; pure `typeFrame`/`blinkOn` with `fnv1a(sub)` phase; `IdleSeat` carries
  look/mode/dir instead of pre-baked ops and `WalkLayer` resolves ops per paint; every present seat is idle (fixes the
  chair-only/no-monitor gap); a pose key for change detection with a coarse tick that skips unchanged frames; keep the
  hidden-tab stop; reduced motion through `idleOn` and `startWalks`; `parts.spot.pose` kept in `SeatItem`.
- Adapted: the 2-key fallback is chosen per character by `walkKeyFrame` (`floor(f / 2)` when no `walk.<d>.3`), not per
  key (`f % 2`), because today's keys `.0`/`.1` already exist and a per-key fallback would double the leg speed; `blink`
  is a `Pose` flag, not an `Anim`; draw order is done in `buildDrawList` with a rank override (static) and a
  `destination-out` mask (overlay) instead of moving the character into the furniture tier for `s`/`e`/`w`: only `s` is
  specified, `e`/`w` keep today's order (A4).
- Rejected: changing `WALK_STEPS` and `walkFrameKeys` (they list the required legacy keys; GAME-001 tests rely on them,
  A5); plumbing `seatShapes` into `RoomMap` (SIM-109 owns it, A1); deciding the overlay/static split by drawing the body
  statically and only "changing parts" on the overlay (type frame 1 would leave sit pixels visible under it).
- Open questions answered: `type`/`blink` use art keys `avatar.body.type.<d>.1` and `avatar.head.blink.<d>` (spec key
  pattern), no new placeholder keys here (A3); desk-only standing facing `s` draws before the desk like a seated one
  (A4); the overlay owns all present seats and masks the desk for `s` (A9); `RoomMap` shapes: SIM-109 (A1).

ux-architect (`consult-ux-architect.md`):
- Adopted: type in bursts with seeded 1-4 s pauses and 3-6 s seeded blink intervals; 250 ms type frames, 150 ms blink;
  repaint only when a frame index changes; stop when hidden, reduced or idle-free; live reduced-motion query (already
  `useSyncExternalStore`); same anchor and box for every frame (keys resolve to frames placed by their own anchors; tags
  and bubbles stay anchored to the seat in `SeatOverlay`, untouched); tests by key id, not pixels; the stand ↔ sit snap
  noted for the PR (GAME-011); blink skipped while walking; own character animates the same; no in-app motion toggle.
- Deferred: placeholder frames that differ visibly per state (needs a repack, A3; GAME-006/007 add the keys); an optional
  cap on simultaneous animators (not needed with burst pauses).

## Assumptions
- **A1 Seat shapes on the live map.** `RoomMap.tsx:153` passes no `art.shapes`, so in the app every seat is Standard.
  Wiring `view.seatShapes` into `RoomMap`/`RoomMapSection`/`CheckinPage` is SIM-109's scope (`work/tickets/SIM-109/plan.md`,
  PLANNING on `main`), and presence visuals per mode are SIM-110 (BACKLOG). GAME-002 implements the per-mode pose in
  `buildDrawList`/`idle.ts`, which already take `art.shapes`, and verifies AC4 with unit tests. The live check waits for
  SIM-109 to reach the feature branch. Doing the wiring here would conflict with SIM-109 when `main` is merged.
- **A2 Pose model.** The ticket lists `blink` as an `anim`; the plan models it as `Pose.blink` because VIS-02 draws it on
  the head layer together with `type`/`sit`/`stand`. Same information, spec-consistent.
- **A3 No new keys, no repack.** `avatar.body.type.<d>.1`, `avatar.shirt.type.<d>.1`, `avatar.head.blink.<d>` and
  `walk.<d>.2/.3` are not registered in `keys.json`; GAME-005/006/007 register them with their art. With today's atlas
  type frame 1 and blink resolve to the sit/no-head fallbacks, so present characters are still (the 1 px bob is removed
  as VIS-02 says). The feature branch is not released before those art tickets. `sit.e`, `stand.<d>` and `hair.<s>.e`
  are already registered optional keys (GAME-001) and appear after a repack.
- **A4 Draw order scope.** The rule applies when the seat has a desk and its spot faces `s` (desk_chair and desk-only).
  `n` is already after the desk. `e`/`w` (not specified) keep today's order (after all furniture). Chair-only seats have
  no desk. Only the seat's own desk group (desk and its devices) is ordered or masked; other seats' furniture is not.
- **A5 Legacy keys.** `WALK_STEPS = 2` and `walkFrameKeys` stay (required keys). 4-frame art provides `walk.<d>.0..3`
  with frames 0 and 2 drawn as stand (VIS-02 table); `walkKeyFrame` switches per direction once `avatar.body.walk.<d>.3`
  exists. Until then the legs move exactly as today. The legacy stand step `walk.<d>.0` is added to non-walk chains
  because the GAME-001 placeholder `stand.<d>` equals that drawing.
- **A6 Blink scope.** Blink applies only to idle present characters; walkers never blink; the viewer's own character
  animates like everyone else; no in-app motion toggle (OS `prefers-reduced-motion` only).
- **A7 Monitor condition dropped.** VIS-02 says "Present at a desk-and-chair seat = `type`", so a present desk_chair seat
  types even without a monitor (today it only bobbed with a monitor). The monitor glow rule is unchanged.
- **A8 Walker bob.** The walker's 1 px step bob (`walkFrame.bob`) is not the PRE-06 idle bob and stays for today's 2-step
  art; dropping it belongs with the 4-frame art (GAME-005/006), listed as a follow-up.
- **A9 Overlay vs static.** The overlay keeps owning every idle character. For a chair facing `s` it erases the
  character under the seat's desk group with `destination-out` (frame silhouettes; catalog images and placeholders by
  their box, a small over-erase inside transparent image pixels). The static layer handles the same order through the
  rank override, so idle and reduced-motion views agree.
- **A10 Hotspots.** No other ticket is `IN_PROGRESS`/`REVIEW`/`DONE` on these files (SIM-107 `DONE` touches the seat sets
  page only). SIM-109 (PLANNING, `main`) edits `placement.ts` (`SeatBox.devicesHere`) and SIM-110 (BACKLOG) will edit
  `placement.ts`, `walk.ts`, `walk-path.ts`; expect a rebase when `main` is merged into the feature branch. GAME-006,
  GAME-007 and GAME-011 build on `character.ts`, `idle.ts` and `walk.ts` after this ticket.
- **A11 Size.** About 300 changed product lines plus tests; one PR.

## Blocking questions
None.

## Split proposal
None. (If the reviewer finds the diff too large, the cut is: slice 1 = pose model, `idle.ts` timing, `placement.ts` pose
per mode and draw order, `WalkLayer`/`paint.ts`; slice 2 = 4-frame walk and walk rest poses in `walk.ts`/`walk-path.ts`.)
