# Review — SIM-220.2

## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (oxfmt, 2585 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; `check-layers: 2467 files, no violations`.
- `pnpm test` — exit 0; `Test Files 972 passed | 1 skipped (973)`, `Tests 10029 passed | 7 skipped (10036)` (matches impl-log).
- `pnpm build` — exit 0; `✓ Compiled successfully`.
- `pnpm test:db` — CI-only; no DB code touched.

### Acceptance criteria
- [x] With names shown, the winner's character gets confetti and the prize bubble once; with names hidden, nothing reveals the winner. Evidence: `winner-moment.test.ts › winnerSeats` (one match, two tickets → 2× prize, null winners / prize 0 / empty / absent → `{}`), `› winnerEffects` (roll and null phase empty, bubble phase gives "+1,234 cookies!" and confetti, names hidden empty), `› phaseDelay`; `SeatOverlay.test.tsx › confetti` (one burst for that seat only, keyed `d1:a`, none without `always` tags); `FollowTags.test.tsx › data-follow-confetti`; `follow.test.ts › confetti at the head point`; `lottery.test.ts › kiosk.prize`. "Once": Confetti is keyed by draw id (`SeatOverlay.tsx:478`, `FollowTags.tsx:138`) and the animation fills to opacity 0 (`globals.css`, `both`). Prize = prize per ticket × name count, as Ming accepted. The hook `useWinnerPhase` has no direct test; the plan allowed testing its timer maths through the pure `phaseDelay` instead, and that is done.
- [x] Duplicate names never put the effect on the wrong person (test). Evidence: `winner-moment.test.ts › two present members with the same name are both skipped; a unique winner beside them matches`, `› is exact: case and surrounding spaces differ; NFD equals NFC`, `› members at seats outside seatIds are ignored`.
- [x] Reduced motion: no confetti, bubble only; the own character faces the kiosk while the Buy area is shown. Evidence: `winner-moment.test.ts › reduced motion keeps the bubble and drops the confetti`; `phaseDelay(..., reduced) = 0` (bubble at t0); `RoomMap.test.tsx › winner confetti CSS` (keyframes inside `no-preference`, `.confetti-p { display: none }` otherwise); `move-input.test.ts › dirToward`; `move.test.ts › face (the buying pose)` (6 cases incl. walk-out refused, same dir returns same object); `ownMove.test.ts › face turns a standing character with no write, no live text and no said change` (reduced false/true). Wiring at `CheckinPage.tsx:518-528` (see Issue 1 for one edge case).

Ming verification after merge (carried to the PR):
- Watch a real draw with two devices in the kiosk room, names shown on: the winner sees the burst and "+N cookies!" once; the other device sees the same on the winner.
- Buy tickets next to the kiosk: the character faces the kiosk while the Buy area is shown.

### Issues
#### Issue 1 — 🟡 should-fix — buying pose not re-applied after a walk ends
- **Where**: `src/ui/checkin/CheckinPage.tsx:518-528`
- **Expected** (plan, Approach step 5): "the effect re-runs on `kioskNear` and tile changes, so a character that arrives after the panel opened is turned once it stands still".
- **Actual**: the deps are `[lotteryOpen, kioskHere, gateShows, kioskNear, kiosk?.tileX, kiosk?.tileY]`; the tile is a ref, so no tile change re-runs the effect. `onListenerTile` fires per walk frame (`RoomMap.tsx:571`), so when a walk started before the panel opened reaches the kiosk, `kioskNear` (and `gateShows`) turn true while the walk still runs; the `face` intent is then ignored (`move.ts:170`, walk running) and nothing re-runs it at rest, so the character does not turn.
- **Fix instruction**: also re-run the effect when the own character settles, e.g. keep the last rest tile in state (or a counter bumped in `onKioskTile` when the reported tile is a whole rest tile) and add it to the deps; add a test if the trigger is extracted to a pure helper. Not a blocker: the main path (stand beside the kiosk, open the panel) works and is covered.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; new lib code (`winner-moment.ts`) imports lib only; UI imports `@/lib/...`. R3: no env. R4: every changed file is in the plan's file list (`useWinnerPhase.test.ts` replaced by `phaseDelay` tests, as the plan allowed). R6/R7: no server or API change. D36: copy in `src/ui/copy/lottery.ts`. No High path touched.

### Blockers from review agents
None.

### Nits (do not block)
- If a winner moves between the seat and a walk during the bubble phase, the Confetti unmounts from `SeatOverlay` and mounts in `FollowTags`, so the burst can replay once (still keyed by draw id in each).
- `face` also turns a `sit` rest (plan-approved); on a chair spot this may look odd next to the furniture. Worth a look in Ming's check.
- `memberKey` does not include `displayName`, so a rename during the 10 s moment is not picked up (negligible).
- `eslint-disable` comments in new code although the repo has no ESLint (follows the existing pattern in the file).

### Follow-ups (out of scope)
- `winnerMemberIds` in `ResultDto` so the prize is exact when a same-named member is absent (impl-log follow-up).
- Issue 1 if it is not fixed before merge.
