# Consult — api-platform-engineer — SIM-196.1

Consult report, SIM-196.1, API-contract focus. Read-only. Checked the code in /home/user/wt-SIM-196.1. Line numbers below are the current ones; several differ from the ticket's.

## Findings

**1. Routes that reach the drop paths.** All of them run after the DB commit and after the auth wrapper. None adds a new status code.

| Path | Entry point | Called from |
|---|---|---|
| Library hide | `syncLounges(scope, id)` at `src/server/music/library.ts:459`, only when `hidden` | after the tx commit |
| Library delete (uploader's own included) | `syncLounges` at `library.ts:543` | after the tx commit and `syncJukeboxes`, before `removeTrackFile` |
| Room disable | `stopRoomMusic` → `clearLounge` (`src/server/rooms/disable.ts:213`) | after commit |
| Lounge mark off | `setLoungeMark(false)` (`src/server/rooms/rooms.ts:215`) | after commit |
| Room delete | `dropJukebox` → `clearLoungeLocked` (`rooms.ts:345`) | after commit |
| Day-end normalize | `normalizeLocked`, via `readMusic` → `readLoungeLocked` (GET), `skipLoungeItem` (`lounge.ts:562`), `removeFromLounge` (`:655`) and `addToLounge`/upload (`:501`) | each runs inside the room task |

- **Two clear paths are missing from the ticket's caller list.**
  - `readLoungeLocked` calls `clearLoungeLocked` when the room is disabled (`lounge.ts:188`). The ticket cites `:171`, which is stale.
  - `readMusic` calls it when the room is not a lounge (`playback.ts:123`).
  - Both are read-time backstops: the restart-lost queue, a disable that failed to clear, or a mark change on another instance. They must go through the same refunding `clearLoungeLocked`.
- **Where the backstop does not refund.** The ticket marks `setLoungeMark(false)` and `lounge.ts:171` as callers to update. It does not say what the backstop calls do when a queue is stale or disabled.
- **`syncLounges` today needs no DB.** It trims memory by `trackId` only, in a per-room try/catch that logs `lounge_sync_failed`. The plan makes its body `normalizeLocked`, which calls `factsOf`, so a DB read failure would now leave the hidden track in memory until the next read.
- **A GET now writes.** `GET .../music` writes ledger rows on a date roll. The response is unchanged, and the wrapper has already answered 401/403.

**2. Idempotency and double refund.**
- **The ledger key already prevents a double refund.**
  - It is `points_ledger_org_member_source_ref_key unique (org_id, member_id, source, ref)` (`20261209120000_points_ledger.sql:26`).
  - `writeMusicRefunds` (`src/server/points/music-charge.ts:122`) uses ref = the item id, source `music_refund`, and `on conflict do nothing`.
  - Skip (`lounge.ts:609`), Admin remove (`:665`), the drop paths and the day end all write the same key. The first writer wins and the rest write nothing.
  - So the double-refund guard is the ledger key, not memory state.
  - Duplicate keys inside one multi-row `insert ... on conflict do nothing` are safe. Only `do update` errors on that.
- **The first writer's amount sticks.** A later full refund cannot top up an earlier half. This is correct because the item leaves memory first, inside the room task. Two paths cannot race on one item in one process.
- **The amount must come from one function.** `dropRefund` (`src/lib/music/lounge.ts:109`) and the new `refundsOf` both compute `ceil(paid/2)` or `paid`. Because the first write wins, a mismatch between them would become permanent. Make `refundsOf` and `dropRefund` share one `amountOf(item, playing)` helper, or define one in terms of the other.
- **Compute amounts from the state before the trim.**
  - `dropRefund` decides "playing" by `s.items[0] === item && now > headStartedAtMs`. `trim` resets `headStartedAtMs` to `now` when the head leaves, so reading it after the trim gives wrong halves.
  - In `normalizeLocked`, call `dropRefund` or the planner on the settled `state` before `trim`.
  - Only the head can be half. Other trimmed items get the full amount.
- **Skip has its own guard.** `skipLoungeItem` returns early when `insertLedgerRow` for `music_skip` is not inserted, so no second refund. The owner's refund then falls under the same `music_refund` key and is safe against any later drop.
- **A repeat read.** After a day-end roll the memory is replaced, so the second read computes nothing, and the key would block it anyway.
- **A restart.** The queue is lost and nothing is refunded (OQ-196). Nothing in 196.1 should add a ledger scan to rebuild it.
- **Item ids.** They are the ref of `music_queue` too, which is a different source, so there is no clash. Refund ref = the item uuid, as `refundQueueCharge` and `writeMusicRefunds` already do.

**3. The deactivated-member rule is already in the writer.** `writeMusicRefunds` joins `members ... status = 'active'`. The planner's "adder inactive → no refund" split is therefore redundant (defence in depth). `refundsOf` and the drop planners can output every trimmed paid item. The "adder inactive" case is then a unit test of the writer, plus the DB test. `normalizeLocked` still needs the trim predicate to stay one rule: `!tracks.has || !names.has`.

**4. Errors and logs.**
- The existing pattern is `catch { console.error(JSON.stringify({ event: "lounge_refund_failed" })) }`, with no error object (`lounge.ts:673`). pg error text can carry values, so do not log `err`.
- It stays distinct from `music_refund_failed` (charge refund path), `lounge_sync_failed` and `lounge_upload_not_queued`.
- The refund write comes after the memory change and the signal, so a failed write never wedges a read. The refund is then lost; there is no retry because the item is gone from memory. This is accepted per the ticket. Consider a `written` / `expected` count in the log. If added, keep it free of ids.

## Recommendations
1. **Status codes.** Refund code on every drop path must be wrapped in try/catch and must never throw out of the function.
   - Never turn a committed disable, delete, mark change or hide into a 500. `disable.ts:213`, `rooms.ts:215` and `rooms.ts:345` run `await` after the commit and have no catch of their own. When `clearLoungeLocked`, `stopRoomMusic`, `dropJukebox` and `setLoungeMark` become async DB writers, a throw there changes the HTTP response of an already-committed write, and `apiFetch` could then retry it.
   - The one try/catch around `writeMusicRefunds` should cover the whole refund block, including any `factsOf` read. `settleSplit` is pure, so it cannot throw.
2. **R7.** Add no 401/403/409/422 in these functions. They are all post-commit and best effort. Keep the auth checks only in the route wrappers. Add a DB test that a failing refund write returns the same body and status as before, and that the queue is still cleared (already in the test plan).
3. **Keep `syncLounges` independent of `factsOf`.** Trim by `trackId` in memory, with the amounts computed from the pre-trim state. Then write the refunds in the try/catch, per room.
   - If you route it through `normalizeLocked` as planned, make sure a `factsOf` failure still lets the hidden track leave memory, or document that the read backstop covers it.
   - The signature becomes `syncLounges(db, scope, trackId)`; update `library.ts:459` and `:543`, which have `db`. These two calls are best effort and must keep their own try/catch with `lounge_sync_failed`.
4. **`clearLoungeLocked`.** Make `clearLoungeLocked` `(db, scope, room, now, lounge)`. Order it as: read the item, `settleSplit`, `lounge.delete`, signal, then `await writeMusicRefunds` in the try/catch.
   - Update all six callers, including `lounge.ts:188` and `playback.ts:123`, which the ticket's list misses or cites at stale lines.
   - `setLoungeMark(false)` must call it too (`playback.ts:250` currently does a bare `lounge.delete` with no signal difference).
   - The signal must stay "exactly one `music` signal" per `setLoungeMark`. Do not add a second signal from `clearLoungeLocked`.
5. **Day end.** `settleSplit` is called with the stale `workDate` and uses `endOfWorkDate`. Compute refunds once, in the same `normalizeLocked` call that stores the new state.
   - Do not call the item-trim planner on the post-roll state; it is empty. Also de-duplicate by item id before the write, as cheap defence.
6. **Shared amounts.** One function owns "half rounded up for the playing head, full for the rest". `dropRefund`, `refundsOf` and `clearLoungeLocked` all call it. Add a unit test that the three agree for the same item.
7. **Write while points are off.** `writeMusicRefunds` does not check the `enabled` setting, which matches Question 7. Do not add a check in the new callers. A DB test with points off should pin this.
8. **Log events.** Use the single event name `lounge_refund_failed` on every path. Do not log item, member or room ids.
9. **Tests to add.** The ticket's test plan covers most of these. Add:
   - A paired test per path that the response DTO is identical with refunds failing and passing.
   - A skip then a drop of the same item, and a drop then a skip of the same item (this proves the ledger key, not memory, blocks the second write).
   - Two reads across midnight writing once.
   - Item ending exactly at the cutoff counts as played.

## Risks
- **Lost refund on a write failure.** The item is already gone from memory, so a failed write cannot be retried. A failing DB at hide time loses it, and so does a process crash between the memory change and the write. Accepted by OQ-196. Mitigation: fix the order as memory → signal → write, as planned, and log the event. If it ever matters, a write-before-memory order would turn a failure into a retry. That reverses the ticket's chosen order, so only do it with Ming's decision.
- **A GET that writes the ledger.** Fine under the key, but each read of a stale queue after a restart does a write attempt that fails if the DB is down, and logs on every read. The new state is stored first, so a repeat read does not retry. Expect one log line per stale lounge, not per read.
- **Room delete and member FK.** `writeMusicRefunds` joins `members` and `music_tracks` only, not `rooms`. A deleted room does not block the insert. The ledger may carry no room reference, which is fine.
- **Multi-instance.** The lounge store is in-process memory, and two instances would each refund their own copy. The ledger key makes this safe from double refunds. The amounts could differ (half vs full), and the first writer wins. This is pre-existing in the SIM-196 design.
- **Trim-order half.** If the head is trimmed in the same pass as a day roll, the head must not be refunded twice with two amounts. Tests for the combined case (roll plus hidden track) are worth adding.

## Open questions
1. A track hidden while a member's own item is the playing head: half, per `dropRefund`, with "the uploader's own delete included" in the acceptance criteria. Is the uploader's own item refunded the same way? The ticket reads yes.
2. Should a refund-failure log carry a count (`expected`/`written`), or the bare event only? The ticket says "no ids"; a count is not an id.
3. For the not-a-lounge or disabled backstop clears (`playback.ts:123`, `lounge.ts:188`), confirm that these refund too (recommended, same rules as unmark/disable), since the ticket does not list them.
4. `refundQueueCharge` (single-item, logs `music_refund_failed`) is still used by the add path? If 196.1 leaves it, there are two refund writers with two event names. Confirm that is intended, or fold the call site into `writeMusicRefunds`.

Files: `/home/user/wt-SIM-196.1/src/server/music/lounge.ts` (normalize, clear, syncLounges, remove, skip), `/home/user/wt-SIM-196.1/src/server/music/playback.ts` (readMusic, stopRoomMusic, dropJukebox, setLoungeMark), `/home/user/wt-SIM-196.1/src/server/music/library.ts` (:459, :543), `/home/user/wt-SIM-196.1/src/server/rooms/disable.ts:213`, `/home/user/wt-SIM-196.1/src/server/rooms/rooms.ts:215,345`, `/home/user/wt-SIM-196.1/src/server/points/music-charge.ts:122`, `/home/user/wt-SIM-196.1/src/lib/music/lounge.ts:109`, `/home/user/wt-SIM-196.1/db/migrations/20261209120000_points_ledger.sql:26`.
