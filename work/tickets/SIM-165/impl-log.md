# Implementation log — SIM-165

## Attempt 1

### Files touched
- `src/lib/music/falloff.ts` (new): pure falloff, footprint distance, jukebox rect, listener helpers. Required because AC 1, 4, 5 (policy in lib, R1).
- `src/lib/music/falloff.test.ts` (new): unit tests. Required because R5.
- `src/ui/music/gain-route.ts` (new): element -> GainNode -> destination route, shared AudioContext, `el.volume` fallback. Required because AC 2.
- `src/ui/music/gain-route.test.ts` (new): fake-context tests. Required because AC 2, R5.
- `src/ui/music/player.ts`: optional gain/resume/detach on `AudioPort`, throttled `setGain`, `resume()` in `unlock()`, cleanup in `dispose()`. Required because AC 1-3.
- `src/ui/music/player.test.ts`: fake audio extended, 5 new tests. Required because AC 1-3.
- `src/ui/music/useMusicListening.ts`: 6th param `jukebox`, `onListenerTile`, `gainFor`. Required because AC 1, 4, 5.
- `src/ui/music/useMusicListening.test.ts`: `gainFor` tests. Required because AC 4, 5.
- `src/ui/roomlayout/RoomMap.tsx`: `onListenerTile` prop, rest-tile layout effect, call in `followOwn` before the `isPanning()` return. Required because AC 5.
- `src/ui/checkin/CheckinPage.tsx`: jukebox rect memo (shown room only), 6th argument, `onListenerTile` in `move`. Required because AC 1, 5.

### Tests added
All tests listed in plan.md: falloff (falloffGain, distanceToFootprint, listenGain incl. lounge, jukeboxRect, listenerRestTile, listenerOf), gain-route (7), player (5), gainFor (2).

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: pass; "check-layers: 1839 files, no violations".
- `pnpm test`: Test Files 731 passed | 1 skipped (732); Tests 7517 passed | 12 skipped (7529). (An earlier full run, before the formatter pass, hit the known unrelated stream.test.ts "closes at 60 min" flake; the final run was clean.)
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- A9: no `statechange` handler or `needs-gesture` status for an iOS "interrupted" context; add only if Ming's device check shows silence after a lock.
- Real iOS Safari and desktop listening checks are under Ming verification (plan).

### Scope self-check
Only plan files changed; no refactors. Spatial is `source === "jukebox"` (null source is non-spatial but silent anyway, since `playbackPlan` is silent without a jukebox/lounge state).
