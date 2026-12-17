Status: READY

# Plan — SIM-229.3: Lobby on the map: door spawn, walk-in/out, lobby controls

This is Part B of SIM-229.1 (`work/tickets/SIM-229.1/plan.md` → *Split proposal*, Slice B, criteria B1–B5). Part A
(merged, PR #526) keyed motions, emotes, bubbles and own entry by member id. This ticket draws seatless members.
One PR in 4 ordered commits (see *Approach*). Q1 below offers a split because of the size; it is not blocking.

## Scope summary
Spec `docs/spec-v1.md` PRE-16 *On the map* (lines 2525-2529):
> - Walk-in: the character appears at the lobby's nearest `door` tile (PRE-07), else at any free walkable tile
>   (LAY-01), and stands there; then it moves freely as PRE-09 (free tiles and free sit spots of `chair.public` and
>   `sofa`). Walk-out starts from its current position. Reduced motion: shown standing at the spot, no walk.
> - With no position (just checked in, position cleared, layout change, server restart) a lobby member is drawn at
>   that spawn tile instead of a seat. "Back to my seat" and the open tag never show in a lobby.

PRE-16 *On the map* (line 2530-2531): "chat (PRE-08), status (PRE-10), emotes (PRE-11) and find a colleague (PRE-12,
which names the lobby) work as in any room."

PRE-16 *Move room* (line 2521): "A move clears the member's PRE-09 position and sit spot; the character walks out of
the old room and walks in to the new one for every viewer (room signals, D93)".

PRE-06 (line 1911): "Selecting a card focuses their seat on the map (in a lobby, PRE-16: the card shows "Lobby"
instead of a seat code and focuses the character)."

D216 (3): "The character spawns at the nearest `door` tile, else a free walkable tile, then moves freely (PRE-09) with
sit spots." OQ-285: no new sprite. OQ-289: a lobby with no door and no free tile refuses check-in (409
`lobby_no_space`), so a checked-in lobby member always has a spawn tile on the server's grid.

Ming's answers (ticket *Notes*, batch 2026-12-17-8):
- Q2: AC wording is spawn parity. Two ids that hash to different tiles get different tiles. Sharing a tile on a hash
  collision is accepted.
- Q3: add an optional `character?` to `RoomPresenceMember` for seatless rows, resolved on the server like seat views.
  Older answers fall back to the seed look.
- Q4: no pets in a lobby.

Code facts this plan relies on:
- The server's spawn tile: `src/server/presence/spawn.ts:21-26`. It runs `readLayoutRows` → `walkGrid(v.layout,
  catalogSpecs(v.items, registrySpecs), v.seatShapes)` → `spawnTile` (`src/lib/presence/spawn.ts:8-22`, pure, shared).
  `readLayoutRows` returns the same `LayoutResponse` DTO that `GET` layout sends. The client builds its grid from that
  DTO the same way (`RoomMap.tsx:257-262`), after `toMapView`'s `validItem` filter (`map-view.ts:210`).
- `walkGrid` entries are the free tiles next to a door (`walk-path.ts:99-107`). `spawnTile` picks a free entry first.
  In a lobby (no seat spots), every entry is free. So whenever a lobby has a door, the spawn tile **is** a door entry.
  The walk-in path from the nearest entry to the spawn tile is then one tile long: the character appears at the door
  tile, as PRE-16 says. With no door it appears at a free tile. Both are drawn as a fade-in at the spawn tile.
- A room is either a lobby (no seats) or a seat room (`save.ts:79`, `seats.ts:375`, `sql.ts:16-18`). Within one room's
  presence baseline a member never changes between seated and seatless. A room change resets the baseline
  (`walk.ts:125-139`). So lobby intents are only `in` and `out`, never `move` (architect Finding 1).
- `Rest {kind:"seat"}` already means "at home, the position the server clears". `ownMove.ts:119-126` writes `reset`
  for it. This plan keeps that kind and makes it mean "at home": the seat spot, or the spawn tile in a lobby. There is
  no rename (see *Specialist input used*).

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | Each lobby member with no position is drawn at `spawnTile(grid, memberId)`, the server's own function and grid. Two ids that hash to different tiles are drawn on different tiles. Sharing the door tile on a hash collision is accepted (Q2). | DB parity test `lobby-read.db.test.ts` › L12 (the client path from the real `GET` layout answer equals `lobbySpawn` for 6 member ids). `home.test.ts` › H1-H3. `remote.test.ts` › R1 (a seatless roster member with no target gets a motion standing at `lobbyHome`). Manual: `/dev/roommap-lobby` shows the two fixture members on different tiles. |
| 2 | Walk-in from the door, walk-out from the current position, reduced motion standing. | `walk.test.ts` › W2-W5, `move.test.ts` › M5-M7, `remote.test.ts` › R2-R4. Walk-in is the path from the nearest door entry to the spawn tile. It is one tile long whenever the spawn tile is a door entry (see *Code facts*), so it shows as a fade-in there. Manual: the dev page's "Check in" / "Check out" buttons, and a GIF in the PR. |
| 3 | "Back to my seat" and the open tag never show in a lobby. Reset returns to the spawn tile. | `move-input.test.ts` › MI1 (`showBackToSeat` false for `my.seatId === null` even when `away`). `open-tags.test.ts` › OT1 (`[]` for a seatless `my`). `move.test.ts` › M2-M4 (`isAway` false, `ownHiddenSeat` / `seatLook` null, `seat` intent → home rest at the spawn tile). `ownMove.test.ts` › O2-O3 (a remote `reset` puts the own lobby character at the spawn tile; walking home writes `{kind:"reset"}`). |
| 4 | Emotes, bubbles and own entry follow the member through a move between a seat room and a lobby on the map. | `home.test.ts` › H5 (room move: the same member id in the lobby roster keeps its `emoteMembers` / `bubbleMembers` entries, and `ownPosition` finds it seatless). `remote.test.ts` › R5 (a seated member's motion, then a new room's roster with that member seatless, gives a home motion under the same key). `remote.test.ts` › R3 (a lobby walk-out starts from the tile the character stands on, not the spawn tile). Manual: dev check-in, move seat room ↔ lobby. |
| 5 | An Online card or a find-a-colleague pick in a lobby focuses the character. | `whos-here.test.ts` › WH1 (a lobby row is focusable when the lobby map is shown). `WhosHere.test.tsx` › WT1 (clicking it calls `onFocusMember(memberId)`). `find-colleague.test.ts` › FC1 and `FindColleague.test.tsx` › FT1 (the lobby target carries `memberId`). `camera-follow.test.ts` › CF1 (`centreScroll`). `focus-map-seat.test.ts` › FM1. Manual: Online card and find pick in a lobby centre the map on the character, whose tag flashes. |
| 6 | Seated rooms render exactly as before (placement golden snapshot unchanged). | `git diff --stat origin/main -- src/lib/sprites/placement.golden.test.ts src/lib/sprites/__snapshots__` is empty and the test passes. The existing cases in `walk.test.ts`, `move.test.ts`, `remote.test.ts`, `ownMove.test.ts`, `remoteMove.test.ts` and `RoomMap.test.tsx` keep every expected value. Only type-forced literal edits are allowed (e.g. `seat: "s1"` stays as it is). The reviewer reads those hunks. `walk.test.ts` › W1: a seated-only roster gives identical `presenceStep` intents with and without the new `lobby` input. `pnpm test` is green. |
| 7 | R1, R6 and checks. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. CI runs `pnpm test:db` (L2, L12, L13). |

## Ming verification after merge
- On the dev or staging deploy, check two seatless test members in to a lobby with a door. Each appears at a door tile
  (on different tiles unless their ids collide) wearing their chosen character, and can walk and sit on a sofa. Check
  out: the character walks out to the door from where it stands. Reduced motion (OS setting): no walk, shown standing.
- Move one member from a seat room to the lobby and back. The other viewer sees a walk-out in the old room and the
  character in the new room. An emote or chat bubble sent right after the move shows over the character in the lobby.
- In the lobby, "Back to my seat" and open tags never show. An Online card and a find-a-colleague pick centre the map
  on the character.
- A seat room looks and animates as before.

## Files to create / modify
No file matches a High path in `.claude/loop.config.md` / `.github/risk-tiers.yml`. The tier is Medium.

**Commit 1: server field**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/types.ts` | `RoomPresenceMember` (23-32) gains `character?: CharacterLook` (type import from `@/lib/sprites/character`), with doc: "seatless (lobby) rows only; absent in older answers". | Q3 (ticket scope). | No |
| `src/server/presence/read.ts` | Add `m.pixel_look_v2` to the select (30-31). After the query, if `rows.some((r) => r.seat_id === null)`, call `readLookOptions(db, scope)` once. Set `character: characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.member_id }, opts)` on seatless rows only, as `src/server/layout/layout.ts:236-258` does. No `pet` (Q4). | Q3. R6: `readLookOptions` uses `orgQuery` with the token scope. | No |
| `src/server/presence/lobby-read.db.test.ts` | L2 updated. New L12 and L13 (see *Tests to write*). | R5, AC1. | No |

**Commit 2: lib (pure)**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/presence/home.ts` (new) | `lobbyHome(grid: WalkGrid \| null, memberId): Tile \| null`: `spawnTile` on the map's grid, null without a grid. `lobbyWho(m: Pick<RoomPresenceMember,"memberId"\|"character">): Who`: `{ seed: memberId, look: null, character }` where `character` comes from `parseCharacterLook(m.character)`. A missing or invalid value leaves `character` out, so the seed look is drawn. Never a `pet` (Q4). `lobbyRoster(members, ownMemberId)`: the seatless members as `{ memberId, name, who, status }`. | AC1, Q3, the client parse (architect Rec 2). One home for the spawn rule (ticket scope). | No |
| `src/lib/sprites/move.ts` | `Motion.seatId: string \| null`. New optional `spawn?: Tile` (set only when `seatId === null`). `Rest` doc: `seat` = "at home: the seat spot, or the spawn tile in a lobby". New `atLobby(who, spawn)`, `homeTile(m, grid)` (seat spot, or `m.spawn`), `atHome(m)` (`atSeat` or `atLobby` with the same who), `followKey(m)` (`m.seatId ?? m.memberId`). Changes: `seatPose` (64-71) gives null at a lobby home. `origin` (110-111) and `go` (200-214) use `homeTile`. In `go`, a `seat` intent with `seatId === null` ends in rest `{kind:"seat"}` with `endPose` null. `isAway` (298) is false and `ownHiddenSeat` (301-302) null when `seatId === null`. `restLabel` (316-317) gives `room` for a lobby. `motionFrame` (320-331) draws a lobby home as a standing frame at `m.spawn` (dir `s`). `revalidate` (334-340): for a lobby, recompute `spawn` with `spawnTile(grid, memberId)` (null → null), check a stand or sit rest with `ownSeatId: null`, and fall back to `atHome`. `presenceMove` (363-424): `seat === null` → spot `spawnTile(grid, who.seed)`, fresh = `atLobby`. The rest of the function is unchanged (an `out` away from home already walks from `origin` to the nearest entry, else a fade). `splitIntents` (430-443): a lobby intent (`kind !== "move" && seat === null`) that is not the own member goes to `remote`. | AC1-AC3. Pure logic first (agent rule 6). | No |
| `src/lib/sprites/walk.ts` | `Intent` (34-37): `in`/`out` take `seat: string \| null` (`move` unchanged). `Baseline` (43) gains `lobby?: ReadonlyMap<string, Who>`. `presenceStep` (125-139) takes optional `lobby` and appends `diffLobby(prev.lobby, next.lobby)` (plain set: `out` for ids gone, `in` for ids new, `seat: null`) after the unchanged `diffPresence`. `planWalk` (172-244) gets a lobby branch before line 235: spawn = `spawnTile(grid, who.seed)` (none → `[]`). Path = `findPath(grid, grid.entries, spawn)` when entries exist. If the path has ≥2 tiles: `walk("in", path)` or `walk("out", reversed)` with `endPose`/`startPose` null and `hideSeat` null. Otherwise a fade at the spawn tile with a standing pose. `fade` gets a tile and pose variant so the seat fade keeps its exact output. | AC2, AC6 (seat diff untouched). | No |
| `src/lib/sprites/remote.ts` | `kept` (34): also true when `m.seatId === null` (no static layer draws a lobby member). `reconcile` (47-106): roster type `{ seatId: string \| null; who }`. The base for a target is `prev ?? home(entry)`. Its fallback (88-95) uses `ownSeatId: seatId` (null ok) and `atHome`. After the targets loop, each seatless roster member with no target gets its `prev` motion when that motion is at home or running, else `atLobby` at `spawnTile` (no tile → skipped). `presenceRemote` (115-134): handles `in` when `intent.seat === null` (it was skipped). `remoteHiddenSeats` (173-174): only non-null seats. | AC1, AC2, AC4 (lobby characters live only in the remote store; this avoids a seat-style `hideSeat`). | No |
| `src/lib/sprites/pet-follow.ts` | Line 102: `seatRestTile` only when `m.seatId !== null` (type; lobby `who` has no pet). | Type only (Q4). | No |
| `src/lib/sprites/depth.ts` | Lines 325-332: painter ids `remote:${followKey(m)}`. `waving(..., m.seatId ?? undefined, ...)`. | `seatId` nullable; unique painter ids for lobby characters. | No |
| `src/lib/sprites/follow.ts` | Doc of `Follower.seatId` / `FollowPoint.seatId` (10-12): "the seat id, or the member id of a lobby character (`followKey`)". No rename. | Tags of lobby characters keyed by member. | No |
| `src/lib/music/falloff.ts` | `listenerRestTile` (65-73): `ownSeatId: string \| null`; a lobby home gives `motion.spawn`. | The jukebox volume in a lobby (PRE-14 keeps working; type). | No |
| `src/lib/sprites/camera-follow.ts` | New `centreScroll(f, pos, bounds, zoom)`: the clamped scroll that centres a tile position in the frame. | AC5 (focus a character with no DOM button). | No |
| `src/lib/sprites/move-input.ts` | `showBackToSeat` (138-145): also requires `a.my.seatId !== null`. | AC3 "never" by construction. | No |
| `src/lib/presence/open-tags.ts` | `openTagSeats` (30): `[]` when `my.seatId === null`. | AC3 "never" by construction. | No |
| `src/lib/presence/whos-here.ts` | New input `lobbyShown: boolean`. A seatless row is `focusable: lobbyShown` (line 64). The doc on line 21 is updated. | AC5. | No |
| `src/lib/find-colleague.ts` | `FindTarget` lobby variant gains `memberId: string` (77-79). | AC5 (focus the character after the room switch). | No |
| Tests | `home.test.ts` (new), `move.test.ts`, `walk.test.ts`, `remote.test.ts`, `camera-follow.test.ts`, `move-input.test.ts`, `open-tags.test.ts`, `whos-here.test.ts`, `find-colleague.test.ts`, `falloff.test.ts`. | R5. | No |

**Commit 3: UI wiring**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/ownMove.ts` | `OwnSync` gains `ownMemberId: string \| null` and `lobbyWho: Who \| null`. `sync` (190-227): with `ownSeatId === null`, `ownSeed = ownMemberId`. With `lobbyWho`, create `atLobby(who, lobbyHome(grid, seed))` when there is no motion, else `revalidate`. The checked-out branch (216-221) treats `seatId === null` as "not here". The guards in `applyRemote` (140) and `adoptRemote` (313) become one `ownsHome(s, motion)` (seat match, or lobby with `lobbyWho` and `motion.seatId === null`). `applyRemote` reset (145) uses `atHome`. `adopt` (282-290) is unchanged (lobby walks never reach `walks`). | AC2, AC3 (steering, reset, own walk-in/out in a lobby). | No |
| `src/ui/roomlayout/remoteMove.ts` | `RemoteSync` gains `lobby: ReadonlyMap<string, Who>` and `ownMemberId: string \| null`. `sync` (98-102) adds the lobby members to `roster` with `seatId: null`, leaving out `ownMemberId`, and drops a `prev` motion of `ownMemberId` that has `seatId === null`. `known` includes them. `useRemoteSync` deps gain `lobby`, `ownMemberId`. | AC1, AC4. | No |
| `src/ui/roomlayout/useWalks.ts` | `Input` gains `lobby: ReadonlyMap<string, Who>`. It is passed to `presenceStep` and added to the effect deps (99). | AC2. | No |
| `src/ui/roomlayout/RoomMap.tsx` | `MoveInputProps.ownSeatId: string \| null` plus `ownMemberId: string \| null` (113-132). `PresenceMapProps` gains `lobby?: readonly LobbyMember[]` (`{ memberId, name, who, status?, bubble?, emote? }`) and `focusMember: { memberId: string; n: number } \| null` (137-172). Build `lobbyMap` (memo keyed by ids and looks) only when `items !== undefined`, so there is no spawn before the catalog items load. Pass it to `useWalks`, `useRemoteSync` (with `ownMemberId`) and `useOwnSync` (`lobbyWho`, `ownMemberId`). `listenerRestTile` and `spotTaken` (282, 390) take a null seat. `ownShown` (693-694) is true for a lobby home. `onFollow` (658) keeps vacant seats and lobby member ids. `FollowTags` (834-849) also gets one entry per lobby member (id = member id, name, bubble, status, emote). The focus effect for `focusMember.n` scrolls `scrollRef` to `centreScroll(...)` of the character's `motionFrame` (own or remote by member id) and flashes `[data-follow-tag=id]` via `focusMapMember`. | AC1-AC5. | No |
| `src/ui/roomlayout/WalkLayer.tsx` | Followers use `followKey(m)` (203, 206). `own.seatId ?? undefined` (219), `petTargets(painters, cur.own?.seatId ?? undefined)` (239), `remoteWalkKey` uses `followKey` (277). | Nullable `seatId`. Tags follow lobby characters. | No |
| `src/ui/roomlayout/focus-map-seat.ts` | New `focusMapMember(frame, tag, to, o)`: `scrollTo(to)` (smooth unless reduced), then `data-found` on the tag for `FOUND_MS`. Returns the cleanup. Focus stays on the trigger, because a character has no focusable element (FollowTags are `aria-hidden`). | AC5. | No |
| `src/app/globals.css` | Add `[data-follow-tag][data-found]` to the found outline and pulse rules (183-195). | AC5 flash (shape cue, not colour alone). | No |
| `src/ui/checkin/CheckinPage.tsx` | Remove the "until SIM-229.3" filter comment (334). Keep `seated` (renamed from `members`) for seat-keyed uses (`statusBySeat`, `seatPresenceMap`, `bubbleSeats`, `emoteSeats`, `winnerEffects`, Online count unchanged). Use `allMembers` for `memberKey` (now with `character` for seatless rows), `memberIds`, `positionsByMember` (435-436) and `ownRemoteFor` (439-446). `lobby` = `lobbyRoster(allMembers)` joined with `bubbleMembers` / `emoteMembers` over the lobby ids, passed in `presenceView`. `move` (611-626) is given while steering for a seatless `my` too (`ownSeatId: my.seatId`, `ownMemberId`). New `focusMember` state: `focusFound` lobby branch (286-291) sets it from `t.memberId` and keeps the announcement. WhosHere gets `lobbyShown` and `onFocusMember`. | AC1-AC5 wiring. | No |
| `src/ui/checkin/WhosHere.tsx` | New prop `onFocusMember(memberId)`. Line 80: a lobby row calls it. | AC5. | No |
| `src/ui/checkin/FindColleague.tsx` | The lobby target (123) adds `memberId: row.member.id`. | AC5. | No |
| Tests | `ownMove.test.ts`, `remoteMove.test.ts`, `focus-map-seat.test.ts`, `WhosHere.test.tsx`, `FindColleague.test.tsx`, `RoomMap.test.tsx` (one lobby render case). | R5. | No |

**Commit 4: dev demo and screenshots**
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/dev/roommap-lobby/page.tsx` (new) | Same guard as `src/app/dev/roommap/page.tsx`: `NODE_ENV === "development"` plus a dynamic import, else `notFound()`. | CLAUDE.md UI PR screenshot rule. Map needs sign-in and a DB otherwise. | No |
| `src/app/dev/roommap-lobby/LobbyDemo.tsx` (new) | Client page with `data-demo-fixture={DEMO_FIXTURE_MARKER}`. It renders the real `RoomMap` with the lobby fixture layout, `items={[]}`, empty `seatViews`, and a `presenceView` with `presence: {}`, `lobby` (2 members to start, one with a chat bubble and an emote), and `positions` that put one member standing on a tile away from the door. Buttons "Check in one more" and "Check out" add and remove a lobby member. Zoom buttons as in `BusyRoomDemo`. Dev-only labels are inline, as in the existing dev demos. | Screenshots and GIF. | No |
| `src/app/dev/roommap-lobby/lobby-fixture.ts` (new) | A lobby `RoomLayout` (about 10×7, one `door`, a `sofa`, a plant, no seats) and members with Vietnamese names (e.g. "Nguyễn Thị Hằng", "Trần Đức Anh"), ids chosen to hash to different entries. | Same. | No |
| `src/app/dev/roommap-lobby/page.test.tsx` (new) | A copy of `src/app/dev/roommap/page.test.tsx` cases (production and test → notFound, no demo chunk; development renders). | The guard is tested like the existing demo. | No |
| `work/tickets/SIM-229.3/screenshots/` | `lobby-idle.png` (two members at spawn tiles with tags, bubble and emote), `lobby-walk-out.gif` (a check-out walking from a tile to the door), `seat-room-unchanged.png` (`/dev/roommap-busy`, for AC6 at a glance). | CLAUDE.md UI PR rule (Ming 2026-12-17). | No |

**Not touched:** `placement.ts`, `placement.golden.test.ts` and its snapshot, `idle.ts`, `wave.ts`, `pet.ts`,
`pet-hit.ts`, `SeatOverlay.tsx`, `FollowTags.tsx` (it already takes any `id`), `winner-moment.ts`, `seat-presence.ts`,
`src/lib/presence/spawn.ts`, `src/server/presence/spawn.ts`. If one must change, the implementer records why in
`impl-log.md` (R4).

Estimated size: source about 470 lines (server 20, lib 210, UI 240). Tests about 610. Dev demo about 175 (dev-only).
Total about 1250 lines, including about half tests (see Q1).

## Data model / migration
None. `members.pixel_look_v2` exists and is read already by `layout.ts`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/{id}/presence` (existing; route unchanged) | — | `RoomPresenceResponse`: each **seatless** member gains optional `character: CharacterLook`. Seated rows are unchanged. The field is additive, so older clients ignore it. | unchanged | unchanged (any member of the org, R6) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/placement.golden.test.ts` (unchanged, must pass) | AC6 |
| `lobby-read.db.test.ts` › L2 (updated) "lobby list has `character` on the seatless row; the seated room's rows have no `character` key" | Q3, AC6 |
| `lobby-read.db.test.ts` › L12 "client spawn parity: `getRoomLayout(lobby, "user")` answer → JSON round trip → `toMapView` → `walkGrid(view.layout, catalogSpecs(view.items, registrySpecs), view.seatShapes)` → `spawnTile` (what `lobbyHome` calls) equals `lobbySpawn` for 6 member ids; the lobby has a door and a hidden catalog item placed" | AC1 (same function and grid, incl. hidden items and `validItem`) |
| `lobby-read.db.test.ts` › L13 "R6: the lobby member's `character` uses only the token org's look options (another org's colour rows never change it)" | R6, Q3 |
| `home.test.ts` › H1 "lobbyHome equals spawnTile on the same grid; null without a grid or with no free tile" | AC1 |
| `home.test.ts` › H2 "two ids that hash to different entries get different tiles" (fixed grid with 2+ door entries) | AC1 (Q2) |
| `home.test.ts` › H3 "two ids that collide share the tile (accepted, Q2)" | AC1 |
| `home.test.ts` › H4 "lobbyWho: valid character kept; missing or invalid → seed look (no `character`); never a pet" | Q3, Q4 |
| `home.test.ts` › H5 "room move: a member seated in room A, then seatless in lobby B: `lobbyRoster` lists them with the same id; `emoteMembers` / `bubbleMembers` over the lobby ids keep their emote and bubble; `ownPosition` finds them" (Vietnamese display name) | AC4 |
| `move.test.ts` › M1 "atLobby: seatId null, spawn set, rest seat; motionFrame draws standing at the spawn tile" | AC1 |
| `move.test.ts` › M2 "isAway false, ownHiddenSeat null, seatLook null for a lobby motion at home and away" | AC3 |
| `move.test.ts` › M3 "lobby `seat` intent from a stand rest walks to the spawn tile and ends at rest `seat` (home)" | AC3 |
| `move.test.ts` › M4 "revalidate (lobby): new grid moves `spawn`; a rest tile no longer free → atHome; no spawn tile → null" | AC1, AC3 |
| `move.test.ts` › M5 "presenceMove lobby `in`: home at the spawn tile with a fade-in there (spawn is a door entry); reduced → standing, no walk" | AC2 |
| `move.test.ts` › M6 "presenceMove lobby `out` from a stand rest: path from that tile to the nearest entry, mode out; no door → fade at the tile; reduced → null" | AC2 |
| `move.test.ts` › M7 "splitIntents: a lobby `in`/`out` of another member goes to remote; the own member's to own" | AC2 |
| `walk.test.ts` › W1 "seated-only roster: `presenceStep` intents identical with `lobby` absent and empty" | AC6 |
| `walk.test.ts` › W2 "diffLobby: `in` for a new id, `out` for a gone id, `seat: null`; first answer of a room is baseline only" | AC2 |
| `walk.test.ts` › W3 "planWalk lobby `in` with a door: one-tile path → fade-in at the spawn tile, standing pose, hideSeat null" | AC2 |
| `walk.test.ts` › W4 "planWalk lobby `in` with no door: fade-in at the free spawn tile; with no tile: []" | AC2 |
| `walk.test.ts` › W5 "startWalks reduced: no walks for lobby intents" | AC2 |
| `remote.test.ts` › R1 "reconcile: a seatless roster member with no target gets a home motion at the spawn tile; kept; a running walk-in is kept" | AC1 |
| `remote.test.ts` › R2 "reconcile: a lobby target walks from the spawn tile; target removed → back home" | AC1, AC2 |
| `remote.test.ts` › R3 "presenceRemote lobby `out` after the position clear: walks out from the tile the motion stands on, not the spawn tile" | AC2, AC4 (architect Finding 6) |
| `remote.test.ts` › R4 "presenceRemote lobby `in`: home motion with the fade; at MAX_WALKERS → standing, no walk" | AC2 |
| `remote.test.ts` › R5 "room move: a member's seated motion, then a new room's roster with them seatless → home motion under the same member id" | AC4 |
| `camera-follow.test.ts` › CF1 "centreScroll centres a tile and clamps at the edges" | AC5 |
| `move-input.test.ts` › MI1 "showBackToSeat false for a seatless `my`, even when away" | AC3 |
| `open-tags.test.ts` › OT1 "openTagSeats: [] for a seatless `my`" | AC3 |
| `whos-here.test.ts` › WH1 "a lobby row is focusable when `lobbyShown`, not otherwise; seated rows unchanged" | AC5 |
| `find-colleague.test.ts` › FC1 "a lobby target carries memberId; focusPlan / readyToFocus unchanged" | AC5 |
| `falloff.test.ts` › FA1 "listenerRestTile: a lobby motion at home gives its spawn tile" | type / PRE-14 |
| `ownMove.test.ts` › O1 "sync in a lobby: own motion at the spawn tile; ownSeed = ownMemberId; a goto walks and writes `move`" | AC1, AC2 |
| `ownMove.test.ts` › O2 "lobby: walking home (`seat` intent) writes `{kind:"reset"}`; onAway never true" | AC3 |
| `ownMove.test.ts` › O3 "lobby: another tab's `reset` puts the character at the spawn tile; another tab's `move` is applied" | AC3, AC4 |
| `ownMove.test.ts` › O4 "lobby own `in`/`out` presence intents: fade-in at home; walk-out from the current tile" | AC2 |
| `remoteMove.test.ts` › RM1 "lobby members become home motions; the own member id is left out" | AC1 |
| `focus-map-seat.test.ts` › FM1 "focusMapMember: scrollTo (smooth / auto when reduced), data-found on the tag for 3 s, cleanup; no tag → scroll only" | AC5 |
| `WhosHere.test.tsx` › WT1 "a focusable lobby row calls onFocusMember with the member id" | AC5 |
| `FindColleague.test.tsx` › FT1 "a lobby pick sends `{kind:"lobby", memberId, …}`" | AC5 |
| `RoomMap.test.tsx` › RMT1 "with `presenceView.lobby` and `items`, the walk layer mounts and a follow tag exists per lobby member; with `items` undefined, none" | AC1 |
| `src/app/dev/roommap-lobby/page.test.tsx` › 3 guard cases | dev guard |

Domain focus: Vietnamese names in H5 and the dev fixture. Null `seatId` / `seatCode` throughout.

## Approach
Ordered commits on the session branch (`claude/zen-newton-sm297o`, or `ticket/SIM-229.3`):

1. **`SIM-229.3: resolve the lobby member's character in room presence`**: `types.ts`, `read.ts`, L2/L12/L13. This can
   deploy ahead of the client. L12 calls `spawnTile` directly, so it does not depend on commit 2.
2. **`SIM-229.3: lobby home, walk and remote motions`**: every lib file from commit 2 with its tests. No UI change yet,
   apart from type-forced nullable handling in `WalkLayer.tsx` / `RoomMap.tsx` if typecheck needs it. Gate: golden and
   every existing expectation unchanged.
3. **`SIM-229.3: draw, steer and focus lobby characters on the map`**: the UI wiring from commit 3, the CSS, and their
   tests.
4. **`SIM-229.3: lobby map dev demo and screenshots`**: the dev page and fixture. Then `pnpm dev`, and Playwright on
   `http://127.0.0.1:<port>/dev/roommap-lobby`:
   - `lobby-idle.png`.
   - `lobby-walk-out.gif`: a Playwright video of "Check out" converted with ffmpeg, or a short frame sequence
     assembled into a GIF. If no GIF tool is available, commit 3-4 frames and say why in the PR.
   - `seat-room-unchanged.png` from `/dev/roommap-busy`.

   Commit them under `work/tickets/SIM-229.3/screenshots/` and link them in the PR body with `?raw=true` blob URLs.

Rules:
- **R1:** new logic is in `src/lib/**` (pure, lib → lib: `home.ts` imports `@/lib/sprites/*` and
  `@/lib/character-look/resolve`). UI imports lib through `@/`. The dev page (`src/app/dev/**`) imports only ui and
  lib. The server change stays in `src/server/presence/read.ts` (it starts with `import "server-only"`). Run
  `pnpm check:layers`.
- **R6:** the read stays `orgQuery`-scoped. Look options are read with the same scope. The DB test L13 covers it.
- **R7:** no route change, so no new status codes.
- **R4:** no pets in a lobby (Q4), no change to `spawnTile` (collision spreading is a follow-up), no SIM-229.2 scope
  (cards, switcher, editor, dashboard).
- **R5:** the checks in AC7. New logic has the tests listed above.
- **D36:** product copy is unchanged; the existing `presenceCopy` / `findColleagueCopy` strings are reused. The dev demo
  labels are inline, as in the existing dev demos (`BusyRoomDemo.tsx:143-160`).
- **AC6 guard:** every new branch is behind `seatId === null` / `seat === null` / a non-empty `lobby`. Lobby characters
  are drawn only through motions and `WalkLayer`, never through `buildDrawList`.

## Specialist input used
- Architect Rec 1 / Finding 3 (server `character?` on seatless rows, gated `readLookOptions`): **adopted** (commit 1).
  Architect Q1 (also for seated rows): **default kept**, seatless only.
- Architect Rec 2 (client parse with `parseCharacterLook`, seed fallback; `character` in the member key):
  **adopted** (`lobbyWho`, `memberKey`).
- Architect Rec 3 vs the SIM-229.1 sketch ("home" rest vs "stand" rest): **home semantics adopted, without the rename**.
  A `stand` rest at the spawn tile would turn a reset into a stored position (architect Finding 5). Renaming `seat` →
  `home` would spread into `depth.ts`, `pet-*` and `follow.ts` (architect risk), so `{kind:"seat"}` keeps its name
  with a doc that it means "at home". Reset still writes `{kind:"reset"}`.
- Architect Rec 4 (spawn only from RoomMap's existing grid; parity test through `toMapView` incl. `validItem`):
  **adopted** as L12. It runs on the real `GET` layout answer in the DB test, which is stronger than a fixture.
  FE "parity test" and "no spawn before items load": **adopted** (H1-H3; `lobbyMap` only when `items !== undefined`).
- Baseline shape (FE "parallel lobby roster `lobby: Record<memberId, Who>`", architect "add `lobby: ReadonlyMap`, diff
  as plain set", SIM-229.1 sketch "Baseline diffs a member roster"): **parallel `lobby` map adopted**. Both consults
  agree on it. It leaves `diffPresence` and every seated walk test untouched (AC6). A full roster rewrite is rejected
  as churn with no gain.
- FE "Intent carries `seat: string | null` … a seat↔lobby move is one `move` intent": **partly adopted**. `in`/`out`
  take a nullable seat. The cross-kind `move` is rejected: a room is one kind (architect Finding 1) and a room change
  resets the baseline.
- FE Finding 4 (`kept` true for null-seat motions): **adopted**. In addition, all lobby intents go to the remote store
  (also `in`). The lobby character is owned by one store from walk-in to walk-out, so it needs no seat-style
  `hideSeat` and is never drawn twice.
- Architect Rec 6 / Finding 6 (room-move ordering, position clear before presence change): **adopted** by feeding
  all member ids, seatless included, to the existing GAME-035 hold (`position-hold.ts`) and the remote store. Test R3.
- FE / architect B5 focus (`focusMember`, centre + flash, pure helper): **adopted** as `centreScroll` (lib) and
  `focusMapMember`. FE Q1 default (centre and flash) kept. Focus stays on the trigger: a character has no focusable
  element.
- FE Q2 / architect Q3 (walk-out target): nearest entry by path from the current tile. That is what
  `presenceMove`'s existing `out` branch does. No door: fade.
- FE Q3 (tags): **adopted**, reuse `FollowTags` keyed by member id. No new tag type.
- FE Q4 (dev page): **adopted**, a new `/dev/roommap-lobby` that renders the real `RoomMap` (it takes presence as
  props), leaving the `/dev/roommap` fixture alone.
- FE risk "MAX_WALKERS": covered by `presenceRemote`'s existing reduced fallback (test R4).
- Architect Q4 (tolerate a failed lobby read in find a colleague): **not in scope** (R4). It is a follow-up.

## Assumptions
- The lobby walk-in is a fade-in at the spawn tile in practice (the spawn tile is a door entry whenever the lobby has
  a door, `spawn.ts:12-13` with `walk-path.ts:99-107`). This matches PRE-16 "appears at the lobby's nearest door
  tile". The code still walks the path if it is ever longer than one tile. If Ming wants a visible step through the
  door, that is a follow-up (it would start the walk on the blocked door tile).
- The own lobby character needs the own member id (`chatPanel.view.ownMemberId`, `/api/chat/me`). Until it loads, the
  member is drawn as a remote character with no steering. Then the own store takes over. This was planned in the
  SIM-229.1 *Assumptions*.
- A lobby member's emote, bubble and status show in their follow tag. The name comes from the presence row
  (`displayName`).
- A position clear (reset, layout change) jumps a remote lobby character back to its spawn tile, as a seated one
  jumps back to its seat today.
- Hotspots: no other open ticket (`IN_PROGRESS` / `REVIEW` / `DONE`) edits these files (the board shows SIM-225,
  BUG-037 and BUG-038, which are portal and invite files). SIM-229.2 (BACKLOG) will touch `CheckinPage.tsx`, so expect
  a rebase there.
- `RoomMap.test.tsx` can render a lobby `presenceView` with the existing atlas mocks. If it cannot, RMT1 moves to a
  `remoteMove` / `useWalks` level test, recorded in `impl-log.md`.

## Blocking questions
None. One non-blocking choice for the plan approval round:

1. **Q1 Size.** The PR is about 1250 lines: about 470 source, 610 tests and 175 dev-only demo.
   **Default: one PR, 4 ordered commits.** The commits are independently reviewable, and commit 1 (server field) can
   deploy first. Alternative: split commits 3-4 (UI wiring, focus, dev page, screenshots) into a new ticket SIM-229.4.
   This PR would then ship only the server field and the pure lib, with no visible change.

## Split proposal
None. The size is handled by ordered commits (Q1 default).
