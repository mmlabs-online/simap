# Review — SIM-090.2

## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2239 files)
- `pnpm typecheck`: exit 0 ("✓ Types generated successfully", tsc clean)
- `pnpm check:layers`: exit 0, "check-layers: 2129 files, no violations"
- `pnpm test`: exit 0, "Test Files 833 passed | 1 skipped (834)", "Tests 8565 passed | 7 skipped (8572)". Same numbers as impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only; there is no schema, query or route change.

Browser check (reviewer, Playwright 1.63 Chromium). This was done in a throwaway copy of the branch outside the repo, so the repo is untouched. `src/app/dev/roommap/RoomMapDemo.tsx` was given a `presenceView`. Seat `seat-a1` was made desk-only (`seatShapes` mode `desk`, standing and facing `n`). `seat-b2` stayed `desk_chair` (typing). Both got a `wave` emote at t0. The script cropped the character at each sample time and hashed the crop:
- Normal motion: before `3d9837d7` (back view). 150 ms and 750 ms gave `004bd909` (frame 0, front). 450 ms and 1050 ms gave `29ec514d` (frame 1). 1500, 3000, 4800 and 5600 ms gave `3d9837d7` again (normal pose). So the frames go 0,1,0,1 for about 1.2 s, and the character then returns to its own pose and direction.
- Reduced motion (`reducedMotion: "reduce"`, static layer only): every sample from 150 ms to 4800 ms gave `004bd909` (frame 0, still). At 5600 ms the emote had expired and the crop was back to `3d9837d7`. The whole clip hash did not change between 150 and 4800 ms.
- The seated `seat-b2` (`desk_chair`) kept typing and did not wave. Only its badge showed.
- Not checked in the browser: off-seat own and remote characters (they need the move and positions APIs). Unit tests in `depth.test.ts` cover them.

Contact sheet `work/tickets/SIM-090.2/contact-sim-090-2.png` (stand, wave.0, wave.1 × 6 hair styles at 4x): the raised arm reads as a wave, the hand stays clear of the head and hair with every style, frame 1 shifts the hand and forearm outward, and everything below the shoulder matches stand. Ming still reviews the art (D138).

### Acceptance criteria
- [x] A standing character waves the 2 frames for about 1.2 s, then returns to its normal pose; every viewer sees it. Evidence:
  - `wave.test.ts` › waveFrame timing 0/299/300/600/900/1199/1200/5000, and wavesFrom (startedAt converted to the overlay clock, start latched per `seq`).
  - `idle.test.ts` (desk-only seat), `depth.test.ts` (own and remote standing rest).
  - `emotes.ts:69`: `startedAt` comes from `expiresAt`, which comes from the server's `remainingMs`, so all viewers share the phase.
  - Browser run above (desk-only seat).
- [x] Seated or walking characters, and characters wearing a top without wave art, show only the badge. Evidence:
  - `wave.test.ts` › base pose for sit/type/walk/trans and without art.
  - `character.test.ts` › hasWave false for a wardrobe top or hand without wave keys.
  - `depth.test.ts` › own walking and sitting rest.
  - `idle.test.ts` › desk_chair/chair unchanged.
  - Browser: `seat-b2` did not wave.
  - `EmoteBadge`/`SeatOverlay` code is unchanged.
- [x] Reduced motion shows frame 0, still, for the emote's lifetime. Evidence:
  - `wave.test.ts` › reduced frame 0 at 0/1200/4999 and a constant `waveFrameKey`.
  - `placement.test.ts` › `waving` set draws `avatar.body.wave.s.0` and keeps `headY`.
  - Browser reduced run above (frame 0 from 150 to 4800 ms, gone at 5600 ms).
- [x] Original art (D45), packed into `public/sprites/office.*` with keys in `keys.json`, sprite tests updated. Evidence:
  - The grids are hand-written paint steps (`WAVE_GRIDS`) in `scripts/sprites/metrocity.mjs`.
  - 4 keys in `src/lib/sprites/keys.json`.
  - `committed-atlas.test.ts`: keep-atlas reproduces the atlas, the wave frames match stand outside `WAVE_RECT`, and the new fixture checks that every one of the 414 pre-SIM-090.2 frames is unchanged.
  - `metrocity.test.ts` and `contact-sheet.test.ts` pass.

### Issues
None.

### Scope
Every changed file is either in the plan or justified under impl-log "Out-of-plan files":
- `pack.test.ts`: placeholder count.
- `registry.test.ts`: optional keys.
- `editor.golden.test.ts.snap`: the diff is only the new wave key lines.
- `SeatOverlay.test.tsx`: the `startedAt` fixture.

No High path is touched.

### Rules (CLAUDE.md)
No violations found:
- R1: the new logic is in `src/lib/sprites/wave.ts` and imports only lib code. UI imports only lib, and `check:layers` is clean.
- R2, R6, R7: no schema, query or route change.
- R3: no config.
- R4: scope kept.
- R5: green checks and new tests.
- D36: no new UI copy.

### Blockers from review agents
None.

### Nits (do not block)
- `depth.test.ts` does not build a remote motion with `walk !== null` plus a wave. The plan listed "a remote walk … does not". The code path (`m.walk === null` gate, `depth.ts` l.118-121) is simple, and the own-walk case is tested.
- `WalkLayer` mounts and ticks its timer for the whole 5 s of a wave emote (`RoomMap.tsx` l.602, `WalkLayer.tsx` l.224), even in reduced motion when only the static layer shows the wave. The key does not change, so nothing repaints. It costs only a timer.
- `CheckinPage` rebuilds `emoteBySeat` on every emote poll, so `waves` becomes a new Map and `WalkLayer`'s layout effect redraws once per poll. The cost is negligible and the start stays latched.

### Follow-ups (out of scope)
- If Ming wants more motion: frame 1 could also change the shirt sleeve, which is now identical in both frames (impl-log follow-up).
- Ming's choice in the plan's Assumptions: a standing character turns to face front for the 1.2 s (and for the whole 5 s in reduced motion), then turns back. The browser run confirms this behaviour.
