# Security review — SIM-157

## Attempt 1

Security review: SIM-157, attempt 1 (read-only, static).

**Verdict: no blockers, no should-fix findings.** Every focus area holds up when checked against the code. Three low-risk notes and one follow-up are below.

### What I verified (no finding)
- **R6 org scoping and cross-org 404.**
  - Both queries in `loadJukeboxRoom` go through `orgQuery`, which rejects SQL without `org_id = $1` and passes `scope.orgId` as `$1` (`src/server/http/org-scope.ts:21-24`). The queries are at `src/server/music/playback.ts:41-64`.
  - The playlist join also matches `t.org_id = e.org_id` (playback.ts:60).
  - Store and queue keys are `${scope.orgId}:${roomId}`, taken from the verified scope and never from input (playback.ts:80, `src/server/music/playback-store.ts:10`). Another org cannot read, write or block this org's key.
  - Another org's room makes `loadJukeboxRoom` return null, which gives `NOT_FOUND` before the store is touched (playback.ts:108, 126).
- **Room visibility.** The read passes `ctx.tier` into `visibleRoomSql`, so a User gets 404 for a disabled room (playback.ts:46, 107). Controls load with `"admin"` only after the route has checked for Admin. `syncJukeboxes` runs with the hiding Admin's scope.
- **Admin-only controls and R7.**
  - `withAuth({tier:"user"})` is the only source of 401/403.
  - `atLeast(ctx.tier,"admin")` returns 422 `not_allowed` as the first statement, before params, body, pool, DB or memory (`src/app/api/rooms/[id]/music/control.ts:17`).
  - The tier comes from the wrapper, so it is `org_roles` or the D86 grant.
  - All domain refusals are 404/409/422 and come before any store write. The one exception is the reconcile backstop write at playback.ts:136, which is not an auth code. No 401 or 403 is returned after a side effect.
- **Hidden tracks never reach the DTO.**
  - The playlist query filters `not t.hidden` (playback.ts:61).
  - `toMusicState` takes `track` only from that shown list and returns `status:"stopped"` with null times if the current id is missing (`src/lib/music/playback.ts:162-172`).
  - Pick of a hidden track gives `not_found` (playback.ts:147, lib).
  - `resumeTrackId` and the snapshot `list` never appear in the DTO.
- **Signals carry no data.** `buildRoomSignal` serialises only `{org, room, kind}` (`src/lib/realtime/signal.ts:8-13`). `signalRoomLocal` passes only the kind to subscribers of `${org}:${room}` (`src/server/realtime/hub.ts:173-177`). In `dispatchSignal`, music goes to the optional `onMusic` and no longer falls through to emotes (`src/ui/checkin/useRoomEvents.ts:36-37`).
- **Hooks run after the commit.** In all four, the hook runs on `r.ok` after the transaction promise resolves:
  - `src/server/rooms/disable.ts:213`
  - `src/server/rooms/rooms.ts:318`
  - `src/server/layout/save.ts:272-274`
  - `src/server/music/library.ts:280`

  The DB load sits inside the per-key queue, so a control that started before a stop hook cannot overwrite the stop. A control queued after the stop sees `disabled` or `no_jukebox` and refuses.
- **Memory and DoS of the store.**
  - A key is written only after a successful same-org room load, or when a state already exists (playback.ts:93, 136, 142, 160). A probe of a non-existent or other-org room id adds nothing.
  - The snapshot `list` is capped at 100 by `limit 100`.
  - `advance` uses modulo with at most `list.length` iterations, so a long idle or a forged duration cannot spin it. Durations are always > 0 (DB check).
  - Queue tails are freed once they settle (playback-store.ts:39-41), and a rejected task does not block the next (`prev.then(fn, fn)`).
- **Input validation.** The skip and pick bodies must have exactly the expected keys and canonical uuids (`src/lib/validate/music.ts:95-113`). Body and validator errors return 400 before the pool.
- **PRE-13 "never in logs".** `syncJukeboxes` logs only `{event:"jukebox_sync_failed"}` and no ids (playback.ts:201).

### Findings

🟢 **N1: The per-room queue has no depth limit, and Admin mutations wait on it.** `src/server/music/playback-store.ts:31-43`, `src/server/rooms/disable.ts:213`, `src/server/rooms/rooms.ts:318`, `src/server/layout/save.ts:273`
- **Risk:** any member who can see a room can flood `GET /api/rooms/<id>/music`. Each queued read does two DB round trips in turn. Admin controls for that room, and the awaited `stopJukebox` / `dropJukebox` in disable, delete and layout save, wait behind the backlog. The write has already committed, so data is not at risk, but the Admin's response is slow. Pending promises grow with the number of in-flight requests.
- **Mitigation already present:** the queue caps DB use at one connection per room, and the app has no rate limiting elsewhere, so this matches the current posture.
- **Fix (optional):**
  - either collapse concurrent reads of one key onto the read already pending in the queue;
  - or don't await the stop and drop hooks in the mutation path (`void stopJukebox(...).catch(() => {})`), since they never fail on a DB error and the read backstop covers them.

🟢 **N2: Stopped markers stay in the store until the room is deleted or the server restarts.** `src/server/music/playback.ts:160`
- Disable and jukebox removal keep `{status:"stopped", resumeTrackId}`, by design (Assumption 2).
- The growth is bounded by the number of rooms that ever played, and each entry holds no list. No change needed; noted so slice 2 and SIM-160 do not add unbounded per-key data.

🟢 **N3: A rejected hook can turn a committed disable or delete into a 500.** `src/server/rooms/disable.ts:213`, `src/server/rooms/rooms.ts:318`
- If `stopJukebox` or `dropJukebox` ever rejected (today only if `deliverLocal` threw), the committed write would be reported as a 500.
- This does not breach R7: it is not a 401 or 403, so `apiFetch` will not re-send the write.
- Hardening: wrap these two calls in try/catch like `syncJukeboxes` does, so a committed write never reports failure.

### Follow-ups (out of scope)
- Slice 2 (playlist edit API): keep the same check order (Admin 422 before any DB access) and the same `org:room` keying. Confirm the `limit 100` cap matches the 0..99 position check, so the snapshot can never be silently cut short.

### Coverage
I read playback.ts (lib and server), playback-store.ts, control.ts, the GET route, the skip and pick routes, the skip and pick validators, signal.ts, `dispatchSignal`, and the four hook sites. I did not run the test suites or checks (read-only). A multi-replica deployment would split the state; the spec accepts this (§8).
