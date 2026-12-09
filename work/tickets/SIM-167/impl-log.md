## Attempt 1 — 2026-12-09

### Files touched
| File | Required because |
|---|---|
| src/lib/music/listen.ts | Volume API, legacy-key migration, icon bands (AC1, AC4, AC5) |
| src/lib/music/listen.test.ts | R5, rewritten for the volume API |
| src/lib/music/falloff.ts | `finalGain` (AC3); `listenGain` doc comment |
| src/lib/music/falloff.test.ts | `finalGain` cases |
| src/ui/music/useMusicListening.ts | Numeric store, `pointerup` gesture, `changeVolume`, hook returns volume/setVolume/toggleMute |
| src/ui/music/useMusicListening.test.ts | Adapted store/gesture tests, `changeVolume` and volume `gainFor` cases |
| src/ui/music/VolumeControl.tsx | New control replacing the mute button (AC5) |
| src/ui/music/VolumeControl.test.tsx | New markup test |
| src/ui/music/MuteButton.tsx, MuteButton.test.tsx | Deleted (replaced) |
| src/ui/checkin/CheckinPage.tsx | Import and wiring of `VolumeControl` |
| src/ui/copy/music.ts | New copy keys, removed unused `button`/`titleOn`/`titleOff` (D36) |
| src/lib/icons.ts | Added `volume_down` |
| docs/spec-v1.md | PRE-13, PRE-15 and Music intro amended (AC6) |
| work/decisions.md | D175 row |

### Tests added / changed
- listen.test.ts › clampVolume, parseVolume, loadVolume, writeVolume, volumeGain, volumeIcon, toggledVolume, listenView
- falloff.test.ts › finalGain
- useMusicListening.test.ts › createListenStore, gainFor with a volume, changeVolume, onFirstGesture (pointerup)
- VolumeControl.test.tsx › range, valuetext, icon shape, mute button, hint, 44 px, unavailable

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc); check:layers: 1839 files, no violations
- format:check: exit 0, all matched files use the correct format
- test: Test Files 731 passed | 1 skipped; Tests 7541 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Real-touch-device check of the `pointerup` unlock and iOS GainNode loudness (plan: Ming verification).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git show --stat`.
