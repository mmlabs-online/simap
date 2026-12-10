## Attempt 1 — 2026-12-10

Slice 1 only (plan.md): server/DTO additions, uploader and time display, My uploads with Delete my upload. The Upload MP3 form is SIM-187.1.

### Files touched
| File | Required because |
|---|---|
| `src/lib/music/types.ts` | optional `mine`, `memberQuota`, queue-item `uploadedBy`/`uploadedAt` (gaps 1-3) |
| `src/server/music/library.ts` | `listTracks` takes `sub`, selects `mine`, returns `memberQuota` |
| `src/app/api/music/tracks/route.ts` | GET passes `sub: ctx.sub` |
| `src/server/music/lounge.ts` | `Facts.uploads`; `factsOf`, `addToLounge` (join, `for share of t`) and `appendUploadedTrack` fill it; `dtoOf` emits the fields |
| `src/server/music/lounge-upload.ts` | passes `uploadedAt`; response `track.mine: true` |
| `src/ui/music/useTrackLibrary.ts` | returns `memberQuota` (consumer in slice 2) |
| `src/ui/music/music-state.ts` | `uploadedByText` |
| `src/lib/music/lounge-view.ts` | `ownTracks` |
| `src/ui/music/TrackPicker.tsx` | generic, optional `meta` caption linked by `aria-describedby` |
| `src/ui/music/LoungePanel.tsx` | uploader lines, picker `meta`, My uploads section, inline confirm |
| `src/ui/music/useLoungePanel.ts` | `mineOpen`, `confirmId`, focus after own delete, `removeTrack` wiring |
| `src/ui/music/lounge-actions.ts` | `deleteOwn`, `run` generalised, `ownFocus` |
| `src/ui/copy/music.ts` | lounge copy for My uploads / delete |
| tests | `library.test.ts`, `library.db.test.ts`, `music-routes.test.ts`, `lounge.unit.test.ts`, `lounge-upload.db.test.ts`, `music-state.test.ts`, `lounge-view.test.ts`, `lounge-actions.test.ts`, `TrackPicker.test.tsx`, `LoungePanel.test.tsx` |

### Tests added / changed
- All tests listed in plan.md "Tests to write" added with those names, plus two extra LoungePanel cases (deactivated mark, empty My uploads).
- Existing call sites of `listTracks` in tests now pass `sub`; `lounge.unit.test.ts` mock regex is `/from music_tracks/` and rows carry the uploader columns.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 2029 files, no violations
- format / format:check: run (oxfmt; "No config found, using defaults" message only)
- test: Test Files 792 passed | 1 skipped; Tests 8102 passed | 7 skipped
- test:db (throwaway Postgres 16, stopped and deleted afterwards): Test Files 65 passed; Tests 1028 passed
- build: completed, route table printed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- No DOM test environment exists (static markup only), so the plan's interaction checks (Keep returns focus, Escape cancels with preventDefault, Delete calls the handler) are covered by markup assertions (labelled group, Keep button, no Delete button while confirming) and by `lounge-actions` tests, not by simulated key/click events. The focus and Escape behaviour needs the manual check at 390 px in `pnpm dev`.
- `Button` does not forward `ref`; focus uses `data-*` DOM lookups (`data-own-track-id`, `data-own-keep`, `data-mine-toggle`).
- An own hidden track is not in a non-Admin's list, so it cannot be deleted from the panel (plan assumption).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.

## Attempt 2 — REWORK (review attempt 1)

### Fixes
- Issue 1: Escape handler extracted to exported pure `cancelOnEscape(e, onCancel)` in `src/ui/music/LoungePanel.tsx`, used by the confirm group's `onKeyDown`. New `cancelOnEscape` tests in `LoungePanel.test.tsx` (Escape calls preventDefault, stopPropagation, onCancel once; Enter and Tab call none). Markup test renamed to `confirm is a labelled group with a Keep button`.
- "Keep returns focus to the row's Delete button" (the `useEffect` in `OwnRow`) is covered only by the manual `pnpm dev` check; no DOM environment exists and none was added.
- Issue 2: test renamed to `Delete my upload opens an inline confirm in place of the row's Delete button`.

### Files touched
- `src/ui/music/LoungePanel.tsx` (helper), `src/ui/music/LoungePanel.test.tsx` (tests); both required by the review issues.

### Out-of-plan files
None.

### Checks
- typecheck exit 0; check:layers no violations; format:check clean; `vitest run src/ui/music` exit 0 (full suite not re-run, only these two UI files changed)
