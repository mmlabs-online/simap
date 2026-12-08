# GAME-035: Positions re-sync hardening: multi-tab own position and walk-out from the current position

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | GAME-032, GAME-033 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | claude@2026-12-08T01:14:08Z |
| PR | — |

Track: GAME (runs on `main`, D144). Split from GAME-032 in batch 2026-12-07-3, question 11 (Ming: default yes).

## Goal
Every tab and every viewer agrees on where a member stands: a move in one tab shows in the member's other tabs, and a check-out walks out from where the character stands.

## Scope reference
Spec PRE-09 *Shared positions* (OQ-126 other tabs; `:1587`); PRE-07 `:1399`; D152.

## Scope
- Own entry from another tab: when a read's own entry differs from this tab's last acknowledged write and no write is in flight, move the own character there (`ownMove.adoptRemote(rest)` via `moveTo`); while a local walk runs, hold it and apply it at `settle`. Echoes of this tab's own write do nothing.
- Route presence intents of a remote member who is away out of `startWalks` into the remote store (generalise `splitOwn`), so check-out walks out from the current tile.
- Check-out ordering race: a cleared position of a still-present member waits for the next presence answer (or triggers a presence refresh) before jumping.
- Optional: compare `layoutVersion` with the client layout and reload the layout when the server is newer.

## Out of scope
- Away-from-seat seat look (GAME-034).

## Acceptance criteria
- [ ] A move in one tab shows in the same member's other tab; this tab's own echo does nothing; an adopted move during a local walk applies at settle.
- [ ] A remote member who checks out while standing away walks out from where they stand.
- [ ] A cleared position followed by a check-out never jumps to the seat and then walks out from it.

## Technical notes
- Files: `src/ui/roomlayout/ownMove.ts`, `remoteMove.ts`, `useWalks.ts`, `src/ui/checkin/usePositions.ts`, `src/lib/sprites/remote.ts`.

## Test plan
- Unit: own-entry adoption (echo ignored, other tab adopted, queued during a walk), remote walk-out from a standing tile, the race order.
- Manual: two tabs of one member; two browsers, check-out while standing.

## Notes / answers from Ming
- Plan approved (2026-12-08, batch 2026-12-08-1).
- Merge approved (2026-12-08, batch 2026-12-08-1).
- 2026-12-08: batch questions 5–9 answered at their defaults (see work/batches/2026-12-08-1.md).

## Handoff
