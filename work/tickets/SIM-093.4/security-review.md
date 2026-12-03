# Security review — SIM-093.4

## Attempt 1

## Security review: SIM-093.4 (`GET /api/me/events`)

**Verdict:** no 🔴 blockers. One 🟡 should-fix: a single user can use up the process-wide member-stream cap. It copies a gap the room stream already has, so it may also go to follow-ups. Org isolation (R6), the auth wrapper rule (R7) and secret handling (R3) all hold.

I had no Bash, so I could not run `git diff origin/main...HEAD` or any checks. I read the files listed in plan.md and impl-log.md. I did not read the test files or `src/lib/realtime/client.ts`, which is a type-only change.

### Findings

**🟡 1. One user can fill the whole per-process member cap, blocking every org (CWE-770 / CWE-400)**
- **Where:**
  - `/home/user/simap/src/server/realtime/hub.ts:117-130`: `subscribeMember` checks only the global `memberCount >= memberCap` (500).
  - `/home/user/simap/src/app/api/me/events/route.ts:17-45`: no per-caller limit.
- **Risk:** any signed-in member of any org can open 500 long-lived `GET /api/me/events` connections with `curl -N` in a loop and one token.
  - Each connection stays open up to 60 minutes (`stream.ts:114`) and only needs a valid token and a member row.
  - Every other member in every org on that process then gets 503 until those connections end. The bell falls back to polling, so this degrades the service rather than breaking it.
  - This endpoint is an easier target than the room stream, which already has the same gap: no room id is needed, and every tier passes.
- **Fix (one commit):**
  - Add a per-key limit in `subscribeMember`, e.g. `memberPerKeyCap = 8` in `HubDeps`. Return null when `members.get(key)?.size >= memberPerKeyCap`; the route already maps null to 503.
  - Add a hub test: the 9th subscribe for the same `org:member` returns null, and another member still subscribes.
  - Eight per member leaves room for normal multi-tab use, since hidden tabs close their stream.
  - If this needs a D93 amendment, record it in `work/decisions.md`. Otherwise move it to follow-ups and apply the same limit to `subscribe` (rooms), keyed per caller.

**🟢 2. Org isolation (R6) is correct**
- The member id comes from `myMemberId(pool, ctx.scope, ctx.sub, ctx.access)` (`/home/user/simap/src/server/notifications/read.ts:24-38`). That runs through `orgQuery`, which binds `$1` from the verified token's org (`org-scope.ts:15-25`), and `sub` is the verified token subject. No query string, header or body is read.
- The hub key is `${scope.orgId}:${memberId}` (`stream.ts:56`, `hub.ts:121`). Delivery looks up `${s.org}:${s.member}` from the parsed NOTIFY (`hub.ts:136`), so a member id in another org gets nothing.
- Room and member keys live in separate maps (`hub.ts:42-43`), so a room id can never collide with a member id.
- The super-admin grant gets 404 before any subscribe (`read.ts:30`, `route.ts:22`), matching the notification list.

**🟢 3. R7 holds**
- `route.ts` itself returns only 404 and 503, and only before the Response is created.
- 401 and 403 (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) come from `withAuth` (`with-auth.ts:81,95`) before the handler runs.
- The handler only reads (one select) and never writes, so the `apiFetch` re-send concern does not apply.

**🟢 4. Signal parser is strict and fails closed**
- In `/home/user/simap/src/lib/validate/member-signal.ts:9-31`:
  - string type and 512-character cap are checked before `JSON.parse`;
  - the value must be an object with exactly the keys `org`, `member` and `kind`;
  - both ids must be canonical UUIDs, and `kind` must be on the allow-list.
- Frames carry only `{kind}` (`stream.ts:108`), so no notification content or ids reach the wire.
- An org-id case mismatch would only drop the signal, not leak it.

**🟢 5. Listener handles a failed second LISTEN correctly**
- In `/home/user/simap/src/server/realtime/listener.ts:107-126`, `current = c` is set before both LISTENs. If `LISTEN simap_member_events` throws, the catch calls `lost()`, which runs `closeAll` and backs off before reconnecting. `up` is never set, so `ensureUp` gives false and the route answers 503.
- Messages are routed by exact channel match (`:102-103`), and other channels are ignored.
- Logs are `{event}` only, with no payloads (R3).

**🟢 6. Stream limits and cleanup are sound**
- The stream ends at the earlier of token expiry and 60 minutes (`stream.ts:114,130`). Abort, cancel, a failed enqueue and the hub's `closeAll` all go through one cleanup function that runs only once (`:84-96`).
- `removeMember` (`hub.ts:84-91`) does nothing on a second call and after `closeAll`, so `memberCount` cannot drift or go negative.
- Member and room counters are separate (`hub.ts:44-45,106,118`), and the midnight timer counts rooms only (`:73,100`), so member-only streams start no timer.

**💭 7. No backpressure on a stalled reader (shared stream code, not new)**
- `write()` in `/home/user/simap/src/server/realtime/stream.ts:98-105` enqueues without checking `controller.desiredSize`. A client that stops reading but keeps the TCP connection open builds up a server-side queue.
- The growth is bounded: at most one frame per kind per 250 ms, plus a ping every 25 s, for up to 60 minutes. That is roughly 0.5 MB per stream in the worst case, multiplied across the cap.
- **Fix (later):** in `write`, call `cleanup()` when `controller.desiredSize !== null && controller.desiredSize <= 0`. One fix covers both stream types.

**💭 8. Deactivated members keep their stream until it expires (accepted design)**
- Plan A5 and D93 (3) accept this. The stream carries no data, and each refetch of `GET /api/me/notifications` goes through the wrapper again, so nothing leaks. No action.

### Follow-ups (out of scope)
- Add the same per-caller limit to `/api/rooms/[id]/events` (`hub.ts:105-114`). It has the same single-user exhaustion gap as finding 1.
- Add the backpressure guard from finding 7 in `openSignalStream`.
- SIM-093.2 must treat a 404 from the stream as "poll only, no reconnect"; this is already logged. If it also treats 503 as a short backoff rather than a tight retry, the cap from finding 1 will not cause a reconnect storm.
