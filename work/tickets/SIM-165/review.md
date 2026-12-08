# Review — SIM-165

## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1839 files, no violations".
- `pnpm test` — Test Files 1 failed | 730 passed | 1 skipped (732); Tests 1 failed | 7516 passed | 12 skipped (7529).
  The one failure is the known unrelated flake `src/server/realtime/stream.test.ts` › "closes at 60 min when exp is
  later or missing". The diff touches no `src/server/**` file and nothing that test imports. Re-run alone with
  `vitest run src/server/realtime/stream.test.ts -t "closes at 60 min"`, it passes. Music suites (`src/lib/music`,
  `src/ui/music`) all pass.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI only; no DB or server change in this diff.

### Acceptance criteria
- [x] AC 1: linear fade from 2 to 12 tiles, no steps, 30% with no character, pure function tested in `src/lib`.
  Evidence: `src/lib/music/falloff.ts:40-45` (`falloffGain`), `:48-56` (`listenGain`, null → `NO_CHARACTER_GAIN`).
  `falloff.test.ts` › "is 1, 1, 0.5, 0, 0 at 0, 2, 7, 12, 13", "is continuous, non-increasing, bounded, NaN safe",
  `distanceToFootprint` (inside, four sides, diagonal/multi-tile/fractional), `listenGain` "no character hears 30%".
  Smoothness: `player.test.ts` › "setGain is throttled to about 10 Hz and the last value always lands";
  `gain-route.test.ts` › "every gain change is a setTargetAtTime with tau 0.15…". All pass.
- [x] AC 2: iOS uses a gain node, not element volume. Evidence: `src/ui/music/gain-route.ts:59-73` builds
  `createMediaElementSource → createGain → destination` once per element and sets `el.volume = 1`.
  `player.ts:306` calls `element().resume?.()` in `unlock()` before the load/play block. Tests: "routes element ->
  gain -> destination once and never writes element volume while routed", "resume() in the gesture builds the graph
  and resumes the shared context synchronously…", "a running shared context builds the graph for a new element
  without a gesture (room switch)", "unlock() calls resume() before play()". The real-device check is under Ming
  verification (below).
- [x] AC 3: beyond 12 tiles the track keeps playing silently. Evidence: `setGain` never touches `apply()`/`pause`
  (`player.ts:318-327`). `player.test.ts` › "gain 0 never pauses: the drift check still seeks while silent" passes.
- [x] AC 4 (PRE-15): a lounge is always 1. Evidence: `falloff.ts:53` (`!spatial → 1`). `falloff.test.ts` › "a lounge
  is always 1: far, null listener, unknown listener, no rect"; `useMusicListening.test.ts` › "gainFor: lounge source
  gives 1 for a viewer with no character, far, and unknown". Both pass.
- [x] AC 5: the gain follows the character per walk frame and at rest. Evidence: `RoomMap.tsx:518` calls
  `onListenerTile` first in `followOwn`, before the `isPanning()` return. `followOwn` is `onOwnFrame`
  (`RoomMap.tsx:573`), which WalkLayer calls per frame in tile units (`WalkLayer.tsx:173`; the same units
  `followScroll` multiplies by `TILE`). The rest `useLayoutEffect` (`RoomMap.tsx:228-232`) is keyed on
  `[ownMotion, grid, move?.ownSeatId]`. Tests: `listenerRestTile` and `listenerOf` suites in `falloff.test.ts`, and
  `gainFor` "jukebox: not steering 0.3; steering before a report 0; 7 tiles away 0.5; another room's report 0".
  All pass.

Ming verification after merge (not verified here; the PR must carry these):
- iOS Safari on a real iPhone. Turn listening on and walk toward and away from the jukebox: the fade is smooth and the
  track is silent past 12 tiles. Switch to another jukebox room and back without tapping: the falloff still works.
  Lock the phone for about 10 s and unlock it: note whether audio comes back without a tap (A9).
- Desktop Chrome and Firefox: the same walk, with no audible steps or clicks.

### Issues
None.

### Scope
Changed files: `src/lib/music/falloff.ts` (+test), `src/ui/music/gain-route.ts` (+test), `src/ui/music/player.ts`
(+test), `src/ui/music/useMusicListening.ts` (+test), `src/ui/roomlayout/RoomMap.tsx`,
`src/ui/checkin/CheckinPage.tsx`, and the ticket's work files. All of them are in the plan's file table. No High path
is changed.

### Rules (CLAUDE.md)
No violations found. R1: `falloff.ts` imports only `@/lib/**`. ui imports only lib and `./` siblings.
`check:layers` is clean. R2, R3, R6 and R7 are not touched. R5: new logic has unit tests. D36: no new UI copy.

### Blockers from review agents
None. No review-trigger path was changed, so no security review was triggered.

### Nits (do not block)
- `player.ts:318` `setGain` has no `disposed` guard. A call after `dispose()` can arm a trailing timer. It is harmless,
  because `audio` is null by then and `sendGain` is a no-op.
- `RoomMap.tsx:231` has an `eslint-disable-next-line react-hooks/exhaustive-deps` comment, although the project has
  no ESLint. This matches the existing comments in the codebase, so it is only noted.

### Follow-ups (out of scope)
- A9: if Ming's lock-screen check shows silence, add a `statechange` handler or a `needs-gesture` status for an iOS
  "interrupted" context. Once an element goes through Web Audio, iOS may also stop it in the background or under a
  lock screen. Plain `<audio>` kept playing there (PRE-13 "a hidden tab keeps playing"). Confirm this during the
  device check.
