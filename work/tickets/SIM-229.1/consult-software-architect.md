# Consult — software-architect (SIM-229.1)

## SIM-229.1 architect consult: re-keying map characters from seat to member

### Findings
1. **The realtime wire format is already keyed by member.** `RoomPositionDto`, `EmoteDto`, `SitHolderEntry` and chat `author.memberId` all carry `memberId`. Seat keys only appear when the client converts them for drawing: `positionsBySeat` (`src/lib/sprites/remote.ts:20`), the emote projection (`src/lib/realtime/emotes.ts:59-69`), the bubble projection (`src/lib/chat/bubbles.ts:58-68`) and `ownPosition` (`src/lib/realtime/own-entry.ts:15`, which finds "me" by `seatId`). So no event payload has to change.
2. **The walk and motion model is keyed by seat all the way down.** `Motion.seatId` with `Rest {kind:"seat"}` (`move.ts:23-59`), `Intent {seat|from/to}`, and `Baseline.presence/views` as seat maps that `diffPresence` diffs (`walk.ts:34-116`). `reconcile`, `presenceRemote`, `remoteHiddenSeats`, pet rests and `wave.ts` are all keyed by seat. `Who.seed` is already the memberId (`seat-presence.ts:8`), so a member identity is already available.
3. **Data gap: a lobby member has no look on the client.** Character, PixelLook and pet only arrive through `SeatView`, which is keyed by seats in this room's layout (`src/server/layout/layout.ts:235-258`). `RoomPresenceMember` has no look fields, and `src/server/presence/**` never resolves one. This also covers a seat holder who checks in to a lobby (OQ-284): their seat is in another room.
4. **The client can compute the same spawn tile as the server.** The server uses `readLayoutRows`, which includes hidden catalog rows, then `walkGrid(layout, catalogSpecs(items), seatShapes)` and `spawnTile(grid, memberId)`. The GET layout DTO carries the same layout, items (hidden ones included, D67) and seatShapes. RoomMap builds the same grid (`RoomMap.tsx:258`). One caveat: `items ?? []` falls back to registry-only specs before the catalog loads.
5. **The spawn pick ignores who is already standing there.** The pool is door entry tiles that are free in the layout, else free walkable tiles, and the pick is `fnv1a(memberId) % pool.length`. With one door, or a small pool, two members get the same tile. So the AC "two lobby members … on different spawn tiles" cannot be guaranteed while also matching the server's pick.
6. The own memberId is already available on the client (`me.memberId`, `useChatPanel.ts:109`).

### Recommendations
1. **Identity key = `memberId`** (AC3). Change `Motion.seatId` to `Motion.memberId` plus `home: {kind:"seat"; seatId} | {kind:"spawn"; tile}`. Rename `Rest "seat"` to `"home"`. Put the `grid.spots[seatId]` lookups behind one `homeTile(home, grid)` helper. Replace `Intent` with `{kind; memberId; from?: Home; to?: Home; who}`.
2. **Build one member roster and diff it.** Use `Map<memberId, {home, who}>` from presence `members` (all of them, not `filter(isSeated)`) joined with seatViews for seated members. `diffPresence` diffs that roster. Moves between seat and spawn, and room moves (out in one room, in in the other), then fall out naturally.
3. **Keep the static layer keyed by seat at one boundary.** `seatPresenceMap`, SeatOverlay, the hidden-seats list (derived from motions where `home.kind === "seat"`) and pet rests stay as they are. This protects AC1 and keeps the golden snapshot unchanged. Emote, bubble and position projections move to `Record<memberId, …>`, and the draw step looks up each character's anchor by member.
4. **Own entry:** `ownPosition(positions, ownMemberId)`. `ownRemoteFor` takes `memberId` instead of `seatId`. "Reset" then returns to `home`, which is the spawn tile in a lobby. Hide "Back to my seat" and the open tag when `home.kind === "spawn"`.
5. **Client spawn:** a pure helper `homeOf(member, grid)` in `src/lib/presence/` that calls the shared `spawnTile`. This is R1-clean: lib→lib, and the server keeps importing the same function. Don't compute spawns until the catalog items have loaded. Add a parity unit test that uses the same layout fixture and builds the grid the same way as `src/server/presence/spawn.ts`. Reduced motion shows the character standing on the spawn tile (fade, no walk). Walk-in and walk-out reuse `pathFromDoor`-style pathing from the spawn tile or the current tile.
6. **Split the work so each part is reviewable:**
   - **Commit/PR A:** a pure re-key refactor with no behaviour change. Seat rooms only. The golden snapshot stays unchanged and is the proof.
   - **Commit/PR B:** lobby behaviour. Roster includes seatless members, spawn home, the look fallback (Rec 7), hidden controls.
   - **Commit/PR C:** Online tab and find a colleague show "Lobby" (copy in `src/ui/copy/`). This means `whos-here.ts`, `useFindColleague.ts` and `FindTarget` accept a null seat, and find a colleague focuses the member, not a seat code.
7. **Look for a lobby member:** add optional `character?` / `pet?` fields to `RoomPresenceMember` for seatless rows, resolved with `readLookOptions` + `characterOfStored`, as in `layout.ts`. When they are missing, the client falls back to the look derived from the seed (`avatarFor(memberId)`), the same as older answers that lack `SeatView.character`.

### Risks
- **Scope (R4):** Rec 7 touches the server presence read. The plan must name it, or it becomes a follow-up. This is probably a High path, which means plan approval.
- **AC2 conflict:** spawn collisions are expected (Finding 5). If the client spreads members apart on its own, it diverges from the server's pick (which `lottery/near.ts` also uses).
- **Grid mismatch:** if the client grid is built from a stale layout version or a catalog that is not loaded yet, its spawn differs from the server's. Mitigation: key the grid by layout version and wait for the catalog items.
- **Pets:** `PetRests` and the pet-follow code are keyed by seat. A lobby member's pet has no rest tile.
- **Diff size:** about 35 UI files and several large test files (`ownMove.test.ts`, `SeatOverlay.test.tsx`) reference seats. Without the A/B split the review becomes hard to follow.

### Open questions (each with a suggested default)
1. **AC2 wording:** change it to "each lobby member is drawn on `spawnTile(grid, memberId)`, matching the server". The test uses two ids that hash to different tiles, and overlap at the door is accepted. Default: yes, and tell Ming.
2. **Lobby looks:** add the optional look fields to the presence DTO in this ticket (Rec 7)? Default: yes, as additive optional fields, with the seed-look fallback.
3. **Pets in a lobby:** default: not drawn in 229.1. Follow-up ticket.
4. **One PR or three:** default: one PR in three commits (A, B, C), with A reviewed first against the unchanged golden snapshot.
5. **Find a colleague target for a lobby member:** default: `FindTarget {roomCode, memberId}`. Focus pans to the member's character, and the announcement names the lobby.

**Out of scope (SIM-229.2):** cards, switcher, editor and dashboard. That includes the "Lobby" label in the room switcher, welcome and request cards, the editor's no-door warning, and the "In lobbies now" count.

Key files:
- /home/user/simap/src/lib/sprites/move.ts
- /home/user/simap/src/lib/sprites/walk.ts
- /home/user/simap/src/lib/sprites/remote.ts
- /home/user/simap/src/lib/realtime/own-entry.ts
- /home/user/simap/src/lib/realtime/emotes.ts
- /home/user/simap/src/lib/chat/bubbles.ts
- /home/user/simap/src/lib/presence/spawn.ts
- /home/user/simap/src/lib/presence/types.ts
- /home/user/simap/src/lib/presence/seat-presence.ts
- /home/user/simap/src/server/presence/spawn.ts
- /home/user/simap/src/server/layout/layout.ts
- /home/user/simap/src/ui/roomlayout/RoomMap.tsx
