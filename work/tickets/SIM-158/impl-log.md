## Attempt 1 — 2026-12-08

Slice 1 of plan.md (falloff is SIM-165). Ming's answers applied: CSP `media-src 'self' blob:`, jukebox.playing filled, now-playing line in the top-right overlay.

### Files touched
| File | Required because |
|---|---|
| src/lib/security/headers.ts | `media-src 'self' blob:` so `<audio src="blob:...">` plays |
| src/lib/security/headers.test.ts | exact policy updated, narrow media-src test |
| src/lib/music/sync.ts (+ .test.ts) | offset, seek and track-end maths (AC 2) |
| src/lib/music/listen.ts (+ .test.ts) | per-browser opt-in (AC 1) |
| src/ui/music/room-music-api.ts (+ .test.ts) | timed state read and bearer audio fetch |
| src/ui/music/useRoomMusic.ts (+ room-music-sync.test.ts) | one state reader: coalesced reads, track-end and visible re-reads, 30 s fallback poll |
| src/ui/music/player.ts (+ .test.ts) | framework-free player around one audio element |
| src/ui/music/useMusicListening.ts (+ .test.ts) | preference store, first-gesture unlock, player per room |
| src/ui/music/MuteButton.tsx (+ .test.tsx) | map button (AC 1, 5) |
| src/ui/music/NowPlaying.tsx (+ .test.tsx) | now playing line (AC 5) |
| src/ui/copy/music.ts | `listen` copy block (D36) |
| src/lib/icons.ts | `volume_off`, `volume_up` |
| src/ui/roomlayout/RoomMap.tsx (+ test) | `topRight` slot over the map corner |
| src/ui/roomlayout/RoomMapSection.tsx (+ test) | passes `topRight` through |
| src/ui/checkin/CheckinPage.tsx | wiring, `jukebox.playing`, `music` signal into `refetch` |

### Tests added / changed
- headers.test.ts: exact policy with media-src; "media-src allows only 'self' and blob:".
- sync.test.ts, listen.test.ts, room-music-api.test.ts, room-music-sync.test.ts, player.test.ts: as listed in the plan.
- useMusicListening.test.ts (replaces the plan's `.test.tsx`): the repo has no jsdom or testing-library, so the hook logic is exported as framework-free pieces (`createListenStore`, `toggleListening`, `onFirstGesture`) and tested with fakes. Player dispose on room change or unmount is covered by `player.test.ts` (dispose) plus the effect cleanup in the hook; the hook itself is not rendered in a test.
- MuteButton.test.tsx, NowPlaying.test.tsx (static markup); RoomMap.test.tsx (top-right slot, wrapper without onZoom, no slot without topRight); RoomMapSection.test.tsx (passes topRight).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck + check:layers: exit 0; "check-layers: 1797 files, no violations".
- test: Test Files 712 passed | 1 skipped (713); Tests 7314 passed | 7 skipped (7321). (First run failed `check-tokens` on an arbitrary `max-w-[14rem]`; changed to `max-w-56`.)
- build: exit 0, "Compiled successfully".

### Out-of-plan files
None. (`node_modules` installed in the worktree with `pnpm install --frozen-lockfile`; not committed.)

### Follow-ups (noticed, not done)
- Prefetch of the next track; cross-tab sync of the mute preference; `media-src` assertion in `scripts/check-headers.mjs`.
- Run `security-ai-generated-code-auditor` by hand at REVIEW (src/lib/security/ matches no trigger path).
- A hook-level render test (room change disposes the player) needs jsdom, which the repo lacks.

### Scope self-check
- Could the diff be smaller? No; the tests are most of it.
- Diff size: see `git show --stat HEAD`.

## Attempt 2 (REWORK)

### Fixes
- Issue 1 (blocker): "Click to listen" turned music off. `onFirstGesture` now skips events whose target is inside `[data-music-toggle]` (attribute added to the `<button>` in `MuteButton.tsx`). `toggleListening` takes the current `view`: when `on` and `needs-gesture` it only calls `player.unlock()` and `onUnlocked()`, with no storage write and no `setListening(false)`. The hook computes `view` before `toggle` and passes it.
- Review-agent finding (retry loop): `player.ts` remembers `failedId` when the audio fetch fails, the audio errors, or `play()` rejects with something other than `NotAllowedError`. `apply()` stays `unavailable` while the plan's track is the failed one. `failedId` clears on a different track, `setListening` and `unlock()`. Deviation from the review text: the key is the track id only, not id + `zeroAtPerf`, because every re-read computes a new `zeroAtPerf` and an anchor key would never match. A looped single track therefore stays unavailable until unlock or a toggle.

### Files touched
src/ui/music/useMusicListening.ts, MuteButton.tsx, player.ts (each required by the fixes above); tests: useMusicListening.test.ts, MuteButton.test.tsx, player.test.ts.

### Tests added
- `toggleListening` with `view: "needs-gesture"` gives `["unlock", "unlocked"]`, no `store:`.
- `onFirstGesture` ignores an event from inside the toggle button, fires for other targets.
- MuteButton markup has `data-music-toggle`.
- player: a failed fetch then repeated `setState` of the same track gives 1 fetch and 1 `onStale`; `unlock()` retries.

### Checks
- format:check, typecheck, check:layers (no violations), test, build: all exit 0.

### Out-of-plan files
None.

### Scope self-check
Only the two listed issues changed.
