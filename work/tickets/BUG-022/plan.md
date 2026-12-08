Status: READY

# Plan — BUG-022: Character position resets to the seat on reload and when the tab is hidden

## Scope summary
This is a behaviour change that Ming asked for. It also amends the spec (see "Spec conflict" in ticket.md).

**Ming's new rule.** Ticket "Notes", 2026-12-08:
> "Keep until check-out". Reload and hidden tabs never reset. The position lives until check-out, check-in, seat move, day end, an invalidating layout change or a server restart. Fix now (option C).

**Ticket "Expected":**
> - Reloading the page or hiding the tab never resets the position.
> - The position lives until one of these: check-out, check-in, seat move, the end of the check-in (PRE-05 day end, D82 seat loss or deactivation; an earlier work date counts as cleared), a layout change that makes it invalid, or a server restart (positions stay in server memory only).
> - After a reload, the member's tab draws the character at its server position and steers from there.

**Spec text being replaced.** `docs/spec-v1.md:1612-1616` (PRE-09):
> A position is cleared … when they reload the page or open the room in a new page load, and after the member has had no open signal stream for that room for 60 s (OQ-120). Several tabs of one member: last write wins (OQ-126).

The same rule also appears in:
- `:156`, the data-model row: "… reload, layout change that invalidates it, or 60 s without an open room stream (OQ-120)";
- OQ-120 (`:2471-2474`);
- OQ-126 (`:2494-2496`): "a reload in any tab resets the position to the seat".

D152 accepted those as defaults (`docs/spec-v1.md:2614`).

**Root cause: confirmed** (file:line on `main`):
- **Client.** `src/ui/checkin/usePositions.ts:121-141`: `open(id, steer)` queues `{kind:"reset"}` (`:132`) and holds back the first read until that write settles (`gate`, `:131`, `:64`, `:111-114`). `steer(on)` (`:144-151`) does the same when steering turns on later. The hook wires it at `:217-219`.
- **Server.** `src/server/realtime/positions.ts:48-53`: `alive()` drops an entry 60 s after `max(closedAt, updatedAt)` when no stream is open. `graceMs` comes from `src/lib/realtime/position-rate.ts:5-6`. The stream state comes from `hub.callerStreams` (`positions.ts:175-182`, `hub.ts:222-229`). The room stream closes while the tab is hidden (`src/lib/realtime/client.ts:47-48`).
- **Second, hidden cause** (frontend consult finding 2). Removing the reset alone does not fix the member's own tab. `ownForeign` (`src/lib/realtime/own-entry.ts:36`) returns null while `ack === null`. A reloaded tab has no ack, so it would never adopt its server entry and would keep drawing the character at the seat. This plan fixes that too.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The client regression test reproduces the bug: it fails on `main` and passes after. | `src/ui/checkin/usePositions.test.ts` › "steering at open: no POST, one GET at once; the snapshot is stable with ack null (BUG-022)". On `main` it sees one `reset` write and zero reads. Also `src/lib/realtime/own-entry.test.ts` › "a fresh tab (ack null) adopts the server entry on a stable read (BUG-022)": on `main` it returns null. The implementer records the fail-on-main run in impl-log (stash the fix, run the test, restore). |
| 2 | The server regression test reproduces the bug: it fails on `main` and passes after. | `src/server/realtime/positions.test.ts` › "an entry stays alive with no open stream: 61 s and 10 min after the write (BUG-022)". On `main` it fails: the store needs `streams`, and the entry is dropped at 60 s. Fail-on-main is recorded in impl-log. |
| 3 | After a reload, the character appears at its last server position (not the seat) for the member and for other viewers. The member can walk on from there. | **Code.** No reset is sent on open (test 1). A stable first read with `ack === null` yields the entry as an adopt write (own-entry test). `ownMove` places it at once, also when the grid or motion arrives after the read (ownMove tests "instant adoption …"). A later local intent walks from that tile and writes it (ownMove test "after an instant adoption a goto walks from the adopted tile"). Other viewers see no change because the server state does not change on reload (criterion 2 plus no reset write). **Manual check** with `pnpm dev`: check in, walk off the seat, reload. The character is drawn at the tile, and a second browser shows no move. |
| 4 | A tab hidden for more than 60 s and then shown keeps the position for the member and for other viewers. | **Server.** The test from criterion 2. **Client.** When the tab is shown again, the read with the member's own `ack` equal to the entry is a no-op (existing `ownForeign` test "ignores an entry equal to the last ack"). **Manual check** in `pnpm dev`: hide the tab for 70 s, then show it. The character stays, and the second browser shows no move. |
| 5 | The position is still cleared on check-out (the walk-out starts from it), check-in, seat move, end of check-in or an earlier work date, a layout save that invalidates it, and a server restart. | **Existing tests stay green:** `src/server/positions/positions.unit.test.ts` (stale fingerprint, layout re-key and item-moved tests), `positions.db.test.ts`, `positions.test.ts` "drops an entry whose work date is before today", `CheckinPage` hold logic. **Rewritten test:** `positions.unit.test.ts` › "a sit spot stays taken 61 s and 10 min with no stream; frees on a new work date". **New test:** `positions.test.ts` › "sweepAll keeps today's entries at +10 min and drops them on the next work date". Restart: the store is the in-process `globalThis.__simapPositions` singleton (unchanged, no persistence added). |
| 6 | Spec PRE-09, OQ-120 and OQ-126 and `work/decisions.md` are updated. | Read the diff of `docs/spec-v1.md` (`:156`, PRE-09 `:1612-1616`, sit-spot clause `:1623`, OQ-120, OQ-126, a new change-log row) and `work/decisions.md` (one new D row). The wording is in Approach step 7. |
| 7 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. `pnpm test:db` runs in CI, and `positions.db.test.ts` changes only in its store setup. |

## Ming verification after merge
- On the deployed app (real browsers, hosted SSE): check in, walk off the seat, then:
  - reload, then hide the tab for more than 60 s, then close and reopen the tab;
  - each time, the character stays at the tile for you and for a colleague's browser.
- Check out from the tile: the walk-out starts from the tile.
- With two tabs, reload one while the other is open: both show the same tile (last write wins).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/usePositions.ts` | Remove `Room.reset` and `Room.gate`, the `steer` param of `open`, the `steer()` method, the `gate` term in `idle`, and the `gate` branches in `refresh` (`:64`) and `pump` (`:111-114`). `open(id)` always calls `refresh()`. Remove the `steer` option from `usePositions` and the effect at `:217-219`. Fix the comments at `:22-25`, `:32`, `:120`, `:143` and `:184`. | Client cause: reset on open and on steer. | No |
| `src/ui/checkin/usePositions.test.ts` | Add the regression test. Rewrite the tests at `:59`, `:71`, `:199-214` and `:266-288` without the open reset. Make `open(...)` calls single-argument. | Encodes the old rule. Regression test. | No |
| `src/lib/realtime/own-entry.ts` | `ownForeign`: with `ack === null`, compare against `{kind:"reset"}` (the seat) instead of returning null. Update the doc comment. | Hidden cause: a reloaded tab never adopts its entry. | No |
| `src/lib/realtime/own-entry.test.ts` | Change the `ack: null` expectation at `:36`. Add the regression and null-entry cases. | Regression test. | No |
| `src/ui/roomlayout/ownMove.ts` | `adoptRemote(w, opts?: { instant?: boolean })`: an instant adoption places the character at the target with no walk (`skip(moveTo(...).motion)`). If motion or grid is not there yet, the adoption is kept pending and `sync` applies it once the own motion exists. A walk or held key queues it as today and keeps the flag. | Reload must draw at the server position, not walk from the seat (frontend consult findings 3 and 6). | No |
| `src/ui/roomlayout/ownMove.test.ts` | New "instant adoption (BUG-022)" tests. | New logic has tests (R5). | No |
| `src/ui/roomlayout/RoomMap.tsx` | `MoveInputProps.ownRemoteInstant?: boolean` (`:94-95`). Pass it to `adoptRemote` in the effect at `:241-247`. Add it to the effect key. | Wiring for the instant flag. | No |
| `src/ui/checkin/CheckinPage.tsx` | Drop `steer` from the `usePositions` options (`:276-277`). Compute `ownRemoteInstant = positions.own.ack === null` next to `ownRemote` (`:316-322`). Pass it in `move` (`:366`). | Wiring. | No |
| `src/server/realtime/positions.ts` | `alive` = `e.workDate >= today` only. Remove `StreamState`, the `streams` and `graceMs` deps and `PositionEntry.sub` (`:16-17`). Remove the hub wiring in `getPositions` (`:175-182`) and fix its comment (`:168-171`). | Server cause: 60 s stream expiry. | No (`src/server/realtime/**` is not listed) |
| `src/server/realtime/positions.test.ts` | Drop the `streams` stub. Replace `:86-112` with the regression test. Switch the `sweepAll` test (`:114-122`) to an earlier work date. Add the "survives sweep at +10 min" test. | Encodes the old rule. Regression test. | No |
| `src/server/positions/positions.ts` | Drop `sub,` from the `store.set` entry (`:213`). | `PositionEntry.sub` is removed. | No |
| `src/server/positions/positions.unit.test.ts` | Drop the `streams` stubs (`:140`, `:445`, `:453`). Rewrite `:442-458` as "stays taken with no stream; frees on a new work date". | Encodes the old rule. | No |
| `src/server/positions/positions.db.test.ts` | Drop the `streams` stub (`:31`). | Removed dep (type error otherwise). | No |
| `src/lib/realtime/position-rate.ts` | Remove `graceMs` and its comment (`:5-6`). | Dead constant. | No |
| `src/server/realtime/hub.ts` | Option A: remove `closedKeepMs` (`:41-42`, `:55`), `closed` (`:60-61`), `markClosed` (`:111-117`) and its calls (`:128`, `:205`), `closed.delete` (`:144`) and `callerStreams` (`:221-229`). Keep `callers` (per-caller cap). | No dead liveness tracking (architect R1). | No |
| `src/server/realtime/hub.test.ts` | Remove the `callerStreams` assertion at `:123` and rename that test. Remove the `describe("hub callerStreams …")` block at `:404-449`. | Follows the hub change. | No |
| `docs/spec-v1.md` | Amend `:156`, PRE-09 `:1612-1616`, sit-spot clause `:1623`, OQ-120 `:2471-2474` and OQ-126 `:2494-2496`. Add a change-log row at the top of the §12 table (`:2610`). | Spec conflict; the spec is the source of truth. | No |
| `work/decisions.md` | Append one row, the next free D-number (D170 today). | Records Ming's answer. | No |

No High path is touched. `src/server/realtime/**`, `src/ui/**`, `src/lib/**`, `docs/**` and `work/**` are not in `loop.config.md` → High paths.

## Data model / migration
None. Positions stay in server memory only. No table, no migration.

## API contract
None. `GET`/`POST /api/rooms/{id}/positions` are unchanged. `RoomPositionsResponse` and the data-free `positions` signal are unchanged (architect F5). The `reset` write kind stays: "Back to my seat" and walking onto the own seat still send it (`ownMove.ts:99-103`).

## Tests to write
Regression tests come first, in both layers.

| Test (file › name) | Covers |
|---|---|
| `src/ui/checkin/usePositions.test.ts` › "steering at open: no POST, one GET at once; the snapshot is stable with ack null (BUG-022)" | **Regression (client).** `open("r1")`: `writes` is empty and `reads` has length 1. Resolving it gives meta `{stable:true, ack:null}`. Fails on `main` (one reset write, no read). |
| `src/lib/realtime/own-entry.test.ts` › "a fresh tab (ack null) adopts the server entry on a stable read (BUG-022)" | **Regression (client adopt).** `ownForeign({entry:{x:3,y:4,sit:false}, ack:null, stable:true})` returns `mv`. `entry:null, ack:null` returns null (already at the seat). `stable:false` returns null. `entry:undefined` returns null. Fails on `main`. |
| `src/server/realtime/positions.test.ts` › "an entry stays alive with no open stream: 61 s and 10 min after the write (BUG-022)" | **Regression (server).** `createPositionStore({ now })`, `set`, then `advance(61_000)`: `get` and `list` still return the entry. After `advance(10 * 60_000)`, still alive. Fails on `main`. |
| `src/server/realtime/positions.test.ts` › "sweepAll keeps today's entries at +10 min and drops them on the next work date" | Memory bound: `sweepAll` drops entries only by work date (replaces the `advance(61_000)` version at `:114-122`). |
| `src/server/positions/positions.unit.test.ts` › "a sit spot stays taken 61 s and 10 min with no stream; frees on a new work date" | Replaces `:442-458`. The sit-spot holding Ming's rule implies (architect F4). Day end still frees the spot. |
| `src/ui/checkin/usePositions.test.ts` › "ack is null until the first ok write or adopt" | Replaces `:199-214`. Open, read: `ack:null`. Write ok, read: `ack: mv`. |
| `src/ui/checkin/usePositions.test.ts` › "adopt sets the base …" (rewritten from `:266-288`) | Same assertions, starting from `ack:null` instead of a reset. |
| `src/ui/checkin/usePositions.test.ts` › "steering turning on later sends nothing" | Replaces `:71`. There is no `steer()` method left. Open, read, then a refresh: still no write. |
| `src/ui/roomlayout/ownMove.test.ts` › "instant adoption places the character at the tile with no walk and no write" | `adoptRemote(to(6,2), {instant:true})`: the rest is `stand` at (6,2), `walk` is null, `writes` is empty, and `said` is null. The sit variant rests at `sit`. |
| `src/ui/roomlayout/ownMove.test.ts` › "instant adoption before the grid or motion exists is applied once sync creates the motion" | Sync with `grid: null`, then `adoptRemote(…, {instant:true})`, then sync with the grid: the character is at the tile with no walk. A room change in between drops it. |
| `src/ui/roomlayout/ownMove.test.ts` › "instant adoption to an invalid tile stays at the seat" | Blocked or out-of-grid target: the motion stays at the seat with no write. |
| `src/ui/roomlayout/ownMove.test.ts` › "after an instant adoption a goto walks from the adopted tile" | The member steers on from the server position (criterion 3). The walk starts at (6,2), and one `move` write goes out for the new destination. |
| `src/ui/roomlayout/ownMove.test.ts` › "a non-instant adoptRemote still walks" | The existing test at `:324` stays: other-tab writes keep walking (OQ-126). |
| `src/server/realtime/hub.test.ts` | No new test. The per-caller cap tests (`~:338-400`) stay green after the `closed` removal. |

## Approach
1. **Regression tests first.** Write the three regression tests: client sync, `ownForeign`, server store. Run them on the unfixed code and record the failures in `impl-log.md`. This follows bug test level "Vitest unit test" in `loop.config.md`.
2. **Server store** (`src/server/realtime/positions.ts`):
   - `alive = (e, today) => e.workDate >= today`. Drop the `org`/`room` parameters if they become unused.
   - Remove `StreamState`, `streams`, `graceMs` and `PositionEntry.sub`.
   - `getPositions` builds `createPositionStore({ now })`. The 60 s `setInterval` sweep stays, so memory stays bounded by work date (architect F3).
   - Update the test stubs in the three test files. Remove `graceMs` from `POSITION_LIMITS`. Drop `sub` at `src/server/positions/positions.ts:213`.
   - Do not add eager clears to the presence routes. The lazy clears (`listRoomPositions` presence and layout re-check, `decideSit` `isStale`, work date) already cover every listed rule (architect R2).
3. **Hub, Option A.** Remove the `closed` / `markClosed` / `closedKeepMs` / `callerStreams` plumbing and its tests; keep `callers`. Fallback: if this pushes the ticket past about 400 changed lines, or the hub diff stops being a plain deletion, use Option B instead. Option B keeps the hub API and only fixes the comment at `hub.ts:60` to say no production reader remains. Record the choice in impl-log.
4. **Client sync** (`usePositions.ts`):
   - `open(id: string | null)` builds `{ id, loading:false, again:false, queue: EMPTY_QUEUE, timer:null, resync:false, writeSeq:0, ack:null }` and calls `refresh()`.
   - Remove `steer()`, `gate` and `reset`. `idle(c)` keeps only the queue terms.
   - Remove the `steer` option and its effect. The `useEffect` on `[sync, roomId]` calls `sync.open(roomId)`.
   - `CheckinPage` stops passing `steer` to `usePositions`. Writes are already gated by `move` being set only while `steer` (`CheckinPage.tsx:359-369`).
5. **Initial adoption** (`own-entry.ts`). In `ownForeign`, an `ack` of null means this tab has no write yet, so its character is at the seat. Compare against `{kind:"reset"}`:
   ```ts
   if (!i.stable || i.entry === undefined) return null;
   const base = i.ack ?? { kind: "reset" };
   ```
   - The `stable` rule still protects against the tab's own echo and against stale reads.
   - `CheckinPage` keeps calling `positions.adopt(ownRemote)`, which sets `ack`. The next render returns null, so the adoption happens once.
6. **Instant placement** (`ownMove.ts`, `RoomMap.tsx`, `CheckinPage.tsx`):
   - `CheckinPage` passes `ownRemoteInstant: positions.own.ack === null`. That is true only for the first adoption of a tab that has not written or adopted yet.
   - `RoomMap` calls `own.store.adoptRemote(w, { instant: move.ownRemoteInstant })` and adds the flag to the effect key.
   - In `ownMove`, `applyRemote(w, instant)` for a move does `r = moveTo(...)`. If `r.outcome.ok`, it sets `instant ? (skip(r.motion) ?? r.motion) : r.motion`. On failure it does nothing, so the character stays at the seat.
   - `adoptRemote` with `instant` while there is no motion, or no grid yet (`ctx()` null), stores the write as a pending initial adoption. Put the flag next to `queuedRemote`.
   - `sync` applies the pending adoption right after it has created or revalidated the own motion at the own seat. The room-change branch at `:167-174` already clears `queuedRemote`; clear the flag there too.
   - `intent` and `presence` still drop a queued adoption, as today.
   - Reduced motion needs nothing extra, since an instant placement has no walk.
   - One frame at the seat before the first read arrives is accepted (see Assumptions).
7. **Spec and decisions.** All text in English. The D-number is the next free one when this step runs (D170 if none is taken). `<Dn>` below stands for it.
   - `:156`: replace "cleared on check-out, check-in, move seat, end of presence, reload, layout change that invalidates it, or 60 s without an open room stream (OQ-120)" with "cleared on check-out, check-in, move seat, end of presence, a return to the own seat, or a layout change that invalidates it; a reload or a closed or hidden page never clears it (OQ-120, `<Dn>`)".
   - PRE-09 `:1612-1616`, new clear list:
     - check-out (the walk-out starts from it first);
     - check-in or move seat (PRE-03);
     - the end of the check-in (PRE-05 day end, D82 seat loss or deactivation; a position whose work date is before today counts as cleared when read);
     - the member walking back onto their own seat or choosing "Back to my seat";
     - a layout save that invalidates it (next bullet);
     - a server restart.

     Then add: "Reloading the page, opening the room in a new page load, and hiding or closing the tab never clear it; after a reload the member's tab draws the character at the server position and steers on from there (`<Dn>`). Several tabs of one member: last write wins, and a newly opened tab adopts the server position (OQ-126)."
   - Sit-spot clause `:1623`: append "A sitter keeps the spot while their position lives, also with no open page (`<Dn>`)."
   - OQ-120: add "*Re-answered 2026-12-08 (Ming: "Keep until check-out", `<Dn>`): no page-based expiry; the position lives until one of the PRE-09 clear rules.*" Keep the old default text struck through (`~~…~~`) or summarised as "Was: …".
   - OQ-126: the same re-answer note. Replace "a reload in any tab resets the position to the seat" with "a reload adopts the server position (`<Dn>`)", keeping the old clause as "Was: …".
   - Change log, new first row of §12:

     `| 2026-12-08 | <Dn> (BUG-022, Ming: "Keep until check-out"): PRE-09 positions are no longer cleared by a reload, a new page load or 60 s without an open room stream; OQ-120 and OQ-126 re-answered; a sit spot stays held while its sitter's position lives. Amends D152's OQ-120/OQ-126 defaults. |`
   - `work/decisions.md`, new row:

     `| <Dn> | 2026-12-08 | PRE-09 / OQ-120 / OQ-126 amended (BUG-022): a room position lives until check-out, check-in, move seat, end of the check-in (PRE-05, D82, deactivation, earlier work date), the member returning to their seat, an invalidating layout save, or a server restart. Reloads, new page loads and hidden or closed tabs never clear it; a reloaded tab adopts the server position. A sit spot stays held while its sitter's position lives, also with no open page. Amends D152's OQ-120/OQ-126 defaults. | Ming 2026-12-08: "Keep until check-out" (option C). |`
8. **Run all checks** from `loop.config.md`. Do not commit (orchestrator instruction).

Rules:
- **R1.** The `ui`, `lib` and `server` edits stay in their layers; no new cross-layer imports. `ownMove` imports `skip`, which is already imported.
- **R2.** No schema change.
- **R6.** Store keys stay `org:room` / `org:member`. No query changes.
- **R7.** No route change.
- **R3.** No config change.
- **R4.** Only the files listed above.
- **R5.** Tests listed above.

## Specialist input used
**frontend-developer:**
- Adopted:
  - finding 1 and rec 1 (remove reset, gate and `steer()`);
  - finding 2 and rec 2 (`ownForeign` with ack null compares against the seat);
  - finding 3 and rec 3 (instant first adoption, only while `ack === null`, as the orchestrator's default);
  - finding 5 and rec 6 (the test rewrites);
  - the risk "invalid tile falls back to the seat" (an ownMove test);
  - the open question on `steer()`: it is deleted, because the server's check-in clear makes a client reset unnecessary.
- Added: a pending path for an adoption that arrives before the grid or motion exists. Otherwise the ack is set while `adoptRemote` returned early, and the reload fix would be lost in that race.
- Not adopted: holding back the own character until the first read. One frame at the seat is accepted as non-blocking (see Assumptions).
- Checked its open question on `useRemoteSync` (`remote.ts:46-76` `reconcile`). A viewer seeing another member's entry for the first time walks it from the seat unless reduced motion or the walker budget applies. That is existing first-load behaviour for viewers, out of scope ("Other walk … behaviour"). Viewers who are already open see no change on someone else's reload, because the server state does not change.

**software-architect:**
- Adopted:
  - R1 (`alive` by work date only; remove `streams`, `graceMs` and `sub`);
  - Option A for the hub, with the Option B fallback per the orchestrator's default;
  - R2 (no eager clears; one sweep test);
  - R3 (state all-day sit-spot holding in the spec; no idle cap);
  - R4 (spec amendments at `:156`, `:1612-1616`, `:1623`, OQ-120, OQ-126 and a change-log row; leave the D152 row as history);
  - F6 test list.
- D-number: the next free number at implement time, not reserved now (orchestrator default).

## Assumptions
These are the orchestrator's defaults for the consults' open questions, listed here for Ming. None of them blocks the plan.
- **Sit-spot holding.** A member with no open page may hold a sit spot all day, until check-out, a seat move, a re-check-in, an invalidating layout save or day end. No idle cap and no Admin "free spot" action in this ticket. If it becomes a problem, follow-up: a long idle timeout (for example 2-4 h since the last write) or an Admin "free spot" action.
- **Instant placement.** After a reload, the own character is placed instantly (no walk) only while this tab has no ack, which covers the first adoption. Later other-tab writes still walk (OQ-126).
- **Hub plumbing.** Remove `callerStreams`, `closed` and `closedKeepMs` (Option A) only if the diff stays reviewable, else keep them unused (Option B, with the comment at `hub.ts:60` fixed). The implementer records the choice.
- **D-number.** The new decision row takes the next free D-number after the last row in `work/decisions.md` at implement time. That is D170 today; the last row is D169.
- **First paint.** The own character may show at its seat for the frames before the first positions read arrives after a reload; then it is placed at the server tile with no walk. Holding the character back until the read arrives is a possible follow-up if Ming sees a flicker.
- **Viewer first load.** When a viewer opens the room, other members' stored positions walk from their seats, as today (`reconcile`). The ticket's "other viewers" criterion concerns viewers who already have the room open; they see no change. Making a viewer's first load instant is a follow-up if wanted.
- **Stale entries in memory.** An entry of a member who checked out or moved seat now stays in memory until a read of that room or day end. It is never served (it is filtered by the presence fingerprint) and is bounded by members per org per day (architect F3).
- **Server restart** still puts every character at its seat (memory only; out of scope to persist).
- **Hotspots.** No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. SIM-090 and SIM-091 (`PLANNING`, no plan yet) may later touch `RoomMap.tsx`, `CheckinPage.tsx` or `docs/spec-v1.md`, so expect a rebase if they move first. Other branches may add decision rows, hence the D-number rule above.

## Blocking questions
None.

## Split proposal
None. The estimate is about 250-350 changed lines including tests and spec, mostly deletions and test rewrites. If Option A pushes the diff past about 400 lines, use Option B (Approach step 3) rather than splitting.
