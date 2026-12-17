# Consult — frontend-developer (SIM-229.1)

## Findings

- The client is seat-keyed from the data layer to the canvas. `Motion.seatId` (`src/lib/sprites/move.ts`) is both the identity and the home spot: `atSeat`, `origin`, `go`, `revalidate`, `presenceMove` and `seatPose` all read `grid.spots[m.seatId]`. A motion with no spot returns null or "invalid", so a lobby member cannot be a Motion today.
- `src/lib/sprites/remote.ts` keys `reconcile`, `presenceRemote`, `remoteHiddenSeats` and `positionsBySeat` by seatId and takes `SeatedMember[]`.
- `src/lib/sprites/walk.ts` has `Intent {in|out|move}` with a `seat` field, `present()` is built from `Presence` and `Views` keyed by seat, and `planWalk` uses `pathFromDoor(grid, seat)`.
- `emotes.ts` and `bubbles.ts` map `memberId` to `seatId`, filtered by `seatIds`. `own-entry.ts` `ownPosition` finds the member by `ownSeatId`.
- `idle.ts` and `placement.ts` (`IdleSeat`, `seatPetRests`) work per seat. Pets, depth, `follow` and `pet-*` are all seat-keyed (hundreds of references).
- `src/ui/checkin/CheckinPage.tsx` line 322 does `members.filter(isSeated)` (the "until SIM-229.1" comment is at 318). Line 421 calls `positionsBySeat(..., my?.seatId)`. The same file keys `memberKey`, `statusBySeat`, `seatPresenceMap` and the emote/bubble maps by seat. `src/ui/checkin/useFindColleague.ts:47` also filters with `isSeated`.
- `ownMove.ts` assumes `ownSeatId`. `CheckinPage` line 597 only enables steering `if my.seatId !== null`.
- `src/lib/presence/spawn.ts` (`spawnTile`): `fnv1a(memberId) % pool` over free door entries, else free tiles in row-major order. It does no collision handling, so two members can hash to the same tile.
- The server uses `spawnTile` only in `src/server/lottery/near.ts` and `src/server/presence/spawn.ts` (the `lobbySpawn` check-in guard).
- `walkTarget` and `pathTo` take `ownSeatId` and look it up in `grid.spots`. A lobby has no seats, so the lookup simply returns undefined.

## Recommendations

**1. Re-key by memberId, not by an optional seatId.** Use `memberId` as the identity key for all motion maps, and keep `seatId` only as an optional home.
- In `move.ts`: `Motion = { memberId: string; seatId: string | null; ... }`. Add `atSpawn(memberId, who, spawn)` and a `home(m, grid)` helper that returns `grid.spots[seatId]` for a seated member, else `spawnTile` (the tile is derived, never stored).
- Make a `{kind:"seat"}` rest mean "at home". For a lobby, draw it as `stand` at the spawn tile.
- Go through `origin`, `go`, `seatPose`, `revalidate`, `presenceMove`, `isAway`, `ownHiddenSeat` and `seatLook`. Replace `spot` with `home(...)`. When `seatId` is null: `isAway` is false, `ownHiddenSeat` and `seatLook` are null, and the `intent.kind === "seat"` intent is refused.
- In `remote.ts`: rename `positionsBySeat` to `positionsByMember`. Key `reconcile` input, `present` and `known` by memberId, and drop the `SeatedMember` type. `remoteHiddenSeats` should return only the seatIds of motions with a seat.
- In `walk.ts`: `Intent` gets `memberId` and optional `seat`. `present()` builds from the members list instead of seat views. Add a lobby `planWalk` branch that starts from `grid.entries` to the spawn tile (use `findPath(grid, grid.entries, spawn)`). Walk-out starts at the current position, as `presenceMove` does today. Reduced motion draws it standing.
- `emotes.ts`, `bubbles.ts`, `own-entry.ts`: key the result maps by memberId. Drop the `seatIds` filter and use a "member is drawn" set instead. `ownPosition(positions, ownMemberId)`. Pass the own memberId (available from `MyPresence`/auth) in place of `ownSeatId`.
- `CheckinPage.tsx`: stop filtering with `isSeated` and pass `RoomPresenceMember[]`. `seatPresenceMap` stays seat-only, filtering internally with `isSeated`. Add a separate `lobbyMembers` draw list (spawn tile or position) that feeds `WalkLayer.remote` or a new idle list.
- `WalkLayer.tsx`: key by memberId (`remoteWalkKey`, `petTargets`, followers). Mirror this in `RoomMap.tsx` and `SeatOverlay.tsx`.
- Do this in two steps: (a) a mechanical seat-to-member re-key with seated behaviour unchanged, golden snapshot untouched; (b) lobby behaviour on top.
- Hide "Back to my seat" and the open tag when `my.seatId === null`. "Reset" calls `spawnTile`. Copy goes in `src/ui/copy/` (for example `movementCopy`, and a `lobby` label).
- Online tab (`whos-here.ts`) and `useFindColleague`: when `seatCode` is null, show the lobby copy, using the room name if available. Update `src/lib/find-colleague.ts` types.

**2. Tests.**
- Golden: `placement.golden.test.ts` covers `buildDrawList` over seated layouts. Run it unchanged after step (a) as the gate. If the pets or depth keys change, document the reason in the snapshot update, and keep the draw ops byte-identical otherwise.
- New Vitest cases:
  - `spawnTile` stays in sync: a shared fixture asserts the same tile on client and server.
  - Two memberIds with different hashes get different tiles.
  - Seatless `reconcile` and `presenceRemote` with a lobby grid: door walk-in, walk-out from the current position, reduced motion.
  - Re-key regression: emotes, bubbles and own-entry follow a memberId across a room move (the motion is dropped from room A and appears in room B).
  - `isAway`, `seatLook` and `ownHiddenSeat` are null for a null seat.
  - `whos-here` and `find-colleague` show "Lobby".
- Manual: dev check-in in a lobby with two seatless members, plus a move between rooms.

## Risks

- The change spans roughly 90 files that mention seatId, so use the two-step order above. Keep pet and depth code seat-keyed through an adapter where possible, to limit the blast radius.
- `spawnTile` can put two members on the same tile (hash collision). The AC says "different spawn tiles, matching the server's pick". A collision-free pick would have to change the shared function.
- `MAX_WALKERS`, own-motion `#own` ids, and `splitIntents` (by seed or seat) must switch to memberId, or a move between rooms with the same seed could mis-route.
- Pets of lobby members: `petRestTile` and `seatPetRests` assume a seat.
- A layout change that removes the spawn tile leaves the member with no draw position (`spawnTile` null).

## Open questions (suggested defaults)

1. Spawn collisions: keep the pure hash (matches the server exactly) and test with fixed ids. Collision handling comes in a follow-up, because the server has no occupancy check. Default: keep as is.
2. Lobby members' pets: draw them as off-seat rests via the `offSeat` allocator. Default: yes, if cheap; otherwise a follow-up.
3. Where is `ownMemberId` available on the check-in page? Default: use `members` (the row matching the session) or the auth identity.
4. Lobby member with no free spawn tile: draw nothing and log nothing. Default: skip silently, as the server blocks check-in with `lobby_no_space`.
