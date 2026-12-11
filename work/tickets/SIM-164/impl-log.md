## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| `src/lib/music/playlist.ts` (new) | Pure `planEdit` (no-op, full, changed, write). |
| `src/lib/music/playlist.test.ts` (new) | Unit tests of `planEdit`. |
| `src/lib/validate/music.ts`, `music.test.ts` | `validatePlaylistAddBody`, `validatePlaylistOrderBody` and tests. |
| `src/server/music/playlist-sql.ts` (new) | Shared `lockJukeboxPlaylists` and `renumberPlaylists`. |
| `src/server/music/playlist.ts` (new) | `editPlaylist`: transaction, audit, post-commit reconcile and one signal. |
| `src/server/music/playback.ts` | Export `applyReconcile`, `keyOf`, `Loaded`; `applyReconcile` gets an optional `forceSignal` (default false, SIM-157 paths unchanged) so an edit signals once. |
| `src/server/music/library.ts` | `setTrackHidden` takes the advisory lock when hiding and uses `renumberPlaylists`; lock-order comment. |
| `src/server/music/library.db.test.ts` | Lock wiring test. |
| `src/server/music/playlist.db.test.ts` (new) | DB tests for AC 1-4. |
| `src/app/api/rooms/[id]/music/playlist/{edit.ts,route.ts,[trackId]/route.ts,order/route.ts}` (new) | The three routes and the shared check order. |
| `src/app/api/rooms/[id]/music/playlist/playlist-routes.test.ts` (new) | Route tests. |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `playlist_full`, `playlist_changed` and copy. |

### Tests added / changed
- `playlist.test.ts` (add, remove, reorder rules); `validate/music.test.ts` › playlist bodies.
- `playlist-routes.test.ts`: 422 before 404/503, Admin and D86 reach service with scope and sub, refusals pass through, bad ids and bodies.
- `playlist.db.test.ts`: happy path, org/room/jukebox refusals, disabled room, no-ops (no audit, no signal), cap, hidden track, stale reorder, audit and signals, playing-entry removal (next, wrap, only entry, reorder keeps current), four concurrency cases.
- `library.db.test.ts` › hide waits on a held `simap.jukebox` lock.

### Checks (actual output summary)
Local Postgres 16 (`pg_ctlcluster`), `DATABASE_URL` for role `simap`.
- format:check: exit 0, "All matched files use the correct format."
- typecheck: exit 0
- check:layers: exit 0, "1781 files, no violations"
- test: exit 0, Test Files 704 passed | 1 skipped; Tests 7257 passed | 7 skipped
- build: exit 0 (routes under `music/playlist` listed)
- test:db: exit 0, Test Files 51 passed; Tests 792 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Hide vs room delete touching the same room's entries can still deadlock (plan Assumption 4, unchanged).

### Scope self-check
- Could the diff be smaller? No; each file is in the plan.
- Diff size: about +1000 / -15 lines including tests; production about 350.
