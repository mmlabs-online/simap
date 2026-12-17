# Consult — frontend-developer (SIM-229.3)

SIM-229.3 consult (frontend). I read the ticket, plan §Split proposal / B1–B5, and a sample of main. I did not re-read the earlier consult files.

## Findings
1. **walk.ts is still seat-keyed.** `Baseline.presence` is `seat → SeatPresence`. `Intent` is `in|out|move` with a string `seat`. `present()` keys `seat|seed`, and `diffPresence` matches a move by `who.seed`. Seatless members never enter this diff. Only remote.ts, bubbles and own-entry were re-keyed in 229.1. So Slice B's "Baseline diffs a member roster" is a real rewrite of the walk baseline. It is not a small change.
2. **spawnTile is already shared.** `src/lib/presence/spawn.ts` takes `Pick<WalkGrid, "w"|"h"|"entries"|"free">` plus `memberId`. It uses the door entries that are free, else any free tile row-major, picked by `fnv1a(id) % pool.length`. Client parity then depends only on building the same `WalkGrid` (layout, catalog items including hidden ones, seat shapes). `walkGrid` in `src/lib/sprites/walk-path.ts` exists, and `BusyRoomDemo` already uses it.
3. **move.ts reads `g.spots[m.seatId]` at lines 66, 110, 200, 335 and 339.** `ownSeatId: m.seatId` is at 214, and `isAway`/`ownHiddenSeat` return `m.seatId` at 302. All of these must go through one `homeTile(m, grid)`. `revalidate` (335–339) returns null without a spot and falls back to `atSeat`. It needs a lobby counterpart, `atHome`, standing at the spawn tile.
4. **remote.ts `kept(m)`** (`rest.kind !== "seat" || walk`) drops a seat-resting motion because the static layer draws it. A lobby member has no static layer, so `kept` must be true for a null-seat motion. Otherwise lobby characters vanish.
5. **Focus is DOM-based and seat-only.** `RoomMap` focuses via `focusSeat {code, n, flash}` and `[data-map-seat="code"]` (RoomMap.tsx 595–613). A lobby character has no seat element. CheckinPage 287–289 holds the placeholder "centring comes with SIM-229.3". `FollowTags` takes the tag position from the motion. So the focus helper for a lobby should be keyed by `memberId` and resolved from the motion's current pixel position. It should either scroll or centre the map viewport, or focus the character's tag element if the tag is rendered as a button.
6. **Dev pages.** `/dev/roommap` (`RoomMapDemo.tsx`) renders the real `RoomMap` with `DEMO_LAYOUT`, `DEMO_VIEWS` and `DEMO_DEVICES` from `src/app/dev/roommap/fixture.ts`. It has no presence or motions. It is dev-only (`NODE_ENV === "development"`) and carries `DEMO_FIXTURE_MARKER`. `/dev/roommap-busy` uses `WalkLayer` plus `atSeat` motions, `walkGrid` and `paintRoom` directly, with `busy-fixture.ts`. It is not RoomMap.

## Recommendations
- **Motion and home (B1).**
  - Make `Motion.seatId: string | null`. Add `lobbyAt(memberId, who)` and `homeTile(m, grid)`. Put `homeOf(member, grid)` in `src/lib/presence/home.ts`, returning null when `spawnTile` is null or the items have not loaded. Keep `spawnTile` untouched.
  - Parity test: build the grid from the same inputs as `src/server/presence/spawn.ts` and assert equal tiles. Add a two-ids-two-tiles case with a fixed grid and ids chosen to hash apart.
  - Do not draw lobby members until the catalog items have loaded (`items === undefined`).
- **Walk (B2).**
  - Rather than reshaping `Baseline`, add a parallel lobby roster in the baseline: `lobby: Record<memberId, Who>`. Make `Intent` carry `seat: string | null` with a `memberId`. Diff by `memberId`, with `seat|null` as the position. A seat→lobby or lobby→seat move is then one `move` intent (from/to nullable).
  - `planWalk` lobby branches: walk-in is `findPath(grid, grid.entries, spawn)` with `hideSeat: null`. With no entries, or when the path is null, use a `fade` at the spawn tile. Walk-out goes from the current tile (the motion's position, else the spawn tile) to the nearest entry, else a fade-out.
  - Reduced motion: keep the existing reduced-motion branch of `planWalk`/WalkLayer. It should produce no ActiveWalk, and the lobby member is simply shown standing at home. Add a test mirroring the seated reduced-motion test.
  - First answer for a room stays baseline-only (no walk-in on load), as for seats.
- **Own steering (B3).**
  - `ownMove.ts`: with `seatId === null` the own motion starts from the spawn tile and steering is allowed. The `seat` intent and reset go to `homeTile`. `isAway` is false, `ownHiddenSeat` is null and `seatLook` is null.
  - CheckinPage: `my.seatId === null` means "Back to my seat" is not rendered (line ~780, and the `onPress: backToSeat` at 943 becomes undefined). The open tag is not rendered. Gate both on one `inLobby` boolean, so the AC "never" holds.
- **Room move (B4).** Add a `remote.test.ts` case. A member present in `roster` of room A (seated, with emote and bubble) moves to lobby B. Assert that the same `memberId` entry keeps its emote and bubble, and that the motion's home flips seat→spawn. `bubbleMembers` and `seatKeyed` are already member-keyed. Seatless members must be in `drawn`. Check `seatKeyed` drops null-seat ids from the seat map only, and add a sibling `lobbyKeyed`.
- **Focus (B5).** Add a pure helper `focusTarget(kind, memberId | seatCode)`, so an Online card or find pick returns `{seat: code}` or `{member: id}`. `RoomMap` gets `focusMember {id, n}`. On a new `n`, it centres the viewport on that motion's tile and flashes the character tag. Replace the 287–289 placeholder with it. Keep the announce "Showing <name> (Lobby)".
- **Seated unchanged.** All new branches are guarded by `seatId === null`, and the seated paths keep their existing code. Run `placement.golden.test.ts` untouched. Lobby drawing goes only through the motion and walker layer, never `buildDrawList`. Add one test that a fully seated roster produces identical `presenceStep` intents before and after.
- **Look.** Add `character?` to `RoomPresenceMember` (types.ts) and resolve it in `read.ts` like seat views. Without it, use `{seed: memberId-derived}`, per the Q3 default.
- **Screenshots.** Extend `/dev/roommap` (not busy) with a `?lobby=1` mode, or add `/dev/roommap-lobby`. It needs a fixture layout with a door entry, two seatless members, and `motions` seeded via `atHome`. Take two Playwright shots (idle lobby; the same plus walk-in frame) and one GIF if feasible. Commit them under `work/tickets/SIM-229.3/screenshots/`, and keep the page behind the `NODE_ENV === "development"` guard with the demo marker. Check whether `RoomMap` can take presence and motions as props without the whole CheckinPage. If it cannot, render `WalkLayer` plus `paintRoom` as `BusyRoomDemo` does.

## Risks
- The baseline and intent change is the largest part of this ticket and affects every seated walk test. Keep the existing signatures working via overloads or nullable fields so `walk.test.ts` stays green unchanged.
- Hash collisions put two members on one tile. This is accepted (Ming Q2).
- Spawning from a grid built before all catalog items load could differ from the server's tile. Gate on loaded items.
- Several members checking in to a lobby at once could exceed `MAX_WALKERS = 8`. Extra walkers should fall back to a fade or to standing at home.

## Open questions (with defaults)
1. Focus gesture: scroll/centre plus a flash. Default: centre if the viewport is zoomed, always flash the tag.
2. Walk-out target with no door: fade out. Default: fade.
3. Does lobby chat/emote anchoring above the character need `FollowTags` changes beyond a member key? Default: reuse the motion position; no new tag type.
4. Dev page: extend `/dev/roommap` with a mode, or add a new page? Default: a new `/dev/roommap-lobby`, to leave the existing fixture alone.
