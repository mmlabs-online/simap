# Consult — software-architect (SIM-229.3)

SIM-229.3 architect consult (Part B). This builds on /home/user/simap/work/tickets/SIM-229.1/consult-software-architect.md and does not repeat it.

## Findings
1. **Each room holds only one kind of member.** A lobby cannot have seats: `src/server/layout/save.ts:79` and `src/server/seats/seats.ts:375` refuse with `lobby_no_seats`. `activeWhere` (`src/server/presence/sql.ts:16-18`) allows a seatless row only when `r.lobby` is set. So within one room's baseline a member never changes between seated and seatless. In a lobby the only walk intents are `in` and `out`, never `move`. A move between rooms resets the baseline (`presenceStep`, `walk.ts:125-139`). The viewer sees an `out` in the old room, and the new room starts from a fresh baseline. Emotes and bubbles already follow the member because they are keyed by member id.
2. **The server never stores a spawn tile.** `lobbySpawn` (`src/server/presence/spawn.ts`) only decides whether a lobby has space (`presence.ts:241, 430, 538`). `lottery/near.ts:59-62` works out the tile again from `readLayoutRows`, then `walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes)`, then `spawnTile`. So matching the server means using the same derivation on the same layout DTO; no stored value exists to fall out of date. A lobby has empty `seatShapes`. The client gets `items` in the same layout answer (`RoomMapSection.tsx:124`), so "catalog loaded" means the MapView for this room is loaded. One place can differ: `toMapView` filters `body.items` through `validItem` (`map-view.ts:210`), and the server uses the rows unfiltered.
3. **Where the `character?` field goes in `read.ts`.** Add `m.pixel_look_v2` to the select at lines 30-31; it comes from the `members` join, which already repeats org_id. Then, only if `rows.some(r => r.seat_id === null)`, call `readLookOptions(db, scope)` once and set `character: characterOfStored({ v2, v1: null, seed: member_id }, opts)` on the seatless rows only. That is the same gating as `layout.ts:237-258`.
   - **Query cost:** zero extra queries for seat rooms. For a lobby, 3 small org-scoped selects. Find-a-colleague reads every open lobby per search (SIM-229.1 Part A), so that is 3 queries per lobby per search. This is acceptable with few lobbies.
   - **R6:** `readLookOptions` uses `orgQuery` with the token scope. No cross-org read.
   - **Contract:** the field is additive and optional. Seated rows are unchanged, so existing `toEqual` tests on seated rooms still pass. `lobby-read.db.test.ts` L2 needs updating.
   - **Risk tier:** `src/server/presence/read.ts` and `src/lib/presence/types.ts` match no High glob in `.github/risk-tiers.yml` (only `src/server/**/auth*`, `src/server/http/**` and `src/server/identity/**` are High there). The PR is Medium.
4. **The client does not validate the presence answer.** `presence-api.ts:77-79` casts the body without checking it. A bad `character` would reach the drawing code.
5. **Reset in a lobby needs care.** `ownMove.ts:119-126` writes `{kind:"reset"}` only when the rest kind is `"seat"`. The SIM-229.1 sketch makes `atHome` "a `stand` rest at the spawn tile". With that, a lobby reset would write a stored position at the spawn tile instead of clearing it. `applyRemote` (line 140) and other guards return early when there is no `ownSeatId`, which would block steering in a lobby. `walkTarget` already accepts `ownSeatId: null`.
6. **Ordering on a move out of a lobby.** The server clears the position on a move (PRE-16), and that clear can arrive before the presence change. The walk-out would then start from the spawn tile, not from where the character last stood.

## Recommendations
1. **Server (B1 look, Q3):** implement Finding 3 as described. Leave out `pet` (Q4). Add a DB test: a lobby row has `character`, a seated row has none, and another org's look options are never used.
2. **Client parse:** build the lobby `Who` with `parseCharacterLook(m.character)`, as `toSeatView` does (`map-view.ts:131`). If it is missing or invalid, use the look derived from the seed. Add `character` to `memberKey` in CheckinPage, or a look change will not redraw.
3. **Home model:**
   - Use a home rest, not a stand rest: rename `Rest {kind:"seat"}` to `{kind:"home"}` with `seatId: string | null`, and add `homeTile(m, grid)` that returns the seat spot or the spawn tile.
   - Then reset still writes `reset` (Finding 5).
   - `isAway`, `seatLook` and `ownHiddenSeat` return false or null for a null seat.
   - Replace the `ownSeatId` guards in `ownMove.ts` with a "has a home" check.
4. **Spawn parity (B1):**
   - Put `homeOf` in new `src/lib/presence/home.ts`.
   - Compute it only from RoomMap's existing `grid`, which is built once. Do not build a second grid in CheckinPage.
   - Return nothing when `grid` is null or the MapView is for another room.
   - The parity test feeds a server-shaped layout DTO (including a hidden item) through `toMapView`, then RoomMap's grid build. It compares the result with the `readLayoutRows`→`walkGrid` path built from the same rows. That also covers the `validItem` difference.
5. **Walk baseline (Finding 1):**
   - Do not replace the seat maps. Add `lobby: ReadonlyMap<memberId, Who>` to `Baseline`, and diff it as plain set in/out.
   - `Intent` gains `{kind:"in"|"out"; seat: null; memberId; who}`.
   - `diffPresence` for seats is left as it is, so seat-room walk tests and the golden snapshot do not change (AC6).
   - The lobby `planWalk` branch:
     - `in`: `findPath(grid, grid.entries, spawn)`, or a fade at the spawn tile when there is no door.
     - `out`: the path from the member's current tile, taken from the remote motion, to an entry.
     - Reduced motion: no walk, shown standing.
6. **Room-move ordering (B4):** for a lobby `out`, take the start tile from the remote motion as it was before the position clear. In `reconcile`, keep the last tile of a member who is still in the roster. Add a `remote.test.ts` case where the position clear arrives before the presence change.
7. **Focus (B5):** pass `focusMember` to RoomMap, which resolves the motion tile or else the spawn tile. Keep the focus helper pure in lib.
8. **Diff size:** the estimate is about 400 lines of source and 400 of tests, which is over the ~600-line target. Split into ordered commits, not tickets:
   1. Server `character?` with its DB test (about 80 lines; can deploy ahead of the client).
   2. Lib: home rest, `home.ts`, parity test, walk lobby branch (no UI wiring).
   3. UI wiring: ownMove, remoteMove, RoomMap, WalkLayer and follow, CheckinPage controls and focus.

   Only split commit 1 into its own PR if the source diff goes over about 450 lines.

## Risks
- If the client grid is built from the layout before the latest catalog edit, its spawn tile differs from the server's until the next layout read. The server's grid key covers item edits that do not bump the layout version. The effect is cosmetic; the server never stores the tile.
- The `Rest` rename touches `depth.ts`, `pet-*` and `follow.ts`, which read seat rests. Keep the rename to a type alias if it starts to spread, to protect the golden snapshot.
- Members whose ids hash to the same tile overlap (accepted under Q2).
- Find-a-colleague's lobby reads get heavier. The SIM-229.1 review also noted that one failed lobby read fails the whole search.

## Open questions (defaults)
1. Should `character` be sent for seated rows too, to remove the seat-view dependency? Default: **no**, seatless rows only.
2. One PR or two? Default: **one PR, 3 commits**, split only if source is over about 450 lines.
3. Should a lobby walk-out use the exit nearest to the current tile or the spawn door? Default: **nearest entry by path**.
4. Should a failed lobby presence read be tolerated in find a colleague? Default: **follow-up**, not in this ticket (R4).

Key files:
- /home/user/simap/src/server/presence/read.ts
- /home/user/simap/src/server/layout/layout.ts
- /home/user/simap/src/server/presence/spawn.ts
- /home/user/simap/src/server/lottery/near.ts
- /home/user/simap/src/lib/presence/spawn.ts
- /home/user/simap/src/lib/presence/types.ts
- /home/user/simap/src/lib/sprites/walk.ts
- /home/user/simap/src/lib/sprites/move.ts
- /home/user/simap/src/lib/sprites/map-view.ts
- /home/user/simap/src/ui/roomlayout/ownMove.ts
- /home/user/simap/src/ui/roomlayout/RoomMap.tsx
- /home/user/simap/src/ui/checkin/presence-api.ts
- /home/user/simap/.github/risk-tiers.yml
