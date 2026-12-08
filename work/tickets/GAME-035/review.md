# Review — GAME-035

## Attempt 1 — 2026-12-08
Verdict: REWORK

### Checks (run by reviewer)
Run on `claude/admiring-rubin-i3zp9k` at `9aa7ed6` (diff base `origin/main`, GAME-034 already merged there).
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1771 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, tsc clean; "check-layers: 1667 files, no violations"
- `pnpm test`: exit 0, "Test Files 662 passed | 1 skipped (663)", "Tests 6859 passed | 7 skipped (6866)". This matches impl-log.
- `pnpm build`: exit 0, "Compiled successfully"
- `pnpm test:db`: CI only. The ticket has no DB change.

### Acceptance criteria
- [ ] AC1: a move in one tab shows in the member's other tab. The own echo does nothing, and an adoption that arrives during a local walk applies at settle. FAILED, see Issue 1. What does work: the echo guard (`own-entry.test.ts › ignores an entry equal to the last ack`, `usePositions.test.ts › a read that overlaps a write is delivered unstable`, `› a write sent after a stable read marks the snapshot unstable`), the first adoption (`ownMove.test.ts › adoptRemote walks to an adopted tile without calling onDestination`, `› adoptRemote of a reset jumps to the seat without a walk or a write`), and the hold during a walk (`› adoptRemote during a walk is held and applied at settle, without a write`, `› a local intent drops a held adoption`). All of these pass. The failure is in what happens after the first adoption.
- [x] AC2: a remote member who checks out while standing away walks out from where they stand. Evidence: `remote.test.ts › presenceRemote walks an away member out from the standing tile`, `› reconcile carries a running out-walk of a member who left presence`, `› settleRemote removes a finished out-walk`, `move.test.ts › splitIntents routes out and move intents of seats with a remote motion to remote`, and `remoteMove.test.ts › presence out of a standing member keeps walking across a following sync`. All pass. In the code, `useWalks.ts` sends `away` intents to `remote.presence` before `startWalks`, and that layout effect is still declared before `useRemoteSync` in `RoomMap.tsx`, so the standing motion is still in the store when the intent arrives. The GAME-034 interaction is fine: `vacant` and the follow tag only apply to present members, as impl-log says.
- [x] AC3: a cleared position followed by a check-out never jumps to the seat and then walks out from it. Evidence: all 8 `position-hold.test.ts` tests pass. The barrier is correct: `nextSeq()` returns `counter + 1`, and `poll.refreshNow()` during an in-flight load sets `dirty` and runs exactly one more load (`src/lib/presence/poll.ts:108-113`), so the hold is released only by an answer requested after the clear. The refresh effect is keyed on `holdKey`, which is safe under StrictMode.

Ming verification after merge: none (plan.md).

### Issues
#### Issue 1 — 🔴 blocker — correctness (AC1, OQ-126 last write wins)
- **Where**: `src/lib/realtime/own-entry.ts:41` (`return same(w, i.ack) ? null : w;`), `src/ui/checkin/usePositions.ts:100` (`if (r.ok) c.ack = w;`), wired at `src/ui/checkin/CheckinPage.tsx:291-297` and `src/ui/roomlayout/RoomMap.tsx:229-236`.
- **Expected**: after tab A adopts another tab's write, A keeps following the server entry. Any later write from tab B shows in A, including a write equal to A's own last write.
- **Actual**: the comparison base is only A's last acknowledged own write (`ack`), and adopting does not update it. So once A has adopted, every later server entry equal to A's old `ack` is treated as A's own echo and dropped. A then stays where it is while the server says something else. Concrete cases:
  1. A opens the room and never moves (`ack = reset`). B walks to tile X, and A adopts X. B then reloads (OQ-126: a reload resets the position) or walks back to its seat (`reset`). A gets entry `null` → `reset`, which equals `ack`, so `ownForeign` returns null. A's character stays on X; the server and every other viewer have it at the seat.
  2. A walks to Y (`ack = Y`). B walks to X, and A adopts X. B walks to Y. The entry equals `ack`, so it is ignored, and A stays on X.
  
  No test covers a second adoption after the first one. All `own-entry.test.ts` cases are single-step.
- **Fix instruction**: make the comparison base "the last own entry this tab knows about", and update it on adoption as well as on an acknowledged own write. Suggested way, inside the planned files: add `adopt(w: PositionWrite)` to `createPositionsSync`. It sets `c.ack = w` and pushes the new `ack` into the hook state (for example through `onSnapshot`'s meta or a small `onAck` callback). Expose it from `usePositions`. In `CheckinPage`, call it once per delivered `ownRemote` value, keyed by `JSON.stringify(ownRemote)` like the `RoomMap` effect. `ownForeign` can stay as it is. Keep "an own write sent afterwards wins" working: a later ok write overwrites `ack` again. Add tests:
  - `usePositions.test.ts`: `adopt sets the base: a later snapshot with the adopted entry is no longer foreign`.
  - A sequence test (for example in `own-entry.test.ts`, or in a small pure helper if you extract one): ack `reset` → foreign X adopted → entry `null` returns `{kind:"reset"}`; and ack Y → foreign X adopted → entry Y returns the Y move.

  Record in impl-log the manual two-tab check: A idle, B moves, B reloads, and A goes back to the seat.

### Rules (CLAUDE.md)
No violations found. R1: new code is in `src/lib/realtime/*` (pure, no React) and `src/ui/**`, and `pnpm check:layers` is clean. R4: every changed product file is in the plan's file list. The `work/` board, batch and GAME-034 ticket changes are orchestrator bookkeeping, not product scope. R2, R3, R6, R7: not touched (no route, schema or env change). D36: no new UI copy. No High path is changed.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `CheckinPage.tsx` calls `nextSeq()`, which reads a ref, during render inside `useMemo`. It works because the memo re-runs on every input change, but a comment saying the value is only read when a hold starts would help the next reader.
- `presenceRemote` (`src/lib/sprites/remote.ts`) counts the motion at `from` in `walking` if that motion is itself mid-walk. In a full room this can take the reduced path one walker early. This is harmless.

### Follow-ups (out of scope)
- Already in impl-log: the optional `layoutVersion` reload (ticket scope item 4), and the retry of an adoption ignored during a seat-change race.
- Remote seat move while standing: if presence arrives before the cleared position, the old entry is mapped to the new seat for one read before it is held and released. This is a brief odd walk and was not in the ticket scope. Worth a look with the manual two-browser check.

## Attempt 2 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
Run on `claude/admiring-rubin-i3zp9k` at `8c0c8b5` (diff base `origin/main`).
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1771 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, tsc clean; "check-layers: 1667 files, no violations"
- `pnpm test`: exit 0, "Test Files 662 passed | 1 skipped (663)", "Tests 6862 passed | 7 skipped (6869)". This matches impl-log Attempt 3 (+3 tests since attempt 1).
- `pnpm build`: exit 0, "Compiled successfully"
- `pnpm test:db`: CI only. The ticket has no DB change.

### Issue 1 (attempt 1) — fixed
- `createPositionsSync.adopt(w)` (`src/ui/checkin/usePositions.ts:158-162`) sets `room.ack = w` and pushes it to hook state through `onAdopt`; a later ok own write still overwrites `ack` in `pump` (`if (r.ok) c.ack = w;`), so "an own write sent afterwards wins" holds. Later snapshots carry the adopted base in `meta.ack`.
- `CheckinPage.tsx:298-304` calls `positions.adopt(ownRemote)` once per delivered value, keyed by `JSON.stringify(ownRemote)`. Ordering checked: the map applies the adoption in a `useLayoutEffect` (`RoomMap.tsx:231-236`, child), which runs before the page's `useEffect`, so `adoptRemote(X)` happens before `adopt(X)` makes `ownRemote` null. The map's key then goes to `"null"` (no-op), and a later foreign entry, including one equal to the old own write, changes the key again and is applied. Both concrete cases from attempt 1 now resolve: idle A adopts X, B resets, entry `null` vs base X gives `{kind:"reset"}`; A at Y adopts X, B goes to Y, entry Y vs base X gives the Y move. `adopt` is idempotent, so StrictMode double effects are harmless.
- Tests (all pass): `usePositions.test.ts › adopt sets the base: a later snapshot with the adopted entry is no longer foreign` (also checks a later own write wins), `own-entry.test.ts › ownForeign after an adoption › ack reset, adopt X: an entry back to null is a reset again` and `› ack Y, adopt X: an entry Y is the Y move again`.

### Acceptance criteria
- [x] AC1: echo ignored, adoption in other tab, hold during a local walk, and now repeated adoptions. Evidence: the tests listed above plus the attempt 1 tests (`own-entry.test.ts › ignores an entry equal to the last ack`, `usePositions.test.ts › a read that overlaps a write is delivered unstable`, `ownMove.test.ts › adoptRemote walks to an adopted tile without calling onDestination`, `› adoptRemote during a walk is held and applied at settle, without a write`, `› a local intent drops a held adoption`), all passing.
- [x] AC2: unchanged since attempt 1 (rework touched only `usePositions.ts`, `CheckinPage.tsx` and two test files); `remote.test.ts` / `remoteMove.test.ts` / `move.test.ts` still pass.
- [x] AC3: unchanged since attempt 1; all 8 `position-hold.test.ts` tests pass.

Ming verification after merge: none in plan.md. Carry in the PR as a suggested manual check (impl-log says it was not run, no browser here): two tabs of one member, A idle, B walks to a tile, then B reloads; A walks to the tile, then goes back to the seat.

### Scope and rules
- Rework files are all in the plan's file list; no out-of-plan product files. The `ticket.md` edits in `71a8f22` / `8c0c8b5` are orchestrator bookkeeping.
- R1: `usePositions.ts` and `CheckinPage.tsx` are ui; no server import; `check:layers` clean. R2, R3, R6, R7: not touched. R5: new logic has tests. D36: no new copy. No High path changed.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `CheckinPage.tsx:301-304`: `adopt` runs in a passive effect after the render that computed `ownRemote`. If an own write is sent and acknowledged between that render and the effect, `adopt` overwrites the newer `ack` with the adopted entry. The next stable read then sees the own write as foreign and "adopts" the tile the character already stands on, so it heals itself. A guard (skip `adopt` when `writeSeq` changed since the snapshot) would make it exact.
- The two `own-entry.test.ts` sequence tests set `ack` by hand, so they show the pure rule, not the page wiring; the wiring is covered only by the `usePositions` test and the ordering reasoning above.
- Attempt 1 nits (`nextSeq()` read during render, `presenceRemote` walking count) still apply.

### Follow-ups (out of scope)
- As in attempt 1: optional `layoutVersion` reload, retry of an adoption ignored during a seat-change race (with the base now updated on adopt, an ignored adoption is not re-offered; it was not re-offered before either, since the map's key did not change), and the remote seat move while standing.
