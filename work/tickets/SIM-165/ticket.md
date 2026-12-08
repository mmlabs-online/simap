# SIM-165: Listening: distance falloff from the jukebox (Web Audio gain)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Depends on | SIM-158 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | claude@2026-12-08T17:45Z |
| PR | — |

## Goal
Make the jukebox quieter with distance: full within 2 tiles, linear to silent at 12, 30% for a viewer with no character, smooth while walking and working on iOS. Split from SIM-158 (slice 2, its AC 3).

## Scope reference
`docs/spec-v1.md` PRE-13 *Listening*; PRE-14 *Who hears*; D173, D174; SIM-158 plan.md `## Split proposal` (slice 2) and consult files in `work/tickets/SIM-158/`.

## Scope
- `src/lib/music/falloff.ts`: `distanceToFootprint` (Euclidean to the nearest point of the jukebox rectangle from the layout fixture), `falloffGain` (1 when d ≤ 2, `(12 − d)/10` between, 0 when d ≥ 12), `listenGain({ listener: point | null })` (null → 0.3).
- RoomMap `presenceView.move.onListenerTile(x, y)`: per frame while walking (from `followOwn`), and the rest tile on settle and mount; `null` when the viewer cannot steer.
- Player audio graph `MediaElementAudioSourceNode → GainNode` with `setTargetAtTime(g, t, 0.15)` (element volume is read-only on iOS); `AudioContext.resume()` in `unlock()`; `setGain` throttled to about 10 Hz.

## Out of scope
- Lounge hearing rules (SIM-161).

## Acceptance criteria
- [ ] Walking from 2 to 12 tiles away fades the volume linearly to silent without steps; a viewer with no character hears 30% (pure falloff function unit-tested in `src/lib`).
- [ ] The fade works on iOS Safari (gain node, not element volume).
- [ ] Beyond 12 tiles the track keeps playing silently, so sync holds when walking back.

## Technical notes
- Files: `src/lib/music/falloff.ts`, `src/ui/music/player.ts`, `src/ui/music/useMusicListening.ts`, `src/ui/roomlayout/RoomMap.tsx`, `src/ui/checkin/CheckinPage.tsx`.

## Test plan
- Unit: falloff at 0, 2, 7, 12, 13, inside the footprint, diagonal, null; player gain path with fake ports.
- Manual: walk toward and away from the jukebox in `pnpm dev`, including iOS Safari.

## Notes / answers from Ming
Split from SIM-158 by the planner (2026-12-08); scope already approved as SIM-158 AC 3.

## Handoff
