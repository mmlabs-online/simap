# Review — BUG-022

## Attempt 1 — 2026-12-08
Verdict: REWORK

Reviewed commit 3dc007e0 (`git diff origin/main...HEAD`, code and docs only; the BUG-021 / SIM-150 board bookkeeping on the branch is not part of this review).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1791 files)
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 1687 files, no violations"
- `pnpm test` — exit 0, Test Files 671 passed | 1 skipped (672); Tests 6952 passed | 7 skipped (6959)
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db` (local throwaway Postgres 16) — exit 0, Test Files 47 passed (47); Tests 738 passed (738)
- Regression evidence, re-run by the reviewer on `origin/main` code (detached worktree, the branch's three test files copied in):
  - `own-entry.test.ts` › "a fresh tab (ack null) adopts …(BUG-022)" — FAIL on main (returns null).
  - `realtime/positions.test.ts` › "an entry stays alive with no open stream: 61 s and 10 min … (BUG-022)" — FAIL on main ("expected null not to be null" at `advance(61_000)`), with a `streams: () => ({ open: false, closedAt: null })` stub so it fails on the rule and not on the missing dep.
  - `usePositions.test.ts` › "steering at open: no POST, one GET at once … (BUG-022)" — FAIL on main with `open("r1", true)` (one reset write, zero reads), as impl-log says. The committed form `open("r1")` passes on main, because main's `steer` param is then falsy. That is acceptable: the old API is gone, and impl-log records the failing run.
  - All pass on the branch. Matches impl-log.

### Acceptance criteria
- [x] 1 Client regression test fails on main, passes after — evidence: reviewer run above (own-entry and usePositions tests).
- [x] 2 Server regression test fails on main, passes after — evidence: reviewer run above (`src/server/realtime/positions.test.ts:79`).
- [ ] 3 After a reload the character appears at its last server position for the member, and the member walks on from there — FAILED for one realistic load order, see Issue 1. The parts that do work: no reset on open (`usePositions.ts:112-131`); ack-null adoption (`own-entry.ts:38-43`); instant placement and the pending path when the map is mounted but grid or motion is missing (`ownMove.ts:270-288`, `:205`, tests `ownMove.test.ts:401-438`).
- [x] 4 Hidden tab > 60 s keeps the position — evidence: `alive` is by work date only (`src/server/realtime/positions.ts:39`); the stream liveness lookup is gone (`hub.ts`, `getPositions`); regression test above. On the client, a re-read with `ack` equal to the entry is a no-op (existing `ownForeign` test).
- [x] 5 Other clear rules still hold — evidence:
  - Check-out, check-in and move seat still clear through the presence fingerprint (`src/server/positions/positions.ts:29-32`, unchanged), and the check-out hold (`holdCleared`) is unchanged.
  - Earlier work date: `alive` plus `sweepAll` test (`positions.test.ts:90`) and `positions.unit.test.ts` "a sit spot stays taken 61 s and 10 min with no stream; frees on a new work date".
  - Layout invalidation: the `positions.unit.test.ts` re-key and stale tests and `positions.db.test.ts` are green.
  - Restart: still the in-memory `globalThis.__simapPositions`.
  - Dropping the client `steer()` reset is safe. A re-check-in changes `checkedInAt`, so the server drops the old entry, the read returns `null`, `ownForeign` returns a reset against a stale ack, and the character jumps to the seat.
- [x] 6 Spec and decisions — evidence: `docs/spec-v1.md` `:156`, PRE-09 `:1612-1618`, the sit-spot clause `:1627`, OQ-120 `:2474`, OQ-126 `:2498` and a change-log row `:2613`; `work/decisions.md` D170. D170 is not taken on `origin/main`. No leftover "reload resets" or "60 s stream" wording found (grep).
- [x] 7 All checks pass — see Checks.

Multi-tab last-write-wins: kept. A non-instant `adoptRemote` still walks (existing `ownMove.test.ts` GAME-035 tests). Instant placement applies only while `ack === null`; see the Nits for a small side effect.

### Issues
#### Issue 1 — 🔴 blocker — correctness (reload fix lost when the layout loads after the positions read)
- **Where**: `src/ui/checkin/CheckinPage.tsx:315-330` (`ownRemote` / the `adoptOwn` effect), together with `src/ui/roomlayout/RoomMapSection.tsx:100-106` (`RoomMap` is mounted only once `map.state.view !== null`).
- **Expected**: After a reload the own character is drawn at the server tile whatever order the room requests return in (criterion 3; plan Approach step 6 says the adoption must not be lost in a "grid or motion not ready" race).
- **Actual**: `ownRemote` needs `steer && my && members` and the positions snapshot, but not the room layout (`mapView`). `useRoomLayout` (`seatsApi.layout`), the presence read and the positions read run in parallel after the room resolves. If the layout response arrives last (or the layout read fails and is retried), the sequence is:
  1. `ownRemote` becomes the server tile.
  2. The `adoptOwn` effect sets `positions.own.ack` to it.
  3. `ownRemote` turns back to null (entry equals ack) and `ownRemoteInstant` turns false.
  4. `RoomMap` mounts later with `move.ownRemote === null`, so its own store never receives the adoption.

  The member's tab then draws the character at the seat while the server and other viewers have the tile, so the reported reload bug remains. Later reads do not repair it, because `ownForeign` sees entry == ack. The pending path in `ownMove.adoptRemote` only covers a mounted `RoomMap` whose grid or motion is missing. It cannot help while `RoomMap` is not mounted, because the store lives inside `RoomMap`.
- **Fix instruction**: Do not compute or adopt `ownRemote` until the map that applies it is mounted. For example:
  - Add `mapView` to the condition at `CheckinPage.tsx:315-316`: `steer && my && members && mapView ? ownForeign(...) : null`. Then the ack is set only in the same commit in which `RoomMap` receives `ownRemote`. Its layout effect runs before the parent's `useEffect`, and it queues the write when grid or motion is missing.
  - Alternatively, move the adopt call behind a callback from `RoomMap` / `ownMove` after it accepted or queued the write.

  Pin the ordering with a test. Extract the `ownRemote` gate into a small pure helper (for example in `src/lib/realtime/own-entry.ts` or next to `canSteer`) with a unit test showing that without a map view it returns null and with one it returns the entry. A component test that resolves positions and presence before the layout also works. Record the choice in impl-log.

### Rules (CLAUDE.md)
No violations found.
- R1: no new cross-layer imports; check:layers clean.
- R2: no schema change.
- R6: store keys unchanged.
- R7: no route change.
- R3: no config.
- R4: every changed code or doc file is in the plan's file list.
- R5: new logic has tests (Issue 1 asks for one more).

### Blockers from review agents
None.

### Nits (do not block)
- `ownMove.test.ts:432` "after an instant adoption a goto walks from the adopted tile" asserts a walk and a write, but not that the walk starts at (6,2). Assert the walk's first tile or path start.
- The plan listed a sit variant for the instant-adoption test ("The sit variant rests at `sit`"). It was not added.
- `ownRemoteInstant = ack === null` also applies to a tab that has been open a while, never wrote, and whose first foreign entry comes from another tab's live write. That tab jumps instead of walking. This is harmless and in line with the plan's "first adoption" assumption, but it differs a little from "other-tab writes walk".
- `usePositions.ts:164` doc comment line now exceeds the usual wrap width (oxfmt accepts it).

### Follow-ups (out of scope)
- Viewers' first load still walks other members from their seats (`reconcile`); already listed in impl-log.
- Sit spots can be held all day with no open page (idle timeout or an Admin "free spot" action); already listed.
- Ming's manual checks after merge, from plan.md (to carry into the PR):
  - On the deployed app: check in, walk off the seat, reload. Then hide the tab for more than 60 s, then close and reopen the tab. Each time the character stays at the tile for you and for a colleague's browser.
  - Check out from the tile: the walk-out starts from the tile.
  - With two tabs, reload one while the other is open: both show the same tile.

## Attempt 2 — 2026-12-08
Verdict: PASS

Reviewed commit 38596daa (rework of Attempt 1 Issue 1), on top of 3dc007e0.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1791 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1687 files, no violations"
- `pnpm test` — exit 0, Test Files 671 passed | 1 skipped (672); Tests 6954 passed | 7 skipped (6961) (+2 tests, the new `ownRemoteFor` cases)
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db` (local throwaway Postgres) — exit 0, Test Files 47 passed (47); Tests 738 passed (738)
- `own-entry.test.ts` on its own: 11 passed.

### Acceptance criteria
- [x] 1, 2 Regression tests fail on main, pass after — evidence: unchanged since Attempt 1 (reviewer run recorded there).
- [x] 3 After a reload the character appears at its server position and walks on — evidence: the Attempt 1 race is closed.
  - `ownRemote` is now `ownRemoteFor({... mapReady: mapView !== null ...})` (`src/ui/checkin/CheckinPage.tsx:315-322`, `src/lib/realtime/own-entry.ts:50-65`).
  - `RoomMapSection` renders `RoomMap` exactly when `view !== null && !view.empty` (`RoomMapSection.tsx:100-104`), and `presenceView.move` is passed under the same `steer && my` condition the helper uses. So in the normal page the ack is set by the parent `useEffect` only after `RoomMap`'s `useLayoutEffect` (`RoomMap.tsx:244-249`) has handed the write to the store.
  - `useOwnSync` runs before the adopt layout effect in the same commit (`RoomMap.tsx:231` then `:244`). A room change is applied (queue dropped, motion null) before the adoption is queued, never after.
  - Scenarios traced:
    - Layout last: mapReady false → no adoption → layout arrives → same commit. OK.
    - Layout error then retry: `view` stays null (no prior view) or keeps the old view with RoomMap mounted. OK.
    - Room switch while the old room's view is still held (`useRoomLayout` lags): RoomMap is mounted with the old layout and the new `roomId`. The own seat is not in the old `seatViews`, so motion is null and `adoptRemote` queues the instant write. It flushes in `sync` when the new layout gives grid and motion (`ownMove.ts:207`). `usePositions` resets `ack` to null on a room change. OK.
    - Grid or motion missing on a mounted map: the Attempt 1 pending path. OK.
  - Two remaining mismatches between `mapReady` and "RoomMap is mounted": see Issue 1 (should-fix) and the Nits (empty layout).
- [x] 4 Hidden tab > 60 s keeps the position — unchanged since Attempt 1.
- [x] 5 Other clear rules still hold — unchanged since Attempt 1; test:db green.
- [x] 6 Spec and decisions — unchanged since Attempt 1.
- [x] 7 All checks pass — see Checks.

Fails-before evidence for the rework: `ownRemoteFor` is a new function, so its test cannot fail on the old code except as a missing export. The test pins the helper's contract (null without a map, the entry with one). It does not pin the one-line wiring `mapReady: mapView !== null` in `CheckinPage`, and the page has no component test. I judge this acceptable:
- the bug test level in `loop.config.md` is a Vitest unit test;
- the wiring is one line and I verified it by reading against `RoomMapSection`'s render condition;
- the original BUG-022 regression tests (Attempt 1) still carry the fails-before proof for the reported bug.

### Issues
#### Issue 1 — 🟡 should-fix — correctness (the gate still differs from "RoomMap is mounted" on the my-seats error page)
- **Where**: `src/ui/checkin/CheckinPage.tsx:320` (`mapReady: mapView !== null …`) against `:488` (`choice === "seatsError"` replaces the whole room view, so `RoomMapSection` is not rendered) and `src/ui/portal/useMySeats.ts:27` (the Retry `reload` goes back to `loading`, and then the room view renders again).
- **Expected**: The adoption is never spent while no `RoomMap` can receive it.
- **Actual**: This sequence still loses the adoption:
  1. The member reloads a page whose URL carries the room (`?room=`).
  2. The my-seats read fails. `shown` still resolves from `requested`, so `roomId`, `steer`, `members`, positions and `mapView` all load.
  3. `ownRemote` is computed and the parent effect sets the ack, but the page shows the seats error card.
  4. The member presses Retry. `RoomMap` mounts with `ownRemote === null`, and the own tab draws the character at the seat while the server and other viewers have the tile. It is corrected only by the member's next move.

  This needs a failed request, and it heals on the next move with no data loss. It is not a blocker, but it is the same class of defect as Attempt 1 Issue 1.
- **Fix instruction** (follow-up or a small extra commit): Derive `mapReady` from what is actually rendered, not from `mapView` alone. For example:
  - compute `choice` before `ownRemote` and use `mapReady = choice === "room" && mapView !== null && !mapView.empty` (the `flow.popup` and request-card early returns cannot apply to a steering, seated member);
  - or, more robustly, let `RoomMap` report that its own store accepted or queued the write (callback from the adopt layout effect) and adopt only then. This also covers any future remount of the map.

### Rules (CLAUDE.md)
No violations found.
- R1: `own-entry.ts` is pure lib, imported by a ui file; check:layers clean.
- R4: the rework touches only plan files (`own-entry.ts`, its test, `CheckinPage.tsx`).
- R5: the new helper has tests.
- R2, R3, R6, R7: not touched.

### Blockers from review agents
None.

### Nits (do not block)
- `mapView.empty` also gives `mapReady` true while `RoomMap` is not rendered (`RoomMapSection.tsx:102`). This is harmless in practice: an empty layout has no tiles, so a stored position cannot stay valid there, and a later layout save that made it invalid clears it on the server.
- `mapView !== null && mapView !== undefined`: `map.state.view` is typed `… | null`, so `!== undefined` is redundant.
- The Attempt 1 nits remain: the goto-from-adopted-tile test does not assert the path start, the sit variant is missing, and `ownRemoteInstant` applies to a long-open tab that never wrote.

### Follow-ups (out of scope)
- Issue 1 above, if it is not fixed in this ticket.
- Any remount of `RoomMap` after the ack is set (a new store starts at the seat, and `ownForeign` sees entry == ack) leaves the own tab at the seat until the next move. Making the adoption per map store rather than per page would close this whole class (see Issue 1's second option).
- The Attempt 1 follow-ups and Ming's manual checks after merge still apply:
  - reload, hidden tab > 60 s, and close/reopen each keep the tile for you and for a colleague;
  - check-out from the tile walks out from the tile;
  - with two tabs, reloading one leaves both on the same tile.
