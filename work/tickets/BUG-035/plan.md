Status: READY

# Plan — BUG-035: SiLoteri kiosk: Buy area can stay hidden after check-in near the kiosk, and the buying pose is skipped after a walk

## Scope summary
Bug ticket: the scope reference is the bug report in ticket.md.
- Expected (A): "The Buy area shows as soon as the member is checked in near the kiosk (GAM-05)."
- Expected (B): "The character faces the kiosk while the Buy area is shown (GAM-04 buying pose), however it got there."
- Scope: "Fix both causes above in `CheckinPage` (and the smallest helper change they need); nothing else."
- Out of scope: other SiLoteri follow-ups (winner ids in DTO, history test numbers, LED "0", eslint-disable leftovers, card a11y).

### Root cause (confirmed, with a corrected location; the ticket's line numbers are stale)
- (A) confirmed. `src/ui/checkin/CheckinPage.tsx:507-510`: `useEffect(() => { setLotteryOpen(false); setKioskNear(false); }, [roomId, steer])`. On check-in `steer` flips true, RoomMap reports the own tile (`RoomMap.tsx:570-571` `followOwn` -> `onListenerTile` -> `onKioskTile`, `CheckinPage.tsx:492-495`) during the child's effects, which run before this parent passive effect, so the fresh `setKioskNear(true)` is overwritten with `false`. No later tile report arrives while the character stands still, so `kioskNear` stays false until the member moves. `kioskNear` is a flag that is reset instead of being derived from the last tile.
- (B) confirmed. `CheckinPage.tsx:518-528`: the face effect depends on `kioskNear`, which flips true on a mid-walk frame (the walker reports a fractional tile per frame, `RoomMap.tsx:570`). `go()` in `src/lib/sprites/move.ts:168-170` returns `same()` for `face` while `walkRunning`, and `ownMove.ts:207-214` just passes it through. Nothing re-runs the effect when the walk ends, so the character keeps its walking direction. Note `rest` is already set to the destination at walk start (`move.ts:203-221`), so the turn must be sent after the walk, not mid-walk (the final tile can differ from the tile where "near" first became true).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Regression (A) fails on `main`, passes after: checked in at a seat within reach of the kiosk, the Buy gate shows without any move | `src/lib/lottery/panel.test.ts › kioskNearFor`: a tile reported for the current room, with `steer` true and a kiosk within reach, gives `true` with no further report; the reset sequence (steer false -> true, same tile) still gives `true`. Fails on main (helper missing; the old flag logic cannot express it) |
| 2 | Regression (B) fails on `main`, passes after: a walk that ends next to the kiosk while the Buy area is shown ends with the character facing the kiosk | `src/lib/lottery/panel.test.ts › kioskFaceDir` (fractional mid-walk tile -> `null`; integer rest tile near kiosk -> `dirToward` the kiosk; not near -> `null`) plus `src/lib/sprites/move.test.ts` / `ownMove.test.ts` case "face sent while walking is ignored, the same face sent at rest turns" |
| 3 | Facing stays local: no position write, no announcement | Existing `ownMove.test.ts:441-452` stays green; no change to `ownMove.ts`/`move.ts` (review diff shows none) |
| 4 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

## Ming verification after merge
Local look on a room with the kiosk (real browser, real walking animation): (A) check in at a seat within 2 tiles of the kiosk, open the panel without moving: Buy area shows. (B) start walking toward the kiosk, open the panel mid-walk: the character turns to the kiosk when it stops.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/panel.ts` | Add pure helpers: `kioskNearFor({ steer, tileRoomId, roomId, tile, kiosk })` and `kioskFaceDir(tile, kiosk)` (non-null only when both tile coordinates are integers, i.e. the character is at rest, and `nearKiosk` is true; uses `dirToward` from `@/lib/sprites/move-input` with the rounded tile and kiosk tile) | (A) derive near; (B) decide the face only for a rest tile; both unit-testable | No |
| `src/lib/lottery/panel.test.ts` | Tests for both helpers (first two tests = regressions) | Bug rule: regression tests first | No |
| `src/ui/checkin/CheckinPage.tsx` | Replace `kioskNear` state (491-499, 509, 513) with `ownTile` state `{roomId, x, y} \| null` set from `onKioskTile` (deduped: only set when x, y or room differ, so per-frame reports do not re-render for the same tile); `kioskNear = kioskNearFor(...)`; remove `setKioskNear(false)` from the reset effect (keep `setLotteryOpen(false)`); face effect (518-528) depends on the reported tile x/y plus `lotteryOpen`, `gateShows`, `kiosk` and sends `face` when `kioskFaceDir(...)` is non-null | Both root causes live here | No |
| `src/lib/sprites/move.test.ts` | One added case (face while walking is ignored; the same intent after `settle` turns) pinning the contract the fix relies on; no source change in `move.ts` | Guard the "face only at rest" contract | No |

`src/lib/sprites/move.ts` and `src/ui/roomlayout/ownMove.ts` are expected to stay untouched. If the implementer finds the walker's final report is not an exact integer tile (check `RoomMap.tsx` follow/own-position path that calls `followOwn`), do not guess: add a tiny walk-end signal (record in impl-log and the file list) rather than a timer.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/lottery/panel.test.ts › kioskNearFor › near right after check-in, no later tile report` | (A) regression; fails on main |
| `src/lib/lottery/panel.test.ts › kioskNearFor › false when not steering, tile from another room, no kiosk, or far tile` | (A) edges: browse mode, room switch, kiosk arriving later, boundary of the 2-tile reach (OQ-275 via `isNearKiosk`) |
| `src/lib/lottery/panel.test.ts › kioskFaceDir › null for a fractional (mid-walk) tile, direction for the integer rest tile` | (B) regression; fails on main |
| `src/lib/lottery/panel.test.ts › kioskFaceDir › direction per side (n/s/e/w) and diagonal tie` | (B) direction, reuses `dirToward` tie rule |
| `src/lib/sprites/move.test.ts › face during a walk is ignored, then applies once the walk settled` | Contract for the re-send; no source change |
| Manual / one-off check (impl-log) | The React effect wiring itself has no test harness (no `CheckinPage` test exists); record a local run of steps A and B, or a scripted RoomMap check, in impl-log |

## Approach
1. Add the two pure helpers to `panel.ts` with tests first; confirm the regression tests fail on `main` (helpers absent) and record that in impl-log.
2. In `CheckinPage`, swap the flag for the tile state, derive `kioskNear` and `lotteryViewer.near` from it (R1: `CheckinPage` is a page, imports lib only; `panel.ts` is lib, imports lib only).
3. Rework the face effect so it re-runs on each distinct reported tile while the Buy area shows, and sends `face` only when `kioskFaceDir` is non-null (rest tile). Mid-walk integer crossings are harmless: `go()` ignores `face` while walking.
4. The intent still goes through `moveHandle.current?.intent({ kind: "face" })`, which writes nothing and announces nothing (`ownMove.ts:207-214`); server stays authoritative for buying (`buyGate` is a display hint).
5. Run all checks (R5). No new strings, so `src/ui/copy` is untouched. Drop only the eslint-disable that the rework makes unnecessary; leave the rest (out of scope).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Hotspot: `CheckinPage.tsx` is a large shared file; other open tickets touching it would need a rebase (none known to the planner; the orchestrator should check the board).
- The walker's last per-frame report is the exact destination tile (integers); this is to be verified in step 3 (see note under the file list).
- `dirToward` lives in `src/lib/sprites/move-input.ts` (lib), so `panel.ts` may import it.

## Blocking questions
None.

## Split proposal
None (small, well under 400 lines).
