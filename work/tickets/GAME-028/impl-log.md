## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/move.ts` (new) | Pure controller (AC 1-4): rest/motion, re-route from the entered tile, sit/stand, steps with hold/latch, reduced jumps, presence in/move/out from the current position, revalidate, `splitOwn` |
| `src/lib/sprites/camera-follow.ts` (new) | OQ-118 camera follow (`followScroll`) |
| `src/lib/sprites/walk.ts` | `plan` exported as `planWalk` (rename only) so presence walks of the own seat reuse the PRE-07 walk-in/out/move |
| `src/ui/roomlayout/ownMove.ts` (new) | Store (`createOwnMove`) + `useOwnMove` / `useOwnSync`; owns the motion, away flag, live-region text; no API import |
| `src/ui/roomlayout/useWalks.ts` | Own-seed intents go to the store, running own-seed walk is adopted, Esc also skips the own motion |
| `src/ui/roomlayout/WalkLayer.tsx` | Draws the own character after the others; excluded from `onDone`; paint failure skips, never clears; loop restarts when a chained walk replaces the walk |
| `src/ui/roomlayout/RoomMap.tsx` | Wires store, handle, click and arrow input, own seat in `hidden`, camera follow, sr-only live region |
| `src/ui/checkin/CheckinPage.tsx` | `away` reset to false when not steering (the seam block from GAME-027 already had the final shape) |
| `src/ui/copy/movement.ts` | `youAreAtSeat`, `youAreInRoom` (D36) |
| tests: `move.test.ts`, `camera-follow.test.ts`, `ownMove.test.ts` (new) | Plan test list |

### Tests added / changed
- move.test: atSeat initial; goto from seat (lead only with transition + sit pose); free walks not capped; unreachable/invalid/no-op leave motion unchanged; re-route keeps frame position at f = 0, 0.5, 0.99; reversal [a, b, a]; re-route during stand-up lead; sit intent (dir, tail); seat intent (rest pose, nothing drawn once settled); goto from sitting has lead; step one tile / into wall / onto sit spot latches until release / from sitting stands; held repeat no-op + chain at previous end + release stops; reduced steps and goto/sit/seat; skip (free walk keeps destination, out ends); presence in/move (seat, tile, reduced)/out (mid-walk keeps position, from sit spot, no door fade, settles to null, refused intents during walk-out); revalidate; restLabel; ownHiddenSeat; splitOwn.
- camera-follow.test: inside margin, right/bottom, left/top clamp, scroll range clamp, zoom 2 and bounds origin.
- ownMove.test: sync at seat + seed; away flips once per change; announce once after a move (held chain silent until release); own character never lost via settle/skip/finished walk; presence out walks from the standing tile and ends at null with seed kept; check-in resets and walks in; adopt of a running own-seed walk; room change resets; reduced on mid-walk skips; reduced announce; layout change blocks rest tile; no motion -> invalid; no `fetch` on seat/sit intents.
- Not added: a DOM/hook test of `RoomMap`/`WalkLayer` wiring (node env, no DOM).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0; `pnpm check:layers`: "1617 files, no violations"
- format:check: "All matched files use the correct format."
- test: `pnpm test` exit 0, "Tests 6603 passed | 7 skipped (6610)"
- build: `pnpm build` exit 0
- Headless browser smoke: not run (no dev page mounts a presence map with `move`; Playwright and Chrome exist on the host but a harness would be a new out-of-plan file). Manual checks from the plan (click, re-route, sit on sofa, Back to my seat, hold arrow + camera, reload, check-out from a tile, reduced motion, screen reader) are NOT run.

### Out-of-plan files
None. `move-input.ts` needed no change (GAME-027 already had `MoveInputProps` with `onAwayChange`/`handle` in `RoomMap.tsx`); `useKeySteer.ts`, `MoveCue.tsx`, `SeatOverlay.tsx` untouched.

### Deviations from the plan
- `restLabel` returns `{ kind: "seat", seatId }` (not a code); the store maps it to the code via a `codes` map from `layout.seats`.
- `useWalks` gets `own` (store) and `ownWalking` inputs; the own seed is read from the store (`own.get().ownSeed`), not a separate `ownSeed` input.
- `WalkLayer.onOwnSettle(skip?: boolean)`: `true` on paint failure (skip), otherwise a normal settle.
- Store `sync` clears a motion after check-out only when the room no longer shows the member at that seat (so a `my` that clears before the room presence still walks out from the current tile).
- Starting a move clears the live-region text first, so the same text announces again.
- Size: about 800 changed/new product lines after formatting (plan estimate 420-470, split threshold ~500). Not split: camera follow and the live region are already wired in; flagging for review.

### Follow-ups (noticed, not done)
- A click while in the stand-up lead on the own tile (goto/seat to the same tile) cancels the stand-up silently; fine visually, no test of the frame at that instant.
- Motion `who` (look/character) is captured when the motion is created; a look change mid-session redraws only after a new motion (rare; GAME-029/030 can refresh it).
- Reduced-motion goto to the tile already stood on sets the facing to south.
- Camera follow sets scroll directly while the zoom ease transform may be active.

### Scope self-check
- Could the diff be smaller? Not without dropping planned behaviour; formatter expansion accounts for part of the size.
- Diff size: +169 / -27 on modified files; new files move.ts 378, ownMove.ts 223, camera-follow.ts 48 lines (+ tests).

## Attempt 2 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/ui/roomlayout/ownMove.ts` | Issue 1: `sync` keeps the motion when `ownSeatId` changes (snaps to the new seat only with no motion, or when the room already shows the member there), so move seat while away walks from the standing tile. Issue 2: only a move of the member (`intent`) announces on settle; `presence`/`adopt` clear the flag. Issue 3: snapshot counter `saidN` |
| `src/ui/roomlayout/RoomMap.tsx` | Issue 3: the live-region text gets a trailing no-break space on odd `saidN`, so identical text still changes in the DOM (the element is not re-mounted, which screen readers would not announce) |
| `src/ui/roomlayout/ownMove.test.ts` | New tests below; nit: renamed the fetch test to "goto and seat intents make no fetch" |

### Tests added / changed
- ownMove.test: move seat while away walks from the standing tile (sync keeps the motion first); sync snaps to the new seat when the room already shows the member there; presence walks are not announced; the same text bumps `saidN`.

### Checks (actual output summary)
- format:check: exit 0; typecheck + check:layers: exit 0; test: see commit run, all passing; build: exit 0
- Manual / browser checks: not run.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Review nits on `planned` dropping the fade-out and `fadeOut`'s `t0: 0` left as is (visual only / cosmetic).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +60 lines (mostly tests).
