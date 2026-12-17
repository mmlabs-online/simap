## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| `src/lib/presence/types.ts` | optional `pet?` on `RoomPresenceMember` (AC4) |
| `src/server/presence/read.ts` | seatless rows carry `pet` via `petOfStored` (new `lobbyLook` helper); no SQL change |
| `src/lib/presence/home.ts` | `lobbyWho` keeps a valid pet (`isPetDrawKey`); comment updated |
| `src/lib/sprites/pet-follow.ts` | `petRestOf` helper; used by `offSeatRests`, `petRestTile`, `petRestFrame`; `PetOwner` widened |
| `src/ui/roomlayout/RoomMap.tsx` | lobby pets in `uploadedRefsOf`; `restOwners` and `ownersKey` use `petRestOf` |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | pet fixtures (cat, Butterfly, shiba) for screenshots |
| `src/server/presence/lobby-read.db.test.ts`, `src/lib/presence/home.test.ts`, `src/lib/sprites/pet-follow.test.ts`, `move.test.ts`, `depth.test.ts` | tests listed in the plan |
| `work/tickets/SIM-248/screenshots/*` | PR screenshots and GIF |

### Tests added / changed
- lobby-read.db.test.ts › L14 (new), L2 (extended)
- home.test.ts › H4 (renamed), H6
- pet-follow.test.ts › 4 cases in "SIM-248 lobby home pet rest"
- move.test.ts › SIM-248 lobby walk from spawn and back carries the pet
- depth.test.ts › SIM-248 remote lobby character at home draws its pet; Butterfly circles

### Checks (actual output summary)
- typecheck: clean; check:layers: no violations
- format:check: all files formatted
- test:db (lobby-read.db.test.ts, local Postgres 16): 15 passed
- test (full): Tests 10819 passed | 7 skipped (10826); golden snapshot unchanged (no snapshot file in the diff)
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- FU-1 (plan): stamp lobby door walk-in/out with the pet's rest tile.
- Demo: a pet resting behind a standing lobby member sits under the name label and bubble, so the cat of member 1 and the shiba of member 3 are mostly hidden in the screenshots; the Butterfly is clearly visible.

### Scope self-check
- Could the diff be smaller? No.

## Rework (attempt 2) — 2026-12-17

Fixes review Issue 1 (screenshots) and two of the three nits. Product code unchanged.

### Files touched
| File | Required because |
|---|---|
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` | fixture: three members start in the room (cat, Butterfly, shiba), four wear a pet; `positions` puts the cat owner below the sofa (6,5), the shiba owner below the plant (8,1) and the Butterfly owner on open floor (3,3), so no pet sits under a label or bubble; doc comment re-wrapped (nit) |
| `src/lib/sprites/pet-follow.test.ts` | nit: the seat-rest assertion now compares `petRestTile(atSeat("a", who), …)` with `seatRestTile(rests, "a")` (imported from `./walk`) |
| `work/tickets/SIM-248/screenshots/*` | old files deleted; new set below |

### Screenshots (all looked at before commit)
- `lobby-pets.png` (2x, canvas crop): three members inside the canvas; the cat beside Nguyen Thi Hang, the shiba beside Le Hoang Minh, the Butterfly beside Tran Duc Anh. No pet is under a label or bubble.
- `lobby-butterfly-zoom.png` (deviceScaleFactor 4, crop): the Butterfly (blue and brown wings) beside its owner's head.
- `lobby-pet-walk.gif` (40 frames, recorded from just before clicking "Check out"): the cat owner walks from below the sofa toward the door with the cat one tile behind, then both leave. Walk-in is not used: a lobby walk-in is one tile from the door and the pet is not stamped there (FU-1).

### Nits
- Done: the self-comparing assertion; the doc comment wrap.
- Not done: `RoomMap.tsx` import order (`petRestOf`), because the rework scope says product code stays as it is. Cosmetic.

### Checks
See the final run recorded in the hand-off message (format:check, typecheck, check:layers, full pnpm test).
