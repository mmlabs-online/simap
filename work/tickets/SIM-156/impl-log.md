# Impl log — SIM-156

## Attempt 1

### Files touched
- `src/lib/api/error.ts`, `src/lib/validate/layout.ts`, `src/lib/layout-editor/save-errors.ts`, `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`: `jukebox_limit` code and rule (AC 2, AC 1 editor refusal).
- `src/lib/sprites/jukebox.ts` (new): `JUKEBOX_KEY`, shared by the rule and the draw list.
- `src/lib/sprites/placement.ts`: `art.jukebox` gives `list.jukebox` (footprint box); playing adds a static `screen` lit mark over the top tile, plus a 500 ms `pulse` only with `art.ambient`. Output unchanged without `art.jukebox`.
- `src/ui/roomlayout/JukeboxOverlay.tsx` (new), `src/ui/roomlayout/RoomMap.tsx`, `src/ui/checkin/CheckinPage.tsx` (no-op `openMusicPanel` stub, `playing: false`), `src/ui/copy/music.ts` (new): the check-in map button (AC 4).

### Tests added
validate/layout.test, save-errors.test, palette.test, place-tool.test, draft.test, walk-path.test, placement.test, JukeboxOverlay.test (new), RoomMap.test, route.test (422 before saveRoomLayout), layout.db.test (two jukeboxes).

### Checks
- format:check: all matched files use the correct format
- typecheck: exit 0
- check:layers: 1742 files, no violations
- test: all passed (7102+ passed, 7 skipped), then route test re-run 15 passed
- build: exit 0
- `pnpm test:db`: NOT run (no DATABASE_URL here); the new `layout.db.test.ts` case is unverified locally, CI runs it.

### Out-of-plan files
None.

### Follow-ups
- Click/Enter test calls the button's `onClick` directly (SSR test style); native Enter/Space activation is browser behaviour.
- Used the `screen` op for the playing mark (no deviation from the plan).

### Scope self-check
Only plan files touched; no High path.
