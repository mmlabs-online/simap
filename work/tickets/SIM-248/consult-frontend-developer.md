# Consult — frontend-developer (SIM-248)

**Findings**
- The pet look is the only missing input. `Who` (src/lib/sprites/walk.ts:32) already has `pet?`. `lobbyWho` (src/lib/presence/home.ts:26) sets only `seed`, `look` and `character`, and its doc says "never a pet (Q4)".
- Seat rooms resolve the pet in src/server/layout/layout.ts:247 as `petOfStored(s.pixel_look_v2, lookOpts)`.
- src/server/presence/read.ts already selects `m.pixel_look_v2` and reads `lookOpts` when a seatless row exists, so `pet` can be added in the same spread as `character`: `petOfStored(r.pixel_look_v2, lookOpts)`.
- The lobby member is already org-scoped through `orgQuery` and `m.org_id`, so R6 needs nothing extra.
- Rest tile, the real gap:
  - A lobby motion at home is `atLobby(who, spawn)` (move.ts:72) with `seatId:null`, `rest:{kind:"seat"}` and `spawn`.
  - `petRestTile` (pet-follow.ts:102) returns null for `rest.kind==="seat" && seatId===null`.
  - `petRestFrame` returns null for `rest.kind==="seat"`.
  - `offSeatRests` and the RoomMap `restOwners` filter (RoomMap.tsx:315) both skip `rest.kind==="seat"`.
  - So a lobby character at home never gets a pet, and its walk starts and ends with no pet tile.
- Follow for walking characters:
  - Seated members who walk off-seat already have pets that follow. `stampPet` and `petFrame` in move.ts and depth.ts do this, keyed by `who.seed`, and `follow()` in depth.ts:255 draws them.
  - Lobby walks go through the same `useWalks`, own and remote movers, and `walks` pipeline, keyed by member id (`who.seed`). Once `who.pet` is set and the start and end pet tiles are non-null, follow should work as it does today.
  - `offSeatRests` keys by `who.seed`, which equals the member id, so the keying already fits lobby members.
  - A lobby character standing off home already has `rest.kind==="stand"` and is handled today.
- The rest tile near the character comes from `offSeatRests`. A standing owner's pet tries behind, then left, then right, and falls back to an 8 px overlap. A lobby member at home should use this same path with `tile = spawn` and `dir = "s"`. I did not find the dir `atLobby` faces, so `"s"` is an assumption.
- Reduced motion: flying pets are drawn still (WalkLayer `reduced`). Standing pets are painted by `followPetPainter` through `petRestFrame` as a static `sit` frame. The static (non-idle) path and its click boxes live in `staticPetTargets`. Sleep applies only to `rest.kind==="sit"` owners (`offSeatSleepers`), so lobby pets never sleep.
- Golden snapshot: `placement.golden.test.ts` exercises `buildDrawList` over seat views. All planned changes sit outside it, in pet-follow.ts, home.ts, read.ts, types.ts and RoomMap. `seatPetRests` and `buildDrawList` stay untouched, so the golden is unchanged.
- Demo: `/dev/roommap-lobby` (src/app/dev/roommap-lobby/LobbyDemo.tsx:26) builds `who: { seed: id, look: null }`. It needs `pet: "pet.<key>"` on a couple of members. Pets draw only with `pets: presenceView !== undefined`, so the existing presence view qualifies. The existing page.test.tsx should keep passing.

**Recommendations** (acceptance criteria 1 to 4)
1. Types and server (AC4): add `pet?: string | null` to `RoomPresenceMember` in src/lib/presence/types.ts. In read.ts, set `pet` for seatless rows when `lookOpts` is available, and omit it when null. Older answers lack the field and work as before.
2. `lobbyWho` (AC1, AC2): add `...(m.pet ? { pet: m.pet } : {})` and update its doc comment.
3. Normalise the home rest in pet-follow.ts with one helper, `effectiveRest(m)`. It returns `{kind:"stand", tile:m.spawn, dir:"s"}` when `m.seatId===null && rest.kind==="seat" && m.spawn`, and `m.rest` otherwise. Use it in:
   - `petRestTile`: when `rest` is seat and `seatId` is null, compute `offSeatRests` with the normalised owner instead of returning null.
   - `petRestFrame`: use `effectiveRest`.
   - The RoomMap `restOwners` filter and `ownersKey`: map lobby-home motions through `effectiveRest` so the allocation includes them. `PetOwner` is `Pick<Motion,"who"|"rest">`, so pass `{who, rest: effectiveRest(m)}`.
   - depth.ts:280 and :287: pass the normalised motion so a still lobby pet is drawn.
4. `uploadedRefsOf` (RoomMap.tsx:258): include `lobby` pets in the second argument so uploaded pet sheets load for lobby members.
5. Tests (R5): add Vitest cases in pet-follow.test.ts for lobby-home `petRestTile`, `petRestFrame` and `offSeatRests`. Add a case in move.test.ts and remote.test.ts: a lobby walk with a pet has a non-null `petFrom` and end tile. Add a `lobbyWho` pet case, and a read.ts unit or DB test that checks `pet` is present only on seatless rows. Run the golden test unchanged.
6. Demo and screenshots: give 2 or 3 fixture members in LobbyDemo pets (a walking cat, a standing shiba, and one flier or a member with none). Take Playwright screenshots under `work/tickets/SIM-248/screenshots/`, with a GIF of the follow. Link them with `?raw=true`.

**Risks**
- A lobby pet's overlap with spawn-tile neighbours: spawn tiles are allocated per member, so the 3-tile pet order may collide with another member's spawn tile or a character. `offSeatRests` reserves only seat-rest tiles, not other characters' tiles. Pets of different owners are separated, but a pet can share a tile with another character. This is acceptable for standing pets and matches existing off-seat behaviour.
- `petRestTile` is used in `move.ts` walk planning (lines 199, 200, 323, 468). Changing its lobby-seat branch changes every lobby walk's pet endpoints. The `owners` list must include lobby motions, or the walk-end tile will disagree with the drawn rest tile. The RoomMap `getPetOwners` ref feeds this, so confirm lobby motions are in it.
- `Motion` rest state for a lobby member who walks and returns home is `{kind:"seat"}` again, so the normalisation must apply on every read and not be stored.
- The roster lookup for `lookOpts` already runs only for seatless rows. Adding the pet adds no query.

**Open questions (defaults)**
- Dir for the lobby pet's owner at home: default `"s"` (facing the viewer). Check `atLobby` and the spawn facing before coding.
- Should lobby pets sleep? Default no, since only seated and sitting owners sleep.
- The Q4 comment in `lobbyWho` says no pet. Default: update it to reference SIM-248, since the ticket overrides the earlier deferral.
