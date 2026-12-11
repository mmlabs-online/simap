# Consult — software-architect — SIM-196 (2026-12-10)

## Consult: SIM-196 (lounge member skip and refunds), architect, read-only

**Precondition.** SIM-195 is not built yet. `LoungeItem` at `src/lib/music/lounge.ts:7` has no `paid` field, and no `music_*` source exists in `src/`. Everything below assumes SIM-194 and SIM-195 land as their tickets describe: the item stores `paid`, item ids are UUIDs, and in `checkInLocked` the member row lock becomes `for no key update`.

### Findings

1. **Drop paths today.** None of them knows about money, and several have no DB handle.
   - `normalizeLocked` (`src/server/music/lounge.ts:136-159`):
     - Day end is silent: `settle()` returns `undefined` for an earlier work date (`src/lib/music/lounge.ts:18`).
     - The trim predicate at :152 mixes two cases: "track hidden or deleted" (should refund) and "adder not an active member" (no refund, OQ-195).
   - `removeFromLounge` (:447-479): the Admin remove. It has `db`, the head is `items[0]`, and the drop is at :471.
   - `syncLounges(scope, trackId)` (:485-505): has no `db`. It uses bare `settle` and `trim` (:496), so on a stale date it changes nothing and leaves the old items for a later read. Callers: `src/server/music/library.ts:358` (hide) and :442 (delete). Both have `db` and run after the commit.
   - `clearLoungeLocked(org, room)` (:179-185) is synchronous and has no `db` or scope. Callers:
     - `readLoungeLocked` :171 (room disabled, backstop)
     - `readMusic` `src/server/music/playback.ts:123` (room no longer a lounge, backstop)
     - `dropJukebox` playback.ts:198 (room deleted; `src/server/rooms/rooms.ts:345`)
     - `clearLounge` :188 via `stopRoomMusic` playback.ts:185 (disable; `src/server/rooms/disable.ts:213`)
   - `setLoungeMark(false)` (playback.ts:250) bypasses `clearLoungeLocked` and calls `lounge.delete` directly. Caller: rooms.ts:215.
2. **Ledger.**
   - `insertLedgerRow` (`src/server/points/ledger.ts:41-66`) uses `on conflict do nothing`. The unique key is `(org_id, member_id, source, ref)` (`db/migrations/20261209120000_points_ledger.sql:26`), so (owner, `music_refund`, item id) already makes each refund at most once.
   - `reason` allows 1–200 characters, trimmed (:36-38). Track titles are at most 100 and trimmed (`20261208170000_music.sql:34`), so a title fits.
3. **History.**
   - `HISTORY_COLUMNS` never selects `ref` (`src/server/points/history.ts:30-35`).
   - `actor = 'system'` maps to `actor: null` (`src/lib/points/history.ts:60`).
   - So a refund row written with actor `system` already hides the skipper. `history.ts` needs no code change. Only tests (and the UI label in SIM-198) are needed.
4. **The ref cannot carry the title.** The ref is the item id, which no table records, so the "Your track was skipped" + title label can only come from a title copy stored in `reason`.

### Recommendations

**R-a. Pure settle split in lib (AC 4).** Add `settleSplit(s, now) → { next, played[], cut: LoungeItem|null, dropped[] }` to `src/lib/music/lounge.ts` and keep `settle()` as a thin wrapper around it.
- Same work date: `played` holds the ended items; `cut` and `dropped` are empty.
- Earlier work date: use the cutoff `endOfWorkDate(s.workDate)` (UTC+7 midnight, the same math as `src/lib/presence/work-date.ts:13`).
  - Items with start + duration ≤ cutoff are played.
  - The item that started before the cutoff and was still playing at it is `cut`.
  - The rest are `dropped`.
  - `next` is `undefined`.
- Add a pure `refundsOf(cut, dropped) → {item, amount}[]`:
  - amount is `ceil(paid/2)` for the playing one and `paid` for the others;
  - drop rows where the amount is 0.
- Unit-test the midnight edges: an item ending exactly at the cutoff counts as played; an item starting exactly at it is dropped.

**R-b. One refund writer.** Add `writeMusicRefunds(db, scope, list)` in `src/server/points/` (or next to `insertLedgerRow` in ledger.ts).
- It is a single statement: `insert … select … from unnest(member_ids, amounts, item_ids, track_ids) join members m on … m.status = 'active' left join music_tracks t … on conflict do nothing`.
- Fields: actor `system`, ref = item id, `reason` = `t.title`. Deleted tracks are tombstones, so the title still exists.
- One statement is atomic, needs no transaction, and the active-member join implements "deactivated gets none" at write time.
- Off-path callers wrap it in try/catch and log `{event:"lounge_refund_failed"}` with no ids (ticket Risk).

**R-c. Drop-path order, for every non-skip path inside the room task.**
1. Plan with pure functions.
2. Apply the memory change and signal.
3. Await `writeMusicRefunds` (caught).

Changing memory first means a failed write can never wedge a read in a loop. A crash between steps 2 and 3 is the accepted restart loss (OQ-196).

**R-d. Each path:**
- **`normalizeLocked`:**
  - Use `settleSplit`. On a date roll, refund the cut and dropped items.
  - Split the trim into two predicates:
    - track gone and member active: refund (half if it was `items[0]`, else full);
    - member inactive: no refund.
  - Must stay before any charge transaction (see Risks).
- **`removeFromLounge`:** full if the item is pending, half if it is `n.state.items[0]`.
- **`syncLounges(db, scope, trackId)`:**
  - Replace the body with `normalizeLocked(db, scope, roomId, now, lounge)`. The track is already committed as hidden or deleted, so `factsOf` excludes it and the backstop trims and refunds it. This also covers day end.
  - Keep the per-room try/catch.
  - Update both callers in library.ts.
- **`clearLoungeLocked(db, scope, room, now, lounge): Promise<void>`:**
  - `settleSplit` first. A stale date uses the day-end rules; otherwise half for the head and full for the rest.
  - Then delete, signal, and refund.
  - Make `clearLounge`, `stopRoomMusic`, `dropJukebox` and `setLoungeMark` take `(db, scope, …)`.
  - `setLoungeMark(false)` must call `clearLoungeLocked` instead of `lounge.delete`.
  - Update `readMusic`:123, `readLoungeLocked`:171, rooms.ts:215 and :345, and disable.ts:213.
  - All callers already run after their commit and inside, or as, a room task. No room task holds a DB transaction while awaiting another task, so making these async adds no lock risk.

**R-e. Skip (new `skipLoungeItem` in lounge.ts plus the route).** All of it runs in the room task.
1. `now = deps.now()`.
2. `n = normalizeLocked(…)`. This may write day-end refunds; harmless.
3. `withTx`:
   - `checkInLocked`, which gives 404, 409, 422 and takes the skipper row `for no key update` (SIM-195 upgrade);
   - if `head?.id !== itemId`: return a no-op 200 marker;
   - own item: return "own" (no rows);
   - otherwise read settings; points off → 422 `not_allowed`;
   - read the skip price; optional `expectedPrice` → 409 `price_changed` (see Open questions);
   - balance under the lock (the `unlock.ts:46-75` pattern) → 422 `not_enough_points`;
   - insert `music_skip` (actor = skipper sub, ref = item id). If it returns `inserted:false`, roll back to a no-op;
   - `writeMusicRefunds` for the owner with `ceil(paid/2)`.
4. Commit.
5. Then, with **no await**: `removeItem(n.state, itemId, now)`, set, signal.

Notes:
- Use the same `now` from step 1 for both the head check and `removeItem`. Time passing during the transaction cannot then charge a skip for an item that ended by itself, and the next item starts at `now`.
- A parallel second skip waits on the room task, then finds a new head and gets 200 with nothing charged (AC 2). The skip key (skipper, `music_skip`, item id) is the backstop.
- The response is `dtoOf(...)`. It contains `addedBy` of the queue items only, never the skipper.

**R-f. Lock order for the skip transaction:** skipper `for no key update` → room `for share` (from `checkInLocked`) → ledger inserts. The FK on the owner's row takes `for key share`. This is the same as the chat and unlock order; no advisory locks and no track lock. No new cycle with presence, chat or unlock.

**R-g. Size and split.** This is larger than M: one new route, seven call-site signature changes across four files, a lib split, a refund writer, and DB tests for every drop path. Split into:
- **SIM-196a "Lounge member skip"**: route, `skipLoungeItem`, `writeMusicRefunds`, `removeFromLounge` refunds. Covers AC 1, 2, 5 and the remove part of AC 3. SIM-198 depends only on this part.
- **SIM-196b "Lounge refunds on drop and day end"**: `settleSplit`, `normalizeLocked` split, async `syncLounges`, `clearLoungeLocked`, `setLoungeMark`, disable, delete. Covers the rest of AC 3 and AC 4. It can run in parallel with SIM-198.

### Risks

- **Coupling to SIM-195 (OQ-194 a).** Once `normalizeLocked` writes refunds it awaits DB work, so SIM-195's add must call it *before* the charge transaction, and after the commit only pure `planAdd` and memory work may run. Today the add calls it after the transaction (lounge.ts:323); SIM-195 must move it. `appendUploadedTrack` (:410) already awaits after the upload commit, and SIM-195's "refund if append fails" covers that.
- **Deadlock.** `identity/sync.ts:124` locks every member row of the org `for update`. Its order is unspecified, and `for update` conflicts with the FK `for key share` on the owner. Skip holding the skipper and wanting the owner, while sync holds the owner and wants the skipper, is a cycle. Postgres aborts one side, and the skip transaction is atomic, so the outcome is a 500 with nothing written and the queue unchanged. It is rare and the same exposure as grants and kudos; accept it, and the client may retry.
- **Anonymity leak beyond OQ-202.** An Admin viewing members one at a time sees "Skipped a track: X" and "Your track was skipped: X" with the same title and second-level `created_at`, which lets them pair the two rows. Mitigation if Ming wants it: drop the title from `reason` on the `music_skip` row, or round its timestamp. This is a decision, not code to do now.
- **"Playing" edge.** A head whose `headStartedAtMs === now`, for example promoted by a remove a moment earlier, would get a half refund for 0 ms played. Consider defining playing as `now > headStartedAtMs`.
- **Day-end refunds depend on access.** They happen only if the lounge is read again before a restart, which OQ-196 accepts. Room delete and lounge rooms that are never accessed lose the refund on restart.
- **Signature churn.** The changed signatures break `lounge.unit.test.ts:253-294` and `playback.unit.test.ts:106-128`, and the rooms.test.ts mock (:15). Update them in the same PR.

### Open questions

1. Room delete (`dropJukebox`, rooms.ts:345) is not in the OQ-195 list. Recommend treating it like disable (refund).
2. Day end: the item playing at midnight. OQ-195 lists day end only under "before it starts → full". Recommend half, since it was cut short. Needs a one-line confirmation.
3. OQ-200 says the skip request carries `expectedPrice` → 409 `price_changed`, but the ticket scope omits it. Add it to the plan?
4. Should drop refunds be written while points are off, given `paid > 0` was charged earlier? Recommend yes, they return a real charge. Confirm.
5. One label for `music_refund` cannot tell "skipped" (half) from "removed / day end" (full) without storing more. Options:
   - generic "Track refund: <title>";
   - prefix `reason`, e.g. `skip:` (fragile);
   - a 5th source, which needs a SIM-194 migration.

   Recommend the generic label in SIM-198. This conflicts with the OQ-201 wording, so Ming should pick.
6. When the skip price is 0 and the item is another member's, no skip row is written but the owner is still refunded `ceil(paid/2)`. Recommend yes (decision 4 is about the owner). Confirm.

Files: /home/user/simap/src/server/music/lounge.ts, /home/user/simap/src/server/music/playback.ts, /home/user/simap/src/lib/music/lounge.ts, /home/user/simap/src/server/points/ledger.ts, /home/user/simap/src/server/points/history.ts, /home/user/simap/src/lib/points/history.ts, /home/user/simap/src/server/music/library.ts, /home/user/simap/src/server/rooms/rooms.ts, /home/user/simap/src/server/rooms/disable.ts, /home/user/simap/src/server/points/unlock.ts, /home/user/simap/src/server/identity/sync.ts
