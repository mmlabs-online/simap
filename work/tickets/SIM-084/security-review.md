# SIM-084 — security review (security-ai-generated-code-auditor)

## Attempt 1

## Security review: SIM-084, attempt 1 (realtime room signals over SSE with LISTEN/NOTIFY)

**Verdict: no blockers. Two should-fix findings and five notes.** I read the code with Read and Grep only. I had no Bash access, so I did not run `git diff` or the checks myself; the green check results are as stated in `impl-log.md`.

### Findings

🟡 **1. One process-wide cap of 500 streams for every org, with no limit per user or per org (cross-tenant DoS of the live path).**
- Where: `/home/user/simap/src/server/realtime/hub.ts:81` (`if (count >= cap) return null;`) and `/home/user/simap/src/app/api/rooms/[id]/events/route.ts:35` (the 503 when the cap is hit).
- Risk: any active member of any org (tier `user`) can open about 500 `GET /api/rooms/<own room>/events` connections from a script. Every org on the instance then gets 503 `unavailable` on the events route. The UI falls back to the safety-net polling (`src/lib/presence/poll.ts`), so this degrades service rather than breaking it, and no data crosses orgs. But one tenant can still take realtime away from all the others, and each held stream is an open socket plus two timers.
- Fix: add a per-`sub` limit to the hub (and optionally per org). Keep a `Map<sub, number>`, pass `ctx.sub` into `subscribe`, return null above a small number (for example 5 per sub, enough for a few tabs), and decrement in `remove`. The route keeps its current 503 path. Add a hub test: the sixth stream for the same sub is refused while another sub still gets in.

🟡 **2. When the listener drops, every client reconnects at the same moment (thundering herd).**
- Where: `/home/user/simap/src/server/realtime/listener.ts:56` (`hub.closeAll()`), `/home/user/simap/src/server/realtime/hub.ts:110-116` (closes each stream cleanly), and `/home/user/simap/src/lib/realtime/client.ts:112-114` (`if (clean && liveFor >= CLEAN_LIVE_MS) { connect(); return; }`, with no jitter).
- Risk: when the LISTEN connection drops, every stream that has been live for 10 s or more ends with a clean EOF. Each client treats that as a token rotation and reconnects at once. Up to 500 requests then run `withAuth` (JWKS verify plus the member-gate query) and `roomInOrg` in the same instant. Each request then waits up to 3 s in `ensureUp` (`route.ts:24`) while the listener is still in its backoff of 1 s or more. If the database is the reason the listener dropped, this burst lands on a pool that is already in trouble. The 60-minute cap (`stream.ts:68`) also lines up clients that opened together.
- Fix: on the client, add jitter to a clean reconnect, for example `deps.setTimer(connect, Math.floor(deps.random() * 2000))` instead of calling `connect()` directly. A server-side alternative is to have `closeAll` send an `event: reset` frame that the client treats as a non-clean end and therefore puts through the backoff. Add a `client.test.ts` case.

💭 **3. A deactivated member's open stream keeps receiving signals until the token expires (at most 60 minutes).**
- Where: `/home/user/simap/src/server/http/with-auth.ts:94` (the member gate runs only when the stream opens) and `/home/user/simap/src/server/realtime/stream.ts:68`.
- The frames carry only `{kind}`, the member's refetches are refused with `member_deactivated`, and the stream is bounded by `min(exp, 60 min)`, so the leak is only activity timing. Acceptable under D93. Record it in D93 or as a follow-up rather than changing code.

💭 **4. Anything that can connect to the `simap` database can NOTIFY on `simap_room_events`.**
- Where: `/home/user/simap/src/lib/realtime/signal.ts:2`.
- Effect: such a role can inject signals. This is already handled: `parseRoomSignal` (`/home/user/simap/src/lib/validate/room-signal.ts:9-30`) requires exactly the keys `org`, `room` and `kind`, canonical UUIDs, a kind from the enum and at most 512 characters. A forged signal can only make clients refetch. NOTIFY channels are scoped to one database, so other mmlabs databases on the shared server cannot reach it. No action needed.

💭 **5. The listener can hang if `LISTEN` never returns.**
- Where: `/home/user/simap/src/server/realtime/listener.ts:106`.
- `await c.query("LISTEN …")` has no timeout. If the server accepts the connection but never answers, the listener stays down: no ping is armed and no retry is scheduled until TCP keepalive or an `error`/`end` event fires. Meanwhile every request waits 3 s and gets 503. Low likelihood. A fix is to race the LISTEN against the same 5 s timeout the ping uses and call `lost(c, "listener_connect_failed")` when it times out. This is also a follow-up.

💭 **6. Cache header.** `route.ts:39` sends `Cache-Control: no-cache, no-transform`, while the other room routes use `no-store`. The content is not sensitive, so `no-store, no-transform` would only be for consistency.

💭 **7. Unchanged from the impl-log.** The stream has no back-pressure, and the listener and midnight timers are not `unref`'d. Neither is a security issue at the current bounds (one ping per 25 s, 60-minute cap).

### Checks that passed
- **Org isolation in the fan-out (R6):**
  - Hub keys are `${org}:${room}` (`hub.ts:82`, `hub.ts:95`).
  - The subscribe key comes from `d.scope.orgId` (`stream.ts:61`), which is the verified token's org (`with-auth.ts:90`).
  - The NOTIFY org comes from `scope.orgId` (`notify.ts:21`).
  - Every `room_id` passed to `notifyRoom` comes from an org-scoped query: `presence.ts:216/296/342/403`, `end.ts:42-44` (the join is constrained by `s.org_id = p.org_id`), and `chat.ts:120-126` and `307-313`.
  - `roomInOrg` (`room.ts:10`) returns 404 for another org's room.
  - The smoke test in the impl-log confirms that a signal for another org with the same room id is not delivered.
- **Super admin:** the scope is the token's `org` only, so D86 holds.
- **Auth codes (R7):** the route returns only 404 and 503 itself, and only before the stream exists. Everything after the `Response` only closes the stream (`stream.ts:52-58`, `cleanup`). Auth codes come only from the wrapper, before any side effect. The route runs no writes.
- **Closing at token expiry:** `exp` is a required claim (`verify.ts:134`) and is set in both success returns (`verify.ts:154`, `176`). `expiresAt = exp*1000` (`with-auth.ts:91`). The stream ends at `min(exp, open+60m)` (`stream.ts:68`, `84`). If the token is inside the 30 s clock tolerance, `Math.max(0, …)` closes it immediately. Both High-path changes only add an optional field.
- **No row data or PII:** the payload is `{org, room, kind}` (`signal.ts:12`). The frame is `{kind}` only (`stream.ts:62`). The client re-validates the kind (`useRoomEvents.ts:16-23`).
- **SQL injection:** `pg_notify($2, $3)` is fully parameterized (`notify.ts:20`). `LISTEN` uses a constant identifier (`listener.ts:106`). The call goes through `orgQuery`, so it runs in the caller's transaction and is dropped on rollback.
- **Secrets (R3):** `DATABASE_URL` is read only in `index.ts:19` and is never logged. Every log entry is `{event}` only (`listener.ts:55`, `110`, `120`), and connection errors are swallowed without being logged. Bearer tokens travel in a header through `apiFetch`, never in the URL (`useRoomEvents.ts:40`).
- **Subscriber and timer leaks:** cleanup is idempotent and runs on abort, cancel, a failed enqueue, the end timer and `closeAll`. `closeAll` resets the count before calling `close()`, and the later `remove` returns early because the entry is gone, so the count is never decremented twice (`hub.ts:68-76`, `101-117`). `ensureUp` waiters resolve when they time out (`listener.ts:139-148`).
- **Listener connection:** there is one client per process (`globalThis` singleton). `error` and `end` handlers are attached right after connect. Stale clients are fenced off by `c === current` and `generation`. Reconnect uses backoff from 1 s to 30 s with jitter, plus a 60 s ping with a 5 s timeout.
- **Routes-guarded test:** `/home/user/simap/src/app/api/routes-guarded.test.ts` discovers routes from the filesystem, so the new route is covered. The `GET` export is wrapped with `withAuth`, which carries the `WITH_AUTH_MARK` check (`with-auth.ts:125`).
- **Access level:** tier `user` matches the existing `presence` and `chat` GET routes, which any org member can already read, so a signal reveals nothing beyond what polling shows.

### Follow-ups (outside this ticket)
- A per-sub stream limit, if it is not fixed in this ticket (finding 1).
- A timeout on `LISTEN` (finding 5).
- Recording in D93 that deactivation does not close a stream that is already open (finding 3).
