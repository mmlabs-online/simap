Status: READY

# Plan — SIM-298: Standing spots: step into the Tết corner (PRE-17)

## Choices for Ming (gate: plan-approval)
No migration and no High path. Approving the plan accepts the defaults.

| # | Choice | Default | Alternative |
|---|---|---|---|
| G1 | Texts for the bamboo bench (the spec only fixes the Tết corner texts) | "Sit on the Tết bamboo bench", "The Tết bamboo bench is full", "Check in to this room to sit down". The names in these texts stay fixed when an Admin renames the item, for both scenes | Use the Admin's name, e.g. "The Góc Tết is full" |
| G2 | What a member sees when a colleague takes their place after 10 minutes | Nothing extra: their character is back at their seat (or the lobby entrance), as the spec says | Also a short line, "Someone else took your place in the Tết corner" (small extra work) |
| G3 | Big pets. The spec puts the pet in front of its owner. Many pets are as tall as a person or taller (Dino, Bell cat, Magician, Chibi girl...) and would hide their owner, also in the later picture | Small pets sit in front at the feet. Big pets stand half a step to the side, partly behind their owner, as on the bench | Every pet in front, as the spec says; big pets then cover their owner |
| G4 | Size: about 500 to 600 changed lines plus tests, over the 400-line guide | One PR | Two PRs, see *Split proposal* |

### Settled from the spec, no answer needed
| Question | Answer | Basis |
|---|---|---|
| May a displaced member step back in at once? | Yes, no waiting time. They cannot take back the place they just lost (its new holder is under 10 minutes). They get a free place, or another one held for more than 10 minutes | PRE-17 *Holding a spot* sets no pause |
| What is "held" after moving to another place of the same scene? | The 10 minutes start again: they count per place. The rule is aimed at people who left their computer (OQ-393), and someone who moves is there. Reloading, or going to the same place again, does not restart them | "held **a spot** for more than 10 minutes" |
| Exactly 10 minutes? | Not taken over; it must be more than 10 minutes | "more than 10 minutes" |
| Does someone already in the scene push others out? | No. Another place must be free for them to move to it | Takeover is for "the next member" |
| Clicks on the tall backdrop | The whole picture, backdrop included, counts as the scene. Seats, name tags, pets and other buttons behind it keep their own click. Plain floor behind it can still be reached with the arrow keys | Ticket scope "clicking anywhere on the scene"; PRE-09: a seat click always opens the seat |

## Scope summary
`docs/spec-v1.md:2688-2714` (PRE-17):
> "Every rule below holds for both scenes, with 'stands' read as 'sits', the scene's own name in the texts, and the pet resting
> as beside any sit spot (VIS-08) instead of at the owner's feet."
> "their character walks to the free standing spot with the shortest path (ties: the leftmost), stands and faces the viewer.
> Clicking a free spot itself goes to that spot. The scene is also one keyboard-operable, labelled control ('Step into the
> Tết corner'), and an arrow key steps onto a free spot as onto a sit spot."
> "activating it only shows 'Check in to this room to step in'."
> "(409 `spot_taken`): the client then tries the next free spot. No free spot: the character does not move and the text 'The
> Tết corner is full' shows. No path to a spot: the PRE-09 'can't reach' cue."
> "when no spot is free, the next member takes the longest-held such spot and the earlier holder's position is cleared. Under
> 10 minutes a spot is never taken over."
> "The pet comes along and sits at its owner's feet, on the owner's tile and drawn in front (there is no free tile behind); the
> Butterfly circles as usual (VIS-08). The browser computes it, no server call."

Also PRE-09 (`:2351-2366`, clearing and sit spots), PRE-16 (`:2659`, spawn tile), VIS-08 *Resting* (`:2975-2980`), D262, D264, D170.
Not here: Take photo (SIM-299), extra poses.

## Takeover: which consult is followed
**The server chooses (api consult), changed in two ways: the client asks for it explicitly, and there is no `scene_full` code.**

| Criterion | Server chooses, on request | Client picks with `heldMs` |
|---|---|---|
| Nobody moves when full | One request, one answer. The client walks only after a 200 | The client picks from old data, walks, may be refused, and may need several tries |
| Longest-held first, never under 10 minutes | Decided in one step on one clock | The server must re-check the pick anyway |
| Displaced member | Entry cleared; their tab goes home through the existing own-entry path | Same |
| Older clients (the bench is already live) | They never send the new field, so they never take over and never get a different tile | Same |
| Privacy (D78) | Hold time never leaves the server | Everyone in the room could read how long colleagues have stood there |

- **Why not `scene_full`:** an older tab handles only `spot_taken` (`CheckinPage.tsx:425`). With another code its character would
  stay drawn on a place someone else holds. It is not needed either: with `anySpot`, a 409 can only mean "full".
- **Why an explicit field:** without it, an older tab or an arrow step with a stale view could push someone out by accident,
  and would ignore the different tile in the answer.

**Protocol.** `POST /api/rooms/[id]/position` accepts an optional `anySpot: true` beside `x, y, sit`: "this place, or any place
of this scene".
1. The client sees a free place: it asks for the clicked or nearest one, without the field. 200: walk there.
2. 409: it asks once more with `anySpot`, for the next free place it sees, else the nearest one.
3. It sees no free place: it goes straight to `anySpot`.
4. Server with `anySpot`: the asked place if free; else another free one (leftmost); else the longest-held over 10 minutes
   (tie: leftmost), whose holder is cleared; else 409 `spot_taken` and nothing changes.
5. 200 returns the real tile and the client walks to **that** tile. A final 409 shows "full".

So a click costs at most two writes (limit: 5 per second), and the character stays where it is until the answer.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Clicking the scene walks to the free spot with the shortest path, standing and facing the viewer; clicking a free spot goes to that spot | `scene-spots.test.ts` (choice, tie, hit area), `move.test.ts` (pose), `RoomMap.test.tsx`; interactive dev demo |
| 2 | One member per spot (409, then the next free spot); all held under 10 minutes: "full" shows and nobody moves | `scene-hold.test.ts`, `positions.db.test.ts`, `usePositions.test.ts`; `RoomMap.test.tsx`: no motion before the answer nor after a final 409 |
| 3 | When full, a spot held more than 10 minutes goes to the next member, longest-held first; never under 10 minutes | `scene-hold.test.ts` at 600,000 and 600,001 ms; `positions.db.test.ts` for both scenes |
| 4 | Characters and pets draw in front of the backdrop; the pet sits at its owner's feet | `depth.test.ts`, `pet-follow.test.ts`; **look at** the demo screenshots (*Approach* 2) |
| 5 | Check-out, walking away, removing or moving the scene free the spot; members return to their seat or the lobby spawn tile | `positions.db.test.ts`, `move.test.ts`, `remote.test.ts` |
| 6 | Works by keyboard; a member not checked in to the room only sees "Check in to this room to step in" | `SceneOverlay.test.tsx`, `RoomMap.test.tsx`; Tab, Enter and Space in the demo; no request is sent |

## Ming verification after merge
- Two real members in one seat room and one lobby: step in, see each other within about a second, leave, check out.
- Four members, or three who stay 10 minutes: the fourth takes the longest-held place.
- On a phone: tap the backdrop, tap a place, and pan without moving.

## Files to create / modify
No file matches a High path.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/sit-spots.ts` | `SitRule` and `SitSpot` get optional `pose: "stand"`; `SitSpot` gets optional `scene: true` (from `isSceneKey`); rule `[SCENE_TET_KEY]: { dir: "s", pose: "stand" }` | AC1 | No |
| `src/lib/sprites/walk-path.ts` | `walkTarget` (`:175-179`) returns `sit.pose ?? "sit"` | AC1 | No |
| `src/lib/sprites/move.ts` | `Rest` of kind `sit` gets optional `pose: "stand"`; use it in `seatPose` (`:101`), `go` (`:257-289`), `motionFrame` (`:374`); `revalidate` (`:385`) refreshes `dir` and `pose` from the grid; export `currentTile(m, grid, now)` (the start of `origin`) | AC1, AC5 | No |
| `src/lib/sprites/remote.ts` | Unreachable fallback (`:97-102`) carries the pose | Others' characters | No |
| `src/lib/sprites/pet-follow.ts` | Standing spot: rest on the owner's tile, outside the shared tile allocation; never asleep (`:78`); optional `front` on `PetTile` / `PetFrame`, also for the walk's last step (`petFrame`) | AC4 | No |
| `src/lib/sprites/pet.ts` | Optional `front` on `PetRest` | AC4 | No |
| `src/lib/sprites/depth.ts` | `followPetPainter`: a `front` pet with a small cell sorts at owner line + 0.5, a big one stays behind (G3) | AC4 | No |
| `src/lib/sprites/scene-spots.ts` | New, pure: scene rectangle, hit test, spot choice, `sceneSpotOf` | AC1, AC2, AC6 | No |
| `src/lib/realtime/scene-hold.ts` | New, pure: `HOLD_LIMIT_MS = 600_000`, `decideSceneSpot` | AC2, AC3 | No |
| `src/lib/validate/position.ts` | Optional `anySpot`, only `true`, only with `sit: true` | Input boundary | No |
| `src/server/realtime/positions.ts` | `heldSince` on `PositionEntry` | AC3 | No |
| `src/server/positions/positions.ts` | Keep or set `heldSince`; `anySpot` branch | AC2, AC3 | No |
| `src/lib/realtime/position-queue.ts` | Optional `ask: "spot" \| "any"` on a move write | Ask before walking | No |
| `src/ui/checkin/positions-api.ts` | Send `anySpot`; return the stored position | AC2, AC3 | No |
| `src/ui/checkin/usePositions.ts` | `ask()` and its answers, see *Approach* 5 | AC2 | No |
| `src/ui/checkin/CheckinPage.tsx` | `onAsk` in the `move` props (`:751-770`); route answers to the map handle (`:422-430`) | Wiring | No |
| `src/lib/sprites/move-input.ts` | `MoveHandle`: `sceneAccepted(tile)`, `sceneRefused(spot, any, code)` | Wiring | No |
| `src/ui/roomlayout/ownMove.ts` | `enter(tile)`: walk to an accepted place without writing it again | AC1, AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` | Scene click before the tile action; overlay; handle methods; scene branch in `spotTaken` | AC1, AC2, AC6 | No |
| `src/ui/roomlayout/SceneOverlay.tsx` | New: keyboard control and message bubble | AC2, AC6 | No |
| `src/ui/copy/scene.ts` | New: texts per scene key (D36) | AC2, AC6 | No |
| `src/app/dev/tet-scene/StandDemo.tsx` | New: static rooms and one interactive room on the real `RoomMap` | *Approach* 2, screenshots | No |
| `src/app/dev/tet-scene/TetSceneDemo.tsx` | Render `StandDemo` | Same | No |
| `docs/spec-v1.md` | PRE-17: bench texts (G1) and big pets (G3), as approved; one changelog row | Spec stays the source of truth | No |
| Test files in *Tests to write* | | R5 | No |
| `work/tickets/SIM-298/screenshots/*` | PNGs and one GIF of stepping in | UI PR rule | No |

No change: `placement.ts` (the scene's depth line is already under its front row), the error code list, `position-hold.ts`,
`own-entry.ts`, the position route, `keys.json`, the atlas.

## Data model / migration
None. `heldSince` lives in server memory with the position and is lost on restart, like the position itself.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/position` | `{ x, y, sit?, anySpot?: true }` or `{ reset: true }` | Unchanged shape. With `anySpot`, `position` may be another tile of the scene | Unchanged: 400, 404, 409 `not_checked_in` / `spot_taken`, 422, 429 | Unchanged: own position, active check-in in the room |
| GET | `/api/rooms/[id]/positions` | - | Unchanged: `memberId, x, y, sit`; no hold time | Unchanged | Unchanged |

`sit: true` now means "holds a place"; the pose comes from the library rule on each client. `anySpot` on a tile that is not a
scene place has no effect.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `sit-spots.test.ts` › `scene.tet` gives three front-row spots, `s`, stand, scene; bench: scene, sit; sofa and chair unchanged | AC1 |
| `walk-path.test.ts` › pose per spot; back row blocked; middle spot reached only from the front | AC1 |
| `move.test.ts` › click and arrow step end standing facing `s`, no sit transition; sofa unchanged; `revalidate` when the scene moves, goes, or the other scene takes the same tile; seat and lobby home | AC1, AC5 |
| `remote.test.ts` › another member stands on the spot, also when first seen there; no target: seat or spawn | AC1, AC5 |
| `pet-follow.test.ts` › pet on the owner's tile, reserves no tile, never sleeps; walk ends there without a jump; bench and Butterfly unchanged | AC4 |
| `depth.test.ts` › backdrop < owner < small pet; big pet < owner; person behind the scene is masked; three neighbours | AC4, G3 |
| `scene-spots.test.ts` › rectangle with 64 px headroom, clipped at the room top; no scene; hit on a free spot, a taken spot, the backdrop, the row below; shortest path, leftmost tie; refused spots skipped; unreachable; already there; hop | AC1, AC2 |
| `scene-hold.test.ts` › exactly 600,000 ms no, 600,001 yes; oldest wins, tie leftmost; asked spot free; another free: nobody cleared; stale holder is free; requester already in the scene clears nobody | AC2, AC3 |
| `validate/position.test.ts` › `anySpot: true` accepted; `false`, non-boolean, without `sit: true`, or with `reset` refused | Boundary |
| `positions.db.test.ts` › three stand; without `anySpot` a held spot is 409 however long; full and young: 409, store unchanged; takeover clears the oldest and returns its tile; two takers at once get different places or one 409; displaced member takes another old place, not the one lost; same-tile re-post and layout re-check keep `heldSince`; leaving, hopping or a new check-in restarts it; bench yes, sofa and `chair.public` never; checked-out holder counts as free; scene removed or moved; lobby; other org unaffected; GET has no `heldSince`; standing tile with `sit: false` is 422 | AC2, AC3, AC5, R6 |
| `position/route.test.ts` › `anySpot` reaches the service; 429 before it, nothing changes | R7 |
| `positions-api.test.ts` › body with and without `anySpot`; returned position; malformed answer | Wire |
| `usePositions.test.ts` › accepted ask acknowledges the **returned** tile (no foreign adoption after); newer move wins over the answer; refused ask re-sends an unsent earlier destination; 429 | AC2 |
| `ownMove.test.ts` › `enter` walks once without writing, also while the old holder still shows there; unreachable: placed at once; reduced motion | AC1, AC3 |
| `SceneOverlay.test.tsx` › label per scene, native button, status text, repeated message announced again | AC6 |
| `RoomMap.test.tsx` › click, Enter and Space ask once; no walk before the answer; 409 then second ask; final 409 shows "full"; not checked in: text and no ask; seat button behind the backdrop keeps its click; no control without a scene or on the room page | AC1, AC2, AC6 |

## Approach
1. Rebase on `origin/main`. Pose first: `sit-spots.ts`, `walk-path.ts`, `move.ts`, `remote.ts` and their tests. Keep
   `rest.kind: "sit"` and `sit: true`; only the pose differs.
2. **Render and look before building the rest.** Add a first version of the pet rest and `StandDemo.tsx` (pattern:
   `BenchDemo.tsx`, real `RoomMap`, `positions` with `sit: true`). Show three standing members side by side with pets at their
   feet, in a walled room and a lobby:
   - pets: small (`pet.shiba`, `pet.cat_orange`), as tall as a person (Dino), taller (`pet.magician`), and the Butterfly;
   - headwear `khan-man` and `khan-dong`; Vietnamese names; one member seated behind the backdrop.
   - Take 1x and 2x screenshots and **open them**. Check: faces and outfits visible, each pet clearly belongs to its owner, no
     pet over a neighbour's face, everyone in front of the backdrop, pets in front as G3 says.
   - Compare small pets centred (`dx: 0`) and 8 px aside (`dx: 8`, still inside the tile); start with 8. Big pets: 8 px aside,
     behind the owner. "Big" = the pet's `sit` frame is taller than 16 px in the manifest, not a list of names.
   - Record what was seen and chosen in `impl-log.md`. If neither variant is acceptable, stop and report; do not invent a
     third rule.
3. Pure logic (R1, lib only): `scene-spots.ts`, `scene-hold.ts`, the validator.
   - Rectangle: rotated footprint (pattern `xidach.ts:11-19`) plus 64 px above, clipped to the map.
   - Click order: an existing control (`insideControl`), a free place, anywhere else in the rectangle, the normal tile action.
     A taken place counts as "anywhere else". Already on a place (or walking to one): only a click on another free place acts.
   - Paths start at `currentTile`, not at the start of the running walk.
   - No reachable place, free or held: the "can't reach" cue and no request.
4. Server:
   - `heldSince` is kept only when member, room, tile, `sit` and presence stamp are all the same (`samePresence`); otherwise
     `now`. Both spreads (`positions.ts:195`, `:285`) already keep it. Never return or log it.
   - With `anySpot`, load `fresh` when any other member holds a place in the room, not only the asked tile (`:161-169`), so
     people who checked out never make the scene look full.
   - Decide after the layout re-check (`:189-197`), in the same block without `await`. Clear the holder, store the requester
     and send one `positions` signal. No new 401/403 (R7), no new query on org data (R6).
5. Client, ask before walking:
   - `ask(tile, any)` uses the same queue; the newest write still wins. On 200, `ack` is the **returned** tile, then
     `sceneAccepted` runs unless a newer write is queued. The page tells the pet battle with `moved(at, true)`.
   - An ask can replace a queued, unsent destination. Remember the last wanted destination; when an ask is finally refused and
     nothing newer is queued, send it again, so the server does not keep an older position. An ordinary refusal forgets it.
   - `enter(tile)` ignores `takenSitSpots`: a displaced holder can still show on the tile for a moment (`position-hold.ts`). If
     there is no path to the returned tile, place the character there at once, as `remote.ts` does for viewers.
   - A refusal other than `spot_taken` shows the "can't reach" cue; nobody moves.
   - Arrow steps stay immediate, as on a sofa. If refused, keep today's step back, then ask for the next place.
6. Overlay:
   - `SceneOverlay` is a native `<button>` over the rectangle, before `SeatOverlay`, with `pointer-events-none`, so mouse and
     touch reach the map with their coordinates while Enter and Space still work.
   - The stage's `onClick` is attached whenever a check-in map has a scene. Without `move`, a scene click only shows the
     check-in text; every other click does nothing, as today.
   - Messages: a visible bubble over the scene for about 3 s, readable at 390 px and inside the map, plus one always-mounted
     `role="status"`. Do not reuse `MoveCue`: its text is only for screen readers.
7. Interactive demo room with a fake `onAsk` (free, refused once, full). Screenshots: both scenes, room and lobby, "full", the
   check-in text, 390 px; a GIF of stepping in. No real sign-in is available: say so in the PR.
8. All Checks, plus `pnpm test:db` on a local database.

**Signal for SIM-299.** This ticket needs "is my character on, or walking to, a scene place" for the "already there" rule, so
`scene-spots.ts` exports `sceneSpotOf(motion, grid): Tile | null`. "At rest" is that plus `motion.walk === null`. No callback or
prop is added for SIM-299.

## Specialist input used
- `consult-api-platform-engineer.md`: adopted server choice, `heldSince`, the synchronous takeover, the stale-holder check,
  the walk after the answer and the DB cases. Changed: takeover only with `anySpot`; a free place is given instead of a 409 when
  `anySpot` is set. Rejected: `scene_full` (older tabs).
- `consult-frontend-developer.md`: adopted the pose field, pet at the feet, hit order, `pointer-events-none` button, copy file
  and the early look. Rejected: `heldMs` and the client's pick (see above), `list.scene` in `placement.ts` (a pure helper avoids
  the file SIM-295 edits). Corrected: 64 px of headroom is 2 tiles, not 4.

## Assumptions
- **Older tab during the rollout** (read from the code, not run): places of `scene.tet` are blocked in its map, so it shows a
  standing colleague at their seat or the lobby spawn tile. On the bench it works as today. A reload fixes it.
- **New tab on the older server** (rollback): `anySpot` is an unknown key and gives 400. The cue shows and nobody moves.
- After a takeover, viewers may see both characters on the place until the next presence answer.
- An Admin who swaps one kind of place for another under someone keeps that person's time, because they stayed on the tile.
- The scene rectangle includes transparent corners of the art, and stays the same with custom art.
- Hotspots: SIM-295 (BACKLOG) edits `RoomMap.tsx` and `CheckinPage.tsx`; do not build it at the same time. SIM-287 is already
  merged. SIM-301 (PLANNING) touches tug art only. SIM-299 builds on this ticket.

## Blocking questions
None. G1 to G4 have defaults and are confirmed by the plan approval.

## Split proposal
The estimate is over the 400-line guide. The plan covers the whole ticket (G4): without the takeover, three people who leave
their computers block the scene all day, which OQ-393 was decided to prevent. If Ming prefers two PRs:
1. SIM-298: standing, pets, click, keyboard, texts, 409 and the next free place, leaving (AC1, AC2, AC4 to AC6).
2. SIM-298.1: `heldSince`, `anySpot` and the 10-minute takeover for both scenes (AC3). Both must be live before Tết.
