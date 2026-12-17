Status: READY

# Plan — SIM-229.1: Lobby on the map: characters keyed by member, door spawn

> **This plan proposes a split (see `## Split proposal`, question Q1).** With the default answer, this PR is
> **Part A**: the map's realtime layer is keyed by member id, with no change for seated characters, and the Online tab
> and find a colleague show "Lobby". **Part B** (door spawn, walk-in/out, lobby controls on the map) becomes a new
> ticket. Part B is outlined at the end so that ticket can start from it. If Ming answers Q1 with "one PR", the
> implementer does Part A as commits 1 to 3, then Part B as commit 4 in the same PR.

## Scope summary
Spec `docs/spec-v1.md` PRE-16 *On the map* (lines 2524-2533):
> - Walk-in: the character appears at the lobby's nearest `door` tile (PRE-07), else at any free walkable tile
>   (LAY-01), and stands there; then it moves freely as PRE-09 (free tiles and free sit spots of `chair.public` and
>   `sofa`). Walk-out starts from its current position. Reduced motion: shown standing at the spot, no walk.
> - With no position (just checked in, position cleared, layout change, server restart) a lobby member is drawn at
>   that spawn tile instead of a seat. "Back to my seat" and the open tag never show in a lobby.
> - The Online tab lists lobby members as PRE-06 with "Lobby" in place of the seat code; chat (PRE-08), status
>   (PRE-10), emotes (PRE-11) and find a colleague (PRE-12, which names the lobby) work as in any room.
> - No list of who is in a lobby beyond the map and the Online tab for Managers or Admins (D78 stays; OQ-283). No
>   new sprite: a lobby is a flag, its look comes from the MapItem catalog (OQ-285).

PRE-16 *Move room* (line 2521): "A move clears the member's PRE-09 position and sit spot; the character walks out of
the old room and walks in to the new one for every viewer (room signals, D93)".

PRE-06 (line 1911): "Selecting a card focuses their seat on the map (in a lobby, PRE-16: the card shows "Lobby"
instead of a seat code and focuses the character)."

OQ-289 (line 4978): "check-in or move into a lobby with no door and no free walkable tile is 409 `lobby_no_space`".
The server's pick is `spawnTile` in `src/lib/presence/spawn.ts:8-22`: `fnv1a(memberId) % pool`, with no occupancy
check. It is used by `src/server/presence/spawn.ts:14-27` (`lobbySpawn`) and `src/server/lottery/near.ts`.

OQ-284 (line 4966): a member who has a seat may check in to a lobby instead of their seat room.
OQ-285: no new sprite. D216 (3): "The character spawns at the nearest `door` tile, else a free walkable tile, then
moves freely (PRE-09) with sit spots."

Ticket scope: key motions, emotes, chat bubbles and own-entry by `memberId`. Lobby walk-in, walk-out and reduced
motion. Spawn-tile drawing with no position. "Back to my seat" and the open tag hidden in a lobby. The Online tab and
find a colleague show "Lobby". **Out of scope:** cards, switcher, editor and dashboard (SIM-229.2).

Code facts the plan relies on:
- Wire payloads are already member-keyed (`RoomPositionDto`, `EmoteDto`, chat `author.memberId`). The seat keys
  appear only in the client projections: `positionsBySeat` (`src/lib/sprites/remote.ts:20-33`), `emoteSeats`
  (`src/lib/realtime/emotes.ts:59-73`), `bubbleSeats` (`src/lib/chat/bubbles.ts:58-71`) and `ownPosition` /
  `ownRemoteFor` (`src/lib/realtime/own-entry.ts:10-19`, `50-65`).
- `Who.seed` is the member id. A seat view's `avatarSeed` is its occupant's member id
  (`src/lib/presence/seat-presence.ts:8-9`).
- The page drops seatless members at `src/ui/checkin/CheckinPage.tsx:318-325` (`filter(isSeated)`, "until
  SIM-229.1"), and `useFindColleague.ts:47` does the same.

## Acceptance criteria → verification
Part A (this PR, with the default answer to Q1):

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Seated rooms render exactly as before (ticket AC1). | `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap` and `placement.golden.test.ts` are **not in the diff** (`git diff --stat origin/main -- src/lib/sprites/placement.golden.test.ts src/lib/sprites/__snapshots__` is empty) and pass. `src/lib/sprites/move.test.ts`, `walk.test.ts`, `remote.test.ts`, `src/ui/roomlayout/ownMove.test.ts`, `remoteMove.test.ts` and `RoomMap.test.tsx` change only map keys and arguments (seat id → member id), never an expected tile, pose, time, walk id or alpha. The reviewer reads those hunks. `pnpm test` is green. |
| 2 | Remote motions, server positions, emotes, chat bubbles and the own entry are keyed by member id. A member keeps their emote, bubble and own entry when their seat changes, when they move to another room, or when they have no seat (ticket AC3, at the lib level). | New tests in `remote.test.ts`, `move.test.ts`, `own-entry.test.ts`, `emotes.test.ts`, `bubbles.test.ts` and `remoteMove.test.ts` (listed under *Tests to write*, items A2-A10). |
| 3 | The Online tab lists a seatless (lobby) member with "Lobby" in place of the seat code. The seated rows are unchanged (ticket AC4). | `whos-here.test.ts` › "a seatless member: seatCode null, lobby true, not focusable" and `WhosHere.test.tsx` › "a lobby row shows Lobby, not a seat code". Manual: dev check-in in a lobby, Online tab. |
| 4 | Find a colleague names the lobby a member is checked in to ("<lobby name> (Lobby)", "Checked in today", listed first). Picking it switches the map to that lobby and announces it (ticket AC4). | `find-colleague.test.ts` lobby cases, `FindColleague.test.tsx` › "a lobby row names the lobby and is pickable". Manual: search a member checked in to a lobby. |
| 5 | R1 layering holds and no server file changes. | `pnpm typecheck && pnpm check:layers`. `git diff --stat origin/main -- src/server src/app/api` is empty. |

Part B (new ticket, or commit 4 if Q1 = one PR). Listed so the split loses nothing:

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| B1 | A lobby member with no position is drawn standing at `spawnTile(grid, memberId)`, the same function and grid the server uses. Two members whose ids hash to different tiles are drawn on different tiles (ticket AC2, wording per Q2). | `src/lib/presence/home.test.ts` › parity and "two members, two tiles" cases. |
| B2 | Walk-in: from a door entry to the spawn tile. Walk-out: from the current position. Reduced motion: shown standing, no walk. No door: a fade at the spawn tile. | `walk.test.ts` / `move.test.ts` lobby cases. |
| B3 | "Back to my seat" and the open tag never show in a lobby. Reset returns to the spawn tile. | `move.test.ts` › `isAway` / `seatLook` / `ownHiddenSeat` with a null seat; `CheckinSeatActions` / `CheckinPage` test. |
| B4 | Emotes, bubbles and own entry follow the member through a move between rooms on the map (ticket AC3, end to end). | `remote.test.ts` room-move case. Manual: a seat room to a lobby and back. |
| B5 | An Online card or find-a-colleague pick in a lobby focuses the character (PRE-06 line 1911). | Unit test of the focus helper. Manual check. |

## Ming verification after merge
- Part A: on the dev or staging deploy, check in to a lobby with a seatless test member. The Online tab shows the
  member with "Lobby". Find a colleague shows "<lobby> (Lobby) · Checked in today", and picking it switches to the
  lobby. A seat room looks and animates as before: check-in walk, free walk, check-out, emotes and bubbles.
- Part B: two seatless members in a lobby on real devices: walk-in from the door, free movement, a move to a seat
  room and back.

## Files to create / modify
Part A only. No file matches a High path in `.claude/loop.config.md`.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/move.ts` | `Motion` gains `memberId: string` (lines 28-37). `atSeat` (51-59) sets it from `who.seed`, so the signature is unchanged. `splitIntents` (427-442) takes `remoteMembers: ReadonlySet<string>` and routes by `i.who.seed` instead of seat. | Identity = member (ticket scope). The routing must survive a seat or room change. | No |
| `src/lib/sprites/remote.ts` | `positionsBySeat` → `positionsByMember(positions, members: {memberId}[], ownMemberId)` (19-33). `reconcile` (48-108) keys `prev`, `targets`, `known` and its output by member id; input `roster: ReadonlyMap<memberId, {seatId: string; who: Who}>` replaces `present` + `who`. `presenceRemote` (118-138) keys by `intent.who.seed`. `remoteHiddenSeats` (177-179) maps motions to `m.seatId`. Drop the `SeatedMember` import. | Ticket scope: motions keyed by member. | No |
| `src/lib/realtime/own-entry.ts` | `ownPosition(positions, members, ownMemberId)` finds the member by id (10-19). `ownRemoteFor` takes `memberId: string \| null` instead of `seatId` (50-65). New `ownMemberIdOf({ chatMemberId, seatId, seatViews })`: the chat identity, else the own seat view's `avatarSeed`. | Ticket scope: own-entry by member. Lobby members have no seat. | No |
| `src/lib/realtime/emotes.ts` | New `emoteMembers(live, drawn: ReadonlySet<memberId>, now)` → `Record<memberId, SeatEmote>`. `emoteSeats` (59-73) becomes `seatKeyed(emoteMembers(...), members, seatIds)`. Its result does not change. | Ticket scope: emotes by member. The static layer stays seat-keyed (architect Rec 3). | No |
| `src/lib/chat/bubbles.ts` | The same as emotes: `bubbleMembers(bubbles, drawn, now)`. `bubbleSeats` (58-71) is built on it. | Ticket scope: bubbles by member. | No |
| `src/lib/presence/seat-presence.ts` | New `seatKeyed<T>(byMember, members: {memberId; seatId: string \| null}[], seatIds)`: the one member→seat boundary for the static layer. | One place where member maps meet the seat layer (architect Rec 3). | No |
| `src/lib/presence/whos-here.ts` | Takes `RoomPresenceMember[]` (35-63). The row's `seatCode` is `string \| null`, plus `lobby: boolean` (true when `seatId === null`). `focusable` is false for a seatless row until Part B draws it. | Ticket AC4 (Online tab). | No |
| `src/lib/find-colleague.ts` | New `FoundLobby {roomId, roomCode, name}`. `FindRow` gains `lobby: FoundLobby \| null`. `seatRows` takes `presence: {memberId; seatId: string \| null; roomId}[]` and `lobbies: FoundLobby[]`: a member checked in to a lobby gets a first row `lobby, checkedIn: true` (no "No seat" row then). `FindTarget` becomes `{kind:"seat"; roomCode; seatCode} \| {kind:"lobby"; roomCode; name}`. `focusPlan` / `readyToFocus` (61-90): a lobby target is ready when its room is shown. | Ticket AC4; PRE-16 "find a colleague (PRE-12, which names the lobby)". | No |
| `src/ui/checkin/CheckinPage.tsx` | `members` keeps every row (318-325, remove the filter and the comment). A new `seated = members.filter(isSeated)` feeds `memberKey`, `statusBySeat`, `seatPresenceMap`, `winnerEffects`, and `seatKeyed` for bubbles and emotes (346-359, 452-465). `positionsByMember(hold.positions, seated, ownMemberId)` (419-422). `ownRemoteFor({ memberId: ownMemberId, … })` (424-431), with `ownMemberId = ownMemberIdOf({ chatMemberId: chatPanel.view.ownMemberId, … })`. The Online rows use all members (869-873). `focusFound` / `onFind` (281-293) handle a lobby target (announce, no seat focus). Pass `lobbies = offered.filter(r => r.lobby)` to `<FindColleague>`. | Wiring of all of the above. In Part A the map still draws only seated members (`seated`). | No |
| `src/ui/roomlayout/remoteMove.ts` | `sync` (87-120) builds the roster `memberId → {seatId, who}` from present seats (`presence` + `views[seat].avatarSeed`). `known` holds member ids. The `targets` doc says "by member id". | Remote motions keyed by member. | No |
| `src/ui/roomlayout/useWalks.ts` | Line 82: pass `new Set(remote.get().keys())` (now member ids) and update the comment. No logic change. | `splitIntents` routing by member. | No |
| `src/ui/roomlayout/RoomMap.tsx` | Doc comment of `positions` (lines 156-160): keyed by member id. No logic change. | Accuracy. | No |
| `src/ui/checkin/useFindColleague.ts` | New `lobbies` parameter (keyed by value: ids joined). It reads the presence of each seat room **and each open lobby**, drops the `isSeated` filter (line 47), and passes `roomId` and `lobbies` to `seatRows`. | Ticket AC4. | No |
| `src/ui/checkin/FindColleague.tsx` | Lobby rows show `copy.lobbyOf(name)` and are pickable. `pick` sends a seat or lobby `FindTarget` (113-118). A `lobbies` prop is passed through. | Ticket AC4. | No |
| `src/ui/checkin/WhosHere.tsx` | Shows `presenceCopy.lobby` when `row.seatCode === null`. The key uses `row.seatCode ?? "lobby"`. The aria label uses `presenceCopy.focusLobbyLabel` for lobby rows (58-95). | Ticket AC4. | No |
| `src/ui/copy/presence.ts` | `lobby: "Lobby"`, `focusLobbyLabel(name, status)`. | D36 copy. | No |
| `src/ui/copy/find-colleague.ts` | `lobbyOf: (name) => \`${name} (Lobby)\``, `announceLobby: (name) => \`Showing ${name} (Lobby)\``. | D36 copy. "(Lobby)" matches PRE-16 *Entry points*. | No |
| Tests | `src/lib/sprites/move.test.ts`, `remote.test.ts`, `src/lib/realtime/own-entry.test.ts`, `emotes.test.ts`, `src/lib/chat/bubbles.test.ts`, `src/lib/presence/seat-presence.test.ts`, `whos-here.test.ts`, `src/lib/find-colleague.test.ts`, `src/ui/roomlayout/remoteMove.test.ts`, `ownMove.test.ts` (only if `splitIntents` / key changes reach it), `RoomMap.test.tsx` (line 496: key `m-s` member id), `src/ui/checkin/WhosHere.test.tsx`, `FindColleague.test.tsx`. | R5. | No |

**Not touched in Part A:** `walk.ts` (the seat presence diff), `placement.ts`, `depth.ts`, `idle.ts`, `wave.ts`,
`pet-*.ts`, `follow.ts`, `FollowTags.tsx`, `SeatOverlay.tsx`, `WalkLayer.tsx`, `ownMove.ts` and
`winner-moment.ts`. They read `Motion.seatId`, which still exists, or they read seat-keyed maps at the static
boundary. If the implementer finds one must change, they record why in `impl-log.md` (R4).

Estimated size of Part A: about 250 lines of source and 250 lines of tests. The re-key itself is mechanical.

## Data model / migration
None.

## API contract
None. Every payload used (`RoomPositionDto`, `EmoteDto`, chat messages, `RoomPresenceResponse`, `RoomDto.lobby`)
exists after SIM-228.2. Part B may add an optional field (Q3).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| A1 `placement.golden.test.ts` (unchanged, must pass) | AC1 |
| A2 `remote.test.ts` › "positionsByMember: keyed by member id; the own member and members not listed are left out" | AC2 |
| A3 `remote.test.ts` › "positionsByMember: a seatless member is kept (no seat needed)" | AC2 |
| A4 `remote.test.ts` › "reconcile: motions keyed by member id; a member whose seat changed keeps the same key and motion" | AC2 |
| A5 `remote.test.ts` › "presenceRemote: a move intent keeps the motion under the member id (was: re-keyed to the new seat)" | AC2 |
| A6 `move.test.ts` › "splitIntents: routes to remote by member id; another member at the same seat id is not routed" and "atSeat sets memberId from who.seed" | AC2 |
| A7 `own-entry.test.ts` › "ownPosition finds the member by id, whatever their seat (seat changed, seatless)", "undefined when the member is not listed", "ownRemoteFor: null memberId → null" | AC2 (own entry) |
| A8 `own-entry.test.ts` › "ownMemberIdOf: chat identity wins; else the own seat view's avatarSeed; else null" | AC2 |
| A9 `emotes.test.ts` › "emoteMembers: keyed by member id; a seatless member keeps their emote; expired dropped; not in `drawn` dropped". Existing `emoteSeats` cases unchanged. | AC2, AC1 |
| A10 `bubbles.test.ts` › the same for `bubbleMembers`. Existing `bubbleSeats` cases unchanged. | AC2, AC1 |
| A11 `seat-presence.test.ts` › "seatKeyed: maps member values to their seat; seatless members and seats outside the layout are skipped" | AC1 |
| A12 `remoteMove.test.ts` › "motions are keyed by member id; a re-read with the same positions keeps them" | AC2 |
| A13 `whos-here.test.ts` › "a seatless member: seatCode null, lobby true, not focusable; Vietnamese name kept" | AC3 |
| A14 `WhosHere.test.tsx` › "a lobby row shows Lobby, not a seat code, and its label names the lobby" | AC3 |
| A15 `find-colleague.test.ts` › "a member checked in to a lobby: a first lobby row, checked in; their seats follow as not in today", "a seatless member in a lobby has no 'No seat' row", "a seatless member not checked in: No seat", "focusPlan / readyToFocus for a lobby target" | AC4 |
| A16 `FindColleague.test.tsx` › "a lobby row names the lobby and is pickable; pick sends a lobby target" | AC4 |

The domain focus applies: names with Vietnamese diacritics in A13 and A15, and null `seatId` / `seatCode` fields
throughout.

## Approach
Ordered commits on `ticket/SIM-229.1` (or the session branch):

1. **`SIM-229.1: key remote motions and positions by member`**: `move.ts` (`memberId`, `splitIntents`),
   `remote.ts`, `remoteMove.ts`, `useWalks.ts` comment, `RoomMap.tsx` doc, and the map wiring in
   `CheckinPage.tsx` (`positionsByMember` with `seated`). Update the existing tests by keys only, plus A2-A6 and A12.
   Gate: golden and every existing expectation unchanged.
2. **`SIM-229.1: emotes, bubbles and own entry by member`**: `emotes.ts`, `bubbles.ts`, `seat-presence.ts`
   (`seatKeyed`), `own-entry.ts`, and the `CheckinPage.tsx` wiring (`ownMemberIdOf`, `seatKeyed`). Tests A7-A11.
3. **`SIM-229.1: Online tab and find a colleague show Lobby`**: `whos-here.ts`, `find-colleague.ts`,
   `useFindColleague.ts`, `FindColleague.tsx`, `WhosHere.tsx`, copy, and `CheckinPage.tsx` (all members to the Online
   tab, the lobby target, the `lobbies` prop). Tests A13-A16.

Rules:
- **R1:** every new function is in `src/lib/**` (pure, lib → lib). UI files import lib through `@/`. No server
  import. `pnpm check:layers`.
- **R4:** no server change, no look DTO, nothing from Part B. The map still draws only seated members (`seated`) until
  Part B.
- **R5:** checks `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
- **R6:** the lobby presence reads in find a colleague use the existing org-scoped `GET` room presence, as for seat
  rooms. No new cross-org read.
- **D36:** copy only in `src/ui/copy/presence.ts` and `src/ui/copy/find-colleague.ts`.
- **D78 / OQ-283:** find a colleague reads only what PRE-06 already shows (the room presence of open rooms). No new
  list.

## Specialist input used
- frontend-developer Rec 1 (re-key by memberId; `seatId` kept as the home): **adopted**. In Part A, `seatId` stays
  non-null. Part B widens it to `string | null`, with the spawn tile derived and never stored.
- frontend-developer and architect "two steps": **adopted** as the split (Q1).
- architect Rec 3 (static layer keyed by seat at one boundary): **adopted** as `seatKeyed`. SeatOverlay, FollowTags,
  wave, pets and depth are untouched in Part A.
- architect Rec 2 (one member roster, diffed): **adopted for the remote store in Part A** (`reconcile` roster).
  The presence diff in `walk.ts` moves to a roster in Part B, where seatless members first need it.
- architect Rec 6 commit C (Online tab and find a colleague): **adopted** as commit 3.
- architect Rec 5 / FE "spawn parity test": **Part B** (B1).
- architect Rec 7 (optional look fields in the presence DTO): **not in Part A**. Offered for Part B as Q3, because
  the spec does not ask for a DTO change.
- FE open question 1 / architect Q1 (spawn collisions): **Q2**. The shared pure function is kept. The server has no
  occupancy check.
- FE Q2 / architect Q3 (lobby pets): **Q4**. Default: not drawn.
- FE Q3 / architect Finding 6 (own member id): **adopted**. `chatPanel.view.ownMemberId`
  (`useChatPanel.ts:109`, `210`) with the seat view `avatarSeed` as fallback (`ownMemberIdOf`).
- FE Q4 (no spawn tile): **Part B**. Skip silently, since the server refuses with `lobby_no_space`.
- architect Q5 (find target `{roomCode, memberId}`): **adapted**. Part A uses `{kind:"lobby", roomCode, name}`
  (switch and announce). Focusing the character is Part B (B5).

## Assumptions
- `/api/chat/me` (already loaded by `useChatPanel`) gives the own member id. Until it loads, the own seat view's
  `avatarSeed` stands in, which is the same id for a seated member. A lobby member's own entry waits for it (Part B).
- In Part A a seatless Online row is not focusable and shows "Not on the map" (`presenceCopy.notOnMap`). That is
  true until Part B draws lobby members.
- Find a colleague reads one extra room presence per open lobby per search. With no cap (OQ-282) and few lobbies per
  org, this is acceptable. The reads already run in parallel (`Promise.all`).
- A member checked in to a lobby who also has seats gets the lobby row first, then their seat rows marked "Not in
  today" (PRE-12 ordering: the checked-in place comes first).
- Hotspots: no other open ticket (`IN_PROGRESS` / `REVIEW` / `DONE`) edits these files. SIM-229.2 (BACKLOG) will touch
  `CheckinPage.tsx` and `src/ui/copy/*` later, so expect a rebase there.

## Blocking questions
None block Part A. Ming answers these in the approval round. Each has a default:

1. **Q1 Split.** Should Part B (door spawn, walk-in/out, lobby controls, focus a lobby character) be a new ticket?
   **Default: yes.** This PR is Part A (about 500 lines, mostly a mechanical re-key, golden unchanged). Part B becomes
   **SIM-229.3 "Lobby on the map: door spawn, walk-in/out, lobby controls (PRE-16)"**: P1, M, ui and architecture,
   depends on SIM-229.1, Gate plan-approval, placed on the board before SIM-229.2. It carries ticket AC2, AC3 end to
   end, and B1-B5. Alternative: one PR, with Part B as commit 4. That PR would be about 1000 lines.
2. **Q2 AC2 wording.** The server picks `fnv1a(memberId) % pool` with no occupancy check, so with one door two lobby
   members can share a tile. "Drawn on different spawn tiles, matching the server's pick" cannot both hold.
   **Default:** reword AC2 to "each lobby member with no position is drawn at `spawnTile(grid, memberId)`, the server's
   own function and grid. The test uses two ids that hash to different tiles. Sharing the door tile on a collision is
   accepted." Collision spreading would change the shared server function, so it goes to a follow-up if wanted.
3. **Q3 Lobby look (Part B).** The client gets a member's character only from `SeatView`, and a lobby has no seats.
   **Default: yes.** In Part B, add an optional `character?` field to `RoomPresenceMember` for seatless rows, resolved
   on the server as `src/server/layout/layout.ts` does for seat views. The change is additive and touches no High
   path. Older answers fall back to the look derived from the seed. Alternative: no server change; lobby members show
   the seed look, which differs from their chosen character.
4. **Q4 Pets in a lobby (Part B).** **Default: not drawn.** A follow-up ticket covers them, because the pet rests and
   the off-seat allocator are seat-based.
5. **Q5 Find a colleague in Part A.** **Default:** a member checked in to a lobby shows "<lobby name> (Lobby) ·
   Checked in today". Picking it switches the map to the lobby and announces "Showing <name> (Lobby)". Centring on
   the character comes with Part B. Alternative: keep lobby rows unpickable until Part B.

## Split proposal
- **Slice A, this plan (SIM-229.1):** re-key by member with no seated behaviour change, plus the Online tab and find
  a colleague "Lobby". Everything above.
- **Slice B (proposed SIM-229.3), outline for its plan:**
  - `src/lib/sprites/move.ts`: `Motion.seatId: string | null`. New `atHome(who, seatId, grid)`, which for a lobby
    member is a `stand` rest at the spawn tile. New `homeTile(m, grid)` = `grid.spots[seatId]` or
    `spawnTile(grid, memberId)`. `origin` / `go` / `revalidate` / `presenceMove` use `homeTile`. `isAway`,
    `ownHiddenSeat` and `seatLook` are false or null for a null seat. The `seat` intent goes to the spawn tile and
    writes a reset.
  - `src/lib/sprites/walk.ts`: `Baseline` diffs a member roster (`memberId → {seatId | null, who}`). The `Intent`
    seat fields become nullable. `planWalk` gets a lobby branch: `findPath(grid, grid.entries, spawn)` for a walk-in
    (a fade at the spawn tile with no door), a walk-out from the current tile, and a standing end state with reduced
    motion.
  - `src/lib/sprites/remote.ts`: a lobby motion is always kept (no static layer draws it). With no target it stands
    at the spawn tile.
  - New `src/lib/presence/home.ts`: `homeOf(member, grid)` on the shared `spawnTile`. A parity test builds the grid
    as `src/server/presence/spawn.ts` does. No spawn before the catalog items load (RoomMap `items ?? []`).
  - `src/ui/roomlayout/ownMove.ts`, `remoteMove.ts`, `RoomMap.tsx`, `FollowTags.tsx` / `follow.ts` (tags and bubbles
    of lobby characters keyed by member id), `WalkLayer.tsx`.
  - `CheckinPage.tsx`: steering in a lobby (`my.seatId === null`), "Back to my seat" hidden, and the drawn set =
    seated + lobby members. A lobby Online card and find target focus the character.
  - Q3 server field if accepted: `src/lib/presence/types.ts`, `src/server/presence/read.ts`.
  - Tests: B1-B5 above, plus `ownMove.test.ts` lobby own walk and the remote room-move case.
