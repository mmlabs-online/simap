## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/app/dev/roommap/RoomMapDemo.tsx` | The fix: a module-level `noApi` stub (404) and `ApiFetchProvider` around `RoomMap`, as in `LobbyDemo.tsx` |
| `src/app/dev/roommap/RoomMapDemo.test.tsx` | Regression test (written first) |
| `work/tickets/BUG-040/screenshots/roommap.png` | CLAUDE.md UI PR rule |
| `work/tickets/BUG-040/impl-log.md` | Loop bookkeeping |

### Tests added / changed
- `src/app/dev/roommap/RoomMapDemo.test.tsx` › `server-renders without a signed-in provider`
  - Before the fix (`pnpm test src/app/dev/roommap/`): FAILED with `Error: useApiFetch needs an ApiFetchProvider`
    (`useApiFetch` < `useWardrobeSheets` < `useWornSheets` < `RoomMap.tsx:356`); 1 failed | 11 passed.
  - After the fix: 12 passed (3 files). `page.test.tsx` is unchanged.

### One-off check (`next dev`, 127.0.0.1, free port)
- `GET /dev/roommap` answered 200.
- Chromium (Playwright, 1280x900, deviceScaleFactor 2): status 200, no page errors, no console errors; the loading text
  disappeared and the map was drawn. Screenshot (of `<main>`) looked at: floors, six desks, devices, avatars and state
  markers are visible.
- The server I started was stopped by its process group. `next dev` left no tracked change.

### Checks (actual output summary)
- typecheck: exit 0 (`next typegen && tsc --noEmit`); check:layers: exit 0, 3038 files, no violations
- format:check: exit 0, all matched files use the correct format
- test: exit 0; 1196 files passed, 1 skipped; 13248 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: exit 0, no dev-token strings in `.next/static`

### Not verified
- The 500 was not reproduced over HTTP before the fix; the failure was reproduced by the server-render test.
- The `pnpm dev` launcher (dev token) was not used; `next dev` was started directly, as planned.
- Zoom buttons and other map interaction were not exercised; only the 1280 px width was looked at.
- `pnpm test:db` was not run (no schema or server change; CI runs it).

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: `RoomMapDemo.tsx` +13 / -7; new test 14 lines.
