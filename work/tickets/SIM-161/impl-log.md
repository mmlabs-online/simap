# Implementation log — SIM-161

## Attempt 1

### Files touched
| File | Change | Required because |
|---|---|---|
| `src/lib/music/sync.ts` (+ `.test.ts`) | `playbackPlan(dto, hearLounge = false)`; `dayEndDelayMs` | AC4 gate; midnight re-read |
| `src/lib/music/lounge-view.ts` (+ `.test.ts`) | pure `loungeView` | pure logic first |
| `src/ui/music/lounge-api.ts` (+ `.test.ts`) | `createLoungeApi` add/remove | no client for the queue routes |
| `src/ui/music/room-music-api.ts` (+ `.test.ts`) | `validState` requires `queue` for a lounge | panel never reads a missing queue |
| `src/ui/music/lounge-actions.ts` (+ `.test.ts`) | non-React controller | testable without a DOM |
| `src/ui/music/useLoungePanel.ts` | React glue (state, lazy library, focus after remove) | keeps the panel a view |
| `src/ui/music/LoungePanel.tsx` (+ `.test.tsx`) | `LoungePanelView` (pure), `LoungePanel` (hooks, the slot), `LoungeQueueButton` | AC1-3, AC5 |
| `src/ui/music/MusicPanel.tsx` (+ `.test.tsx`) | optional `lounge` slot: lounge title and body replace the jukebox body | one dialog shell |
| `src/ui/music/useMusicListening.ts` | 5th param `hearLounge`, in the effect deps | AC4 |
| `src/ui/music/useRoomMusic.ts` | lounge re-read at `min(track end, UTC+7 midnight)` | SIM-160 Assumption 4 |
| `src/ui/music/room-music-sync.test.ts`, `player.test.ts` | midnight case; check-out and re-queue cases | AC4 cover |
| `src/ui/copy/music.ts` | `musicCopy.lounge` | D36 |
| `src/ui/checkin/CheckinPage.tsx` | `steer` to `useMusicListening`, `loungeApi`, `LoungeQueueButton`, `lounge` slot | wiring |

### Merged names vs the plan
- The plan's `LoungePanel` view is `LoungePanelView` (pure, tested) and `LoungePanel` is the hook wrapper, mirroring SIM-159's `MusicPanelView` / `MusicPanel`.
- `LoungeUi` has `focus: {removed, next}` instead of `focusId`; the controller sets it only on a successful remove, and `useLoungePanel` focuses `[data-item-id]` of `next` (else the heading).
- `musicCopy.lounge.errors` holds `not_checked_in`, `not_checked_in_here`, `track_hidden`, `not_found`; `addNotAllowed` and `removeNotAllowed` sit beside it. Added `addClose`.
- All SIM-159 shared pieces existed under the planned names (`searchTracks`, `TrackPicker`, `useTrackLibrary`, `musicCopy.picker`, `validState`, `focusAfterRemove`).

### Tests added
sync (playbackPlan lounge table, dayEndDelayMs), lounge-view, lounge-api, room-music-api (lounge needs queue), lounge-actions (one case per refusal code, library reload, presence refresh, busy guard, remove focus), LoungePanel (view cases and `LoungeQueueButton`), MusicPanel (lounge slot), room-music-sync (midnight vs jukebox), player (silent after playing, same track new anchor).
The "accepts an unknown source string" case in `room-music-api.test.ts` now uses `radio` (a `lounge` body without `queue` is now rejected by design).
Note: the plan's third `dayEndDelayMs` example (06:59:59Z gives 1000 + margin) was wrong; 06:59:59Z is 13:59:59 UTC+7, so the test expects 10 h + 1 s + margin.

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: green; `check-layers: 1834 files, no violations`.
- `pnpm test`: Test Files 1 failed | 727 passed | 1 skipped; Tests 1 failed | 7469 passed | 12 skipped. The one failure is the known flake `src/server/realtime/stream.test.ts > closes at 60 min` (timeout 5000 ms).
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- Manual `pnpm dev` walk (two browsers, keyboard-only, 390 px, check-in/out audio) not run here; needs a lounge room via the SQL in the plan.
- `bg-workspace-hover` reused for the head-row tint (as in SIM-159).

### Scope self-check
Only plan files touched; no server, route, `player.ts`, falloff, voting or reorder changes.
