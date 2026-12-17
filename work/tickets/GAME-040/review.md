## Attempt 1 — 2026-12-17
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format." (2599 files)
- `pnpm typecheck`: exit 0 (route types generated, tsc clean).
- `pnpm check:layers`: exit 0. "check-layers: 2478 files, no violations"
- `pnpm test`: exit 0. "Test Files 978 passed | 1 skipped (979); Tests 10156 passed | 7 skipped (10163)". These match impl-log.
- `pnpm build`: exit 0.
- AC4 browser measurement (the implementer did not run it; I ran it). Method: `next dev` with Playwright Chromium, headless, deviceScaleFactor 1, viewport 1600x1000. I read the `/dev/roommap-busy` readout 5 times, 2 s apart, after the window settled. "Before" is a worktree of `origin/main` (7d76e86a). "After" is this branch.

  | Build | 1x "over 20 ms" | 2x "over 20 ms" |
  |---|---|---|
  | `main` | 0.0% (all 5 samples) | 6.4 / 8.2 / 8.8 / 9.6 / 8.8% |
  | branch, pets awake | 0.0% | 5.8 / 6.0 / 6.8 / 7.8 / 8.6% |
  | branch, pets asleep with zzz (read after more than 70 s) | 0.0% | 7.0 / 6.3 / 6.1 / 5.5 / 6.0% |

  p50 was 16.7 ms everywhere. p95 was 16.7 ms at 1x and 33.3 ms at 2x on both builds. Pets are no worse than `main` (the 2x share is the headless software-render baseline). AC4 performance is met.

### Acceptance criteria
- [x] AC1 Rest-tile rule is deterministic and unit-tested for free, blocked and shared tiles. Evidence: `pet.test.ts` › `sideTiles` (4 facings), and `restTiles` › all free, left blocked / both blocked, all blocked overlap, shared candidate by member id, shuffled input, room edge / blocked / other spot, desk-only spot, overlap does not take a tile. All pass.
- [ ] AC2 Pets draw behind or in front of furniture correctly. The depth tests pass (`depth.test.ts` › petPainter mask, sortPainters, overlap tie; `placement.test.ts` › static pet before desk, `seats` equal). In the browser, however, every pet of a south-facing `desk.single` seat is fully hidden behind the desk, and its zzz floats over the desk with no visible pet. See Issue 1. Not focusable, not announced, not clickable: confirmed. The diff adds no DOM, aria or handlers, the canvas stays `aria-hidden` + `pointer-events-none` (WalkLayer.tsx:274-275), and the `seats` equality test passes.
- [x] AC3 Sleep and zzz after 60 s, reduced motion static, editor shows none. Evidence: `pet.test.ts` › sleepDue 59 999 / 60 000, nextSince; `idle.test.ts` › petFrameKey threshold and 125 ms grid; `depth.test.ts` › awake `sit.<d>` with no zzz, sleeping `sleep` + zzz; `placement.test.ts` › static path (idle off) and pets off (editor). The editor uses `EditorCanvas` and never sets `art.pets`. In the browser, the zzz appeared after 60 s (screenshot below).
- [x] AC4 Busy room within the VIS-05 bar. Measured as shown in the table above. Nothing is stored or sent: a grep of the `src` diff finds no `fetch`, `apiFetch`, `localStorage`, `sessionStorage`, cookie, route, aria or handler. The sleep map is a `useRef` (WalkLayer.tsx:143). Goldens are unchanged.

Ming verification after merge (carried to the PR): the visual pass of pets on the real check-in map and a room map in light and dark themes, including the zzz glyph and the pet shadow on the lightest and darkest floors (D138). Reduced motion on a real device.

GAME-043 coordination: frames are looked up only by the `SeatView.pet` draw key (`pet.ts:138-141`: `<prefix>.sit.<d>`, `<prefix>.sleep`). A missing frame returns `[]` (`pet.ts:142`), and `petPainters` returns `[]` when there are no ops (`depth.ts:92-93`). The static path emits nothing. `pet.test.ts` "a missing frame draws nothing" and `depth.test.ts` "nothing for a missing frame" cover this. Nothing throws on `pet.u-<uuid>-<ver>`. OK.

Screenshots (deviceScaleFactor 1):
- `/tmp/claude-0/s/925399088221/scratchpad/busy-after-2x.png`
- `/tmp/claude-0/s/925399088221/scratchpad/busy-after-asleep-2x.png`
- `/tmp/claude-0/s/925399088221/scratchpad/crop-asleep-2x-bottom.png` (the Issue 1 close-up)
- `/tmp/claude-0/s/925399088221/scratchpad/busy-before-2x.png`

### Issues
#### Issue 1 — 🔴 blocker — correctness (pet never visible at south-facing desk seats)
- **Where**: `src/lib/sprites/placement.ts:764` (the `isFree` passed to `restTiles` is only `grid.free`), with `src/lib/sprites/pet.ts:42-47` (s: left = +x) and `src/lib/sprites/depth.ts:106-115` (the zzz painter is unmasked).
- **Expected**: Spec VIS-08 Resting says a present member's pet "sits on a free tile beside the chair" and sleeps with a "zzz" overlay. The pet should be visible beside the seat.
- **Actual**: On a seat facing s (desk rotation 180, chair north of the desk), the first candidate is the tile east of the chair (+x, "left as seen from the chair's facing"). That tile is walk-free, but the `desk.single.n` art overhangs 19 px into it. Probe on the busy fixture, seat-1-0: chair (2,10), pet tile (3,10), pet frame box x 104-120 / y 336-352. The mask is `desk.single.n@62,333,68x53` and `device.monitor.n@80,336,32x30`, so the box lies entirely inside the desk's drawn rect, and the depth rule (desk front row below the pet) correctly erases the whole pet. In the browser, no pet is visible in any south-facing row. After 60 s a lone "z" floats over each of those desks. A `placement.test.ts` case already builds this layout ("static pet is emitted before a desk whose front row is below it"), so the test confirms a pet that cannot be seen.
- **Fix instruction**: In `buildDrawList`, make the `isFree` passed to `restTiles` also reject a candidate tile where the pet would be fully hidden. A tile is fully hidden when the pet frame box at that tile (`x*TILE + 8 .. +16`, `y*TILE + 16 .. +16`, the shared pet anchor [8,16] and 16 x 16 cell) lies entirely inside the drawn rect of any furniture frame whose front row is below the tile. Use the same "front row below" test as `masksFor`, and compute the rects from the desk, device and fixture frames already resolved for the layout, so the rule stays pure and identical in every browser. The rule then falls through to the next candidate (for an s-facing `desk.single`, the west tile), and the zzz problem goes away with it. Tests:
  - change the rotation-180 `placement.test.ts` case so the pet lands on `chairX - 1` and is not covered by the desk rect;
  - add a case where every candidate is covered or blocked, which must fall back to the overlap.

  This reads OQ-253's "free tile (… not a desk …)" as "not covered by a desk's art". Orchestrator: confirm that reading with Ming before the rework. If Ming prefers the literal rule, ship this as is, with a follow-up to revise OQ-253 and to suppress the zzz for a fully masked pet. In that case this issue no longer blocks.

### Rules (CLAUDE.md)
No violations found.
- R1: new logic is in `src/lib/sprites`, and ui imports only lib (`check:layers` is clean).
- R2, R6, R7: not touched.
- R3: no env.
- R4: every changed file is in the plan's file list.
- R5: new logic has tests, and the checks are green.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 `src/ui/roomlayout/RoomMap.tsx:638` and `BusyRoomDemo.tsx` pass `list.pets ?? []`. When idle is off (reduced motion), that is a new array on every render, so WalkLayer's `[pets]` layout effects (redraw and `nextSince`) run on every RoomMap render. A module-level empty constant avoids it.
- 💭 `petFrameKey` still alternates `z<i>` for a sleeping pet whose frames are missing (GAME-043 keys), which causes a no-op repaint every 500 ms. This is harmless.

### Follow-ups (out of scope)
- OQ-253 wording: say whether "free tile" excludes tiles covered by furniture art (see Issue 1). Do this whichever way Ming decides.
- Busy fixture: member ids are `sub-<seatId>`, so the rest order follows seat ids (from impl-log).

## Attempt 2

Verdict: PASS

Scope of change since attempt 1: `git diff 1e7cc636..HEAD --stat` shows only `work/tickets/GAME-040/review.md` and `work/tickets/GAME-040/ticket.md`. No product code changed, so the attempt 1 code review and the AC4 measurement still apply.

### Checks (re-run)
- `pnpm format:check`: exit 0.
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0 ("check-layers: 2478 files, no violations").
- `pnpm test`: exit 0.
- `pnpm build`: exit 0.

### Decision on attempt 1 blocker
Ming answered on 2026-12-17: "Giữ luật cũ". OQ-253 stays as written. Attempt 1 Issue 1 said it stops blocking in this case, so it is downgraded to accepted behaviour. AC2 is met on the literal rule: the depth tests pass, and the pet is not focusable, announced or clickable.

### Accepted behaviour (known, not a defect for this ticket)
- Pets at south-facing `desk.single` seats are fully hidden behind the desk art.
- A lone zzz shows over that desk after 60 s.

### Ming verification after merge (carried to the PR)
- Visual pass of pets on the real check-in map and a room map, in light and dark themes (zzz glyph, pet shadow on the lightest and darkest floors, D138).
- Reduced motion on a real device.

### Follow-ups
- Revise OQ-253 so "free tile" excludes tiles covered by desk art (see attempt 1 Issue 1 for the fix design).
- Hide the zzz of a fully hidden pet.
- Nit: `list.pets ?? []` in `src/ui/roomlayout/RoomMap.tsx:638` and `BusyRoomDemo.tsx` makes a new array per render when idle is off. Use a module-level empty constant.
- Nit: `petFrameKey` alternates `z<i>` for a sleeping pet with missing frames (GAME-043 keys), which causes a harmless no-op repaint every 500 ms.
- Busy fixture: member ids are `sub-<seatId>`, so the rest order follows seat ids.
