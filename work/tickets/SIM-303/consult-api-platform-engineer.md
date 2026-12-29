# Consult: api-platform-engineer (SIM-303)

**Findings** (P = `src/server/positions/positions.ts`)
- **Request:** unchanged, `{x,y,sit?}`, and `anySpot` is irrelevant to chairs (`src/lib/validate/position.ts:12-37`). Success body is unchanged too.
- **Chairs are not sit spots yet:** their tiles are blocked (`src/lib/sprites/xidach.ts:73-77`, `walk-path.ts:80-84`), so a sit returns 422 `position_invalid`. SIM-303 must add them.
- **Own chair:** existing responses suffice. `you === "banker"` means chair 0. For a player, only their own row has `bet` (`src/lib/xidach/view.ts:118-126`), and its `seat` is 1-6. The bet and `me` answers carry the same view. Coordinates come from the layout and `XIDACH_CHAIRS`.
- **Taken chairs:** the positions read lists every `x,y,sit` (P:332-334).
- **Realtime:** one `positions` signal (P:254) covers a displacement. The displaced member's steering tab follows its moved or removed entry (`CheckinPage.tsx:500-519`). No new signal is needed.

**Recommendations**
1. **Order:** keep 404, `not_checked_in`, `not_checked_in_here`, grid, reset, 422. Then read ownership, only for chair tiles, and refuse 409 `not_your_chair` before the cleanup writes at P:206-213. Occupancy comes last (AC1, R7).
2. **Refusal:** body is only `{error:{code}}`, identical for occupied or empty chairs and with or without a round (AC6). A non-owner never gets `spot_taken`. Keep `unavailable` for 503 and network failure (`route.ts:30`, `positions-api.ts:75`). A failed round read must not allow the sit.
3. **Round query:** scope by org and room. Include `betting`, `players`, `banker`, and `finished` within `REVEAL_MS` by DB time, not `cancelled` (as `read.ts:81-89`).
4. **Retries:** if the caller already sits on that tile with the same check-in, accept it even after the reveal. This is not "sitting down again" (AC4).
5. **Displacement:** `decideSit` only clears stale holders (`sit-spots.ts:20-26`). For a live earlier holder, rewrite the entry to `fallbackTile(...)` with `sit:false`, or clear it if none (AC3). Truly stale holders are only cleared.
6. **Stale ownership:** do not displace an entry written after the ownership read; answer `spot_taken`. Otherwise a late write from an ended round can evict the new owner.
7. **Client minimum:** add the code to `src/lib/api/error.ts:99` and `src/ui/copy/api.ts:120`, to `NO_REPEAT` (`usePositions.ts:43`), and handle it in `position-answers.ts:15-18`.

**Risks**
- **Moved table (AC5):** revalidation checks only tile validity and `sit` (P:209-212, P:317). A table shifted so an old chair lands on another chair, or a sofa, keeps the sitter. Store the chair identity (table origin and index) on the entry and compare it in both places.
- **Old tabs:** older bundles see chairs as blocked, and the large table is not offered until SIM-304 (`xidach.ts:13`), so exposure is very small. A tab that ignores the new code keeps drawing itself on the chair while others do not.
- **SIM-304:** the client's `takenSitSpots` must exclude the own chair, or the owner's walk is refused as `taken` (`walk-path.ts:181`).

**Open questions**
- Is "beside it" only the four neighbours? I assume yes (`fallbackTile`).
- Is recommendation 4 acceptable under GAM-16's "everyone when no round is on"? I read it as covering new sits only.

**Tests**
- `positions.unit.test.ts`:
  - banker, each player, outsider and no round
  - refusal writes and signals nothing, and is identical for empty and held chairs
  - refusal order against 422
  - reveal boundary and cancelled
  - re-send after the round
  - displacement with a free tile, without one, and with a stale holder
  - late write against a newer owner
  - table moved onto another chair, moved away, and removed
- `positions.db.test.ts`:
  - two parallel bets give two chairs
  - new round over old sitters
  - check-out
  - participant of another room's round
  - another org
- `route.test.ts`: 409 `not_your_chair` body, next to line 101.
- `walk-path.test.ts`: chair spots; the old table has none.
- `usePositions.test.ts`: no repeat on `not_your_chair`.

I ran no tests; this is from reading the code. Spec: GAM-16 is at `/home/user/simap/docs/spec-v1.md:4358-4399`, and I found no conflict with the ticket at `/home/user/simap/work/tickets/SIM-303/ticket.md`.
