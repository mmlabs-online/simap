## Attempt 1 — 2026-12-08

### Regression tests first (fail on the unfixed code)
Run on unfixed `main` code with only the three new tests added (`pnpm vitest run` on the three files): 3 failed, 33 passed.
- `src/lib/realtime/own-entry.test.ts` › "a fresh tab (ack null) adopts the server entry on a stable read (BUG-022)": FAIL (returned null).
- `src/server/realtime/positions.test.ts` › "an entry stays alive with no open stream: 61 s and 10 min after the write (BUG-022)": FAIL (dropped at 60 s).
- `src/ui/checkin/usePositions.test.ts` › "steering at open: no POST, one GET at once; ... (BUG-022)": FAIL (written with `open("r1", true)` for the failing run: one reset write, no read). Changed to `open("r1")` with the fix, as the steer param is removed.
All three pass after the fix.

### Files touched
| File | Required because |
|---|---|
| src/ui/checkin/usePositions.ts | Removed reset-on-open, `gate`, `steer()` and the `steer` option |
| src/ui/checkin/usePositions.test.ts | Regression test; rewrote tests that encoded the open reset |
| src/lib/realtime/own-entry.ts | `ownForeign` with ack null compares against the seat |
| src/lib/realtime/own-entry.test.ts | Regression test; ack-null expectation changed |
| src/ui/roomlayout/ownMove.ts | `adoptRemote(w, {instant})`, pending instant adoption applied in `sync` |
| src/ui/roomlayout/ownMove.test.ts | "instant adoption (BUG-022)" tests |
| src/ui/roomlayout/RoomMap.tsx | `ownRemoteInstant` prop passed to `adoptRemote` and the effect key |
| src/ui/checkin/CheckinPage.tsx | Drop `steer` option; `ownRemoteInstant = positions.own.ack === null` |
| src/server/realtime/positions.ts | `alive` by work date only; removed `streams`, `graceMs`, `sub`, hub wiring |
| src/server/realtime/positions.test.ts | Regression test; dropped stream tests; sweepAll by work date |
| src/server/positions/positions.ts | Dropped `sub` from the stored entry |
| src/server/positions/positions.unit.test.ts | Dropped `streams` stubs; sit spot stays taken test |
| src/server/positions/positions.db.test.ts | Dropped `streams` stub |
| src/lib/realtime/position-rate.ts | Removed dead `graceMs` |
| src/server/realtime/hub.ts, hub.test.ts | Option A: removed `closed`, `markClosed`, `closedKeepMs`, `callerStreams` and their tests; `callers` kept |
| docs/spec-v1.md | `:156`, PRE-09, sit-spot clause, OQ-120, OQ-126, change-log row (D170) |
| work/decisions.md | New row D170 |

Hub choice: Option A (plain deletion; the diff is 176 insertions / 272 deletions in total, under the 400-line limit).

### Tests added / changed
- usePositions.test.ts › "steering at open: no POST, one GET at once; the snapshot is stable with ack null (BUG-022)", "steering turning on later sends nothing", "ack is null until the first ok write or adopt", adopt test rewritten from ack null, room-change test without the open reset.
- own-entry.test.ts › "a fresh tab (ack null) adopts ... (BUG-022)".
- ownMove.test.ts › 4 "instant adoption (BUG-022)" tests (no walk and no write; before grid/motion exists plus room change drops it; invalid tile stays at the seat; goto walks from the adopted tile).
- realtime/positions.test.ts › regression test; "sweepAll keeps today's entries at +10 min and drops them on the next work date".
- positions.unit.test.ts › "a sit spot stays taken 61 s and 10 min with no stream; frees on a new work date".
- hub.test.ts: removed callerStreams assertions and block.

### Checks (actual output summary)
- format:check: pass (exit 0)
- typecheck: pass (exit 0); check:layers: "1687 files, no violations"
- test: Test Files 671 passed | 1 skipped; Tests 6952 passed | 7 skipped
- build: pass (exit 0)
- test:db (local throwaway Postgres 16): Test Files 47 passed; Tests 738 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Viewers' first load still walks other members from their seats (existing `reconcile` behaviour).
- Sit spots can be held all day with no open page; an idle timeout or Admin "free spot" action is a possible follow-up.
- Manual browser checks (reload, hidden tab 70 s) were not run here; code and unit tests only.

### Scope self-check
- Could the diff be smaller? No: mostly deletions and test rewrites.
- Diff size: +176 / -272 lines (before this log).

## Attempt 2 (REWORK: review Attempt 1, Issue 1)

### Files touched
- src/lib/realtime/own-entry.ts: new pure `ownRemoteFor` gate (returns null until `mapReady`); required because the adoption was spent before `RoomMap` mounted when the layout loads last.
- src/ui/checkin/CheckinPage.tsx: `ownRemote` now computed by `ownRemoteFor` with `mapReady: mapView !== null`; the ack is set in the same commit in which `RoomMap` receives `ownRemote`.
- src/lib/realtime/own-entry.test.ts: "ownRemoteFor (BUG-022)" tests: null without a map then the entry with it; null without steer/seat/members. The first test pins the ordering (the old gate had no map condition, so it returned the entry with no map).

Choice: the reviewer's first option (gate on the map view), extracted as a pure helper with a unit test. Nits not done.

### Checks
- format:check, typecheck, check:layers ("1687 files, no violations"), test, build: all exit 0.
- test:db not re-run (no DB code changed).

### Out-of-plan files
None.
