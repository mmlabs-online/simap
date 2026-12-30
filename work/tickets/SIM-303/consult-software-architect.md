# Consult: software-architect (SIM-303)

**SIM-303 architecture consult** (paths relative to `/home/user/simap`; read-only, no tests run)

## Findings

1. **The review claim is wrong.** Layout saves do not drop all positions. Changed-key entries are re-checked and kept if the tile still has the same kind (`src/server/positions/positions.ts:205-213`, `:295-323`; test `positions.db.test.ts:254`).
   - What does drop is *reach*. `src/lib/lottery/near.ts:31` ignores an entry with an old `layoutVersion` until a positions read or sit write re-stamps it, so a sitter can get `too_far`.
   - **Today's clearing is therefore not enough.** If the table moves 2 tiles left, the banker's old tile becomes seat 2's chair. Both are "sit", so the entry survives.
2. **Spots.** `sitSpotsOf` (`src/lib/sprites/sit-spots.ts:31`) feeds `walkGrid`, so client and server both get the chairs. Consumers:
   - `walkTarget`: own clicks, arrow keys and remote drawing. Clients will treat chairs as ordinary sit spots until SIM-304.
   - `revalidate` (`move.ts:399`): has the same "another chair on this tile" blind spot.
   - `placement.ts:974`: no effect when the set is drawn in parts (`:593-602`).
   - `arenaStandTile` accepts only free tiles, and scene code filters on `scene`: both unaffected.
   - The set cannot be placed yet (`xidach.ts:13`), so `main` stays releasable.
3. **SIM-298 eviction only clears** (`positions.ts:232`). GAM-16 needs a relocation.
4. **Import cycle confirmed:** `xidach/rounds` → `lottery/near` → `positions` (`near.ts:10`).
5. **The server never checks a path**, only `walkTarget`. That is existing PRE-09 behaviour.

## Recommendations

**R1. Chair identity (AC1, AC5).** Special-case `XIDACH_LARGE_KEY` in `sitSpotsOf`: return `XIDACH_CHAIRS` as spots with `chair: 0..6`. The old table gets none.
- Store `chair` on `PositionEntry`. In both re-check blocks, keep an entry only if the tile's chair index equals the stored one. Offsets are unique, so same tile plus same index means the table did not move.
- This also covers removal and replacement by a sofa.

**R2. Owner module (AC1, AC6).** New `src/server/xidach/chair-owner.ts`, importing only `orgQuery` and `REVEAL_MS`.
- One query by org, room and member returns the caller's chair (banker 0, else `seat`), round id and `opened_at`.
- Use the round selection of `read.ts:84-87` and DB `clock_timestamp()`, not the app clock. Reveal is over at `ended_at + 10 s`; cancelled means no owner.
- Select no cards, bets or status. Return the same bare 409 in every refused case.

**R3. Placement in `setOwnPosition`.** After `gridFor`, before the synchronous block, and only if the target tile has a `chair`. Rooms without the table pay no query; a chair write pays one, on existing partial indexes. Validate `position_invalid` first.

**R4. Races (AC2, AC4).** Keep decide, relocate and store in one tick.
- *Round ends or is cancelled after the query:* harmless; same as sitting just before.
- *New round opens in between:* a delayed old owner could evict the new one. Store `opened_at` with the chair entry and never evict a holder from a later round (answer `not_your_chair`).
- *Two bets:* the round lock and unique `(round, seat)` already give two chairs.
- *Two owners in a row:* each evicts the previous holder; one entry per member prevents double seating.

**R5. Relocation (AC4).** If the holder is stale (checked out), clear. Otherwise write a standing entry with their own presence, new `heldSince`, no `chair`.
- Reuse `fallbackTile` (`src/lib/sprites/sit-fallback.ts:16`), with `from` = the holder's own seat spot or lobby spawn tile, **not the chair**. With the table against the top wall, (2,0) and (4,0) are enclosed pockets; starting from the chair could trap someone there.
- Null result: clear the entry, so they draw at their seat.
- Send one signal after all store changes.

**R6. How browsers learn.** Viewers re-read on `positions`. The displaced member's steering tab sees an entry unlike its last write and adopts it without writing (`own-entry.ts:43`, `CheckinPage.tsx:501-519`). This needs a stable read, so test it with a write in flight.

**R7. Former players (AC3).** Never clear on round end; ownership is checked only on writes.

**R8. New code.** Add `not_your_chair` to `PositionRefusal`, `src/lib/api/error.ts`, `src/ui/copy/api.ts` and `NO_REPEAT` (`usePositions.ts:43`).

Check-out needs nothing new: reads drop the entry (`positions.ts:288-292`) and sits treat it as stale.

## Risks

- **Several processes:** positions and their signal are per process (spec: single instance). Ownership stays right because it comes from the DB; occupancy may differ during a deploy overlap.
- **Layout save sends no room signal** that I found, so viewers may see old sitters until their next read.
- **Overdue rounds** stay "live" until a request settles them, so owners may sit a little longer. Do not settle from the position route.

## Open questions

1. A former player's repeated write for the chair they still hold: 409 or no-op? AC1 read literally says 409. Default: 409, entry untouched.
2. Should reach survive a layout save? Default: follow-up, not this ticket.

## SIM-304 needs

- `chair` on grid spots, and the seat-to-chair mapping (index 0 = banker).
- `not_your_chair` handling: today only `spot_taken` moves the character back (`position-answers.ts:17`).
- Own-chair override of `takenSitSpots`, since an old sitter may still show there.
- Chairs blocked for non-owners on click and arrow keys, and a chair check in `revalidate`.
- The `OFFERED_XIDACH_TABLE` flip, after the seed check in `work/tickets/SIM-302/security-review.md:14`.
