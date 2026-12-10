# Security review — SIM-196

## Attempt 1
## Security review: SIM-196, attempt 1 (worktree /home/user/wt-SIM-196, branch ticket/SIM-196)

**Verdict: no blockers and nothing that must be fixed.** Every check you listed passes. I found two notes (💭) and no 🔴 or 🟡 findings. I used Read/Grep only and ran no checks myself. The green check results come from impl-log.md and I did not re-run them.

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Checks that pass

1. **The client cannot set the amount, the refund size or the ledger source.**
   - `validateLoungeSkipBody` (src/lib/validate/music.ts:241-257) accepts exactly `{ expectedPrice? }`: an integer from 0 to 1000, and any other key is a 400.
   - `expectedPrice` is only compared against the price; it is never used as the charge (`planSkip`, src/lib/points/music-charge.ts:55-58).
   - The charge comes from `points_settings.music_skip_price` (src/server/points/music-charge.ts:30).
   - The refund is `ceil(head.paid/2)`, where `paid` comes from the server's in-memory queue item.
   - The sources are literals: `"music_skip"` at src/server/music/lounge.ts:601 and `'music_refund'` at src/server/points/music-charge.ts:133.
   - The ledger `actor` is the verified `sub` for the skip row and `'system'` for the refund row.
   - In the Admin remove path, `dropRefund` (src/lib/music/lounge.ts:109-118) works from the stored `paid` only.

2. **No overspend.**
   - `checkInLocked(..., "no key update")` (src/server/music/lounge.ts:567-576) takes the skipper's member row `for no key update` before `readMemberBalance` (line 583), inside the same transaction.
   - This is the same lock that add, upload and unlock take, so this member's spends are serialised.
   - The `${memberLock}` interpolation at line 239 is a closed literal union (`"share" | "no key update"`), not input.
   - A refusal returns before any insert. The charge and the refund are in one `withTx`, so a failed refund rolls the charge back.

3. **No double refund.**
   - Refund rows use ref = item id (src/server/points/music-charge.ts:133) with `on conflict do nothing`, the same key `refundQueueCharge` uses.
   - So at most one `music_refund` is written per item across the skip, remove and failed-upload paths.
   - The `!led.inserted` short-circuit at src/server/music/lounge.ts:607 can only be hit by the same `(member, music_skip, itemId)` key; `reverses` is null, so the other unique key cannot conflict.

4. **The skipper stays anonymous.**
   - Response: `dtoOf` (src/server/music/lounge.ts:72-103) plus `skipped`. It contains no skipper field, and the item is removed after the skip.
   - Signal: `signalRoomLocal(org, roomId, "music")` (line 621) carries no identity.
   - No audit row and no log line on the skip path.
   - The owner's history row: `HISTORY_COLUMNS` (src/server/points/history.ts:31-35) never exposes `ref`. The refund row has actor `'system'`, so `by_system=true` and `actor_name` is null.
   - The skipper's `music_skip` row is visible only through the skipper's own history or an Admin's view of the skipper, never through the owner's.
   - `music_refund` and `music_skip` are in `NOT_EARNED_SOURCES` (src/lib/points/sources.ts:36), so the ranking does not change on a skip.

5. **Org scoping (R6) holds.**
   - The room-task key is `(org, room)`, so the queue head comes from this org's in-memory store.
   - `checkInLocked` filters the room by `org_id = $1` (line 245); a room in another org gives 404 `not_found`.
   - `writeMusicRefunds` joins `members m on m.org_id = $1 and m.id = x.member_id and m.status = 'active'` and `music_tracks t on t.org_id = $1` (src/server/points/music-charge.ts:135-136). A member id from another org writes nothing, and a deactivated owner gets nothing.

6. **R7 holds.**
   - The skip route (src/app/api/rooms/[id]/music/queue/[itemId]/skip/route.ts:18-35) returns 400/404/503 itself, service refusals as 404/409/422, and 401/403 only from `withAuth`.
   - The remove route is unchanged: a non-Admin gets 422 before any DB access (src/app/api/rooms/[id]/music/queue/[itemId]/route.ts:17).

7. **SQL uses bound parameters.**
   - `writeMusicRefunds` binds everything: `unnest($2::uuid[], $3::int[], $4::uuid[], $5::uuid[])` with org `$1` from `orgQuery`. There is no string building.
   - `readMusicPrices` adds a constant column only.

8. **No PII in logs.** The only new log is `console.error(JSON.stringify({ event: "lounge_refund_failed" }))` at src/server/music/lounge.ts:674. It has no ids and no error object.

9. **Comparison with main.** On the server side, the only change outside the new functions is the `skip` field in `readMusicPrices`, which defaults to 0 when there is no settings row. `dtoOf`, `factsOf` and `checkInLocked` are unchanged in behaviour.

### 💭 Notes

- **Free skips when the skip price is 0 (src/lib/points/music-charge.ts:57-58).** If points are on and `music_skip_price` is 0, any checked-in member can skip anyone's playing item for free, and the owner still gets `ceil(paid/2)` back. Nothing is overspent and no points are created (the refund is under what the owner paid, and refunds do not count as earnings). But it opens free griefing skips. Confirm this matches OQ-197/OQ-203. If not, refuse with `not_allowed` when `skipPrice === 0`.
- **Admin skip on a disabled lounge room (src/server/music/lounge.ts:246 via `visibleRoomSql("r", tier)`).** An Admin or Manager is not filtered by `disabled_at`, so a skip on a disabled lounge could charge points. It is very unlikely: disabling clears the queue, so the head is normally gone and the skip is `stale` with no charge. A defensive fix is to refuse on `disabled_at` in the skip path, as `removeFromLounge` does (lines 647-653).

### Follow-ups (out of scope)
- When SIM-196.1 lands, re-check that the drop-path and day-end refunds go through `writeMusicRefunds` with the same org join and event-only logging.
- The owner can still infer the skipper from who is checked into the room. This cannot be fixed in code; state it in the spec's anonymity wording if it is not there already.

Files reviewed:
- /home/user/wt-SIM-196/src/app/api/rooms/[id]/music/queue/[itemId]/skip/route.ts
- /home/user/wt-SIM-196/src/app/api/rooms/[id]/music/queue/[itemId]/route.ts
- /home/user/wt-SIM-196/src/server/music/lounge.ts
- /home/user/wt-SIM-196/src/server/points/music-charge.ts
- /home/user/wt-SIM-196/src/server/points/ledger.ts
- /home/user/wt-SIM-196/src/server/points/balance.ts
- /home/user/wt-SIM-196/src/server/points/history.ts
- /home/user/wt-SIM-196/src/server/points/ranking.ts
- /home/user/wt-SIM-196/src/lib/points/music-charge.ts
- /home/user/wt-SIM-196/src/lib/points/sources.ts
- /home/user/wt-SIM-196/src/lib/music/lounge.ts
- /home/user/wt-SIM-196/src/lib/validate/music.ts
- /home/user/wt-SIM-196/src/server/rooms/visibility.ts
