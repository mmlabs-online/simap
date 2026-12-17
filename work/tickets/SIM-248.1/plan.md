Status: READY

# Plan — SIM-248.1: Lobby door walks carry the pet to and from its rest tile

Expected risk tier: **medium** (product code in `src/lib/sprites/move.ts` and a dev demo page; tests and `work/**`
are low; no High path is touched).
Run mode: Ming asked for no approval stop and an auto-merge after PASS and green CI (ticket Notes, 2026-12-17, batch
2026-12-17-13). There are no consults (fast lane, Size S). The defaults taken are listed under *Decisions taken*.

## Scope summary
- Ticket goal: "When a lobby member walks in from the door or walks out to it, the pet moves smoothly to and from its
  rest tile beside the owner's spawn, as it does for seat walks."
- `docs/spec-v1.md` PRE-16 *On the map* (line 2530): "Walk-in: the character appears at the lobby's nearest `door`
  tile (PRE-07), else at any free walkable tile (LAY-01), and stands there; ... Walk-out starts from its current
  position."
- `docs/spec-v1.md` VIS-08 *Following on the check-in map* (lines 2765-2768): "The equipped pet ... follows its owner
  one tile behind along the owner's PRE-07 / PRE-09 walk path at the same speed: on walk-in it enters behind the owner,
  on walk-out it leaves behind the owner ... computed in each browser ... no server call".
- Source: follow-up FU-1 of SIM-248 (`work/tickets/SIM-248/plan.md` *Follow-ups*, `review.md` attempt 2 *Follow-ups*).

### What the code does today (verified; this corrects the ticket's premise)
- In a lobby with a door, the spawn tile **is** a free door entry tile: `spawnTile` picks from the free entries first
  (`src/lib/presence/spawn.ts:8-21`). So in `planWalk`'s lobby branch (`src/lib/sprites/walk.ts:268-285`),
  `findPath(grid, grid.entries, spawn)` returns a one-tile path, and the result is a **fade at the spawn**, not a walk.
  Existing tests pin this: `walk.test.ts` W3 ("planWalk lobby in with a door: a fade-in at the spawn tile") and
  `move.test.ts` M5/M6. The walk branch (`walk.ts:273-274`) runs only when no entry tile is free.
- All lobby check-in/check-out intents go through `presenceMove` (`src/lib/sprites/move.ts:420-489`).
  `splitIntents` (`move.ts:490-505`) sends seatless intents to `own` or `remote`, never to `startWalks`. `presenceMove`
  then calls `planned()` (`move.ts:429-432`) for every lobby walk-in, and for a walk-out when the member is at home
  (`atRest`, `move.ts:428,435`).
- `planned()` returns `planWalk`'s fade unchanged, with no `petFrom`. `petFrame` returns null for a fade without
  `petFrom` (`src/lib/sprites/pet-follow.ts:159-161`). The result is that on a walk-in the pet is invisible during the
  250 ms fade and then pops onto its rest tile. On a walk-out from home it vanishes at the first frame instead of fading
  out with its owner. This is the "jump" the ticket describes.
- A walk-out of a member standing or sitting **away** from home already walks to the door, and the pet follows one tile
  behind from its current rest. `build()` stamps it via `petTileAt` (`move.ts:196-201`, SIM-248 / GAME-041.1). This is
  unchanged.
- Seat check-ins/outs of other members go through `startWalks` → `planWalk` (`walk.ts:286-294`), which already stamps
  `seatRestTile`. This is unchanged.

### Decisions taken (defaults, no approval stop)
- **D-1 Where to stamp:** in `presenceMove`'s `planned()` (in `move.ts`), only when `seat === null`. `move.ts` already
  imports `petRestTile` from `pet-follow.ts` and `stampPet` from `walk.ts` (`move.ts:5,13`). There is no new import, no
  change to `walk.ts` or `pet-follow.ts`, and no cycle (`walk.ts` keeps its type-only import of `pet-follow.ts`,
  `walk.ts:16`). `planWalk` and `startWalks` are not modified, so seat walks and W1-W5 are untouched.
- **D-2 Fade (the normal door case, per PRE-16):** a lobby fade with a pet gets `petFrom` = the pet's rest tile. The
  pet then fades in and out on its rest tile with the owner's opacity, in the same pose (`sit`, dir `"s"`) that
  `petRestFrame` draws once the fade ends. This is the same idea as the seat no-door fade, which carries `petFrom` =
  `seatRestTile` (`walk.ts:237-247`). AC1 "no jump after the walk ends" and AC2 "starts with the pet on its rest tile"
  are met this way, because per PRE-16 the owner itself does not walk: its home tile is the door tile.
- **D-3 AC3 "a lobby without a door (fade in/out) ... behave as before":** this is read as "the owner's animation is
  unchanged: the same fade at the spawn, the same duration and poses". A no-door lobby uses the same fade as a door
  lobby (only the spawn tile differs), so its pet also gets `petFrom` (D-2). Treating the two differently would be
  arbitrary, and the pet would keep popping in no-door lobbies. Without a pet the result is byte-identical to today.
- **D-4 Door walk (no free entry, `walk.ts:273-274`):** walk-in → `stampPet(w, null, rest)`; walk-out →
  `stampPet(w, rest, null)`. This is the same pattern as the seat walk-in and walk-out (`walk.ts:291,294`).
- **D-5 Demo:** `/dev/roommap-lobby` gets one more dev-only button, `{"Check out the newest"}`, which checks out the
  most recently checked-in member (at its spawn). The existing `{"Check out"}` removes the first member, who stands away
  from the door. That case already worked before this ticket, so it cannot show a walk-out from home.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A lobby walk-in from the door ends with the pet on its rest tile, with no jump after the walk ends. | `move.test.ts` › `SIM-248.1 L1` (fade-in: `petFrom` = rest tile; the pet frame at the fade's end equals `petRestFrame` of the home motion in x, y, dx and pose) and › `SIM-248.1 L3` (door walk: the pet's last node and `petTo` = rest tile). Local run: `pnpm dev`, `/dev/roommap-lobby`, click `Check in one more`: the newcomer and its cat fade in together, and the cat does not move or pop when the fade ends. GIF `walk-in-pet.gif`. |
| 2 | A lobby walk-out starts with the pet on its rest tile and follows the owner one tile behind to the door. | `move.test.ts` › `SIM-248.1 L2` (walk-out from home, a fade: `petFrom` = rest tile, alpha 1 at t0 and 0 at the end), › `SIM-248.1 L3` (door walk-out: `petFrom` = rest tile, then `petNode(w, 1)` = `path[0]`, i.e. one tile behind), and › `SIM-248.1 L4` (walk-out from a stand rest away from home: unchanged, `petFrom` = `petTileAt`, the pet one tile behind). Local run: `Check in one more`, wait, then `Check out the newest`: the cat fades out on its rest tile together with its owner. GIF `walk-out-pet.gif`. |
| 3 | A lobby without a door (fade in/out) and members without a pet behave as before. | `move.test.ts` › `SIM-248.1 L5` (no door: the owner's fade has the same `kind`, `mode`, `path`, `duration`, `startPose` and `endPose` as `planWalk`; with a pet, `petFrom` = rest, see D-3) and › `SIM-248.1 L6` (no pet: the `presenceMove` result `toEqual`s `{ ...atLobby(who, spawn), walk: planWalk(...).at(-1) }` for in and out, with a door and without, and has no `petFrom`/`petTo`/`petTailMs` keys). Existing M5, M6 and W3-W5 pass unchanged. |
| 4 | Seat walks are unchanged (golden snapshot unchanged). | `move.test.ts` › `SIM-248.1 L7` (seat in/out/move with a pet via `presenceMove` at rest: `walk` `toEqual`s `planWalk(intent, grid, T, transition, rests).at(-1)`); the full `pnpm test` passes `src/lib/sprites/placement.golden.test.ts`; `git diff --stat origin/main...HEAD -- '**/__snapshots__/**'` is empty; `git diff origin/main...HEAD -- src/lib/sprites/walk.ts src/lib/sprites/pet-follow.ts` is empty. |

## Ming verification after merge
- On the hosted app, check in to and out of a real lobby with a member who wears a ground pet. The pet should fade in
  and out on its rest tile beside the owner at the door, with no pop at the end of a check-in.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/move.ts` (add a helper above `presenceMove`, near `fadeOut` at lines 399-414; edit `planned()` at lines 429-432) | New private `lobbyPet(w, home, c)` (see *Approach*); `planned()` applies it when `seat === null`. No new imports. | AC1, AC2 (D-1, D-2, D-4). | No |
| `src/lib/sprites/move.test.ts` (imports at lines 23 and 26; new cases at the end of `describe("lobby home (PRE-16)")`, after line 979) | Tests L1-L7. Add `offSeatRests`, `petRestFrame` to the `./pet-follow` import and `planWalk`, `petNode`, `petBridge` to the `./walk` import. | AC1-AC4. | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` (lines 10-16 doc comment, buttons at lines 47-62) | Add a `{"Check out the newest"}` button: `onClick={() => setCount((c) => c - 1)}`, `disabled={count <= gone}`. Update the doc comment. The label must be the JSX expression `{"Check out the newest"}` (`src/ui/copy/no-literals.test.ts`). | Demo GIFs (D-5). | No |
| `work/tickets/SIM-248.1/screenshots/walk-in-pet.gif`, `walk-out-pet.gif` (new) | PR GIFs. | CLAUDE.md UI PR rule. | No |

Not modified: `walk.ts`, `pet-follow.ts`, `depth.ts`, `remote.ts`, `ownMove.ts`, `remoteMove.ts`, `useWalks.ts`,
`RoomMap.tsx`, `placement.ts`, any golden snapshot.

## Data model / migration
None.

## API contract
None.

## Tests to write
All tests go in `src/lib/sprites/move.test.ts`, inside `describe("lobby home (PRE-16)")`. They reuse its `lobbyGrid`
(door at (0,0)), `lc`, `lw`, `spawn` and `standing`. Use `pw = { ...lw, pet: "pet.cat_orange" }` and
`rest = petRestTile(atLobby(pw, spawn), lobbyGrid, {}, [])`, and assert `rest` is not null.

| Test (file › name) | Covers |
|---|---|
| `move.test.ts › SIM-248.1 L1 lobby walk-in with a door: the pet fades in on its rest tile and stays there when the fade ends` | `presenceMove(null, { kind: "in", seat: null, who: pw }, lc())` → `walk.kind === "fade"`, `walk.path` = `[spawn]`, `walk.petFrom` = `rest`. `petFrame(walk, T + FADE_MS)` has `x/y/dx` = `rest`, pose `{ anim: "sit", dir: "s", frame: 0 }`, alpha 1. This equals `petRestFrame(atLobby(pw, spawn), offSeatRests([atLobby(pw, spawn)], lobbyGrid, {})[pw.seed])` in x, y, dx and pose (no jump). `petFrame(walk, T)` has alpha 0. AC1. |
| `move.test.ts › SIM-248.1 L2 lobby walk-out from home: the pet fades out from its rest tile with its owner` | `presenceMove(atLobby(pw, spawn), { kind: "out", seat: null, who: pw }, lc())` → fade, `petFrom` = `rest`; `petFrame(walk, T)` at `rest` with alpha 1, and alpha 0 at `T + FADE_MS`. AC2. |
| `move.test.ts › SIM-248.1 L3 lobby door walk (no free entry): walk-in ends with the pet on its rest tile; walk-out starts from it, one tile behind` | Grid `g` = `lobbyGrid` with `free` copied and every `entries` tile set to 0 (so `spawnTile` falls back to the free pool and `planWalk` returns a walk, `walk.ts:273-274`); `s2 = spawnTile(g, pw.seed)`, `r2 = petRestTile(atLobby(pw, s2), g, {}, [])`. In: `walk.kind === "walk"`, `petTo` = `r2`, `petNode(w, w.path.length - 1 + petBridge(w).length)` = `r2`, `petTailMs >= 0`. Out: `petFrom` = `r2`, `petNode(w, 1)` = `w.path[0]`, no `petTo`. If the grid does not yield a walk (path length < 2), pick another `seed` that does and say so in a comment. AC1, AC2 (D-4). |
| `move.test.ts › SIM-248.1 L4 a lobby walk-out from a stand rest away from home is unchanged: the pet leaves from its rest, one tile behind` | `presenceMove({ ...standing(5, 2), who: pw }, out, lc())` → `kind: "walk"`, `petFrom` = `petTileAt({ ...standing(5, 2), who: pw }, T, lobbyGrid, undefined, undefined)`, `petNode(w, 1)` = `w.path[0]`. Regression guard for the path that `lobbyPet` must not touch. AC2. |
| `move.test.ts › SIM-248.1 L5 no-door lobby: the owner's fade is unchanged; a pet fades on its rest tile` | `nd = { ...lobbyGrid, entries: [] }`, in and out from home: `walk` matches `planWalk(intent, nd, T, ctx.transition)` in `kind`, `mode`, `path`, `duration`, `startPose`, `endPose`, `hideSeat`; with `pw`, `petFrom` = `petRestTile(atLobby(pw, spawnTile(nd, pw.seed)!), nd, {}, [])`. AC3 (D-3). |
| `move.test.ts › SIM-248.1 L6 a lobby member without a pet: presenceMove returns planWalk's walk unchanged` | For `lw` (no pet), in and out from home, on `lobbyGrid`, on the no-door grid and on `g` from L3: the result `toEqual`s `{ ...atLobby(lw, s), walk: planWalk(intent, grid, T, transition, undefined).at(-1) }`; `"petFrom" in walk`, `"petTo" in walk` and `"petTailMs" in walk` are all false. Also once for `pet: "pet.butterfly"` (flying): no crash, and the owner fade is the same. AC3. |
| `move.test.ts › SIM-248.1 L7 seat in/out/move with a pet: presenceMove's planned walk equals planWalk's (no lobby stamp)` | Main `grid`, a pet owner on seat `a`/`b`, `rests = seatPetRests(...)` as in the existing GAME-041 cases (around lines 840-867): `presenceMove(null, in a)`, `presenceMove(atSeat("a", who), out a)` and `presenceMove(atSeat("a", who), move a→b)` → `walk` `toEqual`s `planWalk(intent, grid, T, transition, rests).at(-1)`. AC4. |
| `src/lib/sprites/placement.golden.test.ts` (unchanged) | AC4: passes, with no snapshot update. |

Regression set to keep green without edits: `move.test.ts` M1-M7 and the SIM-248 case, `walk.test.ts` (W1-W5 and the
seat pet cases), `pet-follow.test.ts`, `depth.test.ts`, `remote.test.ts`, `src/app/dev/roommap-lobby/page.test.tsx`,
`src/ui/copy/no-literals.test.ts`.

**The implementer runs the FULL `pnpm test` after its last commit** (not a filtered run) and records the totals in
impl-log. It also runs `pnpm format:check`, `pnpm typecheck && pnpm check:layers` and `pnpm build`. No DB test is
needed (no server change).

## Approach
1. **Helper in `move.ts`** (pure, next to `fadeOut`):
   ```ts
   /**
    * SIM-248.1: a lobby appearance or exit (PRE-16) carries the pet on its rest tile beside the spawn. A fade shows it
    * there with the owner's opacity; a door walk (no free entry) ends there on a walk-in and starts there on a walk-out.
    */
   function lobbyPet(w: ActiveWalk | null, home: Motion, c: Ctx): ActiveWalk | null {
     if (!w || !home.who.pet) return w;
     const rest = petRestTile(home, c.grid, c.pets?.rests, c.pets?.owners);
     if (!rest) return w;
     if (w.kind === "fade") return { ...w, petFrom: rest };
     return w.mode === "in" ? stampPet(w, null, rest) : stampPet(w, rest, null);
   }
   ```
   `home` is `fresh` (`atLobby(intent.who, spawn)`). `petRestTile` resolves it as a standing owner at the spawn facing
   `"s"` through `petRestOf` (`pet-follow.ts:20-23`, `109-112`), and it appends `home` to `owners` when it is not in the
   list yet (the newcomer on a walk-in).
2. **`planned()`** (`move.ts:429-432`):
   ```ts
   const planned = () => {
     const ws = planWalk(intent, c.grid, c.now, c.transition, c.pets?.rests);
     const w = ws.length ? ws[ws.length - 1] : null;
     return { ...fresh, walk: seat === null ? lobbyPet(w, fresh, c) : w };
   };
   ```
   Seat intents (`seat !== null`) return exactly what they return today (AC4). A lobby member without a pet returns
   `w` unchanged (AC3).
3. **Why no jump:** the fade's pet frame (`petFrame`, `pet-follow.ts:159-171`) is `{ rest, pose sit dir endPose.dir =
   "s" }`. Once the walk settles, the drawn rest frame (`petRestFrame`, `pet-follow.ts:116-126`) is the same tile and
   pose, from the same `offSeatRests` allocator. `depth.ts` `follow()` (`depth.ts:278-288`) already draws a fade's pet
   via `petFrame`, so it needs no change. A flying pet (the Butterfly) still returns early in `follow()`
   (`depth.ts:259-277`) and circles its owner's head with the owner's alpha, so `petFrom` is ignored for it.
4. **Demo** (`LobbyDemo.tsx`): add the `{"Check out the newest"}` button (D-5). Keep every existing fixture. If the
   fourth member's cat lands under its name label at the spawn (the open "pet behind a south-facing owner" question, out
   of scope), it is fine to change **only the demo fixture**: for example, which `PETS` index wears the ground pet, or
   a fifth `PETS` entry. Do not change product code to fix the demo, and log any fixture change in impl-log.
5. **GIFs** (`pnpm dev`, Playwright, `/dev/roommap-lobby`, zoom 2x, element clip around the canvas, at least 25 fps
   equivalent sampling, recording starts before the click):
   - `work/tickets/SIM-248.1/screenshots/walk-in-pet.gif`: click `Check in one more`. The newcomer and its ground pet
     fade in together at the door, and the pet stays on its tile after the fade (no pop). Keep about 1 s after the fade.
   - `work/tickets/SIM-248.1/screenshots/walk-out-pet.gif`: with the newcomer at home, click `Check out the newest`.
     The owner and its pet fade out together from the spawn and the rest tile.
   - Look at the frames before committing. The pet must be visible (not under a label or bubble). Link them in the PR
     body with `?raw=true` blob URLs and describe what each one shows.

CLAUDE.md rules: R1 (only lib code and a dev page change; `move.ts` imports lib only; `pnpm check:layers`), R2/R3/R6/R7
are not affected (no schema, config, server or route change), R4 (only the files above), R5 (L1-L7 and the full
`pnpm test`), D36 (no product UI copy; the dev label is a `{"…"}` literal).

## Specialist input used
None (fast lane, Size S, Gate none; no `consult-*.md`). The SIM-248 reviewer's FU-1 note was used as input.

## Assumptions
- The ticket's technical note ("walk-in ends with the pet up to two tiles off") describes the `planWalk` walk branch.
  In a door lobby that branch is not reached, because the spawn is a door entry tile (see *What the code does today*).
  The visible defect is the pop at the end of the fade-in and the vanish at the start of the fade-out. The plan fixes
  both, and it also stamps the rare walk branch (D-4).
- Owner order: on a walk-in the newcomer is appended to `c.pets.owners` by `petRestTile`. `RoomMap`'s `restOwners`
  (`RoomMap.tsx:316-318`) also lists the remote motions in insertion order, so the newcomer is last there too. The
  tile at the end of the fade and the drawn rest tile agree. Under heavy contention (several pets competing for the same
  free tile in a different order), a one-time shift is possible, the same as for SIM-248 in-room walks. This is accepted.
- Without `c.pets` (no pet context passed), `petRestTile` still allocates a lobby rest from the grid alone, which is
  correct for a lobby (it has no seat rests).
- Hotspots: no open ticket in `IN_PROGRESS`, `REVIEW` or `DONE` edits `move.ts`, `move.test.ts` or `LobbyDemo.tsx`
  (board: SIM-225, SIM-250 and BUG-043 are DONE and do not list these files). No rebase is expected.
- Estimated diff: about 20 lines of product code, about 15 lines of demo and about 150 lines of tests. One cycle.

## Blocking questions
None. Ming's no-stop instruction applies, and the defaults are recorded as D-1 to D-5.

## Split proposal
None.

## Follow-ups (not in this ticket, R4)
- `startWalks`/`planWalk` do not stamp lobby pets. They never receive lobby intents in the app (`splitIntents`), so
  this has no effect. If a future caller routes lobby intents there, move `lobbyPet` to a shared spot.
- Open UX question (Ming): a pet that rests behind a south-facing owner sits under the name label.
