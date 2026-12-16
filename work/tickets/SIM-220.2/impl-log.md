## Attempt 1 — 2026-12-16

### Files touched
| File | Required because |
|---|---|
| `src/lib/lottery/winner-moment.ts` (new) | `winnerSeats`, `confettiParticles`, `phaseDelay`, `winnerEffects` (pure logic) |
| `src/ui/gaming/useWinnerPhase.ts` (new) | One timer for the roll to bubble flip on the server clock |
| `src/ui/roomlayout/Confetti.tsx` (new) | One-shot burst component (3 px particles, `offset-path` animation, no `var()` and no hex, per check-tokens) |
| `src/app/globals.css` | `confetti-burst` keyframes inside `prefers-reduced-motion: no-preference`; particles `display: none` otherwise |
| `src/ui/roomlayout/SeatOverlay.tsx`, `FollowTags.tsx`, `src/lib/sprites/follow.ts`, `RoomMap.tsx` | Confetti prop wired for seated and away or walking characters |
| `src/lib/sprites/move-input.ts`, `move.ts`, `src/ui/roomlayout/ownMove.ts` | `face` intent, `dirToward`; no walk, no announcement, no write |
| `src/ui/copy/lottery.ts` | `kiosk.prize` |
| `src/ui/checkin/CheckinPage.tsx` | Winner effects, merged prize bubble, lifted `lotteryViewer`, facing effect |

### Tests added / changed
- `winner-moment.test.ts` (winnerSeats cases, confettiParticles, winnerEffects, phaseDelay)
- `move-input.test.ts › dirToward`; `move.test.ts › face (the buying pose)` (6 cases)
- `ownMove.test.ts › face turns a standing character ... (reduced false/true)`
- `SeatOverlay.test.tsx › confetti`; `FollowTags.test.tsx › data-follow-confetti`; `follow.test.ts › confetti at the head point`
- `lottery.test.ts › kiosk.prize`; `RoomMap.test.tsx › winner confetti CSS`
- The hook has no direct test (renderToStaticMarkup cannot run effects, no fake-timer hook harness here); its timer maths is the tested pure `phaseDelay`.

### Checks (actual output summary)
- typecheck: `pnpm typecheck` ok; `check-layers: 2467 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 972 passed | 1 skipped (973); Tests 10029 passed | 7 skipped (10036)`
- build: `✓ Compiled successfully in 21.2s`, exit 0

### Out-of-plan files
None. (Confetti colours reuse `STATUS_DOT` from `src/lib/sprites/overlay.ts` instead of new hex values; `check-tokens` forbids raw hex and arbitrary px.)

### Follow-ups (noticed, not done)
- `winnerMemberIds` in `ResultDto` would make the prize exact when a same-named member is absent.
- Not run locally: the manual seed:dev draw run and the reduced-motion emulation (listed for Ming after merge).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --shortstat` of the commit.
