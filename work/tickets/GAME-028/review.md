## Attempt 1 — 2026-12-07
Verdict: REWORK

Reviewed: commit 80b9448a (`git show 80b9448a`); other branch changes are batch bookkeeping under `work/`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1617 files, no violations"
- `pnpm test`: exit 0, "Test Files 639 passed | 1 skipped (640)", "Tests 6603 passed | 7 skipped (6610)". This matches impl-log.
- `pnpm build`: exit 0
- Reviewer scratch test (outside the repo, run with a copy of the repo's Vitest config): move seat while away, with the move response's `my` applied before the room presence refresh. It FAILED: the walk starts at seat a's spot `{x:4,y:2}`, not at the standing tile `{x:6,y:2}`. See Issue 1.

### Acceptance criteria
- [x] 1. A move intent mid-walk re-routes from the tile being entered, with no jump. Evidence: `move.ts:76-117` `origin` (tile entered `b` plus prefix `a`, `t0 = now - f*seg`), `move.ts:140`; tests `move.test.ts:131` (f = 0, 0.5, 0.99), `:146` (reversal), `:151` (stand-up lead). Free walks are uncapped (`build(..., false)` at `move.ts:230`; test `move.test.ts:88`). Presence walks keep the 4.3 s cap (`move.ts:131`, cap `true` at `:346` and `:364`; `planWalk` unchanged at `walk.ts:133`).
- [x] 2. Sits with the spot's facing, and the next intent stands and walks. Evidence: `move.ts:194-226`; tests `move.test.ts:161, :173, :184, :209`; `ownMove.test.ts:71`.
- [x] 3. Reduced motion jumps. Evidence: `move.ts:214`, `presenceMove` at `:319, :327-328`, store skip when reduced turns on at `ownMove.ts:120`; tests `move.test.ts:233, :244, :278, :289, :336`; `ownMove.test.ts:161`.
- [ ] 4. Reload, check-in or move seat puts the character at its seat; check-out walks out from where it stands. Reload, room change, check-in and check-out are met (`ownMove.test.ts:117, :134, :152`; the check-out ordering rule is at `ownMove.ts:125-130`). Move seat while away FAILS in the real update order (Ming answer 10). See Issue 1.
- [x] 5. No presence API call from sitting at the own seat. Evidence: `move.ts`, `camera-follow.ts` and `ownMove.ts` import no API client (`ownMove.ts:4` is a type-only import of `SeatPresence`). CheckinPage's "Sit here" / "Back to my seat" call only `moveHandle.current?.intent({ kind: "seat" })` (`CheckinPage.tsx:265-267, :432, :525`). Test `ownMove.test.ts:195` stubs `fetch`.
- [x] 6. Camera follow and live region. Evidence: `camera-follow.ts`, tests `camera-follow.test.ts:17-43`; `RoomMap.tsx` `followOwn` plus the sr-only `role="status"` element; `ownMove.test.ts:80, :168`. Two smaller defects are listed in Issues 2 and 3.
- [x] 7. Checks are green (above).

Highest-risk points from the plan:
- **Own character never vanishes or snaps back through `onDone`/`finish`/`skipAll` or a paint failure.** Met. Own motion lives only in the store. `finish`/`skipAll` touch presence walks only (`useWalks.ts`). In WalkLayer, own walks are excluded from `walksDone`/`onDone`, and a paint failure calls `onOwnSettle(true)` → `skip` (the rest keeps the destination). Esc calls `own.skip()`. Test: `ownMove.test.ts:105`.
- **Presence walks of the own seat go only through the controller.** Met for routing: `splitOwn` in the `useWalks` layout effect, plus adoption of a running own-seed walk (`ownMove.test.ts:143`). Walk-out starts from the current position (`move.test.ts:310`). Not met for move seat, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — move seat while away snaps the character back, then walks from the old seat
- **Where**: `src/ui/roomlayout/ownMove.ts:121-124` (`sync`)
- **Expected**: Ming's answer 10 (batch 2026-12-07-2) and plan Approach 2 `presenceMove` say a move seat while away walks from where the character stands to the new seat, with a jump under reduced motion.
- **Actual**: Moving seat by open tag runs `usePresenceMove`, which calls `myPresence.apply(...)` straight from the move response (`usePresenceMove.ts:32`). The room presence only changes on a later signal or poll. So `sync` first sees `ownSeatId = b` while `motion.seatId = a`. `views[b].avatarSeed` is already the member's seed, because open-tag seats are the member's own (`open-tags.ts:34`). Line 123 then runs `m = atSeat(b, who)`, which drops the standing/sitting rest or the running free walk. When the room presence arrives, `presenceMove` sees `atRest` and plays `planWalk` from seat a's chair (`move.ts:328`). On screen, the character disappears from its tile, reappears at seat a, then walks a → b. The isolated test `move.test.ts:301` passes only because it calls `presenceMove` directly and never goes through `sync`. The reviewer's scratch store test (sync with `ownSeatId: "b"`, then `presence([{kind:"move",from:"a",to:"b"}])`) gives `walk.path[0] = {x:4,y:2}` (spot a) instead of the standing tile `{x:6,y:2}`.
- **Fix instruction**: In `sync`, when a motion exists and `i.ownSeatId !== m.seatId`, do not reset at once. Keep the motion, as the check-out rule at `:125-130` already does, until the room presence shows the member at the new seat. Concretely, snap to `atSeat(i.ownSeatId, who)` only when there is no motion, or when `i.presence?.[i.ownSeatId] === "present"` and the motion is still on the old seat. The second case means no own `move` intent arrived: for example, the presence changed before the map mounted. `useWalks` runs before `useOwnSync` in the same commit, so the `move` intent re-keys the motion first. Add a store test to `ownMove.test.ts`: away on a tile → `sync({ ownSeatId: "b" })` with presence still `{ a: "present" }` → motion unchanged (rest still the tile, `away` still true) → `presence([{ kind: "move", from: "a", to: "b", who }])` → `walk.path[0]` equals the standing tile and `rest` is `seat` b. Add a second test for the fallback: sync with `ownSeatId: "b"` and presence `{ b: "present" }` and no intent → `atSeat(b)`.

#### Issue 2 — 🟡 should-fix — the live region announces after presence walks
- **Where**: `src/ui/roomlayout/ownMove.ts:178-185` (`settle` → `say`)
- **Expected**: Plan Assumptions: "announced after a finished move, not per step, and not for presence walks."
- **Actual**: `settle` announces whenever a walk ends at rest, and that includes the PRE-07 walk-in after check-in and the move-seat walk set by `presence()`. Once those walks settle, a screen reader hears "You are at seat A".
- **Fix instruction**: Track whether the current walk came from `intent` (a move) or from `presence`/`adopt`, for example with a store-local `announceOnSettle` flag that `intent` sets and `presence`/`adopt` clear. Only `say` when it is set. Add a test: `presence([{kind:"in",...}])`, settle at the end, `said` stays null.

#### Issue 3 — 🟡 should-fix — the clear-then-set does not re-announce under reduced motion
- **Where**: `src/ui/roomlayout/ownMove.ts:140-146`
- **Expected**: Deviation 5 in impl-log says a move clears the text first, so the same text announces again.
- **Actual**: With reduced motion, `said = null; set(...)` and `say(...)` run in the same handler. React batches them into one render, so the DOM text never changes when it is identical (for example "You are in the room" twice) and the status region stays silent. The non-reduced path works because the settle comes in a later frame.
- **Fix instruction**: Make the announcement change even when its text repeats. One option: keep a counter in the snapshot (`saidN`) and render `<p role="status" key={saidN}>`. Another: defer the reduced `say` with `queueMicrotask` after the clear has rendered. Keep it without timers if possible; the `key` approach needs none.

### Deviations judged
- `restLabel` returns `{ kind: "seat", seatId }` and the store maps it to the code: accepted. It keeps lib free of layout codes.
- `useWalks` takes `own` plus `ownWalking` and reads the seed from the store: accepted.
- `onOwnSettle(skip?)`: accepted. A paint failure skips and never clears.
- Check-out clearing rule (clear only when the room no longer shows the member at the seat): accepted, and it is correct. The same ordering problem breaks move seat (Issue 1).
- Live-region clear-then-set: accepted in principle, but incomplete (Issue 3).
- **Size (~800 product lines vs the ~500 split threshold): accepted, no split required.** Camera follow (`camera-follow.ts`, 48 lines, plus about 12 lines in RoomMap) and the live region (about 25 lines) are about 85 lines together. Moving them out would leave about 715 lines, still over the threshold, so the split would not do what it was for and would only add churn. The bulk is the controller itself (`move.ts` 378, `ownMove.ts` 223), which is one coherent unit and well covered by tests. The fixes above should add only a few lines.

### Rules (CLAUDE.md)
No violations found.
- R1: lib files import only lib, and ui imports via `@/`; check:layers is clean.
- R3: no config or secrets involved.
- R4: every changed file is in the plan.
- R5: the new logic has tests, though the Issue 1 path has none.
- D36: copy is in `src/ui/copy/movement.ts`.
- R2, R6 and R7 do not apply.

### Blockers from review agents
None

### Nits (do not block)
- The test name at `ownMove.test.ts:195` says "seat and sit intents make no fetch", but the test sends only goto and seat. Add a `sit` intent, or rename it.
- `move.ts:325` (`planned`) keeps only the last animation of `planWalk`. When a move seat at rest has no path, it keeps the fade-in at the new seat and drops the fade-out at the old seat. This is only visual.
- `move.ts:296-310` `fadeOut` builds `t0: 0` and the caller overwrites it. Passing `now` in directly would read more clearly.

### Ming verification after merge
- Manual, local `pnpm dev`, desktop and 390 px: click a free tile; re-route mid-walk (no jump); sit on a sofa spot; "Back to my seat"; hold an arrow (smooth 357 ms per tile, camera follows near the edge); reload (seated); check out from a standing tile (walks out from there); move seat by open tag while standing away (walks from the tile); turn on OS reduced motion (jumps); a screen reader hears "You are at …" once per finished move. The away look of the seat is interim until GAME-029.
- The browser smoke test and the manual checks were not run by the implementer or the reviewer.

### Follow-ups (out of scope)
- The impl-log follow-ups stand: camera follow while the zoom ease transform runs; `who` captured at motion creation; reduced-motion goto to the current tile faces south.
- Add a DOM-level test of the RoomMap/WalkLayer/useWalks ordering, once a DOM test environment exists. Issue 1 was only visible at that layer.

## Attempt 2 — 2026-12-07
Verdict: PASS

Reviewed: commit 66692cb6 (`git show 66692cb6`), against the Attempt 1 issues.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1617 files, no violations"
- `pnpm test`: exit 0, "Test Files 639 passed | 1 skipped (640)", "Tests 6607 passed | 7 skipped (6614)" (4 new tests)
- `pnpm build`: exit 0
- I re-ran the reviewer scratch repro from Attempt 1 (outside the repo). After `sync({ ownSeatId: "b" })`, the motion stays on seat a, standing at `{x:6,y:2}`. After `presence([move a→b])`, `walk.path[0]` is `{x:6,y:2}`. It now PASSES; in attempt 1 it gave `{x:4,y:2}`.

### Acceptance criteria
- [x] 1, 2, 3, 5, 6, 7: unchanged since Attempt 1 and still met.
- [x] 4. Reload, check-in or move seat puts the character at its seat; check-out walks out from where it stands.
  - `ownMove.ts:129-135`: when `ownSeatId` changes, `sync` now keeps the motion. It snaps to `atSeat(new)` only when there is no motion, or when `presence[new] === "present"`. `useWalks` runs before `useOwnSync` in the same commit, so the presence `move` intent re-keys the motion before this fallback can run.
  - Tests: `ownMove.test.ts` "move seat while away walks from the standing tile; sync keeps the motion until the move arrives" and "sync snaps to the new seat when the room already shows the member there".

### Issues (Attempt 1) — resolved
- **Issue 1 (🔴)**: resolved, see AC 4 above and the repro.
- **Issue 2 (🟡)**: resolved. `announce` is set in `intent` and cleared in `presence` and in `adopt` (when that takes over the walk). `settle` says only when `announce` is set (`ownMove.ts` settle). A chained held step keeps the flag, as it should. Test: "presence walks (walk-in, move seat) are not announced".
- **Issue 3 (🟡)**: resolved, with a different approach than the suggested re-key, and I accept it.
  - `say` increments `saidN`. RoomMap appends a no-break space to the status text on odd counts (`RoomMap.tsx` live region), so repeated identical text still changes the DOM text of the same, already-mounted `role="status"` element.
  - The implementer's reason holds: a live region that mounts fresh, which is what re-keying would do, is often not announced. Mutating the text of a region that is already mounted is the reliable pattern.
  - Parity cancels only when two `say` calls land in one batch, and no code path does that (reduced `intent` says once).
  - Test: "the same text is announced again (the counter changes)".

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan (R4), and the new logic has tests (R5).

### Blockers from review agents
None

### Nits (do not block)
- While `my` shows the new seat but the room presence has not caught up, the motion is still keyed to the old seat. A "Back to my seat" in that short window walks to the old seat, and the `move` intent then re-routes it to the new one. This is only visual and lasts about one poll or signal.
- The Attempt 1 nits on `planned` dropping the fade-out and on `fadeOut`'s `t0: 0` are left as is. The fetch-test rename is done.

### Ming verification after merge
- Same as Attempt 1: the manual checks on desktop and at 390 px, including a move seat by open tag while standing away from the seat (it walks from the tile), and the screen reader hearing the same "You are in the room" twice for two moves in a row. The browser smoke test and the manual checks were not run by the implementer or the reviewer.

### Follow-ups (out of scope)
- As in Attempt 1.
