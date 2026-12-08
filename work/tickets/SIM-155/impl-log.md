## Attempt 1 — 2026-12-08 (slice 1 only; rename/hide/show moved to SIM-163)

### Files touched
| File | Required because |
|---|---|
| `src/server/music/library.ts` | `listTracks` left joins `members` on `org_id` and `sub`, returns `uploadedByName` (A3) |
| `src/lib/music/types.ts` | `MusicLibraryTrackDto`; `MusicLibraryDto.tracks` uses it |
| `src/server/music/library.test.ts`, `library.db.test.ts` | R5/R6 tests for the join |
| `src/lib/nav.ts`, `nav.test.ts`, `src/lib/icons.ts`, `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts`, `src/ui/configurations/ConfigurationsView.test.tsx` | AC1 Admin-only Music entry (`/configurations/music`, icon `library_music`) |
| `src/lib/music/format.ts` + test (new) | pure helpers: content type, default title, durations, usage, UTC+7 date |
| `src/ui/copy/music.ts` | existing file (jukebox strings kept); added the Music page copy |
| `src/ui/music/*` (new: music-api, music-state, useMusicUpload, UploadDialog, TrackCard, MusicView, MusicPage and tests) | page, list, used-size bar, upload with licence, indeterminate progress, cancel, refusal messages |
| `src/app/(app)/configurations/music/page.tsx` (new), `src/ui/index.ts` | route and `@/ui` export (R1) |
| `src/ui/page-container.test.ts`, `src/ui/screen-tokens.test.ts` | register the new views in the kit guards |

### Tests added / changed
- `format.test.ts` (contentTypeFor, titleFromFileName incl. NFC and emoji cap, durations, usage, UTC+7 roll-over)
- `music-state.test.ts` (canManageMusic, visibleTracks/tabCounts, storageLevel, pickFile, uploadGate every reason, uploadQuery + validateUploadQuery, uploadErrorMessage, uploadOutcome, uploaderLabel)
- `music-api.test.ts` (load shape/errors; upload URL, headers, body, signal, 201, 422/409 codes, 413 non-JSON, abort -> cancelled, ApiAccessError)
- `UploadDialog.test.tsx`, `MusicView.test.tsx` (labels, blocked hint, indeterminate progressbar, alert, forbidden, loading/error/empty, storage bar, near/full, list fields, Hidden tab)
- `library.test.ts › listTracks`, `library.db.test.ts › listTracks uploadedByName` (same-org member name, null without member, other org's same sub ignored)
- `nav.test.ts`, `ConfigurationsView.test.tsx` updated for the new entry.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0
- check:layers: exit 0, "1756 files, no violations"
- test: exit 0 after fixing two tests, Test Files all passed (699 files; the first run had 2 failures in AppShellView/NavGroup, fixed, re-run 46 passed)
- build: exit 0 (route `/configurations/music` listed)
- test:db (local Postgres 16): exit 0, Test Files 49 passed; Tests 766 passed

### Out-of-plan files
- `src/ui/AppShellView.test.tsx`, `src/ui/NavGroup.test.tsx` — hard-coded the Configurations child href list; one line each for `/configurations/music`.
- `src/ui/copy/music.ts` already existed (jukebox strings, SIM-15x); extended, not replaced.

### Deviations from plan
- No ref/focus handling for the Upload button: kit `Button` does not forward `ref`, and `EntityFormDialog` already returns focus to the previously focused element on close.
- Upload button on the Shown/Hidden panel: `TrackCard` wrapped in `<li>` around a kit `Card` (Card has no `li` variant).

### Follow-ups (noticed, not done)
- Real upload percentage needs XHR with the bearer outside `apiFetch` (A1, for Ming).
- Row actions (rename, hide, show) are SIM-163.

### Scope self-check
- Could the diff be smaller? No; about half the lines are tests.
- Diff size: +1484 / -11 lines over 30 files (before this log).
