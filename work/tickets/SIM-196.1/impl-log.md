## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/lib/presence/work-date.ts` | `endOfWorkDate` (day-end cutoff) |
| `src/lib/music/lounge.ts` | `refundAmount`, `settleSplit`, `refundsOf`, `exitRefunds`, `LoungeRefund`; `settle` wrapper; `dropRefund` uses `refundAmount` |
| `src/server/music/lounge.ts` | `writeDropRefunds`; `normalizeLocked`, `clearLoungeLocked` (async, db/scope/now, `opts.signal`), `clearLounge`, add-path day-end refund, `syncLounges` via `normalizeLocked` |
| `src/server/music/playback.ts` | `readMusic` backstop, `stopRoomMusic`, `dropJukebox`, `setLoungeMark` new signatures and refunds |
| `src/server/music/library.ts` | `syncLounges(db, scope, id)` (2 call sites) |
| `src/server/rooms/rooms.ts` | `setLoungeMark` / `dropJukebox` new signatures |
| `src/server/rooms/disable.ts` | `stopRoomMusic` new signature |
| `src/lib/music/lounge.test.ts`, `src/lib/presence/work-date.test.ts` | new unit tests |
| `src/server/music/lounge.unit.test.ts`, `playback.unit.test.ts`, `playback.db.test.ts`, `src/server/rooms/rooms.test.ts` | signature updates; `setLoungeMark(false)` single-signal test; sync test marks T2 hidden |
| `src/server/music/lounge-drop.db.test.ts` | new DB tests for every drop path |

### Tests added / changed
- `work-date.test.ts` › endOfWorkDate
- `lounge.test.ts` › settleSplit (same date, stale edges, several days, backwards clock, head at/after cutoff), refundsOf, exitRefunds, amount agreement
- `playback.unit.test.ts` › setLoungeMark(false) with a queued item clears it and signals exactly once
- `lounge-drop.db.test.ts` › every case listed in the plan (hide, delete, disable, unmark, room delete, read backstops, deactivated, day end GET/add, second read, already refunded, skip then hide, failing write, points off, uploaded item, restart, other org)

### Checks (actual output summary)
- typecheck: clean
- format:check: clean (after `pnpm format`)
- check:layers: 2101 files, no violations
- test: Test Files 821 passed | 1 skipped; Tests 8451 passed | 7 skipped
- build: success
- test:db (DATABASE_URL local): Test Files 68 passed; Tests 1116 passed (the flaky `layout.db.test.ts:1488` did not fail)

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `removeFromLounge` is still memory-first; aligning it with the write-first order is optional (plan A2).
- Plan A1: the uploader's own deleted track is refunded to the uploader (no exception coded); Ming may overrule.

### Scope self-check
- Could the diff be smaller? No. Production changes are only what the plan lists.
- Diff size: see `git show --stat`.
