# Consult — software-architect — SIM-196.1

## SIM-196.1 architect consult (read-only)

I read the SIM-196.1 ticket, the "Proposed SIM-196.1" sketch, the lib and server lounge code, `playback.ts`, `library.ts`, `rooms.ts`, `disable.ts`, `music-charge.ts`, `playback-store.ts`, the ledger migrations and OQ-194/195/196. The design is sound overall. There are three concrete gaps (F1, F2, F3) and one wording conflict with the spec (F4).

### Findings

**F1. A day-end drop on the add path skips the refunds.** At `src/server/music/lounge.ts:404`, `addToLounge` calls plain `settle(lounge.get(...), now2)` after the transaction commits.
- If UTC+7 midnight passes between the normalize at `:303` and `now2`, `settle` returns `undefined`.
- `planAdd` then creates a fresh state and `lounge.set` overwrites the stale queue. Its items are dropped with no refund.
- The window is small (a transaction that spans midnight), but it is a real gap in AC4.
- After `syncLounges` is rewritten, this is the only plain `settle` caller left.

**F2. `setLoungeMark(false)` would signal twice.** The current contract ("exactly one `music` signal", tested in `playback.unit.test.ts:122-128`) breaks if it simply calls `clearLoungeLocked`. That function signals when it deleted something, and `setLoungeMark` signals unconditionally at `playback.ts:252`.

**F3. Two more clear paths need the new signature, and one test is missing from the ticket.**
- `readMusic` (`playback.ts:123`, the room is no longer a lounge) and `readLoungeLocked` (`lounge.ts:188`, the room is disabled) both call `clearLoungeLocked`. Both are drop paths that need refunds, and both need `db` and `scope`.
- `playback.db.test.ts:176` calls `dropJukebox(f.orgId, f.roomId, d)` and will break. The ticket does not list it.

**F4. The spec and the sketch disagree on ordering.** OQ-196 and AC4 say the stale items are refunded "before they are dropped". The sketch orders it as plan, then memory and signal, then the refund write (the same as the merged `removeFromLounge`).
- Inside a room task, both orders give the same result:
  - The room task (`createRoomQueue`) serializes all lounge memory writes for the room.
  - A crash loses the in-memory queue anyway (OQ-196), so neither order can refund twice or create a free item.
  - With try/catch, neither order can wedge a read. A failed write is a lost refund (logged) either way.
- The only real difference is that the memory-first order signals a little earlier. Clients' re-reads queue behind the task anyway, so nothing gains from it.
- Today the AC text and the plan say different things, and the reviewer will notice.

**F5. Refund-once has two layers. Name both in the plan.**
- **Main guard: the memory change.** A second read finds no stale state, so it writes nothing.
- **Backstop: the ledger key.** The unique key is `points_ledger_org_member_source_ref_key (org_id, member_id, source, ref)` with `source='music_refund'` and `ref = item id`. `writeMusicRefunds` uses `on conflict do nothing`.
- Every refund path uses this same key: skip, Admin remove, the upload's `refundQueueCharge(ref=itemId)`, and the new drop and day-end paths. So one item can never be refunded twice, across paths or on a repeat. No new key is needed.

**F6. `writeMusicRefunds` already enforces "deactivated gets nothing"** (`join members m ... status='active'`, `music-charge.ts:135`). Splitting the trim predicate at `:169` into "refund" and "no refund" branches adds a second, redundant rule. The day-end path would skip that server branch anyway, because it settles before `factsOf`.

**F7. Locking and deadlocks: no new cycle.** I checked every new caller.
- **Library, room disable, room update and delete.** `setTrackHidden` (`library.ts:459`), `deleteTrack` (`:543`), `disableRoom` (`disable.ts:213`), `updateRoom` (`rooms.ts:215`) and `deleteRoom` (`rooms.ts:345`) all run after their transaction returns.
- **Lounge add, skip, upload reserve and append.** In `addToLounge`, `skipLoungeItem` and `reserveLoungeUpload`, `normalizeLocked` runs outside `withTx`, and `appendUploadedTrack` holds no transaction at all. So no room task holds a pool client or a row lock while it waits for a refund insert.
- **The refund insert.** It takes the owner's member row `for key share` through the FK. It can wait on identity sync's `for update` (`sync.ts:124`) or a member deactivation. Sync reads Identity before its transaction and calls no music code, so the wait is bounded and cannot be circular.
- **Residual risk.** `createRoomQueue` is not reentrant and has no timeout. A nested `queue.run` on the same key hangs that room's music for good, and a stuck insert stalls the room. Today no new code nests a run, and the plan must keep it that way.

**F8. Smaller points.**
- `endOfWorkDate` does not exist. `src/lib/presence/work-date.ts` has only `workDateUtc7` and `msUntilNextWorkDate`.
- The ticket's line numbers are stale after SIM-196:
  - `normalizeLocked` is at `:153-176`, its trim at `:169`, `syncLounges` at `:686-706`;
  - the library calls are at `:459` and `:543`;
  - the tests are at `lounge.unit.test.ts:289-330` and `playback.unit.test.ts:91-128`.

### Recommendations

1. **Where the lib/server line falls (R1, AC1-AC4).** All amount rules live in `src/lib/music/lounge.ts`. The server only maps `{item, amount}` to `MusicRefund` and never computes `ceil` itself.
   - `settleSplit(s, now) → { next, played, cut, dropped }`. On the same date it returns `cut: null` and `dropped: []`.
   - `next` must keep `settle`'s identity behaviour: return the same `s` when nothing ended. `normalizeLocked` relies on `state !== cur` (`:173`), and `settle()` stays a thin wrapper.
   - `refundsOf(cut, dropped)` returns the same `{ item, amount }[]` shape as `dropRefund`, with zero amounts left out.
   - Add one same-day helper, for example `exitRefunds(s, drop, now)`. The playing head (`now > headStartedAtMs`, Question 9) gets half and the others get full. A clear is `exitRefunds(next, () => true, now)`, and the trim backstop uses the same helper. Leave `dropRefund` and `removeFromLounge` as they are (R4).
2. **Cutoff edges (AC4).** Add `endOfWorkDate(workDate: string): number` to `src/lib/presence/work-date.ts`, defined as `Date.parse(workDate + "T00:00:00Z") - 7h + 24h`.
   - Derive it from `s.workDate`, not from `now` or `headStartedAtMs`, so a queue that is several days old also works.
   - Use `cutoff = min(endOfWorkDate(s.workDate), now)`. This keeps a backwards clock jump (`s.workDate > today`) from counting items that never ran as played.
   - Played means `start + dur ≤ cutoff`. Cut means `start < cutoff < start + dur`. `start ≥ cutoff` means dropped. The strict `start < cutoff` for "playing" matches Question 9's `now > headStartedAtMs`.
   - Unit tests: the boundary at `+0` and `±1` ms, a queue several days old, a backwards clock, and the head started exactly at the cutoff.
3. **Ordering (AC4 wording, OQ-194).** Pick one rule and use it on every new path. My preference is: plan, then `await writeMusicRefunds` in try/catch, then memory set and signal with no await in between. This matches the spec's "before they are dropped" and the OQ-194 "DB, then memory" rule. If the team prefers memory-first to stay consistent with `removeFromLounge`, reword the AC text instead. In both cases, apply the planned `next`; do not re-settle after the await.
4. **Fix F1 inside scope.** At `lounge.ts:404`, use `settleSplit`. If it reports a roll, write `refundsOf(cut, dropped)` with the same try/catch and log line. This is two or three lines and belongs to AC4.
5. **Fix F2.** Give `clearLoungeLocked` a return value of `Promise<boolean>` (true when it changed something) or a `{ signal: false }` option. `setLoungeMark` then keeps its single unconditional signal.
6. **Drop the predicate split (F6).** Trim with the existing combined predicate, refund every trimmed item through `exitRefunds`, and let the writer's active-member join be the single rule. Keep the deactivated-member DB test.
7. **Mapping `syncLounges` to `normalizeLocked`.** This is acceptable. Note that it also applies day end and the inactive-member trim to every in-memory lounge of the org, and it now runs two queries per room. A `factsOf` failure still lands in the existing catch and logs `lounge_sync_failed`.
8. **Test list (R5).**
   - Add `playback.db.test.ts:176` to the tests to update.
   - `rooms.test.ts:234/248` must assert the new `(db, scope, RID, bool)` arguments.
   - The `syncLounges` unit tests now go through `factsOf`. The fake db does not apply `deleted_at`, so delete cases must remove the track from `tracks`.
   - The repeat-read DB test should assert both that the ledger count is unchanged and that no insert was issued (the memory guard), not just the count (the key guard).
   - Add a DB test for an item that was already refunded (an upload whose append was refused) and then hits day end. The second write must insert nothing.

### Risks
- **Size.** The signature change reaches 7 functions across 5 production files, and 4 or 5 test files change. With F1 and F2 it is roughly +60 to +90 production lines. That is still size M, but leave room in the review.
- **A stuck room.** A refund insert that waits on a member-row lock stalls that room's music reads for as long as the lock is held. There is no timeout on the room queue.
- **Lost refunds.** A failed write is lost for good (logged with no ids, support grant). This is accepted by AC5. Monitor `lounge_refund_failed`.
- **Restart.** Day end after a restart refunds nothing (accepted, OQ-196).
- **Extra signals.** `dropJukebox` can already signal twice, from the jukebox and from the lounge. That is unchanged and not in scope.

### Open questions
1. **Ordering wording (F4).** Should AC4's "before they are dropped" be read literally, which means write first, or should the AC be reworded to match the sketch's memory-first order? This is a PM/orchestrator call. Both are equally safe.
2. **F1 in scope.** Is the add-path midnight fix accepted as part of this ticket? I think it belongs under AC4. Otherwise it needs a follow-up.
3. **The uploader's own item.** AC1 says "every other member's" item. When uploaders delete their own track, is their own pending paid item of it refunded too? OQ-195's deletion clause names only "dropping other members' items", but its general rule would refund anyone. Please confirm whether the uploader's own pending item is refunded. Without an exclusion, the code will refund it.

Files: `/home/user/wt-SIM-196.1/src/lib/music/lounge.ts`, `/home/user/wt-SIM-196.1/src/lib/presence/work-date.ts`, `/home/user/wt-SIM-196.1/src/server/music/lounge.ts` (`:153-176`, `:188`, `:196-212`, `:404`, `:686-706`), `/home/user/wt-SIM-196.1/src/server/music/playback.ts` (`:123`, `:179-200`, `:236-254`), `/home/user/wt-SIM-196.1/src/server/music/library.ts` (`:459`, `:543`), `/home/user/wt-SIM-196.1/src/server/rooms/rooms.ts` (`:215`, `:345`), `/home/user/wt-SIM-196.1/src/server/rooms/disable.ts` (`:213`), `/home/user/wt-SIM-196.1/src/server/points/music-charge.ts` (`:122-147`), `/home/user/wt-SIM-196.1/src/server/music/playback-store.ts` (`:28-46`), `/home/user/wt-SIM-196.1/src/server/music/playback.db.test.ts` (`:176`).
