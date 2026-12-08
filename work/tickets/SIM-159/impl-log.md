# Implementation log — SIM-159

## Attempt 1

### Files touched
| File | Change | Required because |
|---|---|---|
| `src/lib/music/panel.ts` (+ `.test.ts`) | `moveEntry`, `focusAfterRemove`, `panelControls` | pure reorder / control gating (plan) |
| `src/lib/music/track-search.ts` (+ `.test.ts`) | shared `searchTracks(tracks, query, excludeIds)` | picker; SIM-161 imports it |
| `src/ui/music/room-music-api.ts` | `validState` exported (no behaviour change) | reused by the new client |
| `src/ui/music/jukebox-api.ts` (+ `.test.ts`) | `createJukeboxApi`: play, pause, skip, pick, add, remove, reorder | no client existed for these routes |
| `src/ui/music/music-panel-actions.ts` (+ `.test.ts`) | non-React controller (busy guard, error mapping, refresh, duplicate pre-check, announcements) | testable without a DOM |
| `src/ui/music/useTrackLibrary.ts` | shared lazy library hook `{status, tracks, load, reload}` | Admin picker; SIM-161 reuses it |
| `src/ui/music/TrackPicker.tsx` (+ `.test.tsx`) | shared picker, props as planned | add from library; SIM-161 imports it |
| `src/ui/music/useMusicPanel.ts` | React glue (state, library, focus after remove) | keeps `MusicPanel` a view |
| `src/ui/music/MusicPanel.tsx` (+ `.test.tsx`) | `MusicPanelView` (pure) + `MusicPanel` (mounts only while open), `MusicAdminControls`, `AddSection` | ticket scope |
| `src/ui/copy/music.ts` | `musicCopy.panel`, `musicCopy.picker` | D36 |
| `src/ui/checkin/CheckinPage.tsx` | open state, `MusicPanel` mounted outside the map frame, removed the SIM-159 comment | open hook from SIM-156 |

### Tests added
panel.test.ts, track-search.test.ts, jukebox-api.test.ts, music-panel-actions.test.ts, TrackPicker.test.tsx, MusicPanel.test.tsx (cases as listed in the plan).

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: green; `check-layers: 1825 files, no violations`.
- `pnpm test`: Test Files 1 failed | 723 passed | 1 skipped; Tests 1 failed | 7416 passed. The one failure is the known flake `src/server/realtime/stream.test.ts > closes at 60 min` (timed out in 5000 ms). An earlier run also flagged `no-literals.test.ts` (a `void | Promise<void>` type in a .tsx); fixed by moving the `Refresh` type to `music-panel-actions.ts`.
- `pnpm build`: exit 0.

### Out-of-plan files
- None. Small additions inside planned files: `musicCopy.panel.removeText` ("Remove").

### Follow-ups
- Manual `pnpm dev` walk-through (Admin, User, 390 px, keyboard) was not run here.
- `bg-workspace-hover` is used for the current-row tint (no surface-tint token exists); a designer may want another token.
- A failed remove leaves a pending focus target until the next remove; harmless.

### Scope self-check
Only plan files touched; no lounge, falloff or server changes; names of the shared pieces match the plan.
